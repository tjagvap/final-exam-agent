import { Link } from 'react-router-dom'
import { Upload, FileText, Shuffle, PlayCircle, BarChart3 } from 'lucide-react'
import { useStore } from '../store/useStore'

export default function HomePage() {
  const questions = useStore((s) => s.questions)
  const exam = useStore((s) => s.exam)

  const features = [
    { icon: Upload, title: '智能题库提取', desc: '上传 Word/PDF，自动识别题型、拆分题答、去重清洗' },
    { icon: Shuffle, title: '自定义组卷', desc: '按题量、难度、题型分布随机抽题，不重复' },
    { icon: PlayCircle, title: '全真模拟考试', desc: '倒计时、题目跳转、标记疑问、到时强制交卷' },
    { icon: BarChart3, title: '双答案校验', desc: '用户答案 + AI 推导答案三列对照，来源诚实标注' },
  ]

  return (
    <div>
      <div className="card" style={{ textAlign: 'center', padding: '48px 24px' }}>
        <FileText size={48} color="#4f46e5" style={{ marginBottom: 12 }} />
        <h1 style={{ fontSize: 28, marginBottom: 8 }}>期末复习智能模考系统</h1>
        <p className="muted" style={{ maxWidth: 560, margin: '0 auto 24px' }}>
          上传你的复习资料 → 自动生成模拟试卷 → 全真考试环境 → 双版答案对照解析。
          所有题目仅保存在你的浏览器本地，不会上传服务器。
        </p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <Link to="/upload" className="btn btn-primary">
            <Upload size={16} /> 开始上传题库
          </Link>
          {questions.length > 0 && (
            <Link to="/compose" className="btn btn-outline">
              <Shuffle size={16} /> 立即组卷
            </Link>
          )}
          {exam && !exam.submitted && (
            <Link to="/exam" className="btn btn-success">
              <PlayCircle size={16} /> 继续考试
            </Link>
          )}
        </div>
      </div>

      <div className="grid-2" style={{ marginTop: 20 }}>
        {features.map((f) => (
          <div key={f.title} className="card">
            <div className="row" style={{ marginBottom: 8 }}>
              <f.icon size={22} color="#4f46e5" />
              <strong>{f.title}</strong>
            </div>
            <p className="muted">{f.desc}</p>
          </div>
        ))}
      </div>

      {questions.length > 0 && (
        <div className="card" style={{ marginTop: 20 }}>
          <strong>当前题库</strong>
          <p className="muted" style={{ marginTop: 4 }}>
            已入库 {questions.length} 道题。
            <Link to="/bank" style={{ marginLeft: 8 }}>
              管理题库 →
            </Link>
          </p>
        </div>
      )}
    </div>
  )
}
