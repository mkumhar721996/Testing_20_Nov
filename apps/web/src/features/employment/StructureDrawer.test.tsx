import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import {
  ApiError,
  getDepartments,
  getJobs,
  getManagers,
  saveStructure,
} from '../../api/client'
import type { Employee } from '../../api/types'
import { StructureDrawer } from './StructureDrawer'

vi.mock('../../api/client', async (orig) => ({
  ...(await orig<typeof import('../../api/client')>()),
  getJobs: vi.fn(),
  getDepartments: vi.fn(),
  getManagers: vi.fn(),
  saveStructure: vi.fn(),
}))

const employee: Employee = {
  id: 'e1',
  name: 'Manoj Kumhar',
  job: { id: 'j1', name: 'Accountant' },
  department: { id: 'd1', name: 'Finance' },
  manager: { id: 'm1', name: 'Hannah Brooks' },
  viewer: 'hr',
}
const onClose = vi.fn()
const onSaved = vi.fn()

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getJobs).mockResolvedValue([
    { id: 'j1', name: 'Accountant' },
    { id: 'j2', name: 'Senior accountant' },
  ])
  vi.mocked(getDepartments).mockResolvedValue([
    { id: 'd1', name: 'Finance' },
    { id: 'd2', name: 'Engineering' },
  ])
  vi.mocked(getManagers).mockResolvedValue([
    { id: 'm1', name: 'Hannah Brooks' },
    { id: 'm2', name: 'Daniel Whitfield' },
  ])
  vi.mocked(saveStructure).mockResolvedValue()
})

async function open(emp: Employee = employee) {
  const user = userEvent.setup()
  render(<StructureDrawer employee={emp} onClose={onClose} onSaved={onSaved} />)
  await screen.findByRole('option', { name: 'Senior accountant' })
  return user
}
const save = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole('button', { name: 'Save changes' }))

it('lists departments as a single level (AC 4)', async () => {
  await open()
  const select = screen.getByLabelText('Department')
  expect(select.closest('aside')!.querySelector('optgroup')).toBeNull()
  const names = Array.from(select.querySelectorAll('option'))
    .map((o) => o.textContent)
    .slice(1)
  expect(names).toEqual(['Finance', 'Engineering'])
})

it.each([
  ['Job', 'Choose a job.'],
  ['Department', "Choose a department. The record can't be saved without one."],
  ['Manager', "Choose a manager. The record can't be saved without one."],
])('refuses a save with no %s (AC 2, 5, 10)', async (label, message) => {
  const user = await open()
  await user.selectOptions(screen.getByLabelText(label), '')
  await save(user)
  expect(screen.getByText(message)).toBeInTheDocument()
  expect(screen.getByLabelText(label)).toHaveAttribute('aria-invalid', 'true')
  expect(saveStructure).not.toHaveBeenCalled()
})

it('asks for the effective date when something changed (AC 7)', async () => {
  const user = await open()
  await user.selectOptions(screen.getByLabelText('Department'), 'd2')
  await save(user)
  expect(screen.getByText('Enter the date the change takes effect.')).toBeInTheDocument()
  expect(saveStructure).not.toHaveBeenCalled()
})

it('saves the chosen values with the effective date (AC 3, 6, 7)', async () => {
  const user = await open()
  await user.selectOptions(screen.getByLabelText('Department'), 'd2')
  await user.selectOptions(screen.getByLabelText('Manager'), 'm2')
  await user.type(screen.getByLabelText('Effective date'), '2024-03-01')
  await save(user)
  expect(saveStructure).toHaveBeenCalledWith('e1', {
    jobId: 'j1',
    departmentId: 'd2',
    managerId: 'm2',
    effectiveDate: '2024-03-01',
  })
  expect(onSaved).toHaveBeenCalledWith('2024-03-01')
  expect(onClose).toHaveBeenCalled()
})

it('saves a first job assignment without a date (AC 1)', async () => {
  const user = await open({ ...employee, job: null })
  await user.selectOptions(screen.getByLabelText('Job'), 'j2')
  await save(user)
  expect(saveStructure).toHaveBeenCalled()
})

it('warns when nothing has changed', async () => {
  const user = await open()
  await save(user)
  expect(screen.getByText(/Nothing has changed/)).toBeInTheDocument()
  expect(saveStructure).not.toHaveBeenCalled()
})

it('maps a server 422 onto the field', async () => {
  vi.mocked(saveStructure).mockRejectedValue(new ApiError(422, 'invalid_structure', undefined, { department_id: 'unknown' }))
  const user = await open()
  await user.selectOptions(screen.getByLabelText('Department'), 'd2')
  await user.type(screen.getByLabelText('Effective date'), '2024-03-01')
  await save(user)
  expect(
    await screen.findByText("Choose a department. The record can't be saved without one."),
  ).toBeInTheDocument()
  expect(onClose).not.toHaveBeenCalled()
})

it('is an accessible dialog that closes on Escape', async () => {
  const user = await open()
  expect(screen.getByRole('dialog', { name: 'Change job, department or manager' })).toBeInTheDocument()
  await user.keyboard('{Escape}')
  expect(onClose).toHaveBeenCalled()
})
