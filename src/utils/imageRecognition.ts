// 图片文字识别编排：优先多模态 AI，失败降级 tesseract.js 本地 OCR
import type { ApiConfig } from '../types'
import type { ExtractedImage } from './parser'
import { recognizeImagesWithVision } from './ai'
import { ocrImages } from './ocr'

export interface RecognitionResult {
  text: string
  source: 'vision' | 'ocr' | 'none'
  warning?: string
}

/**
 * 识别一组图片中的文字。
 * - 配置了 API 时先尝试多模态 AI 视觉识别；
 * - 失败（网络/模型不支持/超时）自动降级到本地 OCR；
 * - 两者都失败返回空文本与警告。
 */
export async function recognizeImages(
  images: ExtractedImage[],
  config: ApiConfig,
  onProgress?: (done: number, total: number) => void,
): Promise<RecognitionResult> {
  if (!images || images.length === 0) {
    return { text: '', source: 'none' }
  }

  let visionErr = ''
  if (config.apiKey && config.baseURL) {
    try {
      const text = await recognizeImagesWithVision(images, config)
      if (text.trim()) return { text, source: 'vision' }
      visionErr = 'AI 未返回识别内容'
    } catch (e) {
      // 视觉失败（含余额不足、Key 无效、模型不支持图片等），记录原因后降级 OCR
      visionErr = e instanceof Error ? e.message : String(e)
    }
  }

  try {
    const text = await ocrImages(images, onProgress)
    if (text.trim()) {
      return {
        text,
        source: 'ocr',
        warning: visionErr
          ? `AI 视觉识别失败（${visionErr}），已改用本地 OCR 识别，准确率有限，请核对题干。`
          : undefined,
      }
    }
  } catch {
    // OCR 也失败
  }

  return {
    text: '',
    source: 'none',
    warning:
      `检测到 ${images.length} 张图片但识别失败` +
      (visionErr ? `（AI 视觉：${visionErr}）` : '') +
      '，本地 OCR 也不可用，图片中的题目可能丢失，请检查 API 配置、模型是否支持视觉或网络。',
  }
}
