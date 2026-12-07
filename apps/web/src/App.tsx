import { useState } from 'react'
import { AppShell } from './components/AppShell'
import type { SectionId } from './components/AppShell'
import { DashboardPage } from './features/dashboard/DashboardPage'
import { EmploymentPage } from './features/employment/EmploymentPage'

// No employee directory yet, so the employee comes from `?employee=<uuid>`.
const employeeFromUrl = () => new URLSearchParams(window.location.search).get('employee')

export default function App() {
  const [section, setSection] = useState<SectionId>('overview')

  return (
    <AppShell current={section} onNavigate={setSection}>
      {section === 'items' ? (
        <EmploymentPage employeeId={employeeFromUrl()} />
      ) : (
        <DashboardPage />
      )}
    </AppShell>
  )
}
