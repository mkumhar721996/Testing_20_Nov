import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import App from './App'
import { login } from './api/client'

vi.mock('./api/client', () => ({
  getDashboard: vi.fn(() => new Promise(() => {})),
  getItems: vi.fn(),
  recordMovement: vi.fn(),
  login: vi.fn(),
  ApiError: class extends Error {},
}))

afterEach(() => window.history.pushState({}, '', '/'))

it('marks Overview as the current page', () => {
  render(<App />)
  // The nav is collapsed behind Menu below 48rem; jsdom has no CSS, so query hidden elements.
  expect(screen.getByRole('link', { name: 'Overview', hidden: true })).toHaveAttribute('aria-current', 'page')
})

it('redirects to the dashboard after a successful login', async () => {
  vi.mocked(login).mockResolvedValue()
  window.history.pushState({}, '', '/login')
  const user = userEvent.setup()
  render(<App />)
  await user.type(screen.getByLabelText('Email'), 'a@x.com')
  await user.type(screen.getByLabelText('Password'), 'pw')
  await user.click(screen.getByRole('button', { name: 'Sign in' }))
  await waitFor(() => expect(window.location.pathname).toBe('/'))
  expect(await screen.findByRole('link', { name: 'Overview', hidden: true })).toHaveAttribute('aria-current', 'page')
  expect(screen.queryByLabelText('Password')).not.toBeInTheDocument()
})
