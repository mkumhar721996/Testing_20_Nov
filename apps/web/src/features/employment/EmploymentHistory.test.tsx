import { render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { ApiError, getEmploymentHistory } from '../../api/client'
import type { Employee, HistoryEntry } from '../../api/types'
import { EmploymentHistory } from './EmploymentHistory'

vi.mock('../../api/client', async (orig) => ({
  ...(await orig<typeof import('../../api/client')>()),
  getEmploymentHistory: vi.fn(),
}))

const employee = (viewer: Employee['viewer']): Employee => ({
  id: 'e1',
  name: 'Manoj Kumhar',
  job: null,
  department: null,
  manager: null,
  viewer,
})

const entry = (over: Partial<HistoryEntry>): HistoryEntry => ({
  id: 'h1',
  field: 'manager',
  from_name: 'Hannah Brooks',
  to_name: 'Daniel Whitfield',
  effective_date: '2024-03-01',
  recorded_at: '2024-03-01T10:00:00Z',
  ...over,
})

const noop = () => {}
const show = (viewer: Employee['viewer']) =>
  render(<EmploymentHistory employee={employee(viewer)} onChangeStructure={noop} onBack={noop} />)

beforeEach(() => vi.resetAllMocks())

it.each([
  ['job', 'Job'],
  ['department', 'Department'],
  ['manager', 'Manager'],
] as const)('shows a %s change with its effective date (AC 8)', async (field, badge) => {
  vi.mocked(getEmploymentHistory).mockResolvedValue([entry({ field })])
  show('hr')
  expect(await screen.findByText('1 March 2024')).toBeInTheDocument()
  expect(screen.getByText(badge)).toBeInTheDocument()
  expect(screen.getByText('(was Hannah Brooks)')).toBeInTheDocument()
})

it('shows the employee their own history with dates (AC 9)', async () => {
  vi.mocked(getEmploymentHistory).mockResolvedValue([entry({})])
  show('self')
  expect(await screen.findByText('1 March 2024')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Change job, department or manager' })).toBeNull()
})

it('keeps the order the API sends, newest first', async () => {
  vi.mocked(getEmploymentHistory).mockResolvedValue([
    entry({ id: 'a', effective_date: '2024-03-01' }),
    entry({ id: 'b', effective_date: '2023-09-01' }),
  ])
  show('hr')
  const times = await screen.findAllByRole('time')
  expect(times.map((t) => t.textContent)).toEqual(['1 March 2024', '1 September 2023'])
})

it('says nothing was recorded yet and offers HR the first change', async () => {
  vi.mocked(getEmploymentHistory).mockResolvedValue([])
  show('hr')
  expect(await screen.findByText('No changes recorded yet')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Change job, department or manager' })).toBeInTheDocument()
})

it('shows no list and never asks the API when the viewer is a manager (AC 10)', () => {
  show('manager')
  expect(screen.getByText("Employment history isn't available to you")).toBeInTheDocument()
  expect(screen.queryByRole('list')).toBeNull()
  expect(getEmploymentHistory).not.toHaveBeenCalled()
})

it('shows the not-available message when the API answers 403', async () => {
  vi.mocked(getEmploymentHistory).mockRejectedValue(new ApiError(403))
  show('self')
  expect(await screen.findByText("Employment history isn't available to you")).toBeInTheDocument()
})

it('shows a retryable error when loading fails', async () => {
  vi.mocked(getEmploymentHistory).mockRejectedValue(new ApiError(500))
  show('hr')
  expect(await screen.findByText("We couldn't load the history.")).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
})
