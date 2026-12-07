import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import App from './App'

vi.mock('./api/client', () => ({
  getDashboard: vi.fn(() => new Promise(() => {})),
  getItems: vi.fn(),
  recordMovement: vi.fn(),
  getEmployee: vi.fn(() => new Promise(() => {})),
  getEmploymentHistory: vi.fn(),
  getJobs: vi.fn(),
  getDepartments: vi.fn(),
  getManagers: vi.fn(),
  saveStructure: vi.fn(),
}))

// The nav is collapsed behind Menu below 48rem; jsdom has no CSS, so query hidden elements.
const link = (name: string) => screen.getByRole('link', { name, hidden: true })

it('marks Overview as the current page', () => {
  render(<App />)
  expect(link('Overview')).toHaveAttribute('aria-current', 'page')
})

it('marks Items as the current page once selected and asks for an employee', async () => {
  render(<App />)
  await userEvent.click(link('Items'))
  expect(link('Items')).toHaveAttribute('aria-current', 'page')
  expect(link('Overview')).not.toHaveAttribute('aria-current')
  expect(screen.getByText('Choose an employee')).toBeInTheDocument()
})
