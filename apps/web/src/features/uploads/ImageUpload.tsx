import { useState } from 'react'
import type { ChangeEvent } from 'react'
import { ApiError, uploadImage } from '../../api/client'
import type { UploadedImage } from '../../api/types'
import { FILE_SIZE_ERROR, FILE_TYPE_ERROR, validateImageFile } from './validateImageFile'

type Props = { onUploaded?: (u: UploadedImage) => void }

const GENERIC_ERROR = 'The image could not be uploaded. Check your connection, then try again.'

function messageFor(err: unknown): string {
  if (err instanceof ApiError && err.code === 'file_type_not_allowed') return FILE_TYPE_ERROR
  if (err instanceof ApiError && err.code === 'file_too_large') return FILE_SIZE_ERROR
  return GENERIC_ERROR
}

export function ImageUpload({ onUploaded }: Props) {
  const [error, setError] = useState<string>()
  const [uploaded, setUploaded] = useState<string>()

  async function onChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setUploaded(undefined)
    const invalid = validateImageFile(file)
    if (invalid) {
      setError(invalid)
      return
    }
    try {
      const result = await uploadImage(file)
      setError(undefined)
      setUploaded(result.filename)
      onUploaded?.(result)
    } catch (err) {
      setError(messageFor(err))
    }
  }

  return (
    <div className="field">
      <label className="field-label" htmlFor="image-upload">
        Image
      </label>
      <input
        id="image-upload"
        type="file"
        accept=".jpg,.jpeg,.png,image/jpeg,image/png"
        className={`input${error ? ' is-invalid' : ''}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={`image-upload-hint${error ? ' image-upload-err' : ''}`}
        onChange={onChange}
      />
      {error && (
        <span className="field-error" id="image-upload-err" role="alert">
          {error}
        </span>
      )}
      <span className="field-hint" id="image-upload-hint">
        JPG or PNG, up to 5 MB.
      </span>
      {uploaded && <p role="status">Uploaded {uploaded}.</p>}
    </div>
  )
}
