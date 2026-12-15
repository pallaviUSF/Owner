import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { MongoClient } from 'mongodb'
import { createAuthServer, createVercelHandler, seedAdminAccount, seedDefaultBanners } from './index.js'
import {
  apiBaseUrlVariable,
  buildApiUrl,
  corsOriginsVariable,
  frontendUrlsVariable,
  getApiBaseUrl,
  getCorsOrigins,
  localApiBaseUrl,
} from '../shared/deploymentConfig.mjs'

const mongoUri = process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017'

function createTestDatabaseName() {
  return `food-auth-test-${randomUUID()}`
}

async function dropTestDatabase(databaseName) {
  const client = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 5000 })
  try {
    await client.connect()
    await client.db(databaseName).dropDatabase()
  } finally {
    await client.close()
  }
}

async function withServer(run, databaseName = createTestDatabaseName(), options = {}) {
  const { cleanup = true, ...serverOptions } = options
  const server = await createAuthServer({ mongoUri, databaseName, ...serverOptions })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const baseUrl = `http://127.0.0.1:${address.port}`

  try {
    await run(baseUrl)
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
    if (cleanup) await dropTestDatabase(databaseName)
  }
}

async function postJson(baseUrl, path, body, cookie) {
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
  })
}

async function loginAndGetCookie(baseUrl, email, password) {
  const response = await postJson(baseUrl, '/api/auth/login', { email, password })
  assert.equal(response.status, 200)
  return response.headers.get('set-cookie')?.split(';')[0]
}

function dateAfterDays(days) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

test('shared deployment configuration resolves frontend API URLs and backend CORS origins', () => {
  assert.equal(getApiBaseUrl({ DEV: true }), localApiBaseUrl)
  assert.equal(
    buildApiUrl('/api/restaurants', { [apiBaseUrlVariable]: 'https://api.example.com/' }),
    'https://api.example.com/api/restaurants',
  )
  assert.equal(
    buildApiUrl('https://cdn.example.com/image.jpg', { [apiBaseUrlVariable]: 'https://api.example.com' }),
    'https://cdn.example.com/image.jpg',
  )
  assert.deepEqual(
    getCorsOrigins({ [corsOriginsVariable]: 'https://owner.example.com, https://preview.example.com' }),
    ['https://owner.example.com', 'https://preview.example.com'],
  )
  assert.deepEqual(
    getCorsOrigins({ [frontendUrlsVariable]: 'https://owner-six-hazel.vercel.app/,http://localhost:5173' }),
    ['https://owner-six-hazel.vercel.app', 'http://localhost:5173'],
  )
})

test('Vercel handler applies the configured frontend origin to CORS preflight responses', async () => {
  const origin = 'https://owner-six-hazel.vercel.app'
  const headers = new Map()
  const response = {
    statusCode: 0,
    setHeader(name, value) {
      headers.set(name.toLowerCase(), value)
    },
    end() {
      this.ended = true
    },
  }
  const handler = createVercelHandler({ [frontendUrlsVariable]: `${origin}/` })

  await handler({ method: 'OPTIONS', headers: { origin } }, response)

  assert.equal(response.statusCode, 204)
  assert.equal(headers.get('access-control-allow-origin'), origin)
  assert.equal(headers.get('access-control-allow-credentials'), 'true')
  assert.equal(response.ended, true)
})

test('health route confirms the backend URL is reachable', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/health`)

    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { status: 'ok' })
  })
})

test('API allows configured CORS origins and handles credentialed preflight requests', async () => {
  const origin = 'https://owner-six-hazel.vercel.app'
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/session`, {
      headers: { Origin: origin },
    })
    assert.equal(response.headers.get('access-control-allow-origin'), origin)
    assert.equal(response.headers.get('access-control-allow-credentials'), 'true')

    const preflight = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type',
      },
    })
    assert.equal(preflight.status, 204)
    assert.match(preflight.headers.get('access-control-allow-methods'), /POST/)

    const rejectedOrigin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://untrusted.example',
        'Access-Control-Request-Method': 'POST',
      },
    })
    assert.equal(rejectedOrigin.headers.get('access-control-allow-origin'), null)

    const signup = await postJson(baseUrl, '/api/auth/signup', {
      name: 'Cross Origin Guest',
      email: 'cross-origin@example.test',
      password: 'Vivid!Supper2026',
      confirmPassword: 'Vivid!Supper2026',
      role: 'customer',
      phone: '+1 555 555 0199',
    })
    assert.equal(signup.status, 201)
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'cross-origin@example.test', password: 'Vivid!Supper2026' }),
    })
    assert.equal(login.status, 200)
    assert.match(login.headers.get('set-cookie'), /SameSite=None/)
    assert.match(login.headers.get('set-cookie'), /Secure/)
  }, createTestDatabaseName(), {
    corsOrigins: getCorsOrigins({ [frontendUrlsVariable]: origin }),
    secureCookies: true,
  })
})

test('default homepage banners seed once in their configured order', async () => {
  const databaseName = createTestDatabaseName()
  try {
    assert.deepEqual(await seedDefaultBanners({ mongoUri, databaseName }), { seeded: true })
    assert.deepEqual(await seedDefaultBanners({ mongoUri, databaseName }), { seeded: false })

    const client = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 5000 })
    try {
      await client.connect()
      const banners = await client.db(databaseName).collection('banners')
        .find({}, { projection: { _id: 0, order_index: 1, is_active: 1, media_url: 1, media_type: 1 } })
        .sort({ order_index: 1 })
        .toArray()
      assert.equal(banners.length, 4)
      assert.deepEqual(banners.map((banner) => banner.order_index), [1, 2, 3, 4])
      assert.ok(banners.every((banner) => banner.is_active))
      assert.ok(banners.every((banner) => banner.media_type === 'video/mp4' && banner.media_url.startsWith('https://videos.pexels.com/')))
    } finally {
      await client.close()
    }

    await withServer(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/banners`)
      assert.equal(response.status, 200)
      const { banners } = await response.json()
      assert.equal(banners.length, 4)
      assert.deepEqual(banners.map((banner) => banner.orderIndex), [1, 2, 3, 4])
    }, databaseName, { cleanup: false })
  } finally {
    await dropTestDatabase(databaseName)
  }
})

test('default banner seed migrates only its own previous poster media to the original videos', async () => {
  const databaseName = createTestDatabaseName()
  const client = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 5000 })
  const previousPoster = 'https://images.pexels.com/videos/40319717/amsterdam-butter-chicken-curry-indian-cuisine-40319717.jpeg?auto=compress&cs=tinysrgb&w=1600'
  try {
    await client.connect()
    const banners = client.db(databaseName).collection('banners')
    await banners.insertMany([
      { id: 'system-banner', created_by: 'system', media_url: previousPoster, media_type: 'image/jpeg' },
      { id: 'custom-banner', created_by: 'admin-id', media_url: previousPoster, media_type: 'image/jpeg' },
    ])

    assert.deepEqual(await seedDefaultBanners({ mongoUri, databaseName }), { seeded: false })
    const migrated = await banners.findOne({ id: 'system-banner' })
    const custom = await banners.findOne({ id: 'custom-banner' })
    assert.equal(migrated.media_url, 'https://videos.pexels.com/video-files/40319717/17223355_2560_1440_30fps.mp4')
    assert.equal(migrated.media_type, 'video/mp4')
    assert.equal(custom.media_url, previousPoster)
    assert.equal(custom.media_type, 'image/jpeg')
  } finally {
    await client.close()
    await dropTestDatabase(databaseName)
  }
})

test('administrators manage homepage banners and guests can read published slides', async () => {
  const databaseName = createTestDatabaseName()
  await seedAdminAccount({
    mongoUri,
    databaseName,
    email: 'banner-admin@example.test',
    password: 'Strong!Admin2026',
  })

  await withServer(async (baseUrl) => {
    const unauthorized = await fetch(`${baseUrl}/api/admin/banners`)
    assert.equal(unauthorized.status, 401)

    const customerSignup = await postJson(baseUrl, '/api/auth/signup', {
      name: 'Banner Visitor',
      email: 'banner-visitor@example.test',
      password: 'Strong!Crave2026',
      confirmPassword: 'Strong!Crave2026',
      role: 'customer',
      phone: '+1 555 555 0199',
    })
    assert.equal(customerSignup.status, 201)
    const customerCookie = await loginAndGetCookie(baseUrl, 'banner-visitor@example.test', 'Strong!Crave2026')
    const forbidden = await fetch(`${baseUrl}/api/admin/banners`, { headers: { Cookie: customerCookie } })
    assert.equal(forbidden.status, 403)

    const cookie = await loginAndGetCookie(baseUrl, 'banner-admin@example.test', 'Strong!Admin2026')
    const externalMedia = await postJson(baseUrl, '/api/admin/banners', {
      category: 'Seasonal',
      title: 'Uploaded media required',
      description: 'This banner needs a file upload.',
      mediaUrl: 'https://example.test/banner.jpg',
      mediaType: 'image/jpeg',
      orderIndex: 1,
      isActive: true,
    }, cookie)
    assert.equal(externalMedia.status, 400)
    assert.equal((await externalMedia.json()).errors.mediaUrl, 'Upload a photo or video file for this banner.')

    const imageBytes = Buffer.from('89504e470d0a1a0a', 'hex')
    const upload = await postJson(baseUrl, '/api/admin/banner-media', {
      fileName: 'homepage.png',
      mimeType: 'image/png',
      contentBase64: imageBytes.toString('base64'),
    }, cookie)
    assert.equal(upload.status, 201)
    const media = await upload.json()

    const create = await postJson(baseUrl, '/api/admin/banners', {
      category: 'Seasonal',
      title: 'Fresh from the kitchen',
      description: 'Made today for sharing.',
      mediaUrl: media.mediaUrl,
      mediaType: media.mediaType,
      orderIndex: 2,
      isActive: true,
    }, cookie)
    assert.equal(create.status, 201)
    const { banner } = await create.json()

    const guestList = await fetch(`${baseUrl}/api/banners`)
    assert.equal(guestList.status, 200)
    assert.deepEqual((await guestList.json()).banners, [{
      id: banner.id,
      category: 'Seasonal',
      title: 'Fresh from the kitchen',
      description: 'Made today for sharing.',
      mediaUrl: media.mediaUrl,
      mediaType: 'image/png',
      orderIndex: 2,
      isActive: true,
    }])

    const invalidUpdate = await fetch(`${baseUrl}/api/admin/banners/${banner.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        category: '',
        title: '',
        description: '',
        mediaUrl: media.mediaUrl,
        mediaType: media.mediaType,
        orderIndex: 1,
        isActive: true,
      }),
    })
    assert.equal(invalidUpdate.status, 400)
    assert.ok((await invalidUpdate.json()).errors.title)

    const update = await fetch(`${baseUrl}/api/admin/banners/${banner.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        category: 'Popular',
        title: 'A new favorite',
        description: 'A little spice, a lot of care.',
        mediaUrl: media.mediaUrl,
        mediaType: media.mediaType,
        orderIndex: 1,
        isActive: true,
      }),
    })
    assert.equal(update.status, 200)
    assert.equal((await (await fetch(`${baseUrl}/api/banners`)).json()).banners[0].title, 'A new favorite')

    const deactivate = await fetch(`${baseUrl}/api/admin/banners/${banner.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ isActive: false }),
    })
    assert.equal(deactivate.status, 200)
    assert.deepEqual((await (await fetch(`${baseUrl}/api/banners`)).json()).banners, [])

    const reactivate = await fetch(`${baseUrl}/api/admin/banners/${banner.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ isActive: true }),
    })
    assert.equal(reactivate.status, 200)

    const remove = await fetch(`${baseUrl}/api/admin/banners/${banner.id}`, {
      method: 'DELETE',
      headers: { Cookie: cookie },
    })
    assert.equal(remove.status, 200)
    const deleteMedia = await fetch(`${baseUrl}${media.mediaUrl.replace('/api/banner-media/', '/api/admin/banner-media/')}`, {
      method: 'DELETE',
      headers: { Cookie: cookie },
    })
    assert.equal(deleteMedia.status, 200)
    assert.deepEqual((await (await fetch(`${baseUrl}/api/banners`)).json()).banners, [])
  }, databaseName)
})

test('delivery driver signup requires and stores delivery contact and vehicle details', async () => {
  await withServer(async (baseUrl) => {
    const invalid = await postJson(baseUrl, '/api/auth/signup', {
      name: 'Taylor Rider',
      email: 'rider@example.test',
      password: 'Strong!Pass2026',
      confirmPassword: 'Strong!Pass2026',
      role: 'delivery_driver',
    })
    assert.equal(invalid.status, 400)
    assert.equal((await invalid.json()).errors.phone, 'Enter a phone number with 10 to 15 digits, including its country code.')

    const signup = await postJson(baseUrl, '/api/auth/signup', {
      name: 'Taylor Rider',
      email: 'rider@example.test',
      password: 'Strong!Pass2026',
      confirmPassword: 'Strong!Pass2026',
      role: 'delivery_driver',
      phone: '+1 555 555 0123',
      vehicleType: 'bicycle',
    })
    const body = await signup.json()
    assert.equal(signup.status, 201)
    assert.equal(body.user.role, 'delivery_driver')
    assert.equal(body.user.phone, '+1 555 555 0123')
    assert.equal(body.user.vehicleType, 'bicycle')
    assert.equal(signup.headers.get('set-cookie'), null)
  })
})

test('every signup role requires a valid contact number', async () => {
  await withServer(async (baseUrl) => {
    for (const role of ['customer', 'restaurant_owner', 'delivery_driver']) {
      const response = await postJson(baseUrl, '/api/auth/signup', {
        name: 'Contact Required',
        email: `${role}@example.test`,
        password: 'Strong!Pass2026',
        confirmPassword: 'Strong!Pass2026',
        role,
      })
      const body = await response.json()

      assert.equal(response.status, 400)
      assert.equal(body.errors.phone, 'Enter a phone number with 10 to 15 digits, including its country code.')
    }

    for (const phone of ['123456789', '+1234567890123456']) {
      const response = await postJson(baseUrl, '/api/auth/signup', {
        name: 'Contact Length',
        email: `${phone.length}@example.test`,
        password: 'Strong!Pass2026',
        confirmPassword: 'Strong!Pass2026',
        role: 'customer',
        phone,
      })
      assert.equal(response.status, 400)
      assert.ok((await response.json()).errors.phone)
    }
  })
})

test('signed-in users can update validated profile details', async () => {
  await withServer(async (baseUrl) => {
    const signup = await postJson(baseUrl, '/api/auth/signup', {
      name: 'Profile Owner',
      email: 'profile-owner@example.test',
      password: 'Strong!Pass2026',
      confirmPassword: 'Strong!Pass2026',
      role: 'restaurant_owner',
      phone: '+1 555 555 0300',
    })
    assert.equal(signup.status, 201)
    const ownerCookie = await loginAndGetCookie(baseUrl, 'profile-owner@example.test', 'Strong!Pass2026')
    const secondSignup = await postJson(baseUrl, '/api/auth/signup', {
      name: 'Second Profile',
      email: 'second-profile@example.test',
      password: 'Strong!Pass2026',
      confirmPassword: 'Strong!Pass2026',
      role: 'customer',
      phone: '+1 555 555 0301',
    })
    assert.equal(secondSignup.status, 201)

    const invalidUpdate = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ name: '', email: 'not-an-email', phone: '123' }),
    })
    const invalidBody = await invalidUpdate.json()
    assert.equal(invalidUpdate.status, 400)
    assert.ok(invalidBody.errors.name)
    assert.ok(invalidBody.errors.email)
    assert.ok(invalidBody.errors.phone)

    const duplicateEmail = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        name: 'Profile Owner',
        email: 'second-profile@example.test',
        phone: '+1 555 555 0300',
      }),
    })
    assert.equal(duplicateEmail.status, 409)

    const update = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        name: 'Updated Profile Owner',
        email: 'updated-profile@example.test',
        phone: '+1 555 555 0399',
      }),
    })
    assert.equal(update.status, 200)
    const session = await fetch(`${baseUrl}/api/auth/session`, { headers: { Cookie: ownerCookie } })
    const { user } = await session.json()
    assert.equal(user.name, 'Updated Profile Owner')
    assert.equal(user.email, 'updated-profile@example.test')
    assert.equal(user.phone, '+1 555 555 0399')
  })
})

test('owners publish restaurants and table requests respect hours and special closure dates', async () => {
  await withServer(async (baseUrl) => {
    const signup = await postJson(baseUrl, '/api/auth/signup', {
      name: 'Restaurant Owner',
      email: 'listing-owner@example.test',
      password: 'Vivid!Table2026',
      confirmPassword: 'Vivid!Table2026',
      role: 'restaurant_owner',
      phone: '+1 555 555 0101',
    })
    const cookie = await loginAndGetCookie(baseUrl, 'listing-owner@example.test', 'Vivid!Table2026')
    assert.equal(signup.status, 201)
    assert.equal((await signup.json()).user.phone, '+1 555 555 0101')

    const hours = Object.fromEntries(
      ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
        .map((day) => [day, { open: '10:00', close: '20:00', closed: false }]),
    )
    const closureDate = dateAfterDays(3)
    const profile = await fetch(`${baseUrl}/api/restaurants/mine`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        name: 'Spice House',
        address: '10 Market Street',
        phone: '+1 555 555 0100',
        latitude: 39.7392,
        longitude: -104.9903,
        hours,
        closures: [{ date: closureDate, reason: 'Private event' }],
      }),
    })
    assert.equal(profile.status, 200)
    const restaurantId = (await profile.json()).restaurant.id

    const listResponse = await fetch(`${baseUrl}/api/restaurants`)
    const list = await listResponse.json()
    assert.equal(listResponse.status, 200)
    assert.equal(list.restaurants.length, 1)
    assert.equal(list.restaurants[0].name, 'Spice House')
    assert.equal(list.restaurants[0].closures[0].reason, 'Private event')
    assert.equal(list.restaurants[0].customerCarePhone, '+1 555 555 0100')
    assert.equal(typeof list.restaurants[0].isOpen, 'boolean')

    const closedDateRequest = await postJson(baseUrl, '/api/reservations', {
      restaurantId,
      name: 'Guest',
      email: 'guest@example.test',
      phone: '5555550123',
      date: closureDate,
      time: '12:00',
      guests: 2,
      message: '',
    })
    assert.equal(closedDateRequest.status, 409)
    assert.match((await closedDateRequest.json()).error, /closed/)

    const openDateRequest = await postJson(baseUrl, '/api/reservations', {
      restaurantId,
      name: 'Guest',
      email: 'guest@example.test',
      phone: '5555550123',
      date: dateAfterDays(4),
      time: '12:00',
      guests: 2,
      message: '',
    })
    assert.equal(openDateRequest.status, 201)
    const invalidIntervalRequest = await postJson(baseUrl, '/api/reservations', {
      restaurantId,
      name: 'Guest',
      email: 'guest@example.test',
      phone: '5555550123',
      date: dateAfterDays(4),
      time: '10:30',
      guests: 2,
      message: '',
    })
    assert.equal(invalidIntervalRequest.status, 409)
    assert.match((await invalidIntervalRequest.json()).error, /one-hour slot/)

    const ownerReservations = await fetch(`${baseUrl}/api/reservations/mine`, {
      headers: { Cookie: cookie },
    })
    const ownerReservationBody = await ownerReservations.json()
    assert.equal(ownerReservations.status, 200)
    assert.equal(ownerReservationBody.reservations.length, 1)
    assert.equal(ownerReservationBody.reservations[0].name, 'Guest')
    assert.equal(ownerReservationBody.reservations[0].email, 'guest@example.test')

    const guestLogin = await postJson(baseUrl, '/api/auth/login', {
      email: 'guest@example.test',
      password: 'Strong!Dinner2026',
    })
    assert.equal(guestLogin.status, 401)

    const claimGuestAccount = await postJson(baseUrl, '/api/auth/signup', {
      name: 'Guest Customer',
      email: 'guest@example.test',
      password: 'Strong!Dinner2026',
      confirmPassword: 'Strong!Dinner2026',
      role: 'customer',
      phone: '+1 555 555 0123',
    })
    assert.equal(claimGuestAccount.status, 201)
    assert.equal((await claimGuestAccount.json()).user.email, 'guest@example.test')

    const outsideHoursRequest = await postJson(baseUrl, '/api/reservations', {
      restaurantId,
      name: 'Guest',
      email: 'guest@example.test',
      phone: '5555550123',
      date: dateAfterDays(4),
      time: '20:00',
      guests: 2,
      message: '',
    })
    assert.equal(outsideHoursRequest.status, 409)
    assert.match((await outsideHoursRequest.json()).error, /between 10:00 and 20:00/)
  })
})

test('overnight restaurant hours save and permit early-morning table requests', async () => {
  await withServer(async (baseUrl) => {
    const signup = await postJson(baseUrl, '/api/auth/signup', {
      name: 'Night Restaurant Owner',
      email: 'night-owner@example.test',
      password: 'Strong!Pass2026',
      confirmPassword: 'Strong!Pass2026',
      role: 'restaurant_owner',
      phone: '+1 555 555 0181',
    })
    assert.equal(signup.status, 201)
    const cookie = await loginAndGetCookie(baseUrl, 'night-owner@example.test', 'Strong!Pass2026')
    const hours = Object.fromEntries(
      ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
        .map((day) => [day, { open: '17:00', close: '02:00', closed: false }]),
    )
    const profile = await fetch(`${baseUrl}/api/restaurants/mine`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        name: 'Annapurna Night Kitchen',
        address: '10 Night Market',
        phone: '+91 9876543210',
        customerCarePhone: '+44 2071234567',
        latitude: 19.076,
        longitude: 72.8777,
        hours,
        closures: [],
      }),
    })
    assert.equal(profile.status, 200)
    const restaurantId = (await profile.json()).restaurant.id
    const savedProfile = await fetch(`${baseUrl}/api/restaurants/mine`, {
      headers: { Cookie: cookie },
    })
    assert.equal((await savedProfile.json()).restaurant.customerCarePhone, '+44 2071234567')
    const restaurantsResponse = await fetch(`${baseUrl}/api/restaurants`)
    const publicRestaurant = (await restaurantsResponse.json()).restaurants[0]
    assert.equal(publicRestaurant.phone, '+91 9876543210')
    assert.equal(publicRestaurant.customerCarePhone, '+44 2071234567')
    assert.equal(publicRestaurant.latitude, 19.076)
    assert.equal(publicRestaurant.longitude, 72.8777)

    const invalidHours = await fetch(`${baseUrl}/api/restaurants/mine`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        name: 'Annapurna Night Kitchen',
        address: '10 Night Market',
        phone: '+91 9876543210',
        customerCarePhone: '+44 2071234567',
        latitude: 19.076,
        longitude: 72.8777,
        hours: { ...hours, monday: { open: '17:00', close: '17:00', closed: false } },
        closures: [],
      }),
    })
    assert.equal(invalidHours.status, 400)
    assert.ok((await invalidHours.json()).errors.hours)

    const earlyMorningBooking = await postJson(baseUrl, '/api/reservations', {
      restaurantId,
      name: 'Night Guest',
      email: 'night-guest@example.test',
      phone: '+1 555 555 0182',
      date: dateAfterDays(2),
      time: '00:00',
      guests: 2,
      message: '',
    })
    assert.equal(earlyMorningBooking.status, 201)

    const daytimeBooking = await postJson(baseUrl, '/api/reservations', {
      restaurantId,
      name: 'Day Guest',
      email: 'day-guest@example.test',
      phone: '+1 555 555 0183',
      date: dateAfterDays(2),
      time: '12:00',
      guests: 2,
      message: '',
    })
    assert.equal(daytimeBooking.status, 409)
  })
})

test('owners publish chef profiles and customers can leave one validated restaurant review', async () => {
  await withServer(async (baseUrl) => {
    const ownerEmail = 'chef-owner@example.test'
    const ownerPassword = 'Vivid!Table2026'
    const signup = await postJson(baseUrl, '/api/auth/signup', {
      name: 'Chef Owner',
      email: ownerEmail,
      password: ownerPassword,
      confirmPassword: ownerPassword,
      role: 'restaurant_owner',
      phone: '+1 555 555 0140',
    })
    assert.equal(signup.status, 201)
    const ownerCookie = await loginAndGetCookie(baseUrl, ownerEmail, ownerPassword)
    const hours = Object.fromEntries(
      ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
        .map((day) => [day, { open: '10:00', close: '20:00', closed: false }]),
    )
    const profileResponse = await fetch(`${baseUrl}/api/restaurants/mine`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        name: 'Spice House',
        address: '10 Market Street',
        phone: '+1 555 555 0141',
        latitude: 39.7392,
        longitude: -104.9903,
        chefName: 'Asha Patel',
        chefBio: 'Asha brings family recipes and regional flavors to the table.',
        chefPhotoUrl: 'https://example.test/asha.jpg',
        hours,
        closures: [],
      }),
    })
    assert.equal(profileResponse.status, 200)
    const restaurantId = (await profileResponse.json()).restaurant.id
    const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/rG0AAAAASUVORK5CYII='
    const invalidUpload = await postJson(baseUrl, '/api/images', {
      fileName: 'not-an-image.png',
      mimeType: 'image/png',
      contentBase64: Buffer.from('<html>').toString('base64'),
    }, ownerCookie)
    assert.equal(invalidUpload.status, 400)
    const unsafeSvgUpload = await postJson(baseUrl, '/api/images', {
      fileName: 'unsafe.svg',
      mimeType: 'image/svg+xml',
      contentBase64: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64'),
    }, ownerCookie)
    assert.equal(unsafeSvgUpload.status, 400)
    const svgContents = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="#164b32"/></svg>'
    const svgUploadResponse = await postJson(baseUrl, '/api/images', {
      fileName: 'chef-illustration.svg',
      mimeType: 'image/svg+xml',
      contentBase64: Buffer.from(svgContents).toString('base64'),
    }, ownerCookie)
    assert.equal(svgUploadResponse.status, 201)
    const svgImage = await svgUploadResponse.json()
    const publicSvgResponse = await fetch(`${baseUrl}${svgImage.imageUrl}`)
    assert.equal(publicSvgResponse.status, 200)
    assert.equal(publicSvgResponse.headers.get('content-type'), 'image/svg+xml')
    assert.equal(await publicSvgResponse.text(), svgContents)
    const firstUploadResponse = await postJson(baseUrl, '/api/images', {
      fileName: 'chef-first.png',
      mimeType: 'image/png',
      contentBase64: pngBase64,
    }, ownerCookie)
    const secondUploadResponse = await postJson(baseUrl, '/api/images', {
      fileName: 'chef-second.png',
      mimeType: 'image/png',
      contentBase64: pngBase64,
    }, ownerCookie)
    assert.equal(firstUploadResponse.status, 201)
    assert.equal(secondUploadResponse.status, 201)
    const firstImage = await firstUploadResponse.json()
    const secondImage = await secondUploadResponse.json()
    const multipleChefsResponse = await fetch(`${baseUrl}/api/restaurants/mine`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        name: 'Spice House',
        address: '10 Market Street',
        phone: '+1 555 555 0141',
        customerCarePhone: '+1 555 555 0141',
        latitude: 39.7392,
        longitude: -104.9903,
        chefs: [
          { id: '', name: 'Asha Patel', bio: 'Asha brings family recipes.', photoUrls: [firstImage.imageUrl, secondImage.imageUrl] },
          { id: '', name: 'Dev Shah', bio: 'Dev celebrates regional flavors.', photoUrls: [secondImage.imageUrl] },
        ],
        hours,
        closures: [],
      }),
    })
    assert.equal(multipleChefsResponse.status, 200)
    assert.equal((await multipleChefsResponse.json()).restaurant.chefs.length, 2)
    const publicImageResponse = await fetch(`${baseUrl}${firstImage.imageUrl}`)
    assert.equal(publicImageResponse.status, 200)
    assert.equal(publicImageResponse.headers.get('content-type'), 'image/png')
    const inUseImageDelete = await fetch(`${baseUrl}${firstImage.imageUrl}`, {
      method: 'DELETE',
      headers: { Cookie: ownerCookie },
    })
    assert.equal(inUseImageDelete.status, 409)

    const anonymousReview = await postJson(baseUrl, `/api/restaurants/${restaurantId}/reviews`, {
      rating: 5,
      comment: 'Wonderful meal.',
    })
    assert.equal(anonymousReview.status, 401)

    const ownerReview = await postJson(baseUrl, `/api/restaurants/${restaurantId}/reviews`, {
      rating: 5,
      comment: 'Wonderful meal.',
    }, ownerCookie)
    assert.equal(ownerReview.status, 403)

    const customerEmail = 'review-guest@example.test'
    const customerPassword = 'Vivid!Table2026'
    const customerSignup = await postJson(baseUrl, '/api/auth/signup', {
      name: 'Review Guest',
      email: customerEmail,
      password: customerPassword,
      confirmPassword: customerPassword,
      role: 'customer',
      phone: '+1 555 555 0142',
    })
    assert.equal(customerSignup.status, 201)
    const customerCookie = await loginAndGetCookie(baseUrl, customerEmail, customerPassword)

    const invalidReview = await postJson(baseUrl, `/api/restaurants/${restaurantId}/reviews`, {
      rating: 6,
      comment: '',
    }, customerCookie)
    assert.equal(invalidReview.status, 400)
    assert.deepEqual(Object.keys((await invalidReview.json()).errors).sort(), ['comment', 'rating'])

    const reviewResponse = await postJson(baseUrl, `/api/restaurants/${restaurantId}/reviews`, {
      rating: 4,
      comment: 'A lovely dinner and a thoughtful menu.',
    }, customerCookie)
    assert.equal(reviewResponse.status, 201)

    const duplicateReview = await postJson(baseUrl, `/api/restaurants/${restaurantId}/reviews`, {
      rating: 5,
      comment: 'Trying to submit twice.',
    }, customerCookie)
    assert.equal(duplicateReview.status, 409)

    const chefDirectoryResponse = await fetch(`${baseUrl}/api/chefs`)
    const directory = await chefDirectoryResponse.json()
    assert.equal(chefDirectoryResponse.status, 200)
    assert.equal(directory.chefs.length, 2)
    const publishedChef = directory.chefs.find(({ chef }) => chef.name === 'Asha Patel')
    assert.ok(publishedChef)
    assert.equal(publishedChef.chef.photoUrls.length, 2)
    assert.equal(publishedChef.restaurant.name, 'Spice House')
    assert.equal(publishedChef.reviewCount, 1)
    assert.equal(publishedChef.averageRating, 4)
    assert.equal(publishedChef.reviews[0].name, 'Review Guest')
    assert.equal(publishedChef.reviews[0].user_id, undefined)
  })
})

test('menu orders move through restaurant and driver delivery and settle into wallets', async () => {
  const databaseName = createTestDatabaseName()
  const adminEmail = 'commerce-admin@example.test'
  const adminPassword = 'Seed!Only2026'

  try {
    await seedAdminAccount({ mongoUri, databaseName, email: adminEmail, password: adminPassword })
    await withServer(async (baseUrl) => {
      const ownerSignup = await postJson(baseUrl, '/api/auth/signup', {
        name: 'Commerce Owner',
        email: 'commerce-owner@example.test',
        password: 'Vivid!Table2026',
        confirmPassword: 'Vivid!Table2026',
        role: 'restaurant_owner',
        phone: '+1 555 555 0200',
      })
      assert.equal(ownerSignup.status, 201)
      const ownerCookie = await loginAndGetCookie(baseUrl, 'commerce-owner@example.test', 'Vivid!Table2026')
      const hours = Object.fromEntries(
        ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
          .map((day) => [day, { open: '00:00', close: '23:59', closed: false }]),
      )
      const restaurantResponse = await fetch(`${baseUrl}/api/restaurants/mine`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
        body: JSON.stringify({
          name: 'Commerce Kitchen',
          address: '10 Market Street',
          phone: '+1 555 555 0201',
          latitude: 39.7392,
          longitude: -104.9903,
          hours,
          closures: [],
        }),
      })
      assert.equal(restaurantResponse.status, 200)
      const restaurantId = (await restaurantResponse.json()).restaurant.id

      const ownerMenu = await fetch(`${baseUrl}/api/restaurants/mine/menu`, {
        headers: { Cookie: ownerCookie },
      })
      assert.equal(ownerMenu.status, 200)
      const ownerMenuData = await ownerMenu.json()
      assert.equal(ownerMenuData.currency, 'USD')
      const currencyUpdate = await fetch(`${baseUrl}/api/restaurants/mine/menu/currency`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
        body: JSON.stringify({ currency: 'CAD' }),
      })
      assert.equal(currencyUpdate.status, 200)
      assert.equal((await currencyUpdate.json()).currency, 'CAD')
      const { categories } = ownerMenuData
      const punjabiCategory = categories.find((category) => category.name === 'Punjabi')
      assert.ok(punjabiCategory)
      const menuImageResponse = await postJson(baseUrl, '/api/images', {
        fileName: 'chana-masala.png',
        mimeType: 'image/png',
        contentBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/rG0AAAAASUVORK5CYII=',
      }, ownerCookie)
      assert.equal(menuImageResponse.status, 201)
      const menuImage = await menuImageResponse.json()
      const invalidItemResponse = await postJson(baseUrl, '/api/restaurants/mine/menu/items', {
        name: '',
        categoryId: 'missing-category',
        price: 0,
        imageUrl: 'http://example.test/dish.png',
      }, ownerCookie)
      const invalidItem = await invalidItemResponse.json()
      assert.equal(invalidItemResponse.status, 400)
      assert.ok(invalidItem.errors.name)
      assert.ok(invalidItem.errors.categoryId)
      assert.ok(invalidItem.errors.price)
      assert.ok(invalidItem.errors.imageUrl)
      const invalidLimits = await postJson(baseUrl, '/api/restaurants/mine/menu/items', {
        name: 'D'.repeat(51),
        categoryId: punjabiCategory.id,
        price: 12345678,
      }, ownerCookie)
      const invalidLimitsBody = await invalidLimits.json()
      assert.equal(invalidLimits.status, 400)
      assert.ok(invalidLimitsBody.errors.name)
      assert.ok(invalidLimitsBody.errors.price)
      const invalidPrecision = await postJson(baseUrl, '/api/restaurants/mine/menu/items', {
        name: 'Chana masala',
        categoryId: punjabiCategory.id,
        price: '12.345',
      }, ownerCookie)
      assert.equal(invalidPrecision.status, 400)
      assert.ok((await invalidPrecision.json()).errors.price)
      const itemResponse = await postJson(baseUrl, '/api/restaurants/mine/menu/items', {
        name: 'Chana masala',
        categoryId: punjabiCategory.id,
        description: 'Chickpeas simmered with spices.',
        price: 12.5,
        imageUrl: menuImage.imageUrl,
        imageUrls: [menuImage.imageUrl],
      }, ownerCookie)
      assert.equal(itemResponse.status, 201, JSON.stringify(await itemResponse.clone().json()))
      const item = (await itemResponse.json()).item
      const updateItem = await fetch(`${baseUrl}/api/restaurants/mine/menu/items/${item.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
        body: JSON.stringify({
          name: item.name,
          categoryId: item.categoryId,
          description: 'Updated chickpeas simmered with spices.',
          price: 13.25,
          imageUrl: menuImage.imageUrl,
          imageUrls: [menuImage.imageUrl],
          available: true,
        }),
      })
      assert.equal(updateItem.status, 200)
      const itemToDeleteResponse = await postJson(baseUrl, '/api/restaurants/mine/menu/items', {
        name: 'Temporary dessert',
        categoryId: punjabiCategory.id,
        description: '',
        price: 4.5,
        imageUrl: '',
      }, ownerCookie)
      const itemToDelete = (await itemToDeleteResponse.json()).item
      const deleteItem = await fetch(`${baseUrl}/api/restaurants/mine/menu/items/${itemToDelete.id}`, {
        method: 'DELETE',
        headers: { Cookie: ownerCookie },
      })
      assert.equal(deleteItem.status, 200)

      const publicMenu = await fetch(`${baseUrl}/api/menu`)
      const menuData = await publicMenu.json()
      assert.equal(publicMenu.status, 200)
      assert.equal(menuData.restaurants[0].items[0].name, 'Chana masala')
      assert.equal(menuData.restaurants[0].items[0].price, 13.25)
      assert.deepEqual(menuData.restaurants[0].items[0].imageUrls, [menuImage.imageUrl])
      assert.equal(menuData.restaurants[0].currency, 'CAD')
      assert.equal(menuData.restaurants[0].items.length, 1)
      const orderResponse = await postJson(baseUrl, '/api/orders', {
        restaurantId,
        name: 'Guest Customer',
        phone: '+1 555 555 0222',
        address: '25 Pine Avenue, Denver',
        instructions: 'Please ring the bell.',
        items: [{ id: item.id, quantity: 2 }],
      })
      const orderResult = await orderResponse.json()
      assert.equal(orderResponse.status, 201)
      assert.equal(orderResult.order.subtotal, 26.5)
      assert.equal(orderResult.order.currency, 'CAD')

      const pendingDriverSignup = await postJson(baseUrl, '/api/auth/signup', {
        name: 'Pending Driver',
        email: 'pending-driver@example.test',
        password: 'Vivid!Table2026',
        confirmPassword: 'Vivid!Table2026',
        role: 'delivery_driver',
        phone: '+1 555 555 0223',
        vehicleType: 'bicycle',
      })
      const pendingDriver = (await pendingDriverSignup.json()).user
      const pendingDriverCookie = await loginAndGetCookie(baseUrl, pendingDriver.email, 'Vivid!Table2026')
      const pendingOffers = await fetch(`${baseUrl}/api/driver/orders/available`, {
        headers: { Cookie: pendingDriverCookie },
      })
      assert.equal(pendingOffers.status, 403)
      const competingDriverSignup = await postJson(baseUrl, '/api/auth/signup', {
        name: 'Competing Driver',
        email: 'competing-driver@example.test',
        password: 'Vivid!Table2026',
        confirmPassword: 'Vivid!Table2026',
        role: 'delivery_driver',
        phone: '+1 555 555 0224',
        vehicleType: 'bicycle',
      })
      const competingDriver = (await competingDriverSignup.json()).user
      const competingDriverCookie = await loginAndGetCookie(baseUrl, competingDriver.email, 'Vivid!Table2026')

      const acceptOrder = await fetch(`${baseUrl}/api/orders/${orderResult.order.id}/restaurant-status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
        body: JSON.stringify({ status: 'accepted' }),
      })
      assert.equal(acceptOrder.status, 200)

      const adminCookie = await loginAndGetCookie(baseUrl, adminEmail, adminPassword)
      const approveDriver = await fetch(`${baseUrl}/api/admin/drivers/${pendingDriver.id}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({ status: 'approved' }),
      })
      assert.equal(approveDriver.status, 200)
      const approveCompetingDriver = await fetch(`${baseUrl}/api/admin/drivers/${competingDriver.id}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({ status: 'approved' }),
      })
      assert.equal(approveCompetingDriver.status, 200)
      const availableOrders = await fetch(`${baseUrl}/api/driver/orders/available`, {
        headers: { Cookie: pendingDriverCookie },
      })
      assert.equal(availableOrders.status, 200)
      assert.equal((await availableOrders.json()).orders[0].id, orderResult.order.id)

      const claimOrder = await postJson(baseUrl, `/api/driver/orders/${orderResult.order.id}/claim`, {}, pendingDriverCookie)
      assert.equal(claimOrder.status, 200)
      const competingClaim = await postJson(baseUrl, `/api/driver/orders/${orderResult.order.id}/claim`, {}, competingDriverCookie)
      assert.equal(competingClaim.status, 409)

      const earlyPayout = await postJson(baseUrl, '/api/admin/wallets/entries', {
        accountType: 'driver',
        accountId: pendingDriver.id,
        entryType: 'credit',
        amount: 5,
        orderId: orderResult.order.id,
      }, adminCookie)
      assert.equal(earlyPayout.status, 409)
      for (const [status, expectedStatus] of [
        ['preparing', 200],
        ['ready_for_pickup', 200],
      ]) {
        const update = await fetch(`${baseUrl}/api/orders/${orderResult.order.id}/restaurant-status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
          body: JSON.stringify({ status }),
        })
        assert.equal(update.status, expectedStatus)
      }
      const pickup = await postJson(baseUrl, `/api/driver/orders/${orderResult.order.id}/pickup`, {}, pendingDriverCookie)
      assert.equal(pickup.status, 200)
      const delivery = await postJson(baseUrl, `/api/driver/orders/${orderResult.order.id}/deliver`, {}, pendingDriverCookie)
      assert.equal(delivery.status, 200)
      assert.equal((await delivery.json()).status, 'delivered')

      const driverPayout = await postJson(baseUrl, '/api/admin/wallets/entries', {
        accountType: 'driver',
        accountId: pendingDriver.id,
        entryType: 'credit',
        amount: 5,
        reference: 'cash-payout-1',
        note: 'Completed delivery payout',
        orderId: orderResult.order.id,
      }, adminCookie)
      assert.equal(driverPayout.status, 201)
      assert.equal((await driverPayout.json()).balance, 5)
      const mismatchedPayout = await postJson(baseUrl, '/api/admin/wallets/entries', {
        accountType: 'driver',
        accountId: pendingDriver.id,
        entryType: 'credit',
        amount: 5,
        currency: 'USD',
        orderId: orderResult.order.id,
      }, adminCookie)
      assert.equal(mismatchedPayout.status, 409)
      const duplicatePayout = await postJson(baseUrl, '/api/admin/wallets/entries', {
        accountType: 'driver',
        accountId: pendingDriver.id,
        entryType: 'credit',
        amount: 5,
        orderId: orderResult.order.id,
      }, adminCookie)
      assert.equal(duplicatePayout.status, 409)

      const restaurantCredit = await postJson(baseUrl, '/api/admin/wallets/entries', {
        accountType: 'restaurant',
        accountId: restaurantId,
        entryType: 'credit',
        amount: 25,
        orderId: orderResult.order.id,
        note: 'Completed food order',
      }, adminCookie)
      assert.equal(restaurantCredit.status, 201)
      const driverWallet = await fetch(`${baseUrl}/api/driver/wallet`, {
        headers: { Cookie: pendingDriverCookie },
      })
      const driverWalletData = await driverWallet.json()
      assert.equal(driverWalletData.balance, 5)
      assert.deepEqual(driverWalletData.balances, [{ currency: 'CAD', balance: 5 }])
      const restaurantWallet = await fetch(`${baseUrl}/api/restaurants/mine/wallet`, {
        headers: { Cookie: ownerCookie },
      })
      const restaurantWalletData = await restaurantWallet.json()
      assert.equal(restaurantWalletData.balance, 25)
      assert.deepEqual(restaurantWalletData.balances, [{ currency: 'CAD', balance: 25 }])
    }, databaseName, { cleanup: false })
  } finally {
    await dropTestDatabase(databaseName)
  }
})

test('signup validates fields and password confirmation on the server', async () => {
  await withServer(async (baseUrl) => {
    const response = await postJson(baseUrl, '/api/auth/signup', {
      name: 'N'.repeat(51),
      email: 'not-an-email',
      password: 'short',
      confirmPassword: 'different',
      phone: '+1 555 555 0102',
    })
    const body = await response.json()

    assert.equal(response.status, 400)
    assert.equal(body.errors.name, 'Your name must be 50 characters or fewer.')
    assert.equal(body.errors.email, 'Enter a valid email address.')
    assert.match(body.errors.password, /at least 8 characters/)
    assert.match(body.errors.password, /one uppercase letter/)
    assert.match(body.errors.password, /one number/)
    assert.match(body.errors.password, /one special character/)
    assert.equal(body.errors.role, 'Choose an account type.')
    assert.equal(body.errors.confirmPassword, 'Passwords do not match.')
  })
})

test('signup, login, session lookup, and logout manage accounts and sessions', async () => {
  await withServer(async (baseUrl) => {
    const credentials = {
      name: 'Test Guest',
      email: '  Guest@Example.com ',
      password: 'Strong!Pass2026',
      confirmPassword: 'Strong!Pass2026',
      role: 'customer',
      phone: '+1 555 555 0103',
    }

    const signup = await postJson(baseUrl, '/api/auth/signup', credentials)
    const signupBody = await signup.json()

    assert.equal(signup.status, 201)
    assert.equal(signupBody.user.email, 'guest@example.com')
    assert.equal(signupBody.user.phone, '+1 555 555 0103')
    assert.equal(signupBody.password, undefined)
    assert.equal(signup.headers.get('set-cookie'), null)

    const signedOutSession = await fetch(`${baseUrl}/api/auth/session`)
    assert.equal((await signedOutSession.json()).user, null)

    const duplicateSignup = await postJson(baseUrl, '/api/auth/signup', credentials)
    assert.equal(duplicateSignup.status, 409)

    const cookie = await loginAndGetCookie(baseUrl, 'guest@example.com', credentials.password)
    assert.ok(cookie)
    const session = await fetch(`${baseUrl}/api/auth/session`, {
      headers: { Cookie: cookie },
    })
    assert.equal((await session.json()).user.id, signupBody.user.id)

    const logout = await postJson(baseUrl, '/api/auth/logout', {}, cookie)
    assert.equal(logout.status, 200)
    const expiredSession = await fetch(`${baseUrl}/api/auth/session`, {
      headers: { Cookie: cookie },
    })
    assert.equal((await expiredSession.json()).user, null)

    const login = await postJson(baseUrl, '/api/auth/login', {
      email: 'guest@example.com',
      password: credentials.password,
    })
    assert.equal(login.status, 200)

    const invalidLogin = await postJson(baseUrl, '/api/auth/login', {
      email: 'guest@example.com',
      password: 'incorrect password',
    })
    assert.equal(invalidLogin.status, 401)
    assert.deepEqual(await invalidLogin.json(), { error: 'Email or password is incorrect.' })
  })
})

test('signup rejects passwords that contain a name part', async () => {
  await withServer(async (baseUrl) => {
    const response = await postJson(baseUrl, '/api/auth/signup', {
      name: 'Taylor Guest',
      email: 'taylor@example.test',
      password: 'Taylor!2026',
      confirmPassword: 'Taylor!2026',
      role: 'customer',
      phone: '+1 555 555 0104',
    })
    const body = await response.json()

    assert.equal(response.status, 400)
    assert.match(body.errors.password, /not include your name/)
  })
})

test('authenticated users can update their password and retain a refreshed session', async () => {
  await withServer(async (baseUrl) => {
    const credentials = {
      name: 'Jamie Guest',
      email: 'password-change@example.test',
      password: 'Current!Pass2026',
      confirmPassword: 'Current!Pass2026',
      role: 'customer',
      phone: '+1 555 555 0105',
    }
    const signup = await postJson(baseUrl, '/api/auth/signup', credentials)
    assert.equal(signup.status, 201)
    assert.equal(signup.headers.get('set-cookie'), null)
    const oldCookie = await loginAndGetCookie(baseUrl, credentials.email, credentials.password)

    const invalidChange = await postJson(baseUrl, '/api/auth/password', {
      currentPassword: 'wrong-current-password',
      newPassword: 'Brand!New2027',
      confirmPassword: 'Brand!New2027',
    }, oldCookie)
    assert.equal(invalidChange.status, 400)
    assert.equal((await invalidChange.json()).errors.currentPassword, 'Your current password is incorrect.')

    const change = await postJson(baseUrl, '/api/auth/password', {
      currentPassword: credentials.password,
      newPassword: 'Brand!New2027',
      confirmPassword: 'Brand!New2027',
    }, oldCookie)
    assert.equal(change.status, 200)
    const newCookie = change.headers.get('set-cookie')?.split(';')[0]
    assert.ok(newCookie)

    const expiredSession = await fetch(`${baseUrl}/api/auth/session`, {
      headers: { Cookie: oldCookie },
    })
    assert.equal((await expiredSession.json()).user, null)

    const refreshedSession = await fetch(`${baseUrl}/api/auth/session`, {
      headers: { Cookie: newCookie },
    })
    assert.equal((await refreshedSession.json()).user.email, credentials.email)

    const oldLogin = await postJson(baseUrl, '/api/auth/login', {
      email: credentials.email,
      password: credentials.password,
    })
    assert.equal(oldLogin.status, 401)
    const newLogin = await postJson(baseUrl, '/api/auth/login', {
      email: credentials.email,
      password: 'Brand!New2027',
    })
    assert.equal(newLogin.status, 200)
  })
})

test('accounts and sessions survive an API server restart', async () => {
  const databaseName = createTestDatabaseName()
  let cookie

  try {
    await withServer(async (baseUrl) => {
      const signup = await postJson(baseUrl, '/api/auth/signup', {
        name: 'Morgan Smith',
        email: 'persistent@example.test',
        password: 'Vivid!Table2026',
        confirmPassword: 'Vivid!Table2026',
        role: 'customer',
        phone: '+1 555 555 0106',
      })
      assert.equal(signup.status, 201)
      assert.equal(signup.headers.get('set-cookie'), null)
      cookie = await loginAndGetCookie(baseUrl, 'persistent@example.test', 'Vivid!Table2026')
      assert.ok(cookie)
    }, databaseName, { cleanup: false })

    await withServer(async (baseUrl) => {
      const session = await fetch(`${baseUrl}/api/auth/session`, {
        headers: { Cookie: cookie },
      })
      assert.equal((await session.json()).user.email, 'persistent@example.test')

      const login = await postJson(baseUrl, '/api/auth/login', {
        email: 'persistent@example.test',
        password: 'Vivid!Table2026',
      })
      assert.equal(login.status, 200)
    }, databaseName, { cleanup: false })
  } finally {
    await dropTestDatabase(databaseName)
  }
})

test('signup cannot assign the admin role', async () => {
  await withServer(async (baseUrl) => {
    const response = await postJson(baseUrl, '/api/auth/signup', {
      name: 'Test Guest',
      email: 'admin-attempt@example.test',
      password: 'Vivid!Table2026',
      confirmPassword: 'Vivid!Table2026',
      role: 'admin',
      phone: '+1 555 555 0107',
    })
    const body = await response.json()

    assert.equal(response.status, 400)
    assert.equal(body.errors.role, 'Choose an account type.')
  })
})

test('admin seeding is idempotent and panel roles have distinct user-list access', async () => {
  const databaseName = createTestDatabaseName()
  const adminEmail = 'admin@indianfood.com'
  const adminPassword = 'Seed!Only2026'

  try {
    assert.deepEqual(
      await seedAdminAccount({ mongoUri, databaseName, email: adminEmail, password: adminPassword }),
      { email: adminEmail, created: true },
    )
    assert.deepEqual(
      await seedAdminAccount({ mongoUri, databaseName, email: adminEmail, password: adminPassword }),
      { email: adminEmail, created: false },
    )

    await withServer(async (baseUrl) => {
      const ownerSignup = await postJson(baseUrl, '/api/auth/signup', {
        name: 'Restaurant Owner',
        email: 'owner@example.test',
        password: 'Vivid!Table2026',
        confirmPassword: 'Vivid!Table2026',
        role: 'restaurant_owner',
        phone: '+1 555 555 0108',
      })
      assert.equal(ownerSignup.status, 201)
      assert.equal((await ownerSignup.json()).user.role, 'restaurant_owner')

      const ownerPanelLogin = await postJson(baseUrl, '/api/auth/login', {
        email: 'owner@example.test',
        password: 'Vivid!Table2026',
      })
      assert.equal(ownerPanelLogin.status, 200)
      assert.equal((await ownerPanelLogin.json()).user.role, 'restaurant_owner')
      const ownerCookie = ownerPanelLogin.headers.get('set-cookie')?.split(';')[0]
      const forbiddenList = await fetch(`${baseUrl}/api/admin/users`, {
        headers: { Cookie: ownerCookie },
      })
      assert.equal(forbiddenList.status, 403)

      const login = await postJson(baseUrl, '/api/auth/login', {
        email: adminEmail,
        password: adminPassword,
      })
      assert.equal(login.status, 200)
      const loginBody = await login.json()
      assert.equal(loginBody.user.role, 'admin')
      const adminCookie = login.headers.get('set-cookie')?.split(';')[0]

      const userList = await fetch(`${baseUrl}/api/admin/users`, {
        headers: { Cookie: adminCookie },
      })
      assert.equal(userList.status, 200)
      const { users } = await userList.json()
      assert.deepEqual(users.map((user) => user.role).sort(), ['admin', 'restaurant_owner'])
      assert.equal('password_hash' in users[0], false)
      assert.equal('password_salt' in users[0], false)
    }, databaseName, { cleanup: false })
  } finally {
    await dropTestDatabase(databaseName)
  }
})
