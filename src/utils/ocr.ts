// tesseract.js 本地 OCR 封装：作为多模态 AI 识别失败时的降级方案
// worker / core / 语言包均从 CDN 按需加载，不打进主包
import type { ExtractedImage } from './parser'

let workerPromise: Promise<any> | null = null

const TESS_VERSION = '7.0.0'
const CDN_BASE = `https://cdn.jsdelivr.net/npm/tesseract.js@${TESS_VERSION}/dist`
const CORE_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.0.0/tesseract-core-simd.wasm.js'
// 官方 tessdata 语言包仓库（含 chi_sim / eng）
const LANG_PATH = 'https://tessdata.projectnaptha.com/4.0.0'

function getWorker(onProgress?: (status: string, progress: number) => void): Promise<any> {
  if (!workerPromise) {
    workerPromise = import('tesseract.js')
      .then(async (mod) => {
        const worker = await mod.createWorker(['chi_sim', 'eng'], 1, {
          workerPath: `${CDN_BASE}/worker.min.js`,
          corePath: CORE_CDN,
          langPath: LANG_PATH,
          logger: (m: any) => {
            if (onProgress && typeof m.progress === 'number') {
              onProgress(m.status || 'ocr', m.progress)
            }
          },
        })
        return worker
      })
      .catch((e) => {
        workerPromise = null
        throw e
      })
  }
  return workerPromise
}

/**
 * 对一组图片做 OCR，返回拼接后的识别文本。
 * 加载或识别失败时抛出错误（由上层捕获降级提示）。
 */
export async function ocrImages(
  images: ExtractedImage[],
  onProgress?: (done: number, total: number) => void,
): Promise<string> {
  if (!images || images.length === 0) return ''
  const worker = await getWorker()
  const texts: string[] = []
  for (let i = 0; i < images.length; i++) {
    try {
      const { data } = await worker.recognize(images[i].dataUrl)
      const txt = (data?.text || '').trim()
      if (txt) texts.push(txt)
    } catch (e) {
      // 单张失败不中断整体
      texts.push('')
    }
    onProgress?.(i + 1, images.length)
  }
  return texts.join('\n').trim()
}
