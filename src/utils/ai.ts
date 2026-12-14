// AI 权威验证模块：调用大模型 API 生成推导参考答案
// 严格遵守规则：模型无法真正联网检索官方渠道，因此 isOfficialMatch 恒为 false，
// 必须明确标注「未检索到完全匹配原题，答案为对应知识点推导参考，非官方标准答案」
import type { AiResult, ApiConfig, Question } from '../types'
import { TYPE_LABELS } from '../types'
import type { ExtractedImage } from './parser'

const SYSTEM_PROMPT = `你是一个严谨的期末复习答题助手。请根据题目所涉及的学科知识点，推导出最可能的参考答案与解析要点。

硬性规则（必须遵守）：
1. 你无法联网，无法访问高等教育出版社、高校官网等官方渠道，因此你给出的答案不是官方标准答案。
2. 输出必须是严格的 JSON，不要包含任何额外文字、不要用 markdown 代码块包裹，字段如下：
{
  "answer": "客观题填选项字母如 A 或 AB；主观题给出参考答案要点",
  "isOfficialMatch": false,
  "source": "未检索到完全匹配原题，答案为对应知识点推导参考，非官方标准答案",
  "reasoning": "核心答题逻辑与得分要点，分点列出"
}
3. isOfficialMatch 必须为 false。source 字段必须使用上面给出的固定文案，不得更改。
4. 客观题要给出明确选项；主观题要给出得分要点而非一句话结论。
5. 若题目信息不足无法作答，answer 填空字符串，reasoning 说明原因。`

function buildPrompt(q: Question, subject: string): string {
  const lines: string[] = []
  lines.push(`科目：${subject || '未指定'}`)
  lines.push(`题型：${TYPE_LABELS[q.type]}`)
  lines.push(`题干：${q.stem}`)
  if (q.options && q.options.length) {
    q.options.forEach((opt, i) => {
      lines.push(`${String.fromCharCode(65 + i)}. ${opt}`)
    })
  }
  if (q.answer) {
    lines.push(`（用户提供的参考答案：${q.answer}，请核对并给出你的推导答案与解析）`)
  }
  return lines.join('\n')
}

function extractJson(text: string): any {
  // 去除可能的 ```json ... ``` 包裹
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const raw = fenced ? fenced[1] : text
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(raw.slice(start, end + 1))
    } catch {
      return null
    }
  }
  return null
}

function parseAiContent(content: string): AiResult {
  const obj = extractJson(content)
  const base: AiResult = {
    answer: '',
    isOfficialMatch: false,
    source: '未检索到完全匹配原题，答案为对应知识点推导参考，非官方标准答案',
    reasoning: '',
    fetchedAt: new Date().toISOString(),
  }
  if (obj) {
    base.answer = String(obj.answer ?? '').trim()
    base.reasoning = String(obj.reasoning ?? '').trim()
    // 强制 isOfficialMatch=false，模型无法真正联网验证
    base.isOfficialMatch = false
    base.source = '未检索到完全匹配原题，答案为对应知识点推导参考，非官方标准答案'
  } else {
    // 模型未按 JSON 返回，保留原文作为 answer
    base.answer = content.trim()
    base.reasoning = '（模型未按指定 JSON 格式返回，以上为原始输出）'
  }
  return base
}

export async function verifyAnswer(
  q: Question,
  config: ApiConfig,
  subject: string,
): Promise<AiResult> {
  if (!config.apiKey) throw new Error('未配置 API Key，请先在「设置」中填写')
  if (!config.baseURL) throw new Error('未配置 API Base URL')

  const url = `${config.baseURL.replace(/\/+$/, '')}/chat/completions`
  const body = {
    model: config.model || 'gpt-4o-mini',
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: buildPrompt(q, subject) },
    ],
    temperature: 0.3,
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    let msg = `HTTP ${res.status}`
    try {
      const err = await res.json()
      msg = err?.error?.message || JSON.stringify(err).slice(0, 200)
    } catch {
      /* ignore */
    }
    throw new Error(msg)
  }
  const data = await res.json()
  const content: string = data.choices?.[0]?.message?.content ?? ''
  return parseAiContent(content)
}

// 串行验证所有题目，避免触发并发限流；返回 questionId -> AiResult 映射
export async function verifyAll(
  questions: Question[],
  config: ApiConfig,
  subject: string,
  onProgress?: (done: number, total: number) => void,
): Promise<Record<string, AiResult>> {
  const result: Record<string, AiResult> = {}
  for (let i = 0; i < questions.length; i++) {
    try {
      result[questions[i].id] = await verifyAnswer(questions[i], config, subject)
    } catch (e) {
      result[questions[i].id] = {
        answer: '',
        isOfficialMatch: false,
        source: '',
        reasoning: '',
        fetchedAt: new Date().toISOString(),
        error: e instanceof Error ? e.message : String(e),
      }
    }
    onProgress?.(i + 1, questions.length)
  }
  return result
}

// 批量生成答案：默认跳过已有 aiResult 的题目（入库预生成场景）
export async function generateAnswersBatch(
  questions: Question[],
  config: ApiConfig,
  subject: string,
  onProgress?: (done: number, total: number) => void,
  skipExisting = true,
): Promise<Record<string, AiResult>> {
  const targets = skipExisting ? questions.filter((q) => !q.aiResult) : questions
  return verifyAll(targets, config, subject, onProgress)
}

// ---------- 多模态图片识别 ----------
// 把图片发给支持视觉的大模型，识别其中的题目文字（仅转写，不解答）
export async function recognizeImagesWithVision(
  images: ExtractedImage[],
  config: ApiConfig,
): Promise<string> {
  if (!config.apiKey) throw new Error('未配置 API Key，请先在「设置」中填写')
  if (!config.baseURL) throw new Error('未配置 API Base URL')
  if (!images.length) return ''

  const url = `${config.baseURL.replace(/\/+$/, '')}/chat/completions`
  const content: any[] = [
    {
      type: 'text',
      text:
        '请识别这些图片中的题目文字（可能是题干、选项或答案）。要求：按图片顺序逐张输出识别到的文字，尽量保持原文排版与题号，不要解答题目，不要添加任何额外说明或markdown格式。',
    },
  ]
  for (const img of images) {
    content.push({ type: 'image_url', image_url: { url: img.dataUrl } })
  }
  const body = {
    model: config.model || 'gpt-4o-mini',
    messages: [{ role: 'user', content }],
    temperature: 0.1,
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    let msg = `HTTP ${res.status}`
    try {
      const err = await res.json()
      msg = err?.error?.message || JSON.stringify(err).slice(0, 200)
    } catch {
      /* ignore */
    }
    throw new Error(msg)
  }
  const data = await res.json()
  const contentText: string = data.choices?.[0]?.message?.content ?? ''
  return contentText.trim()
}
