import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import {
  ApiError,
  getDepartments,
  getJobs,
  getManagers,
  saveStructure,
} from '../../api/client'
import type { Employee, NamedRef } from '../../api/types'
import { InfoIcon } from './EmployeeProfile'
import './employment.css'

type Props = { employee: Employee; onClose: () => void; onSaved: (effectiveDate: string) => void }

type Field = 'job' | 'department' | 'manager' | 'date'
type Errors = Partial<Record<Field, string>>

const FOCUSABLE = 'button:not(:disabled), select:not(:disabled), input:not(:disabled)'

const MESSAGES: Record<Field, string> = {
  job: 'Choose a job.',
  department: "Choose a department. The record can't be saved without one.",
  manager: "Choose a manager. The record can't be saved without one.",
  date: 'Enter the date the change takes effect.',
}

const SERVER_FIELD: Record<string, Field> = {
  job_id: 'job',
  department_id: 'department',
  manager_id: 'manager',
  effective_date: 'date',
}

export function StructureDrawer({ employee, onClose, onSaved }: Props) {
  const [jobs, setJobs] = useState<NamedRef[]>([])
  const [departments, setDepartments] = useState<NamedRef[]>([])
  const [managers, setManagers] = useState<NamedRef[]>([])
  const [loadFailed, setLoadFailed] = useState(false)
  const [jobId, setJobId] = useState(employee.job?.id ?? '')
  const [departmentId, setDepartmentId] = useState(employee.department?.id ?? '')
  const [managerId, setManagerId] = useState(employee.manager?.id ?? '')
  const [date, setDate] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [unchanged, setUnchanged] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)

  const drawerRef = useRef<HTMLElement>(null)
  const refs = {
    job: useRef<HTMLSelectElement>(null),
    department: useRef<HTMLSelectElement>(null),
    manager: useRef<HTMLSelectElement>(null),
    date: useRef<HTMLInputElement>(null),
  }

  const loadChoices = useCallback(() => {
    setLoadFailed(false)
    Promise.all([getJobs(), getDepartments(), getManagers()]).then(
      ([j, d, m]) => {
        setJobs(j)
        setDepartments(d)
        setManagers(m)
      },
      () => setLoadFailed(true),
    )
  }, [])

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    loadChoices()
    refs.job.current?.focus()
    return () => opener?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadChoices])

  function dismiss() {
    if (!saving) onClose()
  }

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (e.key === 'Escape') {
      dismiss()
      return
    }
    if (e.key !== 'Tab' || !drawerRef.current) return
    const focusable = drawerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  function show(found: Errors) {
    setErrors(found)
    const firstBad = (['job', 'department', 'manager', 'date'] as Field[]).find((f) => found[f])
    if (firstBad) refs[firstBad].current?.focus()
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (saving) return
    setSaveFailed(false)
    setUnchanged(false)
    const missing: Errors = {}
    if (!jobId) missing.job = MESSAGES.job
    if (!departmentId) missing.department = MESSAGES.department
    if (!managerId) missing.manager = MESSAGES.manager
    if (Object.keys(missing).length) return show(missing)

    const changed =
      jobId !== employee.job?.id ||
      departmentId !== employee.department?.id ||
      managerId !== employee.manager?.id
    if (!changed) {
      setErrors({})
      setUnchanged(true)
      return
    }
    // Recording a first assignment needs no date; the API enforces that, so only ask for a change.
    const isChange =
      (employee.job && jobId !== employee.job.id) ||
      (employee.department && departmentId !== employee.department.id) ||
      (employee.manager && managerId !== employee.manager.id)
    if (isChange && !date) return show({ date: MESSAGES.date })
    setErrors({})

    setSaving(true)
    try {
      await saveStructure(employee.id, { jobId, departmentId, managerId, effectiveDate: date })
    } catch (err) {
      setSaving(false)
      const fieldErrors = err instanceof ApiError ? err.fieldErrors : undefined
      if (fieldErrors) {
        if (fieldErrors.form) {
          setUnchanged(true)
          return
        }
        const mapped: Errors = {}
        for (const [key, field] of Object.entries(SERVER_FIELD)) {
          if (fieldErrors[key]) mapped[field] = MESSAGES[field]
        }
        if (Object.keys(mapped).length) return show(mapped)
      }
      setSaveFailed(true)
      return
    }
    onSaved(date)
    onClose()
  }

  const select = (
    field: 'job' | 'department' | 'manager',
    id: string,
    label: string,
    placeholder: string,
    value: string,
    setValue: (v: string) => void,
    options: NamedRef[],
    hint?: string,
  ) => {
    const describedBy = [hint ? `s-${field}-hint` : '', errors[field] ? `s-${field}-err` : '']
      .filter(Boolean)
      .join(' ')
    return (
      <div className="field">
        <label className="field-label" htmlFor={id}>
          {label}
        </label>
        <select
          ref={refs[field]}
          className={`select${errors[field] ? ' is-invalid' : ''}`}
          id={id}
          value={value}
          aria-invalid={errors[field] ? true : undefined}
          aria-describedby={describedBy || undefined}
          onChange={(e) => setValue(e.target.value)}
        >
          <option value="">{placeholder}</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
        {hint && (
          <span className="field-hint" id={`s-${field}-hint`}>
            {hint}
          </span>
        )}
        {errors[field] && (
          <span className="field-error" id={`s-${field}-err`} role="alert">
            {errors[field]}
          </span>
        )}
      </div>
    )
  }

  return (
    <>
      <div className="backdrop" onClick={dismiss} />
      <aside
        ref={drawerRef}
        className="drawer"
        id="structure-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="structure-title"
        onKeyDown={onKeyDown}
      >
        <div className="drawer-head">
          <h2 id="structure-title">Change job, department or manager</h2>
          <button type="button" className="btn btn-ghost btn-icon" aria-label="Close" onClick={dismiss}>
            <svg className="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>
        <form className="stack" noValidate onSubmit={onSubmit}>
          {unchanged && (
            <div className="alert alert-warning" role="alert">
              <InfoIcon />
              <span>Nothing has changed. Pick a different job, department or manager, then save.</span>
            </div>
          )}
          {saveFailed && (
            <div className="alert alert-danger" role="alert">
              <div>
                <strong>The changes could not be saved.</strong>
                <span>Check your connection, then try again. The record has not changed.</span>
              </div>
            </div>
          )}
          {loadFailed && (
            <div className="alert alert-danger" role="alert">
              <div>
                <strong>The choices could not be loaded.</strong>
                <div className="error-actions">
                  <button type="button" className="btn btn-secondary" onClick={loadChoices}>
                    Try again
                  </button>
                </div>
              </div>
            </div>
          )}
          {select('job', 's-job', 'Job', 'Choose a job', jobId, setJobId, jobs)}
          {select(
            'department',
            's-department',
            'Department',
            'Choose a department',
            departmentId,
            setDepartmentId,
            departments,
            'One department only. The list is a single level with no sub-departments.',
          )}
          {select(
            'manager',
            's-manager',
            'Manager',
            'Choose a manager',
            managerId,
            setManagerId,
            managers,
            'One manager only.',
          )}
          <div className="field">
            <label className="field-label" htmlFor="s-date">
              Effective date
            </label>
            <input
              ref={refs.date}
              className={`input${errors.date ? ' is-invalid' : ''}`}
              id="s-date"
              type="date"
              value={date}
              aria-invalid={errors.date ? true : undefined}
              aria-describedby={`s-date-hint${errors.date ? ' s-date-err' : ''}`}
              onChange={(e) => setDate(e.target.value)}
            />
            <span className="field-hint" id="s-date-hint">
              The date the change takes effect. It is recorded in the history for each field you change.
            </span>
            {errors.date && (
              <span className="field-error" id="s-date-err" role="alert">
                {errors.date}
              </span>
            )}
          </div>
          <div className="dd-actions">
            <button type="submit" className="btn btn-primary" aria-disabled={saving}>
              {saving ? 'Saving…' : 'Save changes'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={dismiss}>
              Cancel
            </button>
          </div>
        </form>
      </aside>
    </>
  )
}
