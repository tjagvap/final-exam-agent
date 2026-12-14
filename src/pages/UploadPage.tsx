import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { UploadCloud, Trash2, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react'
import { extractTextFromFile } from '../utils/parser'
import { parseQuestionsWithAi } from '../utils/aiParser'
import { useStore } from '../store/useStore'
import { UNCATEGORIZED } from '../types'
import type { Difficulty, Question, QuestionType } from '../types'
import { DIFFICULTY_LABELS, DIFFICULTY_OPTIONS, TYPE_LABELS, TYPE_OPTIONS } from '../types'
import type { ParseResult } from '../utils/parser'

export default function UploadPage() {
  const navigate = useNavigate()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const addQuestions = useStore((s) => s.addQuestions)
  const addSubject = useStore((s) => s.addSubject)
  const setCurrentSubject = useStore((s) => s.setCurrentSubject)
  const subjects = useStore((s) => s.subjects)
  const currentSubject = useStore((s) => s.currentSubject)
  const apiConfig = useStore((s) => s.apiConfig)

  const [subject, setSub] = useState(currentSubject === UNCATEGORIZED ? '' : currentSubject)
  const [hasAnswer, setHasAnswer] = useState(true)
  const [pageMode, setPageMode] = useState(false)
  const [loading, setLoading] = useState(false)
  const [drag, setDrag] = useState(false)
  const [result, setResult] = useState<ParseResult | null>(null)
  const [draft, setDraft] = useState<Question[]>([])
  const [error, setError] = useState('')

  const handleFile = async (file: File) => {
    setError('')
    setLoading(true)
    setResult(null)
    try {
      const isPdf = file.name.toLowerCase().endsWith('.pdf')
      const ex = await extractTextFromFile(file, { pageImages: pageMode && isPdf })
      // 整页图像优先级最高：可覆盖公式、图表、扫描内容
      const useImages = ex.pageImages && ex.pageImages.length > 0 ? ex.pageImages : ex.images
      const extraWarnings: string[] =
        pageMode && !isPdf
          ? ['「整页图像识别」仅对 PDF 生效；Word 文档请先「另存为 PDF」后再上传。']
          : []
      const r = await parseQuestionsWithAi({
        text: ex.text,
        images: useImages,
        config: apiConfig,
        subject: subject.trim() || UNCATEGORIZED,
        hasAnswer,
        extractWarnings: [...(ex.warnings ?? []), ...extraWarnings],
      })
      setResult(r)
      setDraft(r.questions)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  const updateDraft = (id: string, patch: Partial<Question>) => {
    setDraft((prev) => prev.map((q) => (q.id === id ? { ...q, ...patch } : q)))
  }
  const removeDraft = (id: string) => setDraft((prev) => prev.filter((q) => q.id !== id))

  const confirmImport = () => {
    const subj = subject.trim() || UNCATEGORIZED
    addSubject(subj)
    setCurrentSubject(subj)
    const withSubj = draft.map((q) => ({ ...q, subject: subj }))
    addQuestions(withSubj, subj)
    navigate('/bank')
  }

  const apiReady = !!(apiConfig.apiKey && apiConfig.baseURL)

  return (
    <div>
      <h2 className="page-title">第 1 步：上传题库文档</h2>
      <p className="page-sub">
        支持 .docx / .pdf / .txt，自动识别题型、拆分题答、提取图片题目；建议配置 API 以启用 AI 智能解析
      </p>

      <div className="card">
        <div className="grid-2">
          <div className="field">
            <label>科目名称（题库将按科目隔离）</label>
            <input
              className="input"
              list="subjects-list"
              placeholder="如：计算机组成原理（可输入新科目或选择已有）"
              value={subject}
              onChange={(e) => setSub(e.target.value)}
            />
            <datalist id="subjects-list">
              {subjects.filter((s) => s !== UNCATEGORIZED).map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>
          <div className="field">
            <label>文档是否包含标准答案？</label>
            <select
              className="select"
              value={hasAnswer ? 'yes' : 'no'}
              onChange={(e) => setHasAnswer(e.target.value === 'yes')}
            >
              <option value="yes">包含答案（AI 自动拆分题答）</option>
              <option value="no">不含答案（答案留空，可后续 AI 生成）</option>
            </select>
          </div>
        </div>

        <div style={{ marginTop: 10, display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13 }}>
          <input
            id="page-mode"
            type="checkbox"
            style={{ marginTop: 3 }}
            checked={pageMode}
            onChange={(e) => setPageMode(e.target.checked)}
          />
          <label htmlFor="page-mode" style={{ cursor: 'pointer' }}>
            PDF 整页图像识别
            <span className="muted">
              （适合含公式、图表或扫描的 PDF：把每页渲染成图片交给视觉模型转写，较慢且消耗额度；含公式的题必须勾选）
            </span>
          </label>
        </div>

        {!apiReady && (
          <div
            style={{
              marginTop: 12,
              padding: 10,
              background: 'var(--warning-light)',
              borderRadius: 8,
              fontSize: 13,
            }}
          >
            <AlertTriangle size={14} style={{ verticalAlign: -2, color: 'var(--warning)' }} /> 未配置
            API，将使用本地正则解析（题答分离可能不精确、图片题目无法识别）。
            <Link to="/settings" style={{ marginLeft: 6, color: 'var(--primary)' }}>
              去设置 →
            </Link>
          </div>
        )}

        <div
          className={'upload-zone' + (drag ? ' drag' : '')}
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault()
            setDrag(true)
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDrag(false)
            const f = e.dataTransfer.files?.[0]
            if (f) handleFile(f)
          }}
        >
          {loading ? (
            <>
              <Loader2 size={36} className="spin" color="#4f46e5" />
              <p style={{ marginTop: 10 }}>正在解析文档（图片识别 + AI 题答分离）…</p>
            </>
          ) : (
            <>
              <UploadCloud size={36} color="#4f46e5" />
              <p style={{ marginTop: 10, fontWeight: 600 }}>点击或拖拽文件到此处</p>
              <p className="muted">支持 .docx / .pdf / .txt（旧版 .doc 请另存为 .docx）</p>
            </>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept=".docx,.doc,.pdf,.txt"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) handleFile(f)
              e.target.value = ''
            }}
          />
        </div>
        {error && (
          <p className="wrong" style={{ marginTop: 12 }}>
            <AlertTriangle size={14} style={{ verticalAlign: -2 }} /> {error}
          </p>
        )}
      </div>

      {result && (
        <div className="card" style={{ marginTop: 20 }}>
          <div className="row-between">
            <div>
              <strong>解析结果：共识别 {draft.length} 道题</strong>
              <div className="row" style={{ marginTop: 6 }}>
                {Object.entries(result.stats.byType).map(([t, n]) => (
                  <span key={t} className="badge badge-type">
                    {TYPE_LABELS[t as QuestionType]} {n}
                  </span>
                ))}
              </div>
            </div>
            <div className="row">
              <button className="btn btn-outline btn-sm" onClick={() => setDraft([])}>
                清空
              </button>
              <button
                className="btn btn-primary btn-sm"
                disabled={draft.length === 0}
                onClick={confirmImport}
              >
                <CheckCircle2 size={14} /> 确认入库（{draft.length}）→ 科目「{subject.trim() || UNCATEGORIZED}」
              </button>
            </div>
          </div>

          {result.warnings.length > 0 && (
            <div
              style={{
                marginTop: 12,
                padding: 10,
                background: 'var(--warning-light)',
                borderRadius: 8,
                fontSize: 13,
              }}
            >
              <AlertTriangle size={14} style={{ verticalAlign: -2, color: 'var(--warning)' }} />{' '}
              {result.warnings.length} 条提示：
              <ul style={{ margin: '6px 0 0 20px' }}>
                {result.warnings.slice(0, 8).map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          <p className="muted" style={{ margin: '16px 0 8px' }}>
            请核对以下题目，可修改题干、选项、答案、题型、难度后再入库：
          </p>
        </div>
      )}

      {draft.map((q, idx) => (
        <div key={q.id} className="q-block">
          <div className="q-head">
            <strong>第 {idx + 1} 题</strong>
            <select
              className="select"
              style={{ width: 110 }}
              value={q.type}
              onChange={(e) => updateDraft(q.id, { type: e.target.value as QuestionType })}
            >
              {TYPE_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t]}
                </option>
              ))}
            </select>
            <select
              className="select"
              style={{ width: 90 }}
              value={q.difficulty}
              onChange={(e) => updateDraft(q.id, { difficulty: e.target.value as Difficulty })}
            >
              {DIFFICULTY_OPTIONS.map((d) => (
                <option key={d} value={d}>
                  {DIFFICULTY_LABELS[d]}
                </option>
              ))}
            </select>
            <span style={{ flex: 1 }} />
            <button className="btn btn-danger btn-sm" onClick={() => removeDraft(q.id)}>
              <Trash2 size={13} /> 删除
            </button>
          </div>
          <textarea
            className="textarea"
            value={q.stem}
            onChange={(e) => updateDraft(q.id, { stem: e.target.value })}
            placeholder="题干"
          />
          {q.options && (
            <div style={{ marginTop: 8 }}>
              {q.options.map((opt, i) => (
                <div key={i} className="row" style={{ marginBottom: 6 }}>
                  <span style={{ fontWeight: 700, color: 'var(--primary)', minWidth: 20 }}>
                    {String.fromCharCode(65 + i)}.
                  </span>
                  <input
                    className="input"
                    value={opt}
                    onChange={(e) => {
                      const opts = [...(q.options ?? [])]
                      opts[i] = e.target.value
                      updateDraft(q.id, { options: opts })
                    }}
                  />
                </div>
              ))}
            </div>
          )}
          <div className="field" style={{ marginTop: 10, marginBottom: 0 }}>
            <label>标准答案（文档提取，可修改）</label>
            <input
              className="input"
              value={q.answer}
              onChange={(e) => updateDraft(q.id, { answer: e.target.value })}
              placeholder="如文档无答案可留空，入库后可用 AI 生成"
            />
          </div>
        </div>
      ))}

      {!result && !loading && (
        <div className="empty">
          还没有解析题目。上传文档后将在此预览。
          <div style={{ marginTop: 12 }}>
            <Link to="/bank" className="btn btn-outline btn-sm">
              查看已有题库
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
