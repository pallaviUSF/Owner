import { fileURLToPath } from 'node:url'
import { startApiServer, createAuthServer, seedDefaultBanners } from './src/controllers/apiController.js'
import { getCorsOrigins } from '../shared/deploymentConfig.mjs'
export { createAuthServer, seedAdminAccount, seedDefaultBanners } from './src/controllers/apiController.js'

// local run: node index.js
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await startApiServer()
}


export function createVercelHandler(environment = process.env) {
  let serverPromise
  const allowedOrigins = new Set(getCorsOrigins(environment))

  return async function handler(req, res) {
    const origin = req.headers.origin?.replace(/\/$/, '')

    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin)
    }

    res.setHeader('Vary', 'Origin')
    res.setHeader(
      'Access-Control-Allow-Methods',
      'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    )
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Requested-With',
    )
    res.setHeader('Access-Control-Allow-Credentials', 'true')

    if (req.method === 'OPTIONS') {
      res.statusCode = 204
      return res.end()
    }

    try {
      serverPromise ??= (async () => {
        await seedDefaultBanners()
        return createAuthServer()
      })()

      const server = await serverPromise

      if (typeof server === 'function') {
        return server(req, res)
      }

      return server.emit('request', req, res)
    } catch (error) {
      serverPromise = undefined
      console.error('Backend Error:', error)

      res.statusCode = 500
      res.end('Server error: ' + error.message)
    }
  }
}

export default createVercelHandler()
