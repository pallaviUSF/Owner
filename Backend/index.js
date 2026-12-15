import { fileURLToPath } from 'node:url'
import { startApiServer, createAuthServer, seedDefaultBanners } from './src/controllers/apiController.js'
export { createAuthServer, seedAdminAccount, seedDefaultBanners } from './src/controllers/apiController.js'

// local run: node index.js
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await startApiServer()
}

let serverPromise

export default async function handler(req, res) {
  try {
    serverPromise ??= (async () => {
      await seedDefaultBanners()
      return createAuthServer()
    })()

    const server = await serverPromise

    if (typeof server === 'function') {
      return server(req, res) // Express-style app
    }
    server.emit('request', req, res) // Node http.Server
  } catch (error) {
    serverPromise = undefined // retry on the next request
    console.error(error)
    res.statusCode = 500
    res.end('Server error: ' + error.message)
  }
}