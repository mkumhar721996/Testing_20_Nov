import { useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, login } from '../../api/client'

type Props = { onSignedIn: (token: string) => void }

type Failure = 'invalid' | 'other' | null

export function LoginPage({ onSignedIn }: Props) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [failure, setFailure] = useState<Failure>(null)
  const [submitting, setSubmitting] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (submitting || !username || !password) return
    setSubmitting(true)
    setFailure(null)
    try {
      const token = await login(username, password)
      onSignedIn(token)
    } catch (err) {
      setPassword('')
      setFailure(err instanceof ApiError && err.status === 401 ? 'invalid' : 'other')
      setSubmitting(false)
    }
  }

  return (
    <main className="container stack">
      <h1>Sign in</h1>
      <form className="stack" noValidate onSubmit={onSubmit}>
        {failure && (
          <div className="alert alert-danger" role="alert">
            <div>
              <strong>
                {failure === 'invalid'
                  ? 'Username or password is incorrect'
                  : 'Could not sign in, try again'}
              </strong>
            </div>
          </div>
        )}
        <div className="field">
          <label className="field-label" htmlFor="login-username">
            Username
          </label>
          <input
            className="input"
            id="login-username"
            type="text"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="login-password">
            Password
          </label>
          <input
            className="input"
            id="login-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          Sign in
        </button>
      </form>
    </main>
  )
}
