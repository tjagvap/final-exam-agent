// 题库解析模块：从 docx/pdf 提取纯文本，再识别题目、拆分题答、去重
import mammoth from 'mammoth'
import * as pdfjsLib from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { Difficulty, Question, QuestionType } from '../types'
import { DEFAULT_SCORES } from '../types'
import { genId, normalizeText, similarity } from './format'

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl

export interface ParseResult {
  questions: Question[]
  warnings: string[]
  stats: { total: number; byType: Record<string, number> }
}

// ---------- 文档提取 ----------
export async function extractTextFromFile(file: File): Promise<string> {
  const name = file.name.toLowerCase()
  const buf = await file.arrayBuffer()
  if (name.endsWith('.docx')) {
    const result = await mammoth.extractRawText({ arrayBuffer: buf })
    return result.value
  }
  if (name.endsWith('.doc')) {
    // mammoth 不支持旧版 .doc，尝试按文本读取（多数会乱码，给出提示）
    throw new Error('暂不支持旧版 .doc 格式，请另存为 .docx 后再上传')
  }
  if (name.endsWith('.pdf')) {
    return extractPdfText(buf)
  }
  if (name.endsWith('.txt')) {
    return new TextDecoder('utf-8').decode(buf)
  }
  throw new Error('不支持的文件格式，请上传 .docx / .pdf / .txt')
}

async function extractPdfText(arrayBuffer: ArrayBuffer): Promise<string> {
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
  const pages: string[] = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    const content = await page.getTextContent()
    // 尝试保留换行：pdfjs 返回 items，按 y 坐标分行
    const items = content.items as Array<{ str: string; transform: number[] }>
    const lines = new Map<number, string[]>()
    for (const it of items) {
      if (!it.str) continue
      const y = Math.round(it.transform[5])
      if (!lines.has(y)) lines.set(y, [])
      lines.get(y)!.push(it.str)
    }
    const sortedY = Array.from(lines.keys()).sort((a, b) => b - a)
    const pageText = sortedY.map((y) => lines.get(y)!.join('')).join('\n')
    pages.push(pageText)
  }
  return pages.join('\n')
}

// ---------- 文本预处理 ----------
function preprocess(text: string): string {
  let t = text.replace(/\r\n?/g, '\n')
  // 去除纯页码行
  t = t.replace(/^\s*[-—]?\s*\d{1,4}\s*[-—]?\s*$/gm, '')
  // 去除常见水印
  t = t.replace(/^.*(页眉|页脚|水印|仅供学习).*$/gm, '')
  // 合并 3 个以上空行
  t = t.replace(/\n{3,}/g, '\n\n')
  return t.trim()
}

// ---------- 题型标题识别 ----------
const TYPE_KEYWORDS: Array<{ kw: string[]; type: QuestionType }> = [
  { kw: ['多项选择题', '多选题', '多项选择'], type: 'multiple' },
  { kw: ['单项选择题', '单选题', '单项选择', '选择题'], type: 'single' },
  { kw: ['判断题', '判断'], type: 'judge' },
  { kw: ['填空题', '填空'], type: 'fill' },
  { kw: ['名词解释', '名词解释题', '解释'], type: 'term' },
  { kw: ['简答题', '简答'], type: 'short' },
  { kw: ['论述题', '论述'], type: 'essay' },
  { kw: ['计算题', '计算'], type: 'calc' },
]

function detectSectionType(line: string): QuestionType | null {
  const s = line.replace(/\s/g, '')
  // 匹配 "一、单选题" / "一.单项选择题（..." 等标题行
  if (!/^[一二三四五六七八九十百]+[、.．]/.test(s) && !/^\d+[、.．]/.test(s)) {
    // 也允许 "单选题（每题2分）" 这种无前导序号的标题
  }
  for (const { kw, type } of TYPE_KEYWORDS) {
    for (const k of kw) {
      if (s.includes(k)) return type
    }
  }
  return null
}

function splitBySections(text: string): Array<{ type: QuestionType; content: string }> {
  const lines = text.split('\n')
  const sections: Array<{ type: QuestionType; content: string }> = []
  let current: { type: QuestionType; lines: string[] } | null = null
  let buffer: string[] = []

  const flush = () => {
    if (current) {
      sections.push({ type: current.type, content: current.lines.join('\n') })
      current = null
    } else if (buffer.length) {
      sections.push({ type: 'other', content: buffer.join('\n') })
      buffer = []
    }
  }

  for (const line of lines) {
    const type = detectSectionType(line)
    if (type) {
      flush()
      current = { type, lines: [line] }
    } else if (current) {
      current.lines.push(line)
    } else {
      buffer.push(line)
    }
  }
  flush()
  return sections
}

// ---------- 题号拆分 ----------
const Q_NUM_RE = /^\s*(\d{1,3})\s*[\.、\)）]\s*/

function splitQuestions(sectionText: string): string[] {
  const lines = sectionText.split('\n')
  const blocks: string[] = []
  let cur: string[] = []
  let seenFirstNum = false
  for (const line of lines) {
    const m = line.match(Q_NUM_RE)
    if (m && Number(m[1]) >= 1) {
      // 避免把选项 A. 误判：题号要求数字
      if (cur.length) blocks.push(cur.join('\n'))
      cur = [line]
      seenFirstNum = true
    } else if (seenFirstNum) {
      cur.push(line)
    }
  }
  if (cur.length) blocks.push(cur.join('\n'))
  return blocks
}

// ---------- 选项提取 ----------
const OPTION_RE = /^\s*([A-Z])\s*[\.、\)）]\s*(.+)$/

function extractOptions(block: string): { stem: string; options: string[] | undefined } {
  const lines = block.split('\n')
  const stemLines: string[] = []
  const options: string[] = []
  let inOptions = false
  for (const line of lines) {
    const m = line.match(OPTION_RE)
    if (m) {
      // 选项字母需连续 A,B,C...
      const idx = m[1].charCodeAt(0) - 65
      if (idx === options.length) {
        options.push(m[2].trim())
        inOptions = true
        continue
      }
    }
    if (inOptions && options.length > 0 && line.trim() === '') {
      continue
    }
    if (!inOptions) stemLines.push(line)
  }
  return {
    stem: stemLines.join('\n').trim(),
    options: options.length >= 2 ? options : undefined,
  }
}

// ---------- 题内答案提取 ----------
const INLINE_ANSWER_RE = /(?:【?答案】?|答)\s*[:：]?\s*(.+)/i

function extractInlineAnswer(block: string): string | null {
  const m = block.match(INLINE_ANSWER_RE)
  if (m) return m[1].trim().replace(/[。\.]$/, '')
  return null
}

// ---------- 答案区解析 ----------
function parseAnswerArea(text: string): Record<string, string> {
  const map: Record<string, string> = {}
  // 找最后一个 "参考答案"/"答案" 区域
  const idx = Math.max(
    text.lastIndexOf('参考答案'),
    text.lastIndexOf('习题答案'),
    text.lastIndexOf('标准答案'),
  )
  const area = idx >= 0 ? text.slice(idx) : ''
  if (!area) return map
  const re = /^\s*(\d{1,3})\s*[\.、\)）]\s*(.+)$/gm
  let m: RegExpExecArray | null
  while ((m = re.exec(area)) !== null) {
    map[m[1]] = m[2].trim()
  }
  return map
}

// ---------- 启发式题型判定 ----------
function guessType(stem: string, options?: string[]): QuestionType {
  const s = stem.replace(/\s/g, '')
  if (s.includes('多选')) return 'multiple'
  if (options) {
    if (s.includes('单选') || !s.includes('多选')) return 'single'
  }
  if (/[____]{2,}|_{3,}/.test(stem) || s.includes('填空')) return 'fill'
  if (s.includes('判断') || s.includes('对错') || s.includes('正误')) return 'judge'
  if (s.includes('名词解释')) return 'term'
  if (s.includes('简答')) return 'short'
  if (s.includes('论述')) return 'essay'
  if (s.includes('计算')) return 'calc'
  if (options) return 'single'
  return 'other'
}

function guessDifficulty(stem: string): Difficulty {
  const s = stem.replace(/\s/g, '')
  if (s.includes('综合') || s.includes('案例') || s.includes('论述') || s.length > 120) return 'hard'
  if (s.includes('应用') || s.includes('分析') || s.length > 50) return 'medium'
  return 'easy'
}

// ---------- 主解析 ----------
export function parseQuestions(text: string, hasAnswer: boolean): ParseResult {
  const clean = preprocess(text)
  const warnings: string[] = []

  // 先解析答案区（题目在前、答案集中在后的常见结构）
  const answerMap = hasAnswer ? parseAnswerArea(clean) : {}

  const sections = splitBySections(clean)
  const questions: Question[] = []
  const seenStems = new Set<string>()

  let globalIndex = 0
  for (const sec of sections) {
    const blocks = splitQuestions(sec.content)
    for (const block of blocks) {
      // 提取题号（用于匹配答案区）
      const numMatch = block.match(Q_NUM_RE)
      const qNum = numMatch ? numMatch[1] : null

      let { stem, options } = extractOptions(block)
      // 去掉题号前缀
      stem = stem.replace(Q_NUM_RE, '').trim()
      // 去掉题型标题残留
      stem = stem.replace(/^[一二三四五六七八九十百]+[、.．]\s*(单项选择题|多选题|判断题|填空题|名词解释|简答题|论述题|计算题|其他题)/, '').trim()

      if (!stem) {
        warnings.push(`跳过一道空题（题号 ${qNum ?? '未知'}）`)
        continue
      }

      // 去重
      const key = normalizeText(stem).slice(0, 80)
      if (seenStems.has(key)) {
        warnings.push(`移除重复题（题号 ${qNum ?? '未知'}）`)
        continue
      }
      // 与已有题干相似度检查
      let dup = false
      for (const q of questions) {
        if (similarity(q.stem, stem) > 0.85) {
          dup = true
          break
        }
      }
      if (dup) {
        warnings.push(`移除高度相似题（题号 ${qNum ?? '未知'}）`)
        continue
      }
      seenStems.add(key)

      // 题型：块指定优先，否则启发式
      let type: QuestionType = sec.type
      if (type === 'other') type = guessType(stem, options)
      // 有选项却被标成判断/填空，修正
      if (options && (type === 'judge' || type === 'fill')) type = 'single'

      // 答案：题内优先，其次答案区
      let answer = ''
      if (hasAnswer) {
        const inline = extractInlineAnswer(block)
        if (inline) answer = inline
        else if (qNum && answerMap[qNum]) answer = answerMap[qNum]
      }

      questions.push({
        id: genId(),
        type,
        stem,
        options,
        answer,
        difficulty: guessDifficulty(stem),
        score: DEFAULT_SCORES[type],
      })
      globalIndex++
    }
  }

  const byType: Record<string, number> = {}
  for (const q of questions) byType[q.type] = (byType[q.type] ?? 0) + 1

  if (questions.length === 0) {
    warnings.push('未识别到任何题目，请检查文档格式或手动添加题目')
  }

  return {
    questions,
    warnings,
    stats: { total: questions.length, byType },
  }
}
