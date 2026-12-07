import { useCallback, useEffect, useState } from 'react'
import { ApiError, getEmploymentHistory } from '../../api/client'
import type { Employee, HistoryEntry } from '../../api/types'
import './employment.css'

type Props = {
  employee: Employee
  reloadKey?: number
  onChangeStructure: () => void
  onBack: () => void
}

type State =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'unavailable' }
  | { kind: 'ready'; entries: HistoryEntry[] }

const FIELD_LABEL = { job: 'Job', department: 'Department', manager: 'Manager' } as const

const formatDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

export function EmploymentHistory({ employee, reloadKey = 0, onChangeStructure, onBack }: Props) {
  // The API decides who may see history; a manager is never even asked.
  const [state, setState] = useState<State>(
    employee.viewer === 'manager' ? { kind: 'unavailable' } : { kind: 'loading' },
  )
  const isHr = employee.viewer === 'hr'
  const isManager = employee.viewer === 'manager'

  const load = useCallback(() => {
    if (isManager) return
    setState({ kind: 'loading' })
    getEmploymentHistory(employee.id).then(
      (entries) => setState({ kind: 'ready', entries }),
      (err) => setState(err instanceof ApiError && err.status === 403 ? { kind: 'unavailable' } : { kind: 'error' }),
    )
  }, [employee.id, isManager])

  useEffect(load, [load, reloadKey])

  const back = (
    <button type="button" className="backlink" onClick={onBack}>
      <svg className="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="m12 19-7-7 7-7" />
        <path d="M19 12H5" />
      </svg>
      Back to profile
    </button>
  )

  if (state.kind === 'unavailable') {
    return (
      <div className="stack stack-lg">
        {back}
        <h1 className="page-title">Employment history</h1>
        <div className="empty-state" role="status">
          <h3>Employment history isn&apos;t available to you</h3>
          <p className="text-muted">
            Job, department and manager changes are shown only to HR and the employee. You can still
            see {employee.name.split(' ')[0]}&apos;s current work details on the profile.
          </p>
          <button type="button" className="btn btn-primary" onClick={onBack}>
            Back to profile
          </button>
        </div>
      </div>
    )
  }

  const lead = isHr
    ? `Changes to ${employee.name}'s job, department and manager, with the date each took effect.`
    : 'Changes HR has made to your job, department and manager, with the date each took effect.'

  return (
    <div className="stack stack-lg" aria-busy={state.kind === 'loading'}>
      {back}
      {state.kind === 'loading' && (
        <>
          <h1 className="page-title">Employment history</h1>
          <div className="card skel-row" role="status">
            <span className="sr-only">Loading employment history…</span>
            <div className="skeleton skel-line" />
            <div className="skeleton skel-line" />
            <div className="skeleton skel-line" />
          </div>
        </>
      )}
      {state.kind === 'error' && (
        <>
          <h1 className="page-title">Employment history</h1>
          <div className="alert alert-danger" role="alert">
            <div>
              <strong>We couldn&apos;t load the history.</strong>
              <span>
                The connection dropped before the changes arrived. Nothing was changed. Try again in
                a moment.
              </span>
              <div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
                  Try again
                </button>
              </div>
            </div>
          </div>
        </>
      )}
      {state.kind === 'ready' && (
        <>
          <div className="page-head">
            <div>
              <h1 className="page-title">Employment history</h1>
              <p className="text-muted">{lead}</p>
            </div>
            {isHr && state.entries.length > 0 && (
              <button type="button" className="btn btn-primary" onClick={onChangeStructure}>
                Change job, department or manager
              </button>
            )}
          </div>
          {state.entries.length > 0 ? (
            <section className="card" aria-label="Changes">
              <ol className="history-list">
                {state.entries.map((e) => (
                  <li key={e.id}>
                    <span className="when">
                      <time dateTime={e.effective_date}>{formatDate(e.effective_date)}</time>
                    </span>
                    <span>
                      <span className="badge badge-neutral">{FIELD_LABEL[e.field]}</span>
                    </span>
                    <span className="what">
                      {e.to_name}
                      {e.from_name && <span className="from"> (was {e.from_name})</span>}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          ) : (
            <div className="empty-state">
              <h3>No changes recorded yet</h3>
              <p className="text-muted">
                When a job, department or manager changes, each change appears here with its
                effective date.
              </p>
              {isHr && (
                <button type="button" className="btn btn-primary" onClick={onChangeStructure}>
                  Change job, department or manager
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
