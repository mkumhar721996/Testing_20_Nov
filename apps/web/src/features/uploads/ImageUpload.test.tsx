import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { ApiError, uploadImage } from '../../api/client'
import { ImageUpload } from './ImageUpload'
import { FILE_SIZE_ERROR, FILE_TYPE_ERROR } from './validateImageFile'

vi.mock('../../api/client', async (orig) => ({
  ...(await orig<typeof import('../../api/client')>()),
  uploadImage: vi.fn(),
}))

const MB = 1024 * 1024
const file = (name: string, size: number, type: string) =>
  new File([new Uint8Array(size)], name, { type })

async function upload(f: File) {
  const user = userEvent.setup({ applyAccept: false })
  await user.upload(screen.getByLabelText('Image'), f)
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(uploadImage).mockImplementation(async (f) => ({
    filename: f.name,
    content_type: f.type,
    size: f.size,
  }))
  render(<ImageUpload />)
})

it('shows the type error next to the control and does not call the API', async () => {
  await upload(file('a.pdf', 1, 'application/pdf'))
  expect(screen.getByRole('alert')).toHaveTextContent(FILE_TYPE_ERROR)
  expect(screen.getByLabelText('Image')).toHaveAttribute(
    'aria-describedby',
    expect.stringContaining('image-upload-err'),
  )
  expect(uploadImage).not.toHaveBeenCalled()
})

it('shows the size error for a 6 MB jpg', async () => {
  await upload(file('a.jpg', 6 * MB, 'image/jpeg'))
  expect(screen.getByRole('alert')).toHaveTextContent(FILE_SIZE_ERROR)
  expect(uploadImage).not.toHaveBeenCalled()
})

it('uploads a 1 MB png and a .jpeg', async () => {
  await upload(file('a.png', MB, 'image/png'))
  expect(await screen.findByRole('status')).toHaveTextContent('Uploaded a.png.')
  await upload(file('a.jpeg', MB, 'image/jpeg'))
  expect(await screen.findByText('Uploaded a.jpeg.')).toBeInTheDocument()
  expect(uploadImage).toHaveBeenCalledTimes(2)
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('shows the type error when the API rejects a renamed file', async () => {
  vi.mocked(uploadImage).mockRejectedValue(new ApiError(415, 'file_type_not_allowed'))
  await upload(file('a.jpg', MB, 'image/jpeg'))
  expect(await screen.findByRole('alert')).toHaveTextContent(FILE_TYPE_ERROR)
})

it('shows the size error when the API rejects a large file', async () => {
  vi.mocked(uploadImage).mockRejectedValue(new ApiError(413, 'file_too_large'))
  await upload(file('a.jpg', MB, 'image/jpeg'))
  expect(await screen.findByRole('alert')).toHaveTextContent(FILE_SIZE_ERROR)
})

it('shows a generic error for other failures', async () => {
  vi.mocked(uploadImage).mockRejectedValue(new ApiError(500))
  await upload(file('a.jpg', MB, 'image/jpeg'))
  expect(await screen.findByRole('alert')).toHaveTextContent('The image could not be uploaded.')
})
