import { createServer } from 'node:http'
import cors from 'cors'

export function createApiRoutes({ handleRequest, corsOrigins, client }) {
  const corsMiddleware = cors({
    origin: (origin, callback) => callback(null, !origin || corsOrigins.has(origin)),
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  })
  const server = createServer((request, response) => {
    corsMiddleware(request, response, () => handleRequest(request, response))
  })

  server.on('close', () => {
    client.close().catch((error) => {
      console.error('Could not close the MongoDB connection:', error.message)
    })
  })
  return server
}
