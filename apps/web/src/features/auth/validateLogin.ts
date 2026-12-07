export type LoginDraft = { email: string; password: string }
export type LoginErrors = { email?: string; password?: string }

export function validateLogin(v: LoginDraft): LoginErrors {
  const errors: LoginErrors = {}
  if (v.email.trim() === '') errors.email = 'Enter your email address.'
  if (v.password === '') errors.password = 'Enter your password.'
  return errors
}
