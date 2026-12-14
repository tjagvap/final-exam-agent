// 通用格式化工具

export function genId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

// 标准化字符串用于去重比较
export function normalizeText(s: string): string {
  return s
    .replace(/\s+/g, '')
    .replace(/[，。、；：！？,.\!?;:"'""''（）()【】\[\]《》<>]/g, '')
    .toLowerCase()
    .trim()
}

// 相似度：简单包含关系判定，返回 0~1
export function similarity(a: string, b: string): number {
  const x = normalizeText(a)
  const y = normalizeText(b)
  if (!x || !y) return 0
  if (x === y) return 1
  if (x.includes(y) || y.includes(x)) {
    return Math.min(x.length, y.length) / Math.max(x.length, y.length)
  }
  // 最长公共子串占比
  let common = 0
  const shorter = x.length <= y.length ? x : y
  const longer = x.length <= y.length ? y : x
  for (let len = shorter.length; len > 0; len--) {
    for (let i = 0; i + len <= shorter.length; i++) {
      if (longer.includes(shorter.slice(i, i + len))) {
        common = len
        return common / longer.length
      }
    }
  }
  return 0
}

export function formatTime(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  const pad = (n: number) => n.toString().padStart(2, '0')
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

export function formatDate(ts: number): string {
  const d = new Date(ts)
  const pad = (n: number) => n.toString().padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
