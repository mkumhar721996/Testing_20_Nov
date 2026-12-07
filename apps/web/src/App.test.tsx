import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import App from './App'
import { ApiError, login } from './api/client'

vi.mock('./api/client', async (orig) => ({
  ...(await orig<typeof import('./api/client')>()),
  login: vi.fn(),
  getDashboard: vi.fn(() => new Promise(() => {})),
  getItems: vi.fn(),
  recordMovement: vi.fn(),
}))

beforeEach(() => {
  vi.mocked(login).mockReset()
})

async function signIn() {
  const user = userEvent.setup()
  render(<App />)
  await user.type(screen.getByLabelText('Username'), 'alice')
  await user.type(screen.getByLabelText('Password'), 'pw-ok')
  await user.click(screen.getByRole('button', { name: 'Sign in' }))
}

it('shows the login form before sign-in', () => {
  render(<App />)
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Overview', hidden: true })).not.toBeInTheDocument()
})

it('shows the Dashboard after a successful sign-in (AC 1)', async () => {
  vi.mocked(login).mockResolvedValue('t')
  await signIn()
  // The nav is collapsed behind Menu below 48rem; jsdom has no CSS, so query hidden elements.
  expect(await screen.findByRole('link', { name: 'Overview', hidden: true })).toHaveAttribute('aria-current', 'page')
  expect(screen.queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument()
})

it('keeps the Dashboard hidden after a failed sign-in (AC 3)', async () => {
  vi.mocked(login).mockImplementation(async () => {
    throw new ApiError(401, 'invalid_credentials')
  })
  await signIn()
  expect(await screen.findByRole('alert')).toHaveTextContent('Username or password is incorrect')
  expect(screen.queryByRole('link', { name: 'Overview', hidden: true })).not.toBeInTheDocument()
})
