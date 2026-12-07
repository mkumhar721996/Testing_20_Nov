import { useState } from 'react'
import { AppShell } from './components/AppShell'
import { LoginPage } from './features/auth/LoginPage'
import { DashboardPage } from './features/dashboard/DashboardPage'

export default function App() {
  const [path, setPath] = useState(window.location.pathname)

  function onLoggedIn() {
    window.history.pushState({}, '', '/')
    setPath('/')
  }

  return <AppShell>{path === '/login' ? <LoginPage onLoggedIn={onLoggedIn} /> : <DashboardPage />}</AppShell>
}
