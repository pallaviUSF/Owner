import { seedAdminAccount } from './index.js'

try {
  const result = await seedAdminAccount()
  console.log(
    result.created
      ? `Seeded admin account: ${result.email}`
      : `Admin account already exists: ${result.email}`,
  )
} catch (error) {
  console.error(`Could not seed admin account: ${error.message}`)
  process.exitCode = 1
}
