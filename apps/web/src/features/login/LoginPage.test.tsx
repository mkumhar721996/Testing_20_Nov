import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { LoginPage } from './LoginPage'

const onSignedIn = vi.fn()
const fetchMock = vi.fn()

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('fetch', fetchMock)
})

const reply = (status: number, body: unknown) =>
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }))

async function submit(username = 'alice', password = 'pw-ok') {
  const user = userEvent.setup()
  render(<LoginPage onSignedIn={onSignedIn} />)
  if (username) await user.type(screen.getByLabelText('Username'), username)
  if (password) await user.type(screen.getByLabelText('Password'), password)
  await user.click(screen.getByRole('button', { name: 'Sign in' }))
}

it('signs in with valid credentials (AC 1)', async () => {
  reply(200, { access_token: 't' })
  await submit()
  await waitFor(() => expect(onSignedIn).toHaveBeenCalledWith('t'))
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe('/api/auth/login')
  expect(JSON.parse(init.body)).toEqual({ username: 'alice', password: 'pw-ok' })
})

it('uses a password input', () => {
  render(<LoginPage onSignedIn={onSignedIn} />)
  expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password')
})

it('shows the incorrect-credentials message on a 401 (AC 2)', async () => {
  reply(401, { detail: { code: 'invalid_credentials' } })
  await submit()
  expect(await screen.findByRole('alert')).toHaveTextContent('Username or password is incorrect')
})

it('stays on the login form and keeps the username on a 401 (AC 3)', async () => {
  reply(401, { detail: { code: 'invalid_credentials' } })
  await submit()
  await screen.findByRole('alert')
  expect(onSignedIn).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
  expect(screen.getByLabelText('Username')).toHaveValue('alice')
  expect(screen.getByLabelText('Password')).toHaveValue('')
})

it('does not report a network failure as bad credentials', async () => {
  fetchMock.mockRejectedValue(new TypeError('network'))
  await submit()
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not sign in')
  expect(screen.queryByText('Username or password is incorrect')).not.toBeInTheDocument()
  expect(onSignedIn).not.toHaveBeenCalled()
})

it('does not send empty fields', async () => {
  await submit('alice', '')
  expect(fetchMock).not.toHaveBeenCalled()
  expect(onSignedIn).not.toHaveBeenCalled()
})
