import type { ComposeConfig, Difficulty, Question, QuestionType } from '../types'

// Fisher–Yates 洗牌
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export interface BuildResult {
  paper: Question[]
  warnings: string[]
}

export function buildPaper(questions: Question[], config: ComposeConfig): BuildResult {
  const warnings: string[] = []
  const pool: Question[] = []

  const totalRatio =
    config.difficultyRatio.easy + config.difficultyRatio.medium + config.difficultyRatio.hard
  const ratio = (d: Difficulty) =>
    totalRatio > 0 ? config.difficultyRatio[d] / totalRatio : 1 / 3

  const types = Object.keys(config.typeDistribution) as QuestionType[]
  for (const type of types) {
    const need = config.typeDistribution[type] ?? 0
    if (need <= 0) continue
    const typePool = questions.filter((q) => q.type === type)
    if (typePool.length === 0) {
      warnings.push(`题库中没有「${type}」题型，跳过`)
      continue
    }
    if (typePool.length < need) {
      warnings.push(`「${type}」仅有 ${typePool.length} 道，少于需求 ${need} 道，已全部抽取`)
    }

    const byDiff: Record<Difficulty, Question[]> = { easy: [], medium: [], hard: [] }
    for (const q of typePool) byDiff[q.difficulty].push(q)

    const picked = new Set<string>()
    const order: Difficulty[] = ['easy', 'medium', 'hard']
    // 先按比例分配各难度配额
    const quota: Record<Difficulty, number> = {
      easy: Math.round(need * ratio('easy')),
      medium: Math.round(need * ratio('medium')),
      hard: 0,
    }
    quota.hard = need - quota.easy - quota.medium
    if (quota.hard < 0) {
      quota.hard = 0
      // 从 easy/medium 扣减
      let over = -quota.hard
      for (const d of order) {
        if (over <= 0) break
        const take = Math.min(over, quota[d])
        quota[d] -= take
        over -= take
      }
    }

    for (const d of order) {
      const want = quota[d]
      const avail = byDiff[d].filter((q) => !picked.has(q.id))
      const chosen = shuffle(avail).slice(0, want)
      for (const q of chosen) picked.add(q.id)
    }
    // 不足部分从该题型剩余题目补
    if (picked.size < need) {
      const rest = shuffle(typePool.filter((q) => !picked.has(q.id)))
      for (const q of rest) {
        if (picked.size >= need) break
        picked.add(q.id)
      }
    }
    for (const q of typePool) if (picked.has(q.id)) pool.push(q)
  }

  // 套用自定义分值
  const scored = pool.map((q) => ({
    ...q,
    score: config.customScores[q.type] ?? q.score,
  }))

  return { paper: shuffle(scored), warnings }
}

export function totalScore(paper: Question[]): number {
  return paper.reduce((s, q) => s + (q.score || 0), 0)
}
