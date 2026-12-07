import { useCallback, useEffect, useState } from 'react'
import { getEmployee } from '../../api/client'
import type { Employee } from '../../api/types'
import { Toast } from '../dashboard/Toast'
import { EmployeeProfile } from './EmployeeProfile'
import { EmploymentHistory } from './EmploymentHistory'
import { StructureDrawer } from './StructureDrawer'
import './employment.css'

type View = 'profile' | 'history'
type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; employee: Employee }

const formatDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

export function EmploymentPage({ employeeId }: { employeeId: string | null }) {
  const [view, setView] = useState<View>('profile')
  const [load, setLoad] = useState<Load>({ kind: 'loading' })
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const fetchEmployee = useCallback(() => {
    if (!employeeId) return
    getEmployee(employeeId).then(
      (employee) => setLoad({ kind: 'ready', employee }),
      () => setLoad({ kind: 'error' }),
    )
  }, [employeeId])

  useEffect(() => {
    setLoad({ kind: 'loading' })
    fetchEmployee()
  }, [fetchEmployee])

  const hideToast = useCallback(() => setToast(null), [])

  if (!employeeId) {
    return (
      <div className="empty-state">
        <h3>Choose an employee</h3>
        <p className="text-muted">
          Open an employee to see their job, department and manager. The employee directory is a
          separate story.
        </p>
      </div>
    )
  }

  if (load.kind === 'loading') {
    return (
      <div className="card skel-row" role="status" aria-busy="true">
        <span className="sr-only">Loading employee…</span>
        <div className="skeleton skel-line" />
        <div className="skeleton skel-line" />
        <div className="skeleton skel-line" />
      </div>
    )
  }

  if (load.kind === 'error') {
    return (
      <div className="alert alert-danger" role="alert">
        <div>
          <strong>We couldn&apos;t load this employee.</strong>
          <span>The record may not exist, or the connection dropped. Try again in a moment.</span>
          <div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setLoad({ kind: 'loading' })
                fetchEmployee()
              }}
            >
              Try again
            </button>
          </div>
        </div>
      </div>
    )
  }

  const { employee } = load
  const openDrawer = () => setDrawerOpen(true)

  return (
    <>
      {view === 'profile' ? (
        <EmployeeProfile
          employee={employee}
          onChangeStructure={openDrawer}
          onViewHistory={() => setView('history')}
        />
      ) : (
        <EmploymentHistory
          employee={employee}
          reloadKey={reloadKey}
          onChangeStructure={openDrawer}
          onBack={() => setView('profile')}
        />
      )}
      {drawerOpen && (
        <StructureDrawer
          employee={employee}
          onClose={() => setDrawerOpen(false)}
          onSaved={(date) => {
            fetchEmployee()
            setReloadKey((k) => k + 1)
            setToast(
              date
                ? `Saved. The change is in the history from ${formatDate(date)}.`
                : 'Saved. The job, department and manager are assigned.',
            )
          }}
        />
      )}
      {toast && <Toast message={toast} onHide={hideToast} />}
    </>
  )
}
