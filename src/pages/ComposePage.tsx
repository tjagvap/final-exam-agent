import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { PlayCircle, AlertTriangle } from 'lucide-react'
import { useStore } from '../store/useStore'
import { buildPaper, totalScore } from '../utils/paper'
import type { ComposeConfig, QuestionType } from '../types'
import {
  DEFAULT_SCORES,
  DIFFICULTY_LABELS,
  DIFFICULTY_OPTIONS,
  TYPE_LABELS,
  TYPE_OPTIONS,
} from '../types'

export default function ComposePage() {
  const navigate = useNavigate()
  const allQuestions = useStore((s) => s.questions)
  const currentSubject = useStore((s) => s.currentSubject)
  const startExam = useStore((s) => s.startExam)

  const questions = useMemo(
    () => allQuestions.filter((q) => q.subject === currentSubject),
    [allQuestions, currentSubject],
  )

  const byType = useMemo(() => {
    const m = {} as Record<QuestionType, number>
    for (const q of questions) m[q.type] = (m[q.type] ?? 0) + 1
    return m
  }, [questions])

  const presentTypes = TYPE_OPTIONS.filter((t) => (byType[t] ?? 0) > 0)

  const [total, setTotal] = useState(Math.min(questions.length || 10, 20))
  const [duration, setDuration] = useState(60)
  const [ratio, setRatio] = useState({ easy: 50, medium: 30, hard: 20 })
  const [dist, setDist] = useState<Partial<Record<QuestionType, number>>>(() => {
    const d: Partial<Record<QuestionType, number>> = {}
    if (presentTypes.length === 0) return d
    const each = Math.floor(Math.min(questions.length || 10, 20) / presentTypes.length)
    for (const t of presentTypes) d[t] = each
    return d
  })
  const [scores, setScores] = useState<Partial<Record<QuestionType, number>>>(() => {
    const s: Partial<Record<QuestionType, number>> = {}
    for (const t of presentTypes) s[t] = DEFAULT_SCORES[t]
    return s
  })

  const config: ComposeConfig = {
    total,
    typeDistribution: dist,
    difficultyRatio: ratio,
    duration,
    customScores: scores,
  }

  const { paper, warnings } = useMemo(
    () => buildPaper(questions, config),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [questions, total, duration, ratio, dist, scores],
  )

  const distTotal = Object.values(dist).reduce((s, n) => s + (n ?? 0), 0)

  const start = () => {
    if (paper.length === 0) return
    startExam(paper, duration)
    navigate('/exam')
  }

  if (questions.length === 0) {
    return (
      <div>
        <h2 className="page-title">第 3 步：自定义组卷</h2>
        <div className="empty">
          科目「{currentSubject}」暂无题目，请先上传题目或切换到其他科目
          <div style={{ marginTop: 12, display: 'flex', gap: 8, justifyContent: 'center' }}>
            <Link to="/upload" className="btn btn-primary btn-sm">
              上传题库
            </Link>
            <Link to="/bank" className="btn btn-outline btn-sm">
              切换科目
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div>
      <h2 className="page-title">第 3 步：自定义组卷</h2>
      <p className="page-sub">
        当前科目「{currentSubject}」共 {questions.length} 道，设置参数后随机抽题生成试卷
      </p>

      <div className="card">
        <div className="grid-2">
          <div className="field">
            <label>题目总数量</label>
            <input
              className="input"
              type="number"
              min={1}
              max={questions.length}
              value={total}
              onChange={(e) => setTotal(Math.max(1, Math.min(questions.length, Number(e.target.value) || 0)))}
            />
          </div>
          <div className="field">
            <label>考试时长（分钟）</label>
            <input
              className="input"
              type="number"
              min={1}
              value={duration}
              onChange={(e) => setDuration(Math.max(1, Number(e.target.value) || 0))}
            />
          </div>
        </div>

        <div className="field">
          <label>难度占比（%）—— 简单：单一知识点记忆；中等：跨章应用；困难：综合论述</label>
          <div className="row">
            {DIFFICULTY_OPTIONS.map((d) => (
              <div key={d} style={{ flex: 1 }}>
                <span className="muted" style={{ marginRight: 6 }}>
                  {DIFFICULTY_LABELS[d]}
                </span>
                <input
                  className="input"
                  type="number"
                  min={0}
                  value={ratio[d]}
                  onChange={(e) =>
                    setRatio({ ...ratio, [d]: Math.max(0, Number(e.target.value) || 0) })
                  }
                />
              </div>
            ))}
            <span className="muted">合计 {ratio.easy + ratio.medium + ratio.hard}%</span>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <strong>题型分布与分值</strong>
        <p className="muted" style={{ marginBottom: 12 }}>
          指定各题型抽取题量与每题分值
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {presentTypes.map((t) => (
            <div key={t} className="row">
              <span style={{ minWidth: 90 }}>{TYPE_LABELS[t]}</span>
              <span className="muted" style={{ minWidth: 80 }}>
                题库 {byType[t]} 道
              </span>
              <span className="muted">抽取</span>
              <input
                className="input"
                style={{ width: 80 }}
                type="number"
                min={0}
                max={byType[t]}
                value={dist[t] ?? 0}
                onChange={(e) =>
                  setDist({ ...dist, [t]: Math.max(0, Math.min(byType[t], Number(e.target.value) || 0)) })
                }
              />
              <span className="muted">每题</span>
              <input
                className="input"
                style={{ width: 70 }}
                type="number"
                min={1}
                value={scores[t] ?? DEFAULT_SCORES[t]}
                onChange={(e) => setScores({ ...scores, [t]: Math.max(1, Number(e.target.value) || 1) })}
              />
              <span className="muted">分</span>
            </div>
          ))}
        </div>
        <p className="muted" style={{ marginTop: 10 }}>
          已分配题量：{distTotal} / {total}
          {distTotal !== total && (
            <span className="wrong" style={{ marginLeft: 8 }}>
              （与总题量不一致，将按实际分配抽题）
            </span>
          )}
        </p>
      </div>

      {warnings.length > 0 && (
        <div
          className="card"
          style={{ marginTop: 16, background: 'var(--warning-light)', borderColor: '#fde68a' }}
        >
          <AlertTriangle size={14} style={{ verticalAlign: -2, color: 'var(--warning)' }} />{' '}
          {warnings.map((w, i) => (
            <div key={i}>{w}</div>
          ))}
        </div>
      )}

      <div className="card" style={{ marginTop: 16 }}>
        <div className="row-between">
          <div>
            <strong>试卷预览</strong>
            <p className="muted" style={{ marginTop: 4 }}>
              共 {paper.length} 题 · 总分 {totalScore(paper)} 分 · 时长 {duration} 分钟
            </p>
          </div>
          <button
            className="btn btn-primary"
            disabled={paper.length === 0}
            onClick={start}
          >
            <PlayCircle size={16} /> 生成试卷并开始考试
          </button>
        </div>
      </div>
    </div>
  )
}
