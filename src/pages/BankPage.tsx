import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Trash2, Search, Pencil, ChevronDown, ChevronRight, Sparkles, Loader2 } from 'lucide-react'
import { useStore } from '../store/useStore'
import { verifyAnswer, generateAnswersBatch } from '../utils/ai'
import type { Difficulty, Question, QuestionType } from '../types'
import {
  DEFAULT_SCORES,
  DIFFICULTY_LABELS,
  DIFFICULTY_OPTIONS,
  TYPE_LABELS,
  TYPE_OPTIONS,
} from '../types'
import { genId } from '../utils/format'

function emptyQuestion(subject: string): Question {
  return {
    id: genId(),
    type: 'single',
    stem: '',
    options: ['', '', '', ''],
    answer: '',
    difficulty: 'easy',
    score: 2,
    subject,
  }
}

export default function BankPage() {
  const allQuestions = useStore((s) => s.questions)
  const subjects = useStore((s) => s.subjects)
  const currentSubject = useStore((s) => s.currentSubject)
  const setCurrentSubject = useStore((s) => s.setCurrentSubject)
  const updateQuestion = useStore((s) => s.updateQuestion)
  const deleteQuestion = useStore((s) => s.deleteQuestion)
  const clearBank = useStore((s) => s.clearBank)
  const addQuestions = useStore((s) => s.addQuestions)
  const setQuestionAiResult = useStore((s) => s.setQuestionAiResult)
  const apiConfig = useStore((s) => s.apiConfig)

  const [kw, setKw] = useState('')
  const [filterType, setFilterType] = useState<string>('all')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [newQ, setNewQ] = useState<Question>(emptyQuestion(currentSubject))
  const [genId, setGenId] = useState<string | null>(null)
  const [batchLoading, setBatchLoading] = useState(false)
  const [batchProgress, setBatchProgress] = useState('')

  const subjectQuestions = useMemo(
    () => allQuestions.filter((q) => q.subject === currentSubject),
    [allQuestions, currentSubject],
  )

  const filtered = useMemo(() => {
    return subjectQuestions.filter((q) => {
      if (filterType !== 'all' && q.type !== filterType) return false
      if (kw && !q.stem.includes(kw) && !q.answer.includes(kw)) return false
      return true
    })
  }, [subjectQuestions, kw, filterType])

  const apiReady = !!(apiConfig.apiKey && apiConfig.baseURL)

  const saveNew = () => {
    if (!newQ.stem.trim()) return
    const q = {
      ...newQ,
      subject: currentSubject,
      options:
        newQ.type === 'single' || newQ.type === 'multiple'
          ? newQ.options?.filter((o) => o.trim())
          : undefined,
      score: newQ.score || DEFAULT_SCORES[newQ.type],
    }
    addQuestions([q], currentSubject)
    setNewQ(emptyQuestion(currentSubject))
    setAdding(false)
  }

  const genOne = async (q: Question) => {
    if (!apiReady) {
      alert('请先在「设置」中配置 API 后再使用 AI 生成答案')
      return
    }
    setGenId(q.id)
    try {
      const r = await verifyAnswer(q, apiConfig, currentSubject)
      setQuestionAiResult(q.id, r)
    } catch (e) {
      alert('生成失败：' + (e instanceof Error ? e.message : String(e)))
    } finally {
      setGenId(null)
    }
  }

  const runBatch = async () => {
    if (!apiReady) {
      alert('请先在「设置」中配置 API 后再使用 AI 生成答案')
      return
    }
    const targets = subjectQuestions.filter((q) => !q.aiResult)
    if (targets.length === 0) {
      alert('当前科目题目都已生成过 AI 答案')
      return
    }
    if (!confirm(`将对 ${targets.length} 道题批量调用 AI 生成答案，是否继续？`)) return
    setBatchLoading(true)
    setBatchProgress(`0/${targets.length}`)
    try {
      const map = await generateAnswersBatch(targets, apiConfig, currentSubject, (done, total) =>
        setBatchProgress(`${done}/${total}`),
      )
      for (const [id, r] of Object.entries(map)) {
        setQuestionAiResult(id, r)
      }
    } catch (e) {
      alert('批量生成出错：' + (e instanceof Error ? e.message : String(e)))
    } finally {
      setBatchLoading(false)
      setBatchProgress('')
    }
  }

  return (
    <div>
      <h2 className="page-title">第 2 步：题库管理</h2>
      <p className="page-sub">
        当前科目「{currentSubject}」共 {subjectQuestions.length} 道题 · 可搜索、编辑、删除、AI 生成答案
      </p>

      <div className="card">
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <div style={{ minWidth: 160 }}>
            <label className="muted" style={{ fontSize: 12 }}>
              切换科目
            </label>
            <select
              className="select"
              value={currentSubject}
              onChange={(e) => setCurrentSubject(e.target.value)}
            >
              {subjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div style={{ flex: 1, position: 'relative', minWidth: 180 }}>
            <Search
              size={16}
              style={{ position: 'absolute', left: 10, top: 11, color: 'var(--gray-500)' }}
            />
            <input
              className="input"
              placeholder="搜索题干或答案…"
              value={kw}
              onChange={(e) => setKw(e.target.value)}
              style={{ paddingLeft: 32 }}
            />
          </div>
          <select
            className="select"
            style={{ width: 130 }}
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
          >
            <option value="all">全部题型</option>
            {TYPE_OPTIONS.map((t) => (
              <option key={t} value={t}>
                {TYPE_LABELS[t]}
              </option>
            ))}
          </select>
          <button className="btn btn-outline btn-sm" onClick={() => setAdding((v) => !v)}>
            <Plus size={14} /> 手动添加
          </button>
          <button
            className="btn btn-outline btn-sm"
            onClick={runBatch}
            disabled={batchLoading}
            style={{ color: '#4f46e5' }}
          >
            {batchLoading ? (
              <>
                <Loader2 size={14} className="spin" /> 生成中 {batchProgress}
              </>
            ) : (
              <>
                <Sparkles size={14} /> 批量 AI 生成答案
              </>
            )}
          </button>
          <Link to="/compose" className="btn btn-primary btn-sm">
            去组卷 →
          </Link>
        </div>
        {!apiReady && (
          <p className="muted" style={{ marginTop: 8, fontSize: 12 }}>
            未配置 API，AI 生成答案功能不可用。
            <Link to="/settings" style={{ color: 'var(--primary)' }}>
              去设置 →
            </Link>
          </p>
        )}
      </div>

      {adding && (
        <div className="card" style={{ marginTop: 12 }}>
          <strong>添加新题目（科目：{currentSubject}）</strong>
          <div className="row" style={{ marginTop: 10 }}>
            <select
              className="select"
              style={{ width: 130 }}
              value={newQ.type}
              onChange={(e) => setNewQ({ ...newQ, type: e.target.value as QuestionType })}
            >
              {TYPE_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t]}
                </option>
              ))}
            </select>
            <select
              className="select"
              style={{ width: 110 }}
              value={newQ.difficulty}
              onChange={(e) => setNewQ({ ...newQ, difficulty: e.target.value as Difficulty })}
            >
              {DIFFICULTY_OPTIONS.map((d) => (
                <option key={d} value={d}>
                  {DIFFICULTY_LABELS[d]}
                </option>
              ))}
            </select>
            <input
              className="input"
              style={{ width: 100 }}
              type="number"
              min={1}
              value={newQ.score}
              onChange={(e) => setNewQ({ ...newQ, score: Number(e.target.value) })}
            />
            <span className="muted">分</span>
          </div>
          <textarea
            className="textarea"
            style={{ marginTop: 10 }}
            placeholder="题干"
            value={newQ.stem}
            onChange={(e) => setNewQ({ ...newQ, stem: e.target.value })}
          />
          {(newQ.type === 'single' || newQ.type === 'multiple') && (
            <div style={{ marginTop: 8 }}>
              {(newQ.options ?? []).map((opt, i) => (
                <div key={i} className="row" style={{ marginBottom: 6 }}>
                  <span style={{ fontWeight: 700, minWidth: 20 }}>
                    {String.fromCharCode(65 + i)}.
                  </span>
                  <input
                    className="input"
                    value={opt}
                    onChange={(e) => {
                      const opts = [...(newQ.options ?? [])]
                      opts[i] = e.target.value
                      setNewQ({ ...newQ, options: opts })
                    }}
                  />
                </div>
              ))}
            </div>
          )}
          <input
            className="input"
            style={{ marginTop: 8 }}
            placeholder="标准答案（可留空，入库后用 AI 生成）"
            value={newQ.answer}
            onChange={(e) => setNewQ({ ...newQ, answer: e.target.value })}
          />
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn btn-primary btn-sm" onClick={saveNew}>
              保存
            </button>
            <button
              className="btn btn-outline btn-sm"
              onClick={() => {
                setAdding(false)
                setNewQ(emptyQuestion(currentSubject))
              }}
            >
              取消
            </button>
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="empty">
          {subjectQuestions.length === 0
            ? `科目「${currentSubject}」暂无题目，请先上传或切换科目`
            : '没有匹配的题目'}
          {subjectQuestions.length === 0 && (
            <div style={{ marginTop: 12 }}>
              <Link to="/upload" className="btn btn-primary btn-sm">
                上传题库
              </Link>
            </div>
          )}
        </div>
      ) : (
        filtered.map((q, idx) => {
          const open = expanded === q.id
          return (
            <div key={q.id} className="q-block">
              <div
                className="q-head"
                style={{ cursor: 'pointer' }}
                onClick={() => setExpanded(open ? null : q.id)}
              >
                {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                <strong>第 {idx + 1} 题</strong>
                <span className="badge badge-type">{TYPE_LABELS[q.type]}</span>
                <span className={'badge badge-' + q.difficulty}>
                  {DIFFICULTY_LABELS[q.difficulty]}
                </span>
                <span className="muted">{q.score} 分</span>
                {q.aiResult && (
                  <span className="badge" style={{ background: '#eef2ff', color: '#4f46e5' }}>
                    已生成 AI 答案
                  </span>
                )}
                <span style={{ flex: 1 }} />
                {q.answer && <span className="muted">答案：{q.answer}</span>}
                <button
                  className="btn btn-danger btn-sm"
                  onClick={(e) => {
                    e.stopPropagation()
                    if (confirm('确定删除此题？')) deleteQuestion(q.id)
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
              <p className="q-stem" style={{ marginBottom: 0 }}>
                {q.stem.slice(0, 120)}
                {q.stem.length > 120 ? '…' : ''}
              </p>

              {open && (
                <div style={{ marginTop: 12, borderTop: '1px solid var(--gray-200)', paddingTop: 12 }}>
                  <Pencil size={14} style={{ verticalAlign: -2, marginRight: 4 }} />
                  <strong>编辑</strong>
                  <textarea
                    className="textarea"
                    style={{ marginTop: 8 }}
                    value={q.stem}
                    onChange={(e) => updateQuestion(q.id, { stem: e.target.value })}
                  />
                  {q.options && (
                    <div style={{ marginTop: 8 }}>
                      {q.options.map((opt, i) => (
                        <div key={i} className="row" style={{ marginBottom: 6 }}>
                          <span style={{ fontWeight: 700, minWidth: 20 }}>
                            {String.fromCharCode(65 + i)}.
                          </span>
                          <input
                            className="input"
                            value={opt}
                            onChange={(e) => {
                              const opts = [...(q.options ?? [])]
                              opts[i] = e.target.value
                              updateQuestion(q.id, { options: opts })
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="row" style={{ marginTop: 8 }}>
                    <select
                      className="select"
                      style={{ width: 130 }}
                      value={q.type}
                      onChange={(e) => updateQuestion(q.id, { type: e.target.value as QuestionType })}
                    >
                      {TYPE_OPTIONS.map((t) => (
                        <option key={t} value={t}>
                          {TYPE_LABELS[t]}
                        </option>
                      ))}
                    </select>
                    <select
                      className="select"
                      style={{ width: 110 }}
                      value={q.difficulty}
                      onChange={(e) =>
                        updateQuestion(q.id, { difficulty: e.target.value as Difficulty })
                      }
                    >
                      {DIFFICULTY_OPTIONS.map((d) => (
                        <option key={d} value={d}>
                          {DIFFICULTY_LABELS[d]}
                        </option>
                      ))}
                    </select>
                    <input
                      className="input"
                      style={{ width: 100 }}
                      type="number"
                      min={1}
                      value={q.score}
                      onChange={(e) => updateQuestion(q.id, { score: Number(e.target.value) })}
                    />
                    <input
                      className="input"
                      placeholder="标准答案"
                      value={q.answer}
                      onChange={(e) => updateQuestion(q.id, { answer: e.target.value })}
                    />
                  </div>

                  <div style={{ marginTop: 12 }}>
                    <button
                      className="btn btn-outline btn-sm"
                      onClick={() => genOne(q)}
                      disabled={genId === q.id}
                      style={{ color: '#4f46e5' }}
                    >
                      {genId === q.id ? (
                        <>
                          <Loader2 size={13} className="spin" /> 生成中…
                        </>
                      ) : (
                        <>
                          <Sparkles size={13} /> {q.aiResult ? 'AI 重新生成答案' : 'AI 生成答案'}
                        </>
                      )}
                    </button>

                    {q.aiResult && (
                      <div
                        style={{
                          marginTop: 10,
                          padding: 10,
                          background: '#f5f3ff',
                          borderRadius: 8,
                          fontSize: 13,
                        }}
                      >
                        <strong style={{ color: '#4f46e5' }}>AI 推导答案：</strong>
                        <span>{q.aiResult.answer || '（无）'}</span>
                        {q.aiResult.reasoning && (
                          <div className="muted" style={{ marginTop: 4, whiteSpace: 'pre-wrap' }}>
                            解析：{q.aiResult.reasoning}
                          </div>
                        )}
                        {q.aiResult.error && (
                          <div className="wrong" style={{ marginTop: 4 }}>
                            错误：{q.aiResult.error}
                          </div>
                        )}
                        <div className="muted" style={{ marginTop: 4, fontSize: 11 }}>
                          {q.aiResult.source}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )
        })
      )}

      {subjectQuestions.length > 0 && (
        <div style={{ marginTop: 16, textAlign: 'right' }}>
          <button
            className="btn btn-danger btn-sm"
            onClick={() => {
              if (confirm(`确定清空科目「${currentSubject}」的全部题目？此操作不可恢复。`)) clearBank()
            }}
          >
            清空当前科目题库
          </button>
        </div>
      )}
    </div>
  )
}
