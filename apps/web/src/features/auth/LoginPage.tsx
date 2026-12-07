import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, login } from '../../api/client'
import { validateLogin } from './validateLogin'
import type { LoginErrors } from './validateLogin'

type Failure = 'rejected' | 'unavailable' | null

export function LoginPage({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<LoginErrors>({})
  const [failure, setFailure] = useState<Failure>(null)
  const [submitting, setSubmitting] = useState(false)
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setFailure(null)
    const found = validateLogin({ email, password })
    setErrors(found)
    if (found.email || found.password) {
      ;(found.email ? emailRef : passwordRef).current?.focus()
      return
    }
    setSubmitting(true)
    try {
      await login(email.trim(), password)
      onLoggedIn()
    } catch (err) {
      setFailure(err instanceof ApiError && err.status === 401 ? 'rejected' : 'unavailable')
      setSubmitting(false)
    }
  }

  return (
    <div className="container">
      <div className="card">
        <h1 className="card-title">Sign in</h1>
        <form className="stack" noValidate onSubmit={onSubmit}>
          {failure && (
            <div className="alert alert-danger" role="alert">
              {failure === 'rejected'
                ? 'Email or password is incorrect'
                : 'Sign-in is unavailable. Try again shortly.'}
            </div>
          )}
          <div className="field">
            <label className="field-label" htmlFor="login-email">
              Email
            </label>
            <input
              ref={emailRef}
              id="login-email"
              type="email"
              autoComplete="email"
              className={`input${errors.email ? ' is-invalid' : ''}`}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={errors.email ? 'login-email-err' : undefined}
            />
            {errors.email && (
              <p className="field-error" id="login-email-err">
                {errors.email}
              </p>
            )}
          </div>
          <div className="field">
            <label className="field-label" htmlFor="login-password">
              Password
            </label>
            <input
              ref={passwordRef}
              id="login-password"
              type="password"
              autoComplete="current-password"
              className={`input${errors.password ? ' is-invalid' : ''}`}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={errors.password ? true : undefined}
              aria-describedby={errors.password ? 'login-password-err' : undefined}
            />
            {errors.password && (
              <p className="field-error" id="login-password-err">
                {errors.password}
              </p>
            )}
          </div>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            Sign in
          </button>
        </form>
      </div>
    </div>
  )
}
