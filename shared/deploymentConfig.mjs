export const apiBaseUrlVariable = 'VITE_API_BASE_URL'
export const corsOriginsVariable = 'CORS_ORIGINS'
export const localApiBaseUrl = 'http://localhost:3000'
export const localFrontendOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173']

export function normalizeBaseUrl(value = '') {
  return String(value).trim().replace(/\/+$/, '')
}

export function getApiBaseUrl(environment = {}) {
  const configuredUrl = normalizeBaseUrl(environment[apiBaseUrlVariable])
  if (configuredUrl) return configuredUrl
  return environment.DEV ? localApiBaseUrl : ''
}

export function buildApiUrl(path, environment = {}) {
  if (/^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(path) || /^(?:data|blob):/i.test(path)) return path
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  return `${getApiBaseUrl(environment)}${normalizedPath}`
}

export function getCorsOrigins(environment = {}) {
  const configuredOrigins = environment[corsOriginsVariable]
  if (typeof configuredOrigins !== 'string' || !configuredOrigins.trim()) {
    return [...localFrontendOrigins]
  }
  return configuredOrigins.split(',').map((origin) => origin.trim()).filter(Boolean)
}
