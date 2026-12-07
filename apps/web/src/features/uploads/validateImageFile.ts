export const MAX_IMAGE_BYTES = 5 * 1024 * 1024 // 5,242,880
export const FILE_TYPE_ERROR = 'This file type is not allowed. Upload a JPG or PNG image.'
export const FILE_SIZE_ERROR = 'This file size is not allowed. The maximum is 5 MB.'

const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png']

// Convenience check only: the Core API re-checks type, content and size.
export function validateImageFile(file: { name: string; size: number }): string | undefined {
  const name = file.name.toLowerCase()
  if (!ALLOWED_EXTENSIONS.some((ext) => name.endsWith(ext))) return FILE_TYPE_ERROR
  if (file.size > MAX_IMAGE_BYTES) return FILE_SIZE_ERROR
  return undefined
}
