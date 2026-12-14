import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Trash2, Search, Pencil, ChevronDown, ChevronRight } from 'lucide-react'
import { useStore } from '../store/useStore'
import type { Difficulty, Question, QuestionType } from '../types'
import {
  DEFAULT_SCORES,
  DIFFICULTY_LABELS,
  DIFFICULTY_OPTIONS,
  TYPE_LABELS,
  TYPE_OPTIONS,
} from '../types'
import { genId } from '../utils/format'

function emptyQuestion(): Question {
  return {
    id: genId(),
    type: 'single',
    stem: '',
    options: ['', '', '', ''],
    answer: '',
    difficulty: 'easy',
    score: 2,
  }
}

export default function BankPage() {
  const questions = useStore((s) => s.questions)
  const updateQuestion = useStore((s) => s.updateQuestion)
  const deleteQuestion = useStore((s) => s.deleteQuestion)
  const clearBank = useStore((s) => s.clearBank)
  const addQuestions = useStore((s) => s.addQuestions)

  const [kw, setKw] = useState('')
  const [filterType, setFilterType] = useState<string>('all')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [newQ, setNewQ] = useState<Question>(emptyQuestion())

  const filtered = useMemo(() => {
    return questions.filter((q) => {
      if (filterType !== 'all' && q.type !== filterType) return false
      if (kw && !q.stem.includes(kw) && !q.answer.includes(kw)) return false
      return true
    })
  }, [questions, kw, filterType])

  const saveNew = () => {
    if (!newQ.stem.trim()) return
    const q = {
      ...newQ,
      options:
        newQ.type === 'single' || newQ.type === 'multiple'
          ? newQ.options?.filter((o) => o.trim())
          : undefined,
      score: newQ.score || DEFAULT_SCORES[newQ.type],
    }
    addQuestions([q])
    setNewQ(emptyQuestion())
    setAdding(false)
  }

  return (
    <div>
      <h2 className="page-title">第 2 步：题库管理</h2>
      <p className="page-sub">共 {questions.length} 道题，可搜索、编辑、删除或手动添加</p>

      <div className="card">
        <div className="row">
          <div style={{ flex: 1, position: 'relative', minWidth: 200 }}>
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
          <Link to="/compose" className="btn btn-primary btn-sm">
            去组卷 →
          </Link>
        </div>
      </div>

      {adding && (
        <div className="card" style={{ marginTop: 12 }}>
          <strong>添加新题目</strong>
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
            placeholder="标准答案"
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
                setNewQ(emptyQuestion())
              }}
            >
              取消
            </button>
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="empty">
          {questions.length === 0 ? '题库为空，请先上传文档' : '没有匹配的题目'}
          {questions.length === 0 && (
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
                </div>
              )}
            </div>
          )
        })
      )}

      {questions.length > 0 && (
        <div style={{ marginTop: 16, textAlign: 'right' }}>
          <button
            className="btn btn-danger btn-sm"
            onClick={() => {
              if (confirm('确定清空整个题库？此操作不可恢复。')) clearBank()
            }}
          >
            清空题库
          </button>
        </div>
      )}
    </div>
  )
}
