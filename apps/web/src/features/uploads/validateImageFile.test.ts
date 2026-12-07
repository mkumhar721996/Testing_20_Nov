import { expect, it } from 'vitest'
import { FILE_SIZE_ERROR, FILE_TYPE_ERROR, validateImageFile } from './validateImageFile'

const MB = 1024 * 1024

it('accepts 1 MB jpg, png and jpeg', () => {
  for (const name of ['a.jpg', 'a.png', 'a.jpeg', 'A.JPG']) {
    expect(validateImageFile({ name, size: MB })).toBeUndefined()
  }
})

it('rejects other types', () => {
  expect(validateImageFile({ name: 'a.pdf', size: MB })).toBe(FILE_TYPE_ERROR)
  expect(validateImageFile({ name: 'jpg', size: MB })).toBe(FILE_TYPE_ERROR)
})

it('checks the type before the size', () => {
  expect(validateImageFile({ name: 'a.pdf', size: 6 * MB })).toBe(FILE_TYPE_ERROR)
})

it('enforces the 5 MB boundary', () => {
  expect(validateImageFile({ name: 'a.jpg', size: 5_242_880 })).toBeUndefined()
  expect(validateImageFile({ name: 'a.jpg', size: 5_242_881 })).toBe(FILE_SIZE_ERROR)
  expect(validateImageFile({ name: 'a.jpg', size: 6 * MB })).toBe(FILE_SIZE_ERROR)
})
