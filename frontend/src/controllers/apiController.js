import { buildApiUrl } from '../../../shared/deploymentConfig.mjs'

export function apiUrl(path) {
  return buildApiUrl(path, import.meta.env)
}

export function apiFetch(path, options = {}) {
  return fetch(apiUrl(path), { ...options, credentials: 'include' })
}
