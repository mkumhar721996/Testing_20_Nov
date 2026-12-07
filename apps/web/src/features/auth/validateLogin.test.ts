import { expect, it } from 'vitest'
import { validateLogin } from './validateLogin'

it('flags an empty or whitespace-only email and an empty password', () => {
  expect(validateLogin({ email: '  ', password: '' })).toEqual({
    email: 'Enter your email address.',
    password: 'Enter your password.',
  })
})

it('flags only the empty field', () => {
  expect(validateLogin({ email: 'a@x.com', password: '' })).toEqual({ password: 'Enter your password.' })
  expect(validateLogin({ email: '', password: 'pw' })).toEqual({ email: 'Enter your email address.' })
})

it('does not trim the password', () => {
  expect(validateLogin({ email: 'a@x.com', password: ' ' })).toEqual({})
})

it('accepts a filled form', () => {
  expect(validateLogin({ email: 'a@x.com', password: 'pw' })).toEqual({})
})
