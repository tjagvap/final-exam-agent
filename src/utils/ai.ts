// AI 权威验证模块：调用大模型 API 生成推导参考答案
// 严格遵守规则：模型无法真正联网检索官方渠道，因此 isOfficialMatch 恒为 false，
// 必须明确标注「未检索到完全匹配原题，答案为对应知识点推导参考，非官方标准答案」
import type { AiResult, ApiConfig, Question } from '../types'
import { TYPE_LABELS, AI_SOURCE_NOTICE } from '../types'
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
    source: AI_SOURCE_NOTICE,
    reasoning: '',
    fetchedAt: new Date().toISOString(),
  }
  if (obj) {
    base.answer = String(obj.answer ?? '').trim()
    base.reasoning = String(obj.reasoning ?? '').trim()
    // 强制 isOfficialMatch=false，模型无法真正联网验证
    base.isOfficialMatch = false
    base.source = AI_SOURCE_NOTICE
  } else {
    // 模型未按 JSON 返回，保留原文作为 answer
    base.answer = content.trim()
    base.reasoning = '（模型未按指定 JSON 格式返回，以上为原始输出）'
  }
  return base
}

// 把 API 返回的原始错误转换为用户能看懂的中文提示
export function friendlyApiError(status: number, rawMsg: string): string {
  const raw = (rawMsg || '').trim()
  const low = raw.toLowerCase()
  if (status === 402 || low.includes('insufficient balance') || low.includes('余额')) {
    return '账户余额不足（API 额度已用完），请前往 API 平台充值，或在「设置」中更换其他厂商的 Key'
  }
  if (
    status === 401 ||
    low.includes('invalid api key') ||
    low.includes('authentication') ||
    low.includes('unauthorized')
  ) {
    return 'API Key 无效或已失效，请检查「设置」中的 Key 是否填写正确'
  }
  if (status === 403) {
    return '无权访问该模型，请检查账号权限，或「设置」中的模型名称是否有权限使用'
  }
  if (status === 429 || low.includes('rate limit') || low.includes('too many requests')) {
    return '请求过于频繁或已超出接口限额，请稍后再试'
  }
  if (status === 404 || low.includes('model not exist') || low.includes('model_not_found')) {
    return '接口地址或模型不存在，请检查「设置」中的 Base URL 与 Model 名称'
  }
  if (status === 400) {
    if (low.includes('context') && low.includes('length')) {
      return '文档内容过长，超出模型的上下文长度限制，请拆分文档后分批上传'
    }
    return `请求参数有误：${raw.slice(0, 120)}`
  }
  if (status >= 500) {
    return `API 服务端错误（HTTP ${status}），请稍后重试`
  }
  return raw ? `${raw.slice(0, 160)}（HTTP ${status}）` : `API 调用失败（HTTP ${status}）`
}

// 统一处理 fetch 网络异常（断网、代理不通、跨域被拦截等）
export function networkError(): Error {
  return new Error('网络连接失败，无法访问 API 接口，请检查网络或代理设置后重试')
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
        source: AI_SOURCE_NOTICE,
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
        '请把图片中的内容完整转写为文字（可能是教材页、题目页或题目截图，含题干、选项、答案、公式与图表说明）。要求：' +
        '1) 按图片顺序逐张输出；2) 数学公式用可读的纯文本近似表示（如 x=(-1)^S×(1.M)×2^E）；' +
        '3) 保留题号、题型标题、选项标号以及「解/答案」等标记；4) 不要解答题目，不要添加额外说明或 markdown 格式。',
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
  const contentText: string = data.choices?.[0]?.message?.content ?? ''
  return contentText.trim()
}
