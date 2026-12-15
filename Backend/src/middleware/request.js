import { createHash } from 'node:crypto'

export class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export async function readJsonBody(request, maximumBytes = 16 * 1024) {
  const contentType = request.headers['content-type'] ?? ''
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    throw new RequestError(415, 'Send form data as JSON.')
  }

  const chunks = []
  let totalBytes = 0
  for await (const chunk of request) {
    totalBytes += chunk.length
    if (totalBytes > maximumBytes) {
      throw new RequestError(413, 'The submitted form is too large.')
    }
    chunks.push(chunk)
  }

  let value
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new RequestError(400, 'Enter valid form data.')
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new RequestError(400, 'Enter valid form data.')
  }
  return value
}

export function getCookie(request, name) {
  const cookieHeader = request.headers.cookie ?? ''
  const cookie = cookieHeader.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
  return cookie?.slice(name.length + 1) ?? ''
}

export function tokenDigest(token) {
  return createHash('sha256').update(token).digest('hex')
}

export function sessionCookie(token, secure) {
  const flags = ['Path=/', 'HttpOnly', `SameSite=${secure ? 'None' : 'Lax'}`, `Max-Age=${7 * 24 * 60 * 60}`]
  if (secure) flags.push('Secure')
  return `food_session=${token}; ${flags.join('; ')}`
}

export function clearedSessionCookie(secure) {
  const flags = ['Path=/', 'HttpOnly', `SameSite=${secure ? 'None' : 'Lax'}`, 'Max-Age=0']
  if (secure) flags.push('Secure')
  return `food_session=; ${flags.join('; ')}`
}
