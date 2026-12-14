import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Flag, ChevronLeft, ChevronRight, Send, Clock } from 'lucide-react'
import { useStore } from '../store/useStore'
import type { Question } from '../types'
import { TYPE_LABELS } from '../types'
import { formatTime } from '../utils/format'
import { totalScore } from '../utils/paper'

export default function ExamPage() {
  const navigate = useNavigate()
  const exam = useStore((s) => s.exam)
  const setAnswer = useStore((s) => s.setAnswer)
  const toggleMark = useStore((s) => s.toggleMark)
  const setCurrentIndex = useStore((s) => s.setCurrentIndex)
  const submitExam = useStore((s) => s.submitExam)

  const [now, setNow] = useState(Date.now())
  const [showSubmit, setShowSubmit] = useState(false)

  useEffect(() => {
    if (!exam || exam.submitted) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [exam])

  // 离开页面前提示
  useEffect(() => {
    if (!exam || exam.submitted) return
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [exam])

  const remaining = useMemo(() => {
    if (!exam) return 0
    const end = exam.startTime + exam.duration * 60 * 1000
    return Math.max(0, Math.round((end - now) / 1000))
  }, [exam, now])

  // 时间到自动交卷
  useEffect(() => {
    if (exam && !exam.submitted && remaining === 0) {
      doSubmit(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining])

  if (!exam) {
    return (
      <div className="empty">
        当前没有进行中的考试，请先组卷
        <div style={{ marginTop: 12 }}>
          <button className="btn btn-primary btn-sm" onClick={() => navigate('/compose')}>
            去组卷
          </button>
        </div>
      </div>
    )
  }

  const paper = exam.paper
  const idx = exam.currentIndex
  const q: Question = paper[idx]
  const answered = Object.values(exam.answers).filter((a) => a && a.trim()).length
  const fullScore = totalScore(paper)

  function doSubmit(forced = false) {
    if (!exam) return
    if (!forced) {
      const unanswered = paper.length - answered
      if (unanswered > 0 && !confirm(`还有 ${unanswered} 题未作答，确定交卷吗？`)) return
    }
    submitExam()
    navigate('/result')
  }

  function renderAnswerArea() {
    if (!exam) return null
    const val = exam.answers[q.id] ?? ''
    if (q.type === 'single') {
      return (
        <div>
          {(q.options ?? []).map((opt, i) => {
            const letter = String.fromCharCode(65 + i)
            return (
              <div
                key={i}
                className={'option-item' + (val === letter ? ' selected' : '')}
                onClick={() => setAnswer(q.id, letter)}
              >
                <span className="option-letter">{letter}.</span>
                <span>{opt}</span>
              </div>
            )
          })}
        </div>
      )
    }
    if (q.type === 'multiple') {
      const chosen = val ? val.split(',').filter(Boolean) : []
      const toggle = (letter: string) => {
        const next = chosen.includes(letter)
          ? chosen.filter((c) => c !== letter)
          : [...chosen, letter].sort()
        setAnswer(q.id, next.join(','))
      }
      return (
        <div>
          {(q.options ?? []).map((opt, i) => {
            const letter = String.fromCharCode(65 + i)
            return (
              <div
                key={i}
                className={'option-item' + (chosen.includes(letter) ? ' selected' : '')}
                onClick={() => toggle(letter)}
              >
                <span className="option-letter">{letter}.</span>
                <span>{opt}</span>
              </div>
            )
          })}
          <p className="muted" style={{ marginTop: 6 }}>
            已选：{val || '（未作答）'}
          </p>
        </div>
      )
    }
    if (q.type === 'judge') {
      return (
        <div className="row">
          {['正确', '错误'].map((v) => (
            <button
              key={v}
              className={'btn ' + (val === v ? 'btn-primary' : 'btn-outline')}
              onClick={() => setAnswer(q.id, v)}
            >
              {v}
            </button>
          ))}
        </div>
      )
    }
    return (
      <textarea
        className="textarea"
        style={{ minHeight: 140 }}
        placeholder="请输入你的答案…"
        value={val}
        onChange={(e) => setAnswer(q.id, e.target.value)}
      />
    )
  }

  return (
    <div>
      <div className="exam-header">
        <div>
          <strong style={{ fontSize: 16 }}>模拟考试</strong>
          <span className="muted" style={{ marginLeft: 10 }}>
            共 {paper.length} 题 · 满分 {fullScore} 分
          </span>
        </div>
        <div className="row">
          <span className="muted">
            <Clock size={14} style={{ verticalAlign: -2 }} /> 进度 {answered}/{paper.length}
          </span>
          <span className={'timer' + (remaining < 300 ? ' warn' : '')}>{formatTime(remaining)}</span>
          <button className="btn btn-primary btn-sm" onClick={() => setShowSubmit(true)}>
            <Send size={14} /> 交卷
          </button>
        </div>
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div>
          <div className="q-block">
            <div className="q-head">
              <strong>
                第 {idx + 1} 题 / 共 {paper.length} 题
              </strong>
              <span className="badge badge-type">{TYPE_LABELS[q.type]}</span>
              <span className="muted">{q.score} 分</span>
              <span style={{ flex: 1 }} />
              <button
                className={'btn btn-sm ' + (exam.marked[q.id] ? 'btn-primary' : 'btn-outline')}
                onClick={() => toggleMark(q.id)}
              >
                <Flag size={13} /> {exam.marked[q.id] ? '已标记' : '标记疑问'}
              </button>
            </div>
            <p className="q-stem">{q.stem}</p>
            {renderAnswerArea()}
            <div className="row-between" style={{ marginTop: 20 }}>
              <button
                className="btn btn-outline btn-sm"
                disabled={idx === 0}
                onClick={() => setCurrentIndex(idx - 1)}
              >
                <ChevronLeft size={14} /> 上一题
              </button>
              {idx < paper.length - 1 ? (
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => setCurrentIndex(idx + 1)}
                >
                  下一题 <ChevronRight size={14} />
                </button>
              ) : (
                <button className="btn btn-success btn-sm" onClick={() => setShowSubmit(true)}>
                  完成并交卷
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="card" style={{ position: 'sticky', top: 80 }}>
          <strong>答题卡</strong>
          <p className="muted" style={{ marginBottom: 10 }}>
            点击题号跳转 · 绿色=已答 · 橙点=标记
          </p>
          <div className="q-nav-grid">
            {paper.map((qq, i) => {
              const isCur = i === idx
              const isAns = !!(exam.answers[qq.id] && exam.answers[qq.id].trim())
              const isMark = exam.marked[qq.id]
              return (
                <div
                  key={qq.id}
                  className={
                    'q-nav-cell' +
                    (isCur ? ' current' : '') +
                    (isAns ? ' answered' : '') +
                    (isMark ? ' marked' : '')
                  }
                  onClick={() => setCurrentIndex(i)}
                >
                  {i + 1}
                </div>
              )
            })}
          </div>
          <div className="progress-bar" style={{ marginTop: 16 }}>
            <div style={{ width: `${(answered / paper.length) * 100}%` }} />
          </div>
          <p className="muted" style={{ marginTop: 6, textAlign: 'center' }}>
            已答 {answered} / {paper.length}
          </p>
        </div>
      </div>

      {showSubmit && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.4)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 200,
          }}
          onClick={() => setShowSubmit(false)}
        >
          <div
            className="card"
            style={{ maxWidth: 380, width: '90%' }}
            onClick={(e) => e.stopPropagation()}
          >
            <strong>确认交卷？</strong>
            <p className="muted" style={{ margin: '10px 0' }}>
              已答 {answered} 题，未答 {paper.length - answered} 题。交卷后不可修改答案，将立即进入答案校验与成绩解析。
            </p>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn btn-outline btn-sm" onClick={() => setShowSubmit(false)}>
                再检查一下
              </button>
              <button className="btn btn-primary btn-sm" onClick={() => doSubmit(false)}>
                确认交卷
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
