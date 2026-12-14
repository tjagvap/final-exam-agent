import { useState } from 'react'
import { Save, ShieldAlert, CheckCircle2 } from 'lucide-react'
import { useStore } from '../store/useStore'

const PRESETS = [
  { name: 'DeepSeek', baseURL: 'https://api.deepseek.com', model: 'deepseek-chat' },
  { name: '通义千问', baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-turbo' },
  { name: 'OpenAI', baseURL: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { name: '月之暗面', baseURL: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
  { name: '智谱', baseURL: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
]

export default function SettingsPage() {
  const apiConfig = useStore((s) => s.apiConfig)
  const setApiConfig = useStore((s) => s.setApiConfig)
  const currentSubject = useStore((s) => s.currentSubject)
  const setCurrentSubject = useStore((s) => s.setCurrentSubject)
  const addSubject = useStore((s) => s.addSubject)
  const subjects = useStore((s) => s.subjects)

  const [form, setForm] = useState(apiConfig)
  const [subj, setSubj] = useState(currentSubject)
  const [saved, setSaved] = useState(false)

  const save = () => {
    setApiConfig(form)
    const s = subj.trim()
    if (s) {
      addSubject(s)
      setCurrentSubject(s)
    }
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <div>
      <h2 className="page-title">设置</h2>
      <p className="page-sub">配置大模型 API，用于「AI 推导验证答案」</p>

      <div className="card">
        <div
          style={{
            padding: 12,
            background: 'var(--warning-light)',
            borderRadius: 8,
            marginBottom: 16,
            fontSize: 13,
          }}
        >
          <ShieldAlert size={14} style={{ verticalAlign: -2, color: 'var(--warning)' }} />{' '}
          <strong>安全提示：</strong>
          API Key 仅保存在你的浏览器本地（localStorage），不会上传到任何服务器。但本项目是纯前端网页，
          Key 理论上可被本机其他脚本读取。建议使用<strong>用量受限的次要 Key</strong>，并定期在供应商后台轮换。
        </div>

        <div className="field">
          <label>当前科目（切换题库视图，AI 验证时限定学科范围）</label>
          <input
            className="input"
            list="settings-subjects"
            value={subj}
            onChange={(e) => setSubj(e.target.value)}
            placeholder="如：计算机组成原理"
          />
          <datalist id="settings-subjects">
            {subjects.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </div>

        <div className="field">
          <label>快捷选择供应商（OpenAI 兼容接口）</label>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {PRESETS.map((p) => (
              <button
                key={p.name}
                className="btn btn-outline btn-sm"
                onClick={() => setForm({ ...form, baseURL: p.baseURL, model: p.model })}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label>API Base URL</label>
            <input
              className="input"
              value={form.baseURL}
              onChange={(e) => setForm({ ...form, baseURL: e.target.value })}
              placeholder="https://api.deepseek.com"
            />
          </div>
          <div className="field">
            <label>Model</label>
            <input
              className="input"
              value={form.model}
              onChange={(e) => setForm({ ...form, model: e.target.value })}
              placeholder="deepseek-chat"
            />
          </div>
        </div>

        <div className="field">
          <label>API Key</label>
          <input
            className="input"
            type="password"
            value={form.apiKey}
            onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
            placeholder="sk-..."
            autoComplete="off"
          />
        </div>

        <button className="btn btn-primary" onClick={save}>
          <Save size={16} /> 保存设置
          {saved && (
            <span className="correct" style={{ marginLeft: 8 }}>
              <CheckCircle2 size={14} /> 已保存
            </span>
          )}
        </button>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <strong>关于「AI 权威验证答案」的说明</strong>
        <p className="muted" style={{ marginTop: 8, lineHeight: 1.8 }}>
          系统提示词要求 AI 答案必须来自高教社、高校官网等官方权威渠道。纯前端网页无法真正抓取这些官方站点，
          因此本系统通过大模型 API 调用，让模型基于学科知识点推导参考答案，并
          <strong>强制标注「未检索到完全匹配原题，答案为对应知识点推导参考，非官方标准答案」</strong>。
          绝不编造来源、绝不冒充官方答案。若你有官方标准答案，请在上传题库时一并提供，系统会优先采用并标注【用户提供标准答案】。
        </p>
      </div>
    </div>
  )
}
