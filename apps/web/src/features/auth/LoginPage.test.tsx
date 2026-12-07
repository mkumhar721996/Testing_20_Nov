import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { ApiError, login } from '../../api/client'
import { LoginPage } from './LoginPage'

vi.mock('../../api/client', async (orig) => ({
  ...(await orig<typeof import('../../api/client')>()),
  login: vi.fn(),
}))

const onLoggedIn = vi.fn()

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(login).mockResolvedValue()
})

async function fill(email: string, password: string) {
  const user = userEvent.setup()
  render(<LoginPage onLoggedIn={onLoggedIn} />)
  if (email) await user.type(screen.getByLabelText('Email'), email)
  if (password) await user.type(screen.getByLabelText('Password'), password)
  await user.click(screen.getByRole('button', { name: 'Sign in' }))
}

it('logs in with the entered credentials and calls onLoggedIn', async () => {
  await fill('a@x.com', 'pw')
  await waitFor(() => expect(login).toHaveBeenCalledWith('a@x.com', 'pw'))
  await waitFor(() => expect(onLoggedIn).toHaveBeenCalled())
})

it('shows the credentials message when the login is rejected', async () => {
  vi.mocked(login).mockRejectedValue(new ApiError(401, 'invalid_credentials'))
  await fill('a@x.com', 'wrong')
  expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect')
  expect(onLoggedIn).not.toHaveBeenCalled()
})

it('does not report a service fault as bad credentials', async () => {
  vi.mocked(login).mockRejectedValue(new ApiError(503, 'identity_unavailable'))
  await fill('a@x.com', 'pw')
  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent('Sign-in is unavailable. Try again shortly.')
  expect(alert).not.toHaveTextContent('Email or password is incorrect')
  expect(onLoggedIn).not.toHaveBeenCalled()
})

it.each([
  ['email empty', '', 'pw'],
  ['password empty', 'a@x.com', ''],
  ['both empty', '', ''],
])('does not submit when %s', async (_name, email, password) => {
  await fill(email, password)
  expect(login).not.toHaveBeenCalled()
  expect(onLoggedIn).not.toHaveBeenCalled()
})

it('shows a message next to each empty field', async () => {
  await fill('', '')
  expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('Enter your email address.')
  expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('Enter your password.')
  expect(screen.getByLabelText('Email')).toHaveFocus()
})

it('shows only the password message when only the password is empty', async () => {
  await fill('a@x.com', '')
  expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('Enter your password.')
  expect(screen.getByLabelText('Email')).not.toHaveAccessibleDescription()
})
