// AI 智能解析器：把文档文本 + 图片识别结果发给大模型，
// 让模型返回结构化题目数组（题干/选项/答案分离），解决「答案写在题目下面混进题干」。
// 未配置 API 或调用失败时，降级为本地正则解析 parseQuestions。
import { parseQuestions, isJunkStem, type ParseResult } from './parser'
import { recognizeImages } from './imageRecognition'
import { friendlyApiError, networkError } from './ai'
import type { ApiConfig, Difficulty, Question, QuestionType } from '../types'
import { DEFAULT_SCORES, TYPE_OPTIONS, DIFFICULTY_OPTIONS } from '../types'
import { genId, normalizeText, similarity } from './format'

const TYPE_SET = new Set<string>(TYPE_OPTIONS)
const DIFF_SET = new Set<string>(DIFFICULTY_OPTIONS)

interface AiQuestion {
  type?: string
  stem?: string
  options?: string[]
  answer?: string
  difficulty?: string
}

export interface AiParseOptions {
  text: string
  images: { dataUrl: string; contentType?: string }[]
  config: ApiConfig
  subject: string
  hasAnswer: boolean
  extractWarnings?: string[] // 文档提取阶段的告警（如含公式对象）
}

const PARSE_SYSTEM = `你是一个严谨的题库解析助手。请把用户提供的复习资料文本解析为结构化的题目 JSON 数组。

解析规则：
1. 【题答分离】正确区分题干(stem)、选项(options)、答案(answer)。即使答案直接写在题目下方、没有"【答案】"或"答案："标记，也要把答案分离到 answer 字段，绝不能把答案正文混入 stem。
2. 【题型 type】只能取以下值之一：single(单选题)、multiple(多选题)、judge(判断题)、fill(填空题)、term(名词解释)、short(简答题)、essay(论述题)、calc(计算题)、other(其他)。
3. 【选项 options】单选/多选题的选项数组，去掉字母前缀（如 "A." "B、"），只保留选项内容；无选项的题型填空数组 []。
4. 【难度 difficulty】只能取 easy / medium / hard 之一，根据题目复杂度判断。
5. 【答案 answer】文档中给出的标准答案；若文档不含答案则填空字符串 ""。
6. 输出必须是严格的 JSON 数组，不要用 markdown 代码块包裹，不要有任何额外说明文字。数组每个元素形如：
{"type":"single","stem":"题干","options":["选项A内容","选项B内容"],"answer":"A","difficulty":"easy"}`

function buildParsePrompt(doc: string, subject: string, hasAnswer: boolean): string {
  return [
    `科目：${subject || '未指定'}`,
    `文档是否包含答案：${hasAnswer ? '是' : '否（answer 字段一律填空字符串）'}`,
    `请解析以下文档内容：`,
    '',
    doc,
  ].join('\n')
}

function extractJsonArray(text: string): any[] | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const raw = fenced ? fenced[1] : text
  const start = raw.indexOf('[')
  const end = raw.lastIndexOf(']')
  if (start >= 0 && end > start) {
    try {
      const arr = JSON.parse(raw.slice(start, end + 1))
      if (Array.isArray(arr)) return arr
    } catch {
      return null
    }
  }
  return null
}

async function callAiParse(
  doc: string,
  subject: string,
  hasAnswer: boolean,
  config: ApiConfig,
): Promise<AiQuestion[]> {
  const url = `${config.baseURL.replace(/\/+$/, '')}/chat/completions`
  const body = {
    model: config.model || 'gpt-4o-mini',
    messages: [
      { role: 'system', content: PARSE_SYSTEM },
      { role: 'user', content: buildParsePrompt(doc, subject, hasAnswer) },
    ],
    temperature: 0.2,
  }
  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify(body),
    })
  } catch {
    throw networkError()
  }
  if (!res.ok) {
    let msg = ''
    try {
      const err = await res.json()
      msg = err?.error?.message || JSON.stringify(err).slice(0, 200)
    } catch {
      /* ignore */
    }
    throw new Error(friendlyApiError(res.status, msg))
  }
  const data = await res.json()
  const content: string = data.choices?.[0]?.message?.content ?? ''
  const arr = extractJsonArray(content)
  if (!arr) throw new Error('模型未返回可解析的题目数组')
  return arr as AiQuestion[]
}

function normalizeType(t: unknown): QuestionType {
  const s = String(t ?? '').trim()
  return (TYPE_SET.has(s) ? s : 'other') as QuestionType
}
function normalizeDiff(d: unknown): Difficulty {
  const s = String(d ?? '').trim()
  return (DIFF_SET.has(s) ? s : 'easy') as Difficulty
}

function finalizeQuestions(items: AiQuestion[]): { questions: Question[]; warnings: string[] } {
  const questions: Question[] = []
  const warnings: string[] = []
  const seen = new Set<string>()
  for (const it of items) {
    const stem = String(it.stem ?? '').trim()
    if (!stem) {
      warnings.push('跳过一道题干为空的题')
      continue
    }
    if (isJunkStem(stem)) {
      warnings.push('跳过一条无效片段（标题、编号或公式残片）')
      continue
    }
    let options: string[] | undefined
    if (Array.isArray(it.options) && it.options.length >= 2) {
      options = it.options.map((o) => String(o ?? '').trim()).filter(Boolean)
      if (options.length < 2) options = undefined
    }
    const answer = String(it.answer ?? '').trim()
    const type = normalizeType(it.type)
    const key = normalizeText(stem).slice(0, 80)
    if (seen.has(key)) {
      warnings.push('移除一道重复题')
      continue
    }
    let dup = false
    for (const q of questions) {
      if (similarity(q.stem, stem) > 0.85) {
        dup = true
        break
      }
    }
    if (dup) {
      warnings.push('移除一道高度相似题')
      continue
    }
    seen.add(key)
    questions.push({
      id: genId(),
      type,
      stem,
      options,
      answer,
      difficulty: normalizeDiff(it.difficulty),
      score: DEFAULT_SCORES[type],
      subject: '', // 由调用方入库时覆盖
    })
  }
  return { questions, warnings }
}

function buildStats(questions: Question[]) {
  const byType: Record<string, number> = {}
  for (const q of questions) byType[q.type] = (byType[q.type] ?? 0) + 1
  return { total: questions.length, byType }
}

export async function parseQuestionsWithAi(opts: AiParseOptions): Promise<ParseResult> {
  const { text, images, config, subject, hasAnswer, extractWarnings } = opts
  const warnings: string[] = [...(extractWarnings ?? [])]
  let fullText = text

  // 1. 图片识别（AI 视觉优先，失败降级 OCR）
  if (images && images.length > 0) {
    const rec = await recognizeImages(images, config)
    if (rec.text) {
      fullText = [text, '--- 以下为图片识别内容 ---', rec.text].filter(Boolean).join('\n')
      if (rec.warning) {
        warnings.push(rec.warning)
      } else if (rec.source === 'ocr') {
        warnings.push(`检测到 ${images.length} 张图片，已用本地 OCR 识别（准确率有限，请核对题干）`)
      }
    } else if (rec.warning) {
      warnings.push(rec.warning)
    }
  }

  // 2. AI 智能解析
  if (config.apiKey && config.baseURL) {
    try {
      const items = await callAiParse(fullText, subject, hasAnswer, config)
      if (items && items.length > 0) {
        const { questions, warnings: fWarnings } = finalizeQuestions(items)
        if (questions.length > 0) {
          warnings.unshift('已使用 AI 智能解析，题干与答案已自动分离，请核对')
          return {
            questions,
            warnings: [...warnings, ...fWarnings],
            stats: buildStats(questions),
          }
        }
        warnings.push('AI 解析结果为空，已降级为本地解析')
      } else {
        warnings.push('AI 未返回题目，已降级为本地解析')
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      warnings.push(`AI 解析失败：${msg}。已自动降级为本地解析，题答分离可能不精确，请核对题目。`)
    }
  } else {
    warnings.push('未配置 API，已使用本地解析（题答分离可能不精确，建议在设置中填写 API Key）')
  }

  // 3. 降级：本地正则解析
  const fallback = parseQuestions(fullText, hasAnswer)
  return {
    questions: fallback.questions,
    warnings: [...warnings, ...fallback.warnings],
    stats: fallback.stats,
  }
}
