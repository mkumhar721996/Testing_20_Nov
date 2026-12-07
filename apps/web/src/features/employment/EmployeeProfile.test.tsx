import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import type { Employee } from '../../api/types'
import { EmployeeProfile } from './EmployeeProfile'

const employee = (over: Partial<Employee> = {}): Employee => ({
  id: 'e1',
  name: 'Manoj Kumhar',
  job: { id: 'j1', name: 'Senior accountant' },
  department: { id: 'd1', name: 'Engineering' },
  manager: { id: 'm1', name: 'Daniel Whitfield' },
  viewer: 'hr',
  ...over,
})

const noop = () => {}
const show = (e: Employee) =>
  render(<EmployeeProfile employee={e} onChangeStructure={noop} onViewHistory={noop} />)

it('shows the current job, one department and one manager (AC 1, 3, 6)', () => {
  show(employee())
  const details = within(screen.getByRole('region', { name: 'Work details' }))
  expect(details.getByText('Current job').nextElementSibling).toHaveTextContent('Senior accountant')
  expect(details.getByText('Engineering')).toBeInTheDocument()
  expect(details.getByText('Daniel Whitfield')).toBeInTheDocument()
  expect(details.queryByText('Finance')).toBeNull()
  expect(details.queryByText('Hannah Brooks')).toBeNull()
})

it('gives HR the change and history actions', () => {
  show(employee())
  expect(screen.getByRole('button', { name: 'Change job, department or manager' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'View history' })).toBeInTheDocument()
})

it('lets the employee see their own history but not edit (AC 9)', () => {
  show(employee({ viewer: 'self' }))
  expect(screen.getByRole('button', { name: 'View my history' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Change job, department or manager' })).toBeNull()
})

it('gives a manager no history entry point (AC 10)', () => {
  show(employee({ viewer: 'manager' }))
  expect(screen.queryByRole('button', { name: /history/i })).toBeNull()
  expect(screen.getByText(/shown only to HR and the employee/)).toBeInTheDocument()
})
