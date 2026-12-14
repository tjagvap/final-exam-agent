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

// 文档提取结果：纯文本 + 内嵌图片（base64 dataURL）
export interface ExtractedImage {
  dataUrl: string
  contentType?: string
}
export interface ExtractResult {
  text: string
  images: ExtractedImage[]
  pageImages?: ExtractedImage[] // PDF 整页渲染图（用于公式/图表/扫描页识别）
  warnings?: string[]
}

export interface ExtractOptions {
  pageImages?: boolean // 是否把 PDF 每页渲染成图片（配合视觉模型识别公式/图表）
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(
      null,
      bytes.subarray(i, i + chunk) as unknown as number[],
    )
  }
  return btoa(bin)
}

// 把 pdfjs 的图像对象（RGBA data）画到 canvas 再导出 dataURL
function pdfImageObjToDataUrl(img: { width: number; height: number; data: Uint8ClampedArray }): string | null {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = img.width
    canvas.height = img.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    const imageData = ctx.createImageData(img.width, img.height)
    imageData.data.set(img.data)
    ctx.putImageData(imageData, 0, 0)
    return canvas.toDataURL('image/png')
  } catch {
    return null
  }
}

// ---------- 文档提取 ----------
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|bmp|gif)$/i

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(String(fr.result))
    fr.onerror = () => reject(new Error('读取图片失败'))
    fr.readAsDataURL(file)
  })
}

export async function extractTextFromFile(
  file: File,
  opts: ExtractOptions = {},
): Promise<ExtractResult> {
  const name = file.name.toLowerCase()
  // 图片文件：直接交给图像识别（视觉模型优先，失败降级本地 OCR）
  if (IMAGE_EXT_RE.test(name) || file.type.startsWith('image/')) {
    const dataUrl = await fileToDataUrl(file)
    return {
      text: '',
      images: [{ dataUrl, contentType: file.type || 'image/png' }],
      warnings: ['已按图片处理：将用视觉模型识别图中题目（含公式）；未配置支持视觉的模型时改用本地 OCR。'],
    }
  }
  const buf = await file.arrayBuffer()
  if (name.endsWith('.docx')) {
    return extractDocx(buf)
  }
  if (name.endsWith('.doc')) {
    // mammoth 不支持旧版 .doc，尝试按文本读取（多数会乱码，给出提示）
    throw new Error('暂不支持旧版 .doc 格式，请另存为 .docx 后再上传')
  }
  if (name.endsWith('.pdf')) {
    return extractPdf(buf, opts.pageImages)
  }
  if (name.endsWith('.txt')) {
    return { text: new TextDecoder('utf-8').decode(buf), images: [] }
  }
  throw new Error('不支持的文件格式，请上传 .docx / .pdf / .txt 或图片（png/jpg/webp/bmp）')
}

async function extractDocx(arrayBuffer: ArrayBuffer): Promise<ExtractResult> {
  const raw = await mammoth.extractRawText({ arrayBuffer })
  const images: ExtractedImage[] = []
  const warnings: string[] = []
  const unsupported = new Set<string>()
  const SUPPORTED = /^image\/(png|jpe?g|gif|bmp|webp)$/i
  try {
    // 仅用于收集图片，html 结果丢弃
    await mammoth.convertToHtml(
      { arrayBuffer },
      {
        convertImage: mammoth.images.imgElement(async (image: any) => {
          try {
            const bytes: Uint8Array = await image.read()
            const contentType = (image.contentType as string) || 'image/png'
            // EMF/WMF 多为公式编辑器或矢量图形对象，浏览器与视觉模型都无法读取
            if (!SUPPORTED.test(contentType)) {
              unsupported.add(contentType)
              return { src: '' }
            }
            images.push({
              dataUrl: `data:${contentType};base64,${bytesToBase64(bytes)}`,
              contentType,
            })
          } catch {
            /* 忽略单张图片读取失败 */
          }
          return { src: '' }
        }),
      },
    )
  } catch {
    /* 图片提取失败不影响文本 */
  }
  if (unsupported.size > 0) {
    warnings.push(
      `检测到 ${unsupported.size} 类矢量/公式对象（${Array.from(unsupported).join('、')}），浏览器无法解析其中的公式。` +
        '若题目含较多公式，请用 Word「另存为 PDF」后再上传，并勾选「PDF 整页图像识别」。',
    )
  }
  return { text: raw.value, images, warnings }
}

const MAX_PAGE_IMAGES = 40

async function extractPdf(arrayBuffer: ArrayBuffer, renderPages = false): Promise<ExtractResult> {
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
  const pages: string[] = []
  const images: ExtractedImage[] = []
  const pageImages: ExtractedImage[] = []
  const warnings: string[] = []
  const OPS = (pdfjsLib as any).OPS
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    // 文本：pdfjs 返回 items，按 y 坐标分行
    const content = await page.getTextContent()
    const items = content.items as Array<{ str: string; transform: number[] }>
    const lines = new Map<number, string[]>()
    for (const it of items) {
      if (!it.str) continue
      const y = Math.round(it.transform[5])
      if (!lines.has(y)) lines.set(y, [])
      lines.get(y)!.push(it.str)
    }
    const sortedY = Array.from(lines.keys()).sort((a, b) => b - a)
    pages.push(sortedY.map((y) => lines.get(y)!.join('')).join('\n'))
    // 图片：遍历 operator list 找到图像绘制操作
    try {
      const opList = await page.getOperatorList()
      const fnArr = opList.fnArray as number[]
      const argsArr = opList.argsArray as any[][]
      const seen = new Set<string>()
      for (let j = 0; j < fnArr.length; j++) {
        const fn = fnArr[j]
        if (fn === OPS?.paintImageXObject || fn === OPS?.paintInlineImageXObject) {
          const objId = argsArr[j]?.[0]
          if (!objId || seen.has(objId)) continue
          seen.add(objId)
          try {
            const img = (page as any).objs?.get(objId)
            if (img && img.data && img.width && img.height) {
              const dataUrl = pdfImageObjToDataUrl(img)
              if (dataUrl) images.push({ dataUrl, contentType: 'image/png' })
            }
          } catch {
            /* 忽略单张图片失败 */
          }
        }
      }
    } catch {
      /* 图片提取失败不影响文本 */
    }
    // 整页渲染：把整页（含公式、图表、扫描内容）转成图片，供视觉模型识别
    if (renderPages && pageImages.length < MAX_PAGE_IMAGES) {
      try {
        const viewport = page.getViewport({ scale: 2 })
        const canvas = document.createElement('canvas')
        canvas.width = Math.floor(viewport.width)
        canvas.height = Math.floor(viewport.height)
        const ctx = canvas.getContext('2d')
        if (ctx) {
          await page.render({ canvas, canvasContext: ctx, viewport }).promise
          pageImages.push({
            dataUrl: canvas.toDataURL('image/jpeg', 0.85),
            contentType: 'image/jpeg',
          })
        }
      } catch {
        /* 单页渲染失败忽略 */
      }
    }
  }
  if (renderPages && pdf.numPages > MAX_PAGE_IMAGES) {
    warnings.push(
      `PDF 共 ${pdf.numPages} 页，整页图像识别仅处理前 ${MAX_PAGE_IMAGES} 页，其余页可能遗漏，建议拆分后分批上传。`,
    )
  }
  return { text: pages.join('\n'), images, pageImages, warnings }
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

// ---------- 脏题过滤 ----------
// 过滤标题、编号、页码范围、公式残片等无法构成题目的片段
export function isJunkStem(stem: string): boolean {
  const s = stem.trim()
  if (!s) return true
  if (s.length < 5) return true
  // 章节标题，如「第2章 计算机系统概述」
  if (/^第\s*[一二三四五六七八九十百\d]+\s*[章节讲篇部]/.test(s)) return true
  // 纯编号/页码范围，如「例2.5~例2.7」「2.5-2.7」「习题 3」
  if (
    /^[【\[（(]?\s*(?:例|第|习题|题)?\s*\d+(?:\.\d+)?\s*[~～\-—至]\s*(?:例|第|习题|题)?\s*\d+(?:\.\d+)?\s*[】\]）)]?$/.test(
      s,
    )
  )
    return true
  // 不含任何中文或英文字母（纯数字、符号或公式残片）
  if (!/[\u4e00-\u9fa5A-Za-z]/.test(s)) return true
  // 仅有「解」「答案」等标记
  if (/^(解|答案|参考答案|解析|分析)[:：。.]?$/.test(s)) return true
  return false
}

// ---------- 教材例题格式解析（【例 2.5】题干 … 解 …） ----------
const EXAMPLE_HEAD_RE = /^\s*[【\[]?\s*例\s*(\d+(?:[\.\-]\d+)+)\s*[】\]]?\s*/

function parseExamples(text: string): ParseResult | null {
  const lines = text.split('\n')
  const heads: number[] = []
  for (let i = 0; i < lines.length; i++) {
    if (EXAMPLE_HEAD_RE.test(lines[i])) heads.push(i)
  }
  if (heads.length < 2) return null

  const questions: Question[] = []
  const warnings: string[] = []
  const seen: string[] = []

  for (let k = 0; k < heads.length; k++) {
    const start = heads[k]
    const end = k + 1 < heads.length ? heads[k + 1] : lines.length
    const body = lines
      .slice(start, end)
      .join('\n')
      .replace(EXAMPLE_HEAD_RE, '')
      .trim()
    if (!body) continue

    // 「解」标记：优先整行开头，其次行内「解：」
    let stem = body
    let answer = ''
    const lineMark = body.match(/(?:^|\n)\s*解\s*[:：]?\s*([\s\S]*)$/)
    const inlineMark = body.match(/解\s*[:：]\s*([\s\S]*)$/)
    const mark = lineMark ?? inlineMark
    if (mark) {
      answer = mark[1].trim()
      stem = body.slice(0, mark.index ?? 0).trim()
    }

    if (isJunkStem(stem)) {
      warnings.push('跳过一条例题（题干内容过少或仅含编号）')
      continue
    }
    if (seen.some((s) => similarity(s, stem) > 0.85)) {
      warnings.push('移除一道高度相似的例题')
      continue
    }
    seen.push(stem)

    const type: QuestionType = /求|计算|转换|写出|画出|推导|证明/.test(stem) ? 'calc' : 'short'
    questions.push({
      id: genId(),
      type,
      stem,
      answer,
      difficulty: guessDifficulty(stem),
      score: DEFAULT_SCORES[type],
      subject: '',
    })
  }

  if (questions.length === 0) return null
  const byType: Record<string, number> = {}
  for (const q of questions) byType[q.type] = (byType[q.type] ?? 0) + 1
  warnings.unshift('已按「教材例题」格式解析：把「解…」之后的内容作为参考答案')
  return { questions, warnings, stats: { total: questions.length, byType } }
}

// ---------- 主解析 ----------
function parseStandard(text: string, hasAnswer: boolean): ParseResult {
  const clean = preprocess(text)
  const warnings: string[] = []

  // 先解析答案区（题目在前、答案集中在后的常见结构）
  const answerMap = hasAnswer ? parseAnswerArea(clean) : {}

  const sections = splitBySections(clean)
  const questions: Question[] = []
  const seenStems = new Set<string>()
  let junkCount = 0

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
      // 过滤标题、编号、公式残片等无效片段
      if (isJunkStem(stem)) {
        junkCount++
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
        subject: '', // 由调用方（上传页）入库时覆盖为具体科目
      })
      globalIndex++
    }
  }

  const byType: Record<string, number> = {}
  for (const q of questions) byType[q.type] = (byType[q.type] ?? 0) + 1

  if (junkCount > 0) {
    warnings.push(`已过滤 ${junkCount} 条无效片段（标题、编号或公式残片）`)
  }

  if (questions.length === 0) {
    warnings.push(
      '未识别到任何题目。常见原因：①文档是教材例题/讲义格式（【例x.y】+“解：”），本地解析难以切分；' +
        '②题目以图片或公式对象存在，文本层为空。建议配置 AI 后使用 PDF「整页图像识别」，或手动添加题目。',
    )
  }

  return {
    questions,
    warnings,
    stats: { total: questions.length, byType },
  }
}

// ---------- 对外入口 ----------
// 先按标准题库解析；若文档更像教材例题（【例x.y】+解），且标准解析效果不更好，则采用例题解析
export function parseQuestions(text: string, hasAnswer: boolean): ParseResult {
  const clean = preprocess(text)
  const standard = parseStandard(clean, hasAnswer)
  const example = parseExamples(clean)
  if (
    example &&
    example.questions.length >= 2 &&
    standard.questions.length <= example.questions.length
  ) {
    return {
      questions: example.questions,
      warnings: [...example.warnings, ...standard.warnings.filter((w) => w.includes('过滤'))],
      stats: example.stats,
    }
  }
  return standard
}
