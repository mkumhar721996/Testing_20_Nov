import { useState } from 'react'
import { AppShell } from './components/AppShell'
import { DashboardPage } from './features/dashboard/DashboardPage'
import { LoginPage } from './features/login/LoginPage'

export default function App() {
  // Memory only: a reload signs the user out.
  const [token, setToken] = useState<string | null>(null)

  if (!token) return <LoginPage onSignedIn={setToken} />

  return (
    <AppShell>
      <DashboardPage />
    </AppShell>
  )
}
