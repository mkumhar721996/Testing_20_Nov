import type { Employee } from '../../api/types'
import './employment.css'

type Props = {
  employee: Employee
  onChangeStructure: () => void
  onViewHistory: () => void
}

const initials = (name: string) =>
  name
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')

export function InfoIcon() {
  return (
    <svg className="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </svg>
  )
}

export function EmployeeProfile({ employee, onChangeStructure, onViewHistory }: Props) {
  const { viewer } = employee
  const first = employee.name.split(' ')[0]
  const job = employee.job?.name
  const department = employee.department?.name

  return (
    <div className="stack stack-lg">
      <div className="page-head">
        <div className="who">
          <span className="avatar" aria-hidden="true">
            {initials(employee.name)}
          </span>
          <div>
            <h1>{employee.name}</h1>
            <div className="cluster">
              <span className="badge badge-success">Active</span>
              <span className="text-muted">{[job, department].filter(Boolean).join(', ')}</span>
            </div>
          </div>
        </div>
        {viewer === 'hr' && (
          <div className="cluster">
            <button type="button" className="btn btn-primary" onClick={onChangeStructure}>
              Change job, department or manager
            </button>
            <button type="button" className="btn btn-secondary" onClick={onViewHistory}>
              View history
            </button>
          </div>
        )}
        {viewer === 'self' && (
          <div className="cluster">
            <button type="button" className="btn btn-secondary" onClick={onViewHistory}>
              View my history
            </button>
          </div>
        )}
      </div>
      {viewer === 'self' && (
        <div className="alert alert-info">
          <InfoIcon />
          <span>
            HR manages your job, department and manager. You can see the dated history of changes.
          </span>
        </div>
      )}
      {viewer === 'manager' && (
        <div className="alert alert-info">
          <InfoIcon />
          <span>
            You can see {first}&apos;s current job, department and manager. The history of changes
            is shown only to HR and the employee.
          </span>
        </div>
      )}
      <section className="card" aria-labelledby="work-details">
        <div className="card-head">
          <h2 className="card-title" id="work-details">
            Work details
          </h2>
          <span className="badge badge-neutral">
            {viewer === 'hr' ? 'Edited by HR' : 'Managed by HR'}
          </span>
        </div>
        <dl className="kv">
          <dt>Current job</dt>
          <dd>{job ?? 'Not assigned'}</dd>
          <dt>Department</dt>
          <dd>{department ?? 'Not assigned'}</dd>
          <dt>Manager</dt>
          <dd>{employee.manager?.name ?? 'Not assigned'}</dd>
        </dl>
      </section>
    </div>
  )
}
