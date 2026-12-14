import { HashRouter, Routes, Route, Navigate } from 'react-router-dom'
import Layout from './components/Layout'
import HomePage from './pages/HomePage'
import UploadPage from './pages/UploadPage'
import BankPage from './pages/BankPage'
import ComposePage from './pages/ComposePage'
import ExamPage from './pages/ExamPage'
import ResultPage from './pages/ResultPage'
import SettingsPage from './pages/SettingsPage'

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/upload" element={<UploadPage />} />
          <Route path="/bank" element={<BankPage />} />
          <Route path="/compose" element={<ComposePage />} />
          <Route path="/result" element={<ResultPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
        <Route element={<Layout hideSteps />}>
          <Route path="/exam" element={<ExamPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  )
}
