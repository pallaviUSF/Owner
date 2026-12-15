import { dirname } from 'node:path'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import { apiBaseUrlVariable, getApiBaseUrl } from '../shared/deploymentConfig.mjs'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, dirname(fileURLToPath(import.meta.url)), '')
  const apiBaseUrl = getApiBaseUrl({
    [apiBaseUrlVariable]: env[apiBaseUrlVariable],
    DEV: mode === 'development',
  })
  const apiUrl = apiBaseUrl ? new URL(apiBaseUrl) : null
  const isLoopbackApi = ['localhost', '127.0.0.1', '::1'].includes(apiUrl?.hostname)

  if (mode === 'production' && (!apiUrl || apiUrl.protocol !== 'https:' || isLoopbackApi)) {
    throw new Error(`${apiBaseUrlVariable} must be set to the backend's public HTTPS URL before building for production.`)
  }

  return {
    server: {
      proxy: {
        '/api': {
          target: apiBaseUrl,
          changeOrigin: true,
        },
      },
    },
    devtools: {
      apply: 'serve',
    },
    plugins: [react()],
  }
})
