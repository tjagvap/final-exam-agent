import { NavLink, Outlet } from 'react-router-dom'

const STEPS = [
  { to: '/upload', label: '上传题库', num: 1 },
  { to: '/bank', label: '题库管理', num: 2 },
  { to: '/compose', label: '自定义组卷', num: 3 },
  { to: '/exam', label: '模拟考试', num: 4 },
  { to: '/result', label: '成绩解析', num: 5 },
]

export default function Layout({ hideSteps = false }: { hideSteps?: boolean }) {
  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <div className="brand-logo">考</div>
            <span>期末复习智能模考系统</span>
          </div>
          <nav className="nav">
            <NavLink to="/" end>
              首页
            </NavLink>
            <NavLink to="/upload">题库</NavLink>
            <NavLink to="/compose">组卷</NavLink>
            <NavLink to="/result">解析</NavLink>
            <NavLink to="/settings">设置</NavLink>
          </nav>
        </div>
      </header>
      <main className="container">
        {!hideSteps && (
          <div className="steps">
            {STEPS.map((s) => (
              <NavLink
                key={s.to}
                to={s.to}
                className={({ isActive }) => 'step' + (isActive ? ' active' : '')}
              >
                <span className="step-num">{s.num}</span>
                {s.label}
              </NavLink>
            ))}
          </div>
        )}
        <Outlet />
      </main>
    </div>
  )
}
