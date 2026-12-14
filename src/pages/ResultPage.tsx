import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Sparkles, Loader2, RotateCcw, AlertTriangle } from 'lucide-react'
import { useStore } from '../store/useStore'
import { verifyAll, verifyAnswer } from '../utils/ai'
import { TYPE_LABELS } from '../types'
import type { Question } from '../types'

const OBJECTIVE = ['single', 'multiple', 'judge', 'fill']

function norm(s: string): string {
  return (s ?? '')
    .replace(/\s+/g, '')
    .toUpperCase()
    .replace(/[，,、；;。.．（）()【】\[\]]/g, '')
}

function judge(q: Question, aiAnswer?: string) {
  const max = q.score || 0
  const user = norm(q.userAnswer ?? '')
  const ref = norm(q.answer)
  const ai = norm(aiAnswer ?? '')
  if (!OBJECTIVE.includes(q.type)) {
    return { score: null as number | null, max, correct: null, basis: '主观题不自动判分，请参考解析要点自评' }
  }
  const multiEqual = (a: string, b: string) =>
    a.split('').sort().join('') === b.split('').sort().join('')
  if (ref) {
    const correct = q.type === 'multiple' ? multiEqual(user, ref) : user === ref
    return { score: correct ? max : 0, max, correct, basis: '按【用户提供标准答案】判分' }
  }
  if (ai) {
    const correct = q.type === 'multiple' ? multiEqual(user, ai) : user === ai
    return {
      score: correct ? max : 0,
      max,
      correct,
      basis: '无用户提供答案，按【AI推导答案】参考判分（非官方标准）',
    }
  }
  return { score: null, max, correct: null, basis: '无任何参考答案，无法判分' }
}

export default function ResultPage() {
  const navigate = useNavigate()
  const exam = useStore((s) => s.exam)
  const currentSubject = useStore((s) => s.currentSubject)
  const apiConfig = useStore((s) => s.apiConfig)
  const aiResults = useStore((s) => s.aiResults)
  const setAiResults = useStore((s) => s.setAiResults)
  const setQuestionAiResult = useStore((s) => s.setQuestionAiResult)
  const clearExam = useStore((s) => s.clearExam)

  const [verifying, setVerifying] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [verifyingId, setVerifyingId] = useState<string | null>(null)

  const paper = exam?.paper ?? []
  const fullScore = paper.reduce((s, q) => s + (q.score || 0), 0)

  const judged = useMemo(
    () => paper.map((q) => judge(q, aiResults[q.id]?.answer)),
    [paper, aiResults],
  )

  const gotScore = judged.reduce((s, j) => s + (j.score ?? 0), 0)
  const correctCount = judged.filter((j) => j.correct === true).length
  const objTotal = judged.filter((j) => OBJECTIVE.includes(paper[judged.indexOf(j)]?.type)).length
  const usedTime = exam ? Math.round((Date.now() - exam.startTime) / 60000) : 0

  if (!exam || !exam.submitted) {
    return (
      <div className="empty">
        暂无考试结果，请先完成一场考试
        <div style={{ marginTop: 12 }}>
          <Link to="/compose" className="btn btn-primary btn-sm">
            去组卷
          </Link>
        </div>
      </div>
    )
  }

  const runVerify = async () => {
    if (!apiConfig.apiKey) {
      if (confirm('尚未配置 API Key，是否前往设置页填写？')) navigate('/settings')
      return
    }
    setVerifying(true)
    setProgress({ done: 0, total: paper.length })
    const map = await verifyAll(paper, apiConfig, currentSubject, (done, total) =>
      setProgress({ done, total }),
    )
    setAiResults(map)
    setVerifying(false)
  }

  const reverifyOne = async (q: Question) => {
    if (!apiConfig.apiKey) {
      if (confirm('尚未配置 API Key，是否前往设置页填写？')) navigate('/settings')
      return
    }
    setVerifyingId(q.id)
    try {
      const r = await verifyAnswer(q, apiConfig, currentSubject)
      setQuestionAiResult(q.id, r) // 写回题库（持久化）
      setAiResults({ ...aiResults, [q.id]: r }) // 刷新当前成绩页显示
    } catch (e) {
      alert('核验失败：' + (e instanceof Error ? e.message : String(e)))
    } finally {
      setVerifyingId(null)
    }
  }

  return (
    <div>
      <h2 className="page-title">第 5 步：成绩与解析</h2>
      <p className="page-sub">双版答案对照 · 客观题自动判分 · 主观题给参考要点</p>

      <div className="card">
        <div className="row-between">
          <div className="row">
            <div
              className="score-circle"
              style={{
                background:
                  gotScore / fullScore >= 0.6
                    ? 'linear-gradient(135deg,#16a34a,#22c55e)'
                    : 'linear-gradient(135deg,#dc2626,#ef4444)',
              }}
            >
              <span style={{ fontSize: 30 }}>{gotScore}</span>
              <span style={{ fontSize: 13, opacity: 0.9 }}>/ {fullScore}</span>
            </div>
            <div>
              <div style={{ fontSize: 16, fontWeight: 700 }}>
                {currentSubject} · 模拟考试成绩单
              </div>
              <p className="muted" style={{ marginTop: 4 }}>
                客观题正确 {correctCount}/{objTotal} · 用时约 {usedTime} 分钟
              </p>
              <p className="muted">
                （主观题未自动计分，满分 {fullScore} 中包含主观题分值，请参考要点自评）
              </p>
            </div>
          </div>
          <div className="row">
            <button
              className="btn btn-primary"
              disabled={verifying}
              onClick={runVerify}
            >
              {verifying ? (
                <>
                  <Loader2 size={16} className="spin" /> AI 验证中 {progress.done}/{progress.total}
                </>
              ) : (
                <>
                  <Sparkles size={16} /> 开始 AI 验证答案
                </>
              )}
            </button>
            <button
              className="btn btn-outline btn-sm"
              onClick={() => {
                if (confirm('清除本次考试记录？')) {
                  clearExam()
                  navigate('/compose')
                }
              }}
            >
              <RotateCcw size={14} /> 再来一套
            </button>
          </div>
        </div>
        {verifying && (
          <div className="progress-bar" style={{ marginTop: 16 }}>
            <div style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} />
          </div>
        )}
      </div>

      <p className="muted" style={{ margin: '16px 0' }}>
        💡 所有 AI 答案均为模型推导参考，非官方标准答案。系统严格区分「用户作答 / 用户提供答案 / AI 推导答案」三列，不混淆。
      </p>

      {paper.map((q, i) => {
        const j = judged[i]
        const ai = aiResults[q.id]
        return (
          <div key={q.id} className="q-block">
            <div className="q-head">
              <strong>第 {i + 1} 题</strong>
              <span className="badge badge-type">{TYPE_LABELS[q.type]}</span>
              <span className="muted">{q.score} 分</span>
              {j.correct === true && <span className="correct">✓ 正确（+{j.score}）</span>}
              {j.correct === false && <span className="wrong">✗ 错误（+0）</span>}
              {j.correct === null && <span className="muted">主观题 · 自评</span>}
            </div>
            <p className="q-stem">{q.stem}</p>
            {q.options && (
              <div style={{ marginBottom: 8 }}>
                {q.options.map((opt, k) => (
                  <div key={k} className="muted">
                    {String.fromCharCode(65 + k)}. {opt}
                  </div>
                ))}
              </div>
            )}
            <div className="compare-row">
              <div className="compare-col user">
                <div className="col-title">你的作答</div>
                <div>{q.userAnswer || '（未作答）'}</div>
              </div>
              <div className="compare-col ref">
                <div className="col-title">用户提供标准答案</div>
                <div>{q.answer || '（文档未提供）'}</div>
              </div>
              <div className="compare-col ai">
                <div className="col-title">AI 推导验证答案</div>
                {ai?.error ? (
                  <div className="wrong" style={{ fontSize: 12 }}>
                    <AlertTriangle size={12} /> {ai.error}
                  </div>
                ) : ai ? (
                  <>
                    <div>{ai.answer || '（无）'}</div>
                    <span className={'tag-source' + (ai.isOfficialMatch ? ' tag-official' : '')}>
                      {ai.isOfficialMatch ? '官方匹配原题' : '推导参考 · 非官方标准答案'}
                    </span>
                  </>
                ) : (
                  <span className="muted">点击上方「AI 验证答案」获取</span>
                )}
              </div>
            </div>
            <div style={{ marginTop: 8 }}>
              <button
                className="btn btn-outline btn-sm"
                onClick={() => reverifyOne(q)}
                disabled={verifyingId === q.id || verifying}
                style={{ color: '#4f46e5' }}
              >
                {verifyingId === q.id ? (
                  <>
                    <Loader2 size={12} className="spin" /> 核验中…
                  </>
                ) : (
                  <>
                    <Sparkles size={12} /> 存疑？AI 重新核验此题
                  </>
                )}
              </button>
            </div>
            {(ai?.reasoning || j.basis) && (
              <div
                style={{
                  marginTop: 10,
                  padding: 10,
                  background: 'var(--gray-50)',
                  borderRadius: 8,
                  fontSize: 13,
                }}
              >
                {j.basis && (
                  <div className="muted" style={{ marginBottom: 4 }}>
                    判分依据：{j.basis}
                  </div>
                )}
                {ai?.reasoning && (
                  <div>
                    <strong>解析要点：</strong>
                    <div style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{ai.reasoning}</div>
                  </div>
                )}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
