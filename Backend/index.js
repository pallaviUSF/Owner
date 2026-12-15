import { fileURLToPath } from 'node:url'
import { startApiServer } from './src/controllers/apiController.js'

export {
  createAuthServer,
  seedAdminAccount,
  seedDefaultBanners,
} from './src/controllers/apiController.js'

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await startApiServer()
}
