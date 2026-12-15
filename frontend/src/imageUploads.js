import { apiFetch } from './controllers/apiController.js'

export const maximumImageBytes = 2 * 1024 * 1024
export const maximumImagesPerProfile = 5
export const acceptedImageTypes = ['image/jpeg', 'image/png', 'image/svg+xml', 'image/webp']

export function validateImageFile(file) {
  if (!acceptedImageTypes.includes(file.type)) return 'Choose a JPEG/JPG, PNG, SVG, or WebP image.'
  if (file.size > maximumImageBytes) return 'Each image must be smaller than 2 MB.'
  return ''
}

function readImageAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => {
      const result = String(reader.result ?? '')
      const separator = result.indexOf(',')
      if (separator < 0) reject(new Error('The image file could not be read.'))
      else resolve(result.slice(separator + 1))
    }, { once: true })
    reader.addEventListener('error', () => reject(new Error('The image file could not be read.')), { once: true })
    reader.readAsDataURL(file)
  })
}

export async function uploadImage(file) {
  const validationError = validateImageFile(file)
  if (validationError) throw new Error(validationError)
  const response = await apiFetch('/api/images', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: file.name,
      mimeType: file.type,
      contentBase64: await readImageAsBase64(file),
    }),
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error ?? 'Could not upload the image.')
  return data.imageUrl
}

export async function deleteImage(imageUrl) {
  if (!/^\/api\/images\/[a-f0-9]{24}$/i.test(imageUrl)) return
  const response = await apiFetch(imageUrl, {
    method: 'DELETE',
  })
  if (response.status === 404) return
  const data = await response.json()
  if (!response.ok) throw new Error(data.error ?? 'Could not delete the image.')
}
