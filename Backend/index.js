import { createHash, randomBytes, scrypt as callbackScrypt, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { GridFSBucket, MongoClient, ObjectId } from 'mongodb'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'

const scrypt = promisify(callbackScrypt)
const sessionLifetimeMs = 7 * 24 * 60 * 60 * 1000
const maximumRequestBytes = 16 * 1024
const maximumImageRequestBytes = 3 * 1024 * 1024
const maximumImageBytes = 2 * 1024 * 1024
const maximumBannerMediaBytes = 15 * 1024 * 1024
const maximumBannerMediaRequestBytes = 21 * 1024 * 1024
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const signupRoles = new Set(['restaurant_owner', 'customer', 'delivery_driver'])
const defaultMongoUri = 'mongodb://127.0.0.1:27017'
const defaultMongoDatabase = 'owner'
const weekDays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
const defaultCuisineCategories = ['Chinese', 'Italian', 'Punjabi', 'Gujarati', 'Indian', 'Other']
const supportedCurrencies = new Set(['USD', 'INR', 'CAD', 'GBP', 'EUR', 'AUD'])
const supportedImageTypes = new Set(['image/jpeg', 'image/png', 'image/svg+xml', 'image/webp'])
const supportedBannerVideoTypes = new Set(['video/mp4', 'video/webm'])
// const defaultHomepageBanners = [
//   {
//     category: 'MADE WITH MASALA & MEMORIES',
//     title: 'Fresh off the flame.',
//     description: 'A little spice, a lot of heart. Find your new favorite, made fresh and shared with love.',
//     media_url: 'https://videos.pexels.com/video-files/40319717/17223355_2560_1440_30fps.mp4',
//     previous_media_url: 'https://images.pexels.com/videos/40319717/amsterdam-butter-chicken-curry-indian-cuisine-40319717.jpeg?auto=compress&cs=tinysrgb&w=1600',
//     media_type: 'video/mp4',
//   },
//   {
//     category: 'GATHER ROUND',
//     title: 'A curry worth sharing.',
//     description: 'Slow-cooked, spice-kissed, and even better when there is room for one more.',
//     media_url: 'https://videos.pexels.com/video-files/40342175/17234172_1920_1080_30fps.mp4',
//     previous_media_url: 'https://images.pexels.com/videos/40342175/amsterdam-indian-cuisine-indian-food-40342175.jpeg?auto=compress&cs=tinysrgb&w=1600',
//     media_type: 'video/mp4',
//   },
//   {
//     category: 'TRADITIONAL TASTE',
//     title: 'Savor every bite.',
//     description: 'Comforting favorites, bright flavors, and the kind of meal that brings everyone together.',
//     media_url: 'https://videos.pexels.com/video-files/40342178/17234178_1920_1080_30fps.mp4',
//     previous_media_url: 'https://images.pexels.com/videos/40342178/amsterdam-indian-cuisine-indian-food-40342178.jpeg?auto=compress&cs=tinysrgb&w=1600',
//     media_type: 'video/mp4',
//   },
//   {
//     category: 'GOOD FOOD, GOOD COMPANY',
//     title: 'Colorful food, made fresh.',
//     description: 'Watch the good stuff come together, then pull up a chair and stay a while.',
//     media_url: 'https://videos.pexels.com/video-files/30044755/12888245_1080_1920_30fps.mp4',
//     previous_media_url: 'https://images.pexels.com/videos/30044755/pexels-photo-30044755.jpeg?auto=compress&cs=tinysrgb&w=1200',
//     media_type: 'video/mp4',
//   },
// ]

function isCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function respond(response, status, data, headers = {}) {
  response.writeHead(status, {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  })
  response.end(JSON.stringify(data))
}

function serializeBanner(banner, index = 0) {
  return {
    id: banner.id,
    category: banner.category,
    title: banner.title,
    description: banner.description,
    mediaUrl: banner.media_url,
    mediaType: banner.media_type,
    orderIndex: Number.isInteger(banner.order_index) ? banner.order_index : index + 1,
    isActive: banner.is_active !== false,
  }
}

function matchesImageSignature(contents, mimeType) {
  if (mimeType === 'image/jpeg') {
    return contents.length >= 3 && contents[0] === 0xff && contents[1] === 0xd8 && contents[2] === 0xff
  }
  if (mimeType === 'image/png') {
    return contents.length >= 8 && contents.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
  }
  if (mimeType === 'image/webp') {
    return contents.length >= 12
      && contents.toString('ascii', 0, 4) === 'RIFF'
      && contents.toString('ascii', 8, 12) === 'WEBP'
  }
  if (mimeType === 'image/svg+xml') {
    const svg = contents.toString('utf8')
    return !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(svg)
      && /<svg(?:\s|>)/i.test(svg)
      && /<\/svg\s*>\s*$/i.test(svg)
      && !/<!\s*(?:DOCTYPE|ENTITY)\b|<\?xml-stylesheet\b/i.test(svg)
      && !/<\s*(?:script|foreignObject|iframe|object|embed|audio|video)\b/i.test(svg)
      && !/\bon[a-z][\w:-]*\s*=/i.test(svg)
      && !/\b(?:xlink:)?(?:href|src)\s*=\s*["']?\s*(?:https?:|\/\/|data:|file:|javascript:)/i.test(svg)
      && !/url\s*\(\s*["']?\s*(?:https?:|\/\/|data:|file:|javascript:)|@import\b/i.test(svg)
  }
  return false
}

function matchesBannerMediaSignature(contents, mimeType) {
  if (supportedImageTypes.has(mimeType)) return matchesImageSignature(contents, mimeType)
  if (mimeType === 'video/mp4') {
    return contents.length >= 12 && contents.toString('ascii', 4, 8) === 'ftyp'
  }
  if (mimeType === 'video/webm') {
    return contents.length >= 4 && contents.subarray(0, 4).equals(Buffer.from('1a45dfa3', 'hex'))
  }
  return false
}

async function readJsonBody(request, maximumBytes = maximumRequestBytes) {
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

function getCookie(request, name) {
  const cookieHeader = request.headers.cookie ?? ''
  const cookie = cookieHeader.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
  return cookie?.slice(name.length + 1) ?? ''
}

function tokenDigest(token) {
  return createHash('sha256').update(token).digest('hex')
}

function sessionCookie(token, secure) {
  const flags = ['Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${sessionLifetimeMs / 1000}`]
  if (secure) flags.push('Secure')
  return `food_session=${token}; ${flags.join('; ')}`
}

function clearedSessionCookie(secure) {
  const flags = ['Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0']
  if (secure) flags.push('Secure')
  return `food_session=; ${flags.join('; ')}`
}

function validateEmail(email) {
  return typeof email === 'string'
    && email.length <= 254
    && emailPattern.test(email.trim())
}

function validateLogin(body) {
  const errors = {}
  if (!validateEmail(body.email ?? '')) errors.email = 'Enter a valid email address.'
  if (typeof body.password !== 'string' || body.password.length === 0) {
    errors.password = 'Enter a password.'
  } else if (Buffer.byteLength(body.password, 'utf8') > 128) {
    errors.password = 'Use no more than 128 bytes.'
  }
  return errors
}

function validateProfile(body) {
  const errors = {}
  if (typeof body.name !== 'string' || !body.name.trim()) {
    errors.name = 'Enter your name.'
  } else if (body.name.trim().length > 50) {
    errors.name = 'Your name must be 50 characters or fewer.'
  }
  if (!validateEmail(body.email ?? '')) errors.email = 'Enter a valid email address.'
  const phoneDigitCount = typeof body.phone === 'string' ? body.phone.replace(/\D/g, '').length : 0
  if (
    typeof body.phone !== 'string'
    || !/^[+()\d\s-]+$/.test(body.phone)
    || phoneDigitCount < 10
    || phoneDigitCount > 15
  ) {
    errors.phone = 'Enter a phone number with 10 to 15 digits, including its country code.'
  }
  return errors
}

function getPasswordRequirementFailures(password, name) {
  const nameTokens = typeof name === 'string'
    ? name.toLocaleLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []
    : []
  const lowerPassword = password.toLocaleLowerCase()
  const requirements = [
    [Array.from(password).length >= 8, 'at least 8 characters'],
    [/[a-z]/.test(password), 'one lowercase letter'],
    [/[A-Z]/.test(password), 'one uppercase letter'],
    [/\d/.test(password), 'one number'],
    [/[^A-Za-z0-9\s]/.test(password), 'one special character'],
    [/[A-Za-z]/.test(password), 'one alphabetic letter'],
    [!nameTokens.some((token) => lowerPassword.includes(token)), 'not include your name'],
  ]
  return requirements.filter(([valid]) => !valid).map(([, label]) => label)
}

function validateSignup(body) {
  const errors = validateLogin(body)
  if (typeof body.name !== 'string' || body.name.trim().length === 0) {
    errors.name = 'Enter your name.'
  } else if (body.name.trim().length > 50) {
    errors.name = 'Your name must be 50 characters or fewer.'
  }
  if (!signupRoles.has(body.role)) errors.role = 'Choose an account type.'
  const phoneDigitCount = typeof body.phone === 'string' ? body.phone.replace(/\D/g, '').length : 0
  if (
    typeof body.phone !== 'string'
    || !/^[+()\d\s-]+$/.test(body.phone)
    || phoneDigitCount < 10
    || phoneDigitCount > 15
  ) {
    errors.phone = 'Enter a phone number with 10 to 15 digits, including its country code.'
  }
  if (body.role === 'delivery_driver') {
    if (!['bicycle', 'motorcycle', 'car'].includes(body.vehicleType)) {
      errors.vehicleType = 'Choose your delivery vehicle.'
    }
  }
  if (typeof body.password === 'string' && Buffer.byteLength(body.password, 'utf8') <= 128) {
    const missing = getPasswordRequirementFailures(body.password, body.name)
    if (missing.length) errors.password = `Password needs ${missing.join(', ')}.`
  }
  if (typeof body.confirmPassword !== 'string' || body.confirmPassword !== body.password) {
    errors.confirmPassword = 'Passwords do not match.'
  }
  return errors
}

function validateRestaurant(body) {
  const errors = {}
  if (typeof body.name !== 'string' || !body.name.trim()) errors.name = 'Enter your restaurant name.'
  else if (body.name.trim().length > 50) errors.name = 'Restaurant name must be 50 characters or fewer.'
  if (typeof body.address !== 'string' || !body.address.trim()) errors.address = 'Enter your restaurant address.'
  else if (body.address.trim().length > 200) errors.address = 'Address must be 200 characters or fewer.'
  if (body.chefs !== undefined && (!Array.isArray(body.chefs) || body.chefs.length > 20)) {
    errors.chefs = 'Add up to 20 chefs.'
  } else if (Array.isArray(body.chefs)) {
    body.chefs.forEach((chef, index) => {
      if (!chef || typeof chef !== 'object' || Array.isArray(chef)) {
        errors[`chefs.${index}.name`] = 'Enter a valid chef profile.'
        return
      }
      if (typeof chef.name !== 'string' || !chef.name.trim() || chef.name.trim().length > 50) {
        errors[`chefs.${index}.name`] = 'Enter a chef name (50 characters or fewer).'
      }
      if (typeof chef.bio !== 'string' || chef.bio.length > 600) {
        errors[`chefs.${index}.bio`] = 'Chef details must be 600 characters or fewer.'
      }
      if (!Array.isArray(chef.photoUrls) || chef.photoUrls.length > 5
        || chef.photoUrls.some((url) => typeof url !== 'string' || url.length > 500
          || (!/^\/api\/images\/[a-f0-9]{24}$/i.test(url) && !/^https:\/\//i.test(url)))) {
        errors[`chefs.${index}.photoUrls`] = 'Upload up to 5 valid chef photos.'
      }
    })
  }
  const phoneDigitCount = typeof body.phone === 'string' ? body.phone.replace(/\D/g, '').length : 0
  if (
    typeof body.phone !== 'string'
    || !/^[+()\d\s-]+$/.test(body.phone)
    || phoneDigitCount < 10
    || phoneDigitCount > 15
  ) {
    errors.phone = 'Enter a phone number with 10 to 15 digits, including its country code.'
  }
  const customerCarePhone = typeof body.customerCarePhone === 'string'
    ? body.customerCarePhone
    : body.phone
  const customerCareDigits = typeof customerCarePhone === 'string'
    ? customerCarePhone.replace(/\D/g, '').length
    : 0
  if (
    typeof customerCarePhone !== 'string'
    || !/^[+()\d\s-]+$/.test(customerCarePhone)
    || customerCareDigits < 10
    || customerCareDigits > 15
  ) {
    errors.customerCarePhone = 'Enter a phone number with 10 to 15 digits, including its country code.'
  }
  const latitude = Number(body.latitude)
  const longitude = Number(body.longitude)
  const hasLatitude = typeof body.latitude === 'number'
    || (typeof body.latitude === 'string' && body.latitude.trim().length > 0)
  const hasLongitude = typeof body.longitude === 'number'
    || (typeof body.longitude === 'string' && body.longitude.trim().length > 0)
  if (!hasLatitude || !Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    errors.latitude = 'Enter a valid latitude.'
  }
  if (!hasLongitude || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    errors.longitude = 'Enter a valid longitude.'
  }

  if (!body.hours || typeof body.hours !== 'object' || Array.isArray(body.hours)) {
    errors.hours = 'Set opening hours for each day.'
  } else {
    for (const day of weekDays) {
      const schedule = body.hours[day]
      if (!schedule || typeof schedule.closed !== 'boolean') {
        errors.hours = 'Set opening hours for each day.'
        break
      }
      if (!schedule.closed && (
        typeof schedule.open !== 'string'
        || !/^([01]\d|2[0-3]):[0-5]\d$/.test(schedule.open)
        || typeof schedule.close !== 'string'
        || !/^([01]\d|2[0-3]):[0-5]\d$/.test(schedule.close)
        || schedule.open === schedule.close
      )) {
        errors.hours = `Enter valid opening and closing times for ${day}.`
        break
      }
    }
  }

  if (!Array.isArray(body.closures) || body.closures.length > 60) {
    errors.closures = 'Add up to 60 special closure dates.'
  } else if (body.closures.some((closure) => (
    !closure
    || !isCalendarDate(closure.date)
    || (closure.reason !== undefined && (typeof closure.reason !== 'string' || closure.reason.length > 100))
  ))) {
    errors.closures = 'Enter valid closure dates and reasons.'
  }
  return errors
}

function validateRestaurantReview(body) {
  const errors = {}
  const rating = Number(body.rating)
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    errors.rating = 'Choose a rating from 1 to 5 stars.'
  }
  if (typeof body.comment !== 'string' || !body.comment.trim()) {
    errors.comment = 'Write a short review.'
  } else if (body.comment.trim().length > 500) {
    errors.comment = 'Review must be 500 characters or fewer.'
  }
  return errors
}

function amountToMinorUnits(value) {
  const amount = Number(value)
  if (!Number.isFinite(amount) || amount < 0.01 || amount > 10000000) return null
  const minorUnits = Math.round(amount * 100)
  return Math.abs(amount * 100 - minorUnits) < 0.000001 ? minorUnits : null
}

function isRestaurantOpenAt(restaurant, date, time) {
  if (restaurant.closures?.some((closure) => closure.date === date)) return false
  const selectedDate = new Date(`${date}T12:00:00`)
  if (Number.isNaN(selectedDate.getTime())) return false
  const dayIndex = (selectedDate.getDay() + 6) % 7
  const todaySchedule = restaurant.hours?.[weekDays[dayIndex]]
  if (todaySchedule && !todaySchedule.closed) {
    if (todaySchedule.open < todaySchedule.close
      && time >= todaySchedule.open
      && time < todaySchedule.close) return true
    if (todaySchedule.open > todaySchedule.close && time >= todaySchedule.open) return true
  }

  const previousDate = new Date(selectedDate)
  previousDate.setDate(previousDate.getDate() - 1)
  const previousDateKey = `${previousDate.getFullYear()}-${String(previousDate.getMonth() + 1).padStart(2, '0')}-${String(previousDate.getDate()).padStart(2, '0')}`
  if (restaurant.closures?.some((closure) => closure.date === previousDateKey)) return false
  const previousDayIndex = (dayIndex + 6) % 7
  const previousSchedule = restaurant.hours?.[weekDays[previousDayIndex]]
  return Boolean(
    previousSchedule
    && !previousSchedule.closed
    && previousSchedule.close < previousSchedule.open
    && time < previousSchedule.close,
  )
}

function isRestaurantReservationSlot(restaurant, date, time) {
  if (!isRestaurantOpenAt(restaurant, date, time)) return false
  const selectedDate = new Date(`${date}T12:00:00`)
  if (Number.isNaN(selectedDate.getTime())) return false
  const dayIndex = (selectedDate.getDay() + 6) % 7
  const schedule = restaurant.hours?.[weekDays[dayIndex]]
  const [hour, minute] = time.split(':').map(Number)
  const start = hour * 60 + minute

  if (schedule && !schedule.closed) {
    const opening = Number(schedule.open.slice(0, 2)) * 60 + Number(schedule.open.slice(3, 5))
    const closing = Number(schedule.close.slice(0, 2)) * 60 + Number(schedule.close.slice(3, 5))
    if (opening < closing) {
      return start >= opening && start + 60 <= closing && (start - opening) % 60 === 0
    }
    if (opening > closing && start >= opening) {
      return start + 60 <= 24 * 60 + closing && (start - opening) % 60 === 0
    }
  }

  const previousDate = new Date(selectedDate)
  previousDate.setDate(previousDate.getDate() - 1)
  const previousDateKey = `${previousDate.getFullYear()}-${String(previousDate.getMonth() + 1).padStart(2, '0')}-${String(previousDate.getDate()).padStart(2, '0')}`
  if (restaurant.closures?.some((closure) => closure.date === previousDateKey)) return false
  const previousDayIndex = (dayIndex + 6) % 7
  const previousSchedule = restaurant.hours?.[weekDays[previousDayIndex]]
  if (!previousSchedule || previousSchedule.closed || previousSchedule.close >= previousSchedule.open) return false

  const opening = Number(previousSchedule.open.slice(0, 2)) * 60 + Number(previousSchedule.open.slice(3, 5))
  const closing = 24 * 60 + Number(previousSchedule.close.slice(0, 2)) * 60 + Number(previousSchedule.close.slice(3, 5))
  const elapsed = 24 * 60 + start - opening
  return elapsed >= 0 && elapsed + 60 <= closing - opening && elapsed % 60 === 0
}

function isRestaurantOpenNow(restaurant, now = new Date()) {
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  return isRestaurantOpenAt(restaurant, date, time)
}

function walletBalance(entries) {
  return entries.reduce(
    (balance, entry) => balance + (entry.entry_type === 'credit' ? entry.amount_minor : -entry.amount_minor),
    0,
  )
}

function walletBalances(entries) {
  const balances = new Map()
  for (const entry of entries) {
    const currency = entry.currency ?? 'INR'
    const balance = balances.get(currency) ?? 0
    balances.set(currency, balance + (entry.entry_type === 'credit' ? entry.amount_minor : -entry.amount_minor))
  }
  return [...balances.entries()]
    .sort(([first], [second]) => first.localeCompare(second))
    .map(([currency, balanceMinor]) => ({ currency, balance: balanceMinor / 100 }))
}

async function hashPassword(password, salt = randomBytes(16)) {
  const derivedKey = await scrypt(password, salt, 64, {
    maxmem: 64 * 1024 * 1024,
    N: 16384,
    r: 8,
    p: 1,
  })
  return { salt, hash: derivedKey }
}

async function connectMongo({ mongoUri, databaseName }) {
  const client = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 5000 })
  try {
    await client.connect()
    const database = client.db(databaseName)
    const imageBucket = new GridFSBucket(database, { bucketName: 'restaurant_images' })
    const bannerMediaBucket = new GridFSBucket(database, { bucketName: 'banner_media' })
    const users = database.collection('users')
    const sessions = database.collection('sessions')
    const restaurants = database.collection('restaurants')
    const reservations = database.collection('reservations')
    const restaurantReviews = database.collection('restaurant_reviews')
    const menuCategories = database.collection('menu_categories')
    const menuItems = database.collection('menu_items')
    const banners = database.collection('banners')
    const orders = database.collection('orders')
    const walletEntries = database.collection('wallet_entries')
    await Promise.all([
      users.createIndex({ email: 1 }, { unique: true }),
      banners.createIndex({ id: 1 }, { unique: true }),
      sessions.createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 }),
      restaurants.createIndex({ owner_id: 1 }, { unique: true }),
      reservations.createIndex({ restaurant_id: 1, date: 1, time: 1 }),
      restaurantReviews.createIndex({ restaurant_id: 1, created_at: -1 }),
      restaurantReviews.createIndex({ restaurant_id: 1, user_id: 1 }, { unique: true }),
      menuCategories.createIndex({ restaurant_id: 1, normalized_name: 1 }, { unique: true }),
      menuItems.createIndex({ restaurant_id: 1, available: 1, category_id: 1 }),
      banners.createIndex({ created_at: 1 }),
      orders.createIndex({ restaurant_id: 1, status: 1, created_at: -1 }),
      orders.createIndex({ driver_id: 1, status: 1, created_at: -1 }),
      orders.createIndex({ status: 1, driver_id: 1, created_at: -1 }),
      walletEntries.createIndex({ account_type: 1, account_id: 1, created_at: -1 }),
      walletEntries.createIndex(
        { account_type: 1, account_id: 1, order_id: 1 },
        { unique: true, partialFilterExpression: { order_id: { $type: 'string' } } },
      ),
    ])
    return {
      client,
      database,
      imageBucket,
      bannerMediaBucket,
      users,
      sessions,
      restaurants,
      reservations,
      restaurantReviews,
      menuCategories,
      menuItems,
      banners,
      orders,
      walletEntries,
    }
  } catch (error) {
    await client.close()
    throw error
  }
}

export async function seedDefaultBanners({
  mongoUri = process.env.MONGODB_URI ?? defaultMongoUri,
  databaseName = process.env.MONGODB_DATABASE ?? defaultMongoDatabase,
} = {}) {
  const { client, banners } = await connectMongo({ mongoUri, databaseName })
  try {
    if (await banners.estimatedDocumentCount() > 0) {
      for (const banner of defaultHomepageBanners) {
        await banners.updateOne(
          { created_by: 'system', media_url: banner.previous_media_url },
          { $set: { media_url: banner.media_url, media_type: banner.media_type, updated_at: new Date() } },
        )
      }
      return { seeded: false }
    }
    const now = new Date()
    await banners.insertMany(defaultHomepageBanners.map((banner, index) => {
      const seedBanner = { ...banner }
      delete seedBanner.previous_media_url
      return {
        id: randomBytes(16).toString('hex'),
        ...seedBanner,
        order_index: index + 1,
        is_active: true,
        created_by: 'system',
        created_at: now,
        updated_at: now,
      }
    }))
    return { seeded: true }
  } finally {
    await client.close()
  }
}

export async function seedAdminAccount({
  mongoUri = process.env.MONGODB_URI ?? defaultMongoUri,
  databaseName = process.env.MONGODB_DATABASE ?? defaultMongoDatabase,
  email = process.env.ADMIN_EMAIL ?? 'admin@indianfood.com',
  password = process.env.ADMIN_PASSWORD ?? 'Admin@123',
} = {}) {
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : ''
  if (!validateEmail(normalizedEmail)) throw new Error('Set a valid ADMIN_EMAIL.')
  if (typeof password !== 'string') throw new Error('Set ADMIN_PASSWORD before seeding.')
  if (
    Array.from(password).length < 8
    || Buffer.byteLength(password, 'utf8') > 128
    || !/[a-z]/.test(password)
    || !/[A-Z]/.test(password)
    || !/\d/.test(password)
    || !/[^A-Za-z0-9\s]/.test(password)
  ) {
    throw new Error('ADMIN_PASSWORD must meet the signup password requirements.')
  }

  const { client, users } = await connectMongo({ mongoUri, databaseName })
  try {
    const existing = await users.findOne(
      { email: normalizedEmail },
      { projection: { _id: 0, id: 1, role: 1 } },
    )
    if (existing?.role === 'admin') return { email: normalizedEmail, created: false }
    if (existing) throw new Error('The admin email already belongs to a non-admin account.')

    const id = randomBytes(16).toString('hex')
    const name = 'Indian Food Administrator'
    const { salt, hash } = await hashPassword(password)
    try {
      await users.insertOne({
        id,
        name,
        email: normalizedEmail,
        password_salt: salt.toString('hex'),
        password_hash: hash.toString('hex'),
        role: 'admin',
        created_at: new Date(),
      })
    } catch (error) {
      if (error.code === 11000) {
        const competingAccount = await users.findOne(
          { email: normalizedEmail },
          { projection: { _id: 0, role: 1 } },
        )
        if (competingAccount?.role === 'admin') return { email: normalizedEmail, created: false }
        throw new Error('The admin email already belongs to a non-admin account.')
      }
      throw error
    }

    return { email: normalizedEmail, created: true }
  } finally {
    await client.close()
  }
}

export async function createAuthServer({
  mongoUri = process.env.MONGODB_URI ?? defaultMongoUri,
  databaseName = process.env.MONGODB_DATABASE ?? defaultMongoDatabase,
  secureCookies = process.env.NODE_ENV === 'production',
} = {}) {
  const {
    client,
    database,
    imageBucket,
    bannerMediaBucket,
    users,
    sessions,
    restaurants,
    reservations,
    restaurantReviews,
    menuCategories,
    menuItems,
    banners,
    orders,
    walletEntries,
  } = await connectMongo({ mongoUri, databaseName })
  const userBySession = async (token) => {
    const session = await sessions.findOne({
      token_hash: tokenDigest(token),
      expires_at: { $gt: new Date() },
    })
    if (!session) return null
    return users.findOne(
      { id: session.user_id },
      { projection: { _id: 0, id: 1, name: 1, email: 1, phone: 1, role: 1, driver_status: 1 } },
    )
  }
  const requestUser = async (request) => {
    const token = getCookie(request, 'food_session')
    return token ? userBySession(token) : null
  }

  const issueSession = async (response, userId) => {
    const token = randomBytes(32).toString('base64url')
    await sessions.insertOne({
      token_hash: tokenDigest(token),
      user_id: userId,
      expires_at: new Date(Date.now() + sessionLifetimeMs),
    })
    response.setHeader('Set-Cookie', sessionCookie(token, secureCookies))
  }

  const server = createServer(async (request, response) => {
    const pathname = new URL(request.url ?? '/', 'http://localhost').pathname
    try {
      if (request.method === 'GET' && pathname === '/api/health') {
        await database.command({ ping: 1 })
        respond(response, 200, { status: 'ok' })
        return
      }

      if (request.method === 'GET' && pathname === '/api/banners') {
        const bannerList = await banners.find(
          { is_active: { $ne: false } },
          { projection: { _id: 0, id: 1, category: 1, title: 1, description: 1, media_url: 1, media_type: 1, order_index: 1, is_active: 1, created_at: 1 } },
        ).sort({ order_index: 1, created_at: 1 }).toArray()
        respond(response, 200, { banners: bannerList.map(serializeBanner) })
        return
      }

      const bannerMediaPathMatch = pathname.match(/^\/api\/banner-media\/([a-f0-9]{24})$/i)
      if (request.method === 'GET' && bannerMediaPathMatch) {
        const [file] = await bannerMediaBucket.find({ _id: new ObjectId(bannerMediaPathMatch[1]) }).limit(1).toArray()
        if (!file || (!supportedImageTypes.has(file.metadata?.mime_type)
          && !supportedBannerVideoTypes.has(file.metadata?.mime_type))) {
          respond(response, 404, { error: 'That banner media was not found.' })
          return
        }
        response.writeHead(200, {
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Content-Length': file.length,
          'Content-Type': file.metadata.mime_type,
          'X-Content-Type-Options': 'nosniff',
        })
        bannerMediaBucket.openDownloadStream(file._id)
          .on('error', (error) => {
            if (!response.headersSent) respond(response, 500, { error: 'Could not load this banner media.' })
            else response.destroy(error)
          })
          .pipe(response)
        return
      }

      const adminBannersPath = pathname === '/api/admin/banners'
      const adminBannerIdMatch = pathname.match(/^\/api\/admin\/banners\/([a-f0-9]{32})$/i)
      const adminBannerStatusMatch = pathname.match(/^\/api\/admin\/banners\/([a-f0-9]{32})\/status$/i)
      const adminBannerMediaUpload = request.method === 'POST' && pathname === '/api/admin/banner-media'
      const adminBannerMediaDeleteMatch = request.method === 'DELETE'
        ? pathname.match(/^\/api\/admin\/banner-media\/([a-f0-9]{24})$/i)
        : null
      if (
        adminBannerMediaUpload
        || adminBannerMediaDeleteMatch
        || (adminBannersPath && ['GET', 'POST'].includes(request.method ?? ''))
        || (adminBannerIdMatch && ['PUT', 'DELETE'].includes(request.method ?? ''))
        || (adminBannerStatusMatch && request.method === 'PATCH')
      ) {
        const admin = await requestUser(request)
        if (!admin) {
          respond(response, 401, { error: 'Sign in with an admin account to manage banners.' })
          return
        }
        if (admin.role !== 'admin') {
          respond(response, 403, { error: 'Admin access is required.' })
          return
        }

        if (adminBannerMediaUpload) {
          const body = await readJsonBody(request, maximumBannerMediaRequestBytes)
          const fileName = typeof body.fileName === 'string' ? body.fileName.trim().slice(0, 120) : ''
          const mimeType = body.mimeType
          const contentBase64 = body.contentBase64
          const supportedType = supportedImageTypes.has(mimeType) || supportedBannerVideoTypes.has(mimeType)
          if (!fileName || !supportedType) {
            respond(response, 400, { error: 'Choose a JPEG, PNG, SVG, WebP, MP4, or WebM file.' })
            return
          }
          if (typeof contentBase64 !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(contentBase64)) {
            respond(response, 400, { error: 'The media file could not be read.' })
            return
          }
          const contents = Buffer.from(contentBase64, 'base64')
          if (
            !contents.length
            || contents.length > maximumBannerMediaBytes
            || contents.toString('base64') !== contentBase64
          ) {
            respond(response, 413, { error: 'Banner media must be 15 MB or smaller.' })
            return
          }
          if (!matchesBannerMediaSignature(contents, mimeType)) {
            respond(response, 400, { error: 'The media contents do not match the selected file type.' })
            return
          }
          const upload = bannerMediaBucket.openUploadStream(
            `${randomBytes(8).toString('hex')}-${fileName.replace(/[^\w.-]/g, '_')}`,
            { metadata: { admin_id: admin.id, mime_type: mimeType } },
          )
          await new Promise((resolve, reject) => {
            upload.once('error', reject)
            upload.once('finish', resolve)
            upload.end(contents)
          })
          respond(response, 201, {
            mediaUrl: `/api/banner-media/${upload.id.toString()}`,
            mediaType: mimeType,
          })
          return
        }

        if (adminBannerMediaDeleteMatch) {
          const mediaId = new ObjectId(adminBannerMediaDeleteMatch[1])
          const [file] = await bannerMediaBucket.find({ _id: mediaId }).limit(1).toArray()
          if (!file || file.metadata?.admin_id !== admin.id) {
            respond(response, 404, { error: 'That banner media was not found.' })
            return
          }
          if (await banners.findOne({ media_url: `/api/banner-media/${mediaId.toString()}` })) {
            respond(response, 409, { error: 'Remove this media from its banner before deleting it.' })
            return
          }
          await bannerMediaBucket.delete(mediaId)
          respond(response, 200, { message: 'Banner media deleted.' })
          return
        }

        if (adminBannersPath && request.method === 'GET') {
          const bannerList = await banners.find(
            {},
            { projection: { _id: 0, id: 1, category: 1, title: 1, description: 1, media_url: 1, media_type: 1, order_index: 1, is_active: 1, created_at: 1 } },
          ).sort({ order_index: 1, created_at: 1 }).toArray()
          respond(response, 200, { banners: bannerList.map(serializeBanner) })
          return
        }

        if (adminBannerStatusMatch && request.method === 'PATCH') {
          const body = await readJsonBody(request)
          if (typeof body.isActive !== 'boolean') {
            respond(response, 400, { error: 'Choose whether this banner is active.' })
            return
          }
          const result = await banners.updateOne(
            { id: adminBannerStatusMatch[1] },
            { $set: { is_active: body.isActive, updated_at: new Date() } },
          )
          if (!result.matchedCount) {
            respond(response, 404, { error: 'That banner was not found.' })
            return
          }
          respond(response, 200, { message: `Banner ${body.isActive ? 'activated' : 'deactivated'}.` })
          return
        }

        if (adminBannerIdMatch && request.method === 'DELETE') {
          const result = await banners.deleteOne({ id: adminBannerIdMatch[1] })
          if (!result.deletedCount) {
            respond(response, 404, { error: 'That banner was not found.' })
            return
          }
          respond(response, 200, { message: 'Banner deleted.' })
          return
        }

        const body = await readJsonBody(request)
        const category = typeof body.category === 'string' ? body.category.trim() : ''
        const title = typeof body.title === 'string' ? body.title.trim() : ''
        const description = typeof body.description === 'string' ? body.description.trim() : ''
        const mediaUrl = typeof body.mediaUrl === 'string' ? body.mediaUrl.trim() : ''
        const mediaType = body.mediaType
        const orderIndex = Number(body.orderIndex)
        const isActive = body.isActive
        const existingBanner = adminBannerIdMatch
          ? await banners.findOne({ id: adminBannerIdMatch[1] })
          : null
        if (adminBannerIdMatch && !existingBanner) {
          respond(response, 404, { error: 'That banner was not found.' })
          return
        }
        const errors = {}
        if (!category || category.length > 60) errors.category = 'Enter a category (60 characters or fewer).'
        if (!title || title.length > 100) errors.title = 'Enter a title (100 characters or fewer).'
        if (!description || description.length > 500) {
          errors.description = 'Enter a description (500 characters or fewer).'
        }
        const uploadedMediaUrl = /^\/api\/banner-media\/[a-f0-9]{24}$/i.test(mediaUrl)
        const unchangedSystemMedia = existingBanner?.created_by === 'system'
          && existingBanner.media_url === mediaUrl
          && existingBanner.media_type === mediaType
        if (!uploadedMediaUrl && !unchangedSystemMedia) {
          errors.mediaUrl = 'Upload a photo or video file for this banner.'
        }
        if (!supportedImageTypes.has(mediaType) && !supportedBannerVideoTypes.has(mediaType)) {
          errors.mediaType = 'Choose a supported photo or video.'
        }
        if (!Number.isInteger(orderIndex) || orderIndex < 1 || orderIndex > 9999) {
          errors.orderIndex = 'Enter a display position from 1 to 9999.'
        }
        if (typeof isActive !== 'boolean') errors.isActive = 'Choose whether this banner is active.'
        if (uploadedMediaUrl && !errors.mediaType) {
          const mediaId = new ObjectId(mediaUrl.slice('/api/banner-media/'.length))
          const mediaFile = await bannerMediaBucket.find({
            _id: mediaId,
            'metadata.admin_id': admin.id,
            'metadata.mime_type': mediaType,
          }).limit(1).next()
          if (!mediaFile) errors.mediaUrl = 'Use a photo or video uploaded by this administrator.'
        }
        if (Object.keys(errors).length) {
          respond(response, 400, { error: 'Check the highlighted banner fields.', errors })
          return
        }

        const now = new Date()
        if (adminBannerIdMatch) {
          const result = await banners.updateOne(
            { id: adminBannerIdMatch[1] },
            {
              $set: {
                category,
                title,
                description,
                media_url: mediaUrl,
                media_type: mediaType,
                order_index: orderIndex,
                is_active: isActive,
                updated_at: now,
              },
            },
          )
          if (!result.matchedCount) {
            respond(response, 404, { error: 'That banner was not found.' })
            return
          }
          respond(response, 200, { message: 'Banner updated.' })
          return
        }

        const banner = {
          id: randomBytes(16).toString('hex'),
          category,
          title,
          description,
          media_url: mediaUrl,
          media_type: mediaType,
          order_index: orderIndex,
          is_active: isActive,
          created_by: admin.id,
          created_at: now,
          updated_at: now,
        }
        await banners.insertOne(banner)
        respond(response, 201, {
          banner: {
            id: banner.id,
            category: banner.category,
            title: banner.title,
            description: banner.description,
            mediaUrl: banner.media_url,
            mediaType: banner.media_type,
          },
        })
        return
      }

      if (request.method === 'GET' && pathname === '/api/auth/session') {
        const token = getCookie(request, 'food_session')
        const sessionUser = token ? await userBySession(token) : null
        if (token && !sessionUser) {
          await sessions.deleteOne({ token_hash: tokenDigest(token) })
          response.setHeader('Set-Cookie', clearedSessionCookie(secureCookies))
        }
        const user = sessionUser
          ? {
            id: sessionUser.id,
            name: sessionUser.name,
            email: sessionUser.email,
            phone: sessionUser.phone ?? '',
            role: sessionUser.role,
            ...(sessionUser.role === 'delivery_driver'
              ? { driverStatus: sessionUser.driver_status ?? 'pending' }
              : {}),
          }
          : null
        respond(response, 200, { user })
        return
      }

      const imagePathMatch = pathname.match(/^\/api\/images\/([a-f0-9]{24})$/i)
      if (request.method === 'GET' && imagePathMatch) {
        const [file] = await imageBucket.find({ _id: new ObjectId(imagePathMatch[1]) }).limit(1).toArray()
        if (!file || !supportedImageTypes.has(file.metadata?.mime_type)) {
          respond(response, 404, { error: 'That image was not found.' })
          return
        }
        response.writeHead(200, {
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Content-Length': file.length,
          'Content-Type': file.metadata.mime_type,
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; sandbox",
        })
        imageBucket.openDownloadStream(file._id)
          .on('error', (error) => {
            if (!response.headersSent) respond(response, 500, { error: 'Could not load this image.' })
            else response.destroy(error)
          })
          .pipe(response)
        return
      }

      if (request.method === 'POST' && pathname === '/api/images') {
        const owner = await requestUser(request)
        if (!owner) {
          respond(response, 401, { error: 'Sign in to upload restaurant images.' })
          return
        }
        if (owner.role !== 'restaurant_owner') {
          respond(response, 403, { error: 'Restaurant-owner access is required to upload images.' })
          return
        }
        const restaurant = await restaurants.findOne(
          { owner_id: owner.id },
          { projection: { _id: 0, id: 1 } },
        )
        if (!restaurant) {
          respond(response, 409, { error: 'Create your restaurant profile before uploading images.' })
          return
        }
        const body = await readJsonBody(request, maximumImageRequestBytes)
        const fileName = typeof body.fileName === 'string' ? body.fileName.trim().slice(0, 120) : ''
        const mimeType = body.mimeType
        const contentBase64 = body.contentBase64
        if (!fileName || !supportedImageTypes.has(mimeType)) {
          respond(response, 400, { error: 'Choose a JPEG/JPG, PNG, SVG, or WebP image.' })
          return
        }
        if (typeof contentBase64 !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(contentBase64)) {
          respond(response, 400, { error: 'The image file could not be read.' })
          return
        }
        const contents = Buffer.from(contentBase64, 'base64')
        if (
          !contents.length
          || contents.length > maximumImageBytes
          || contents.toString('base64') !== contentBase64
        ) {
          respond(response, 413, { error: 'Each image must be smaller than 2 MB.' })
          return
        }
        if (!matchesImageSignature(contents, mimeType)) {
          respond(response, 400, { error: 'The image contents do not match the selected file type.' })
          return
        }
        const upload = imageBucket.openUploadStream(
          `${randomBytes(8).toString('hex')}-${fileName.replace(/[^\w.-]/g, '_')}`,
          { metadata: { owner_id: owner.id, restaurant_id: restaurant.id, mime_type: mimeType } },
        )
        await new Promise((resolve, reject) => {
          upload.once('error', reject)
          upload.once('finish', resolve)
          upload.end(contents)
        })
        respond(response, 201, { imageUrl: `/api/images/${upload.id.toString()}` })
        return
      }

      const imageDeleteMatch = request.method === 'DELETE'
        ? pathname.match(/^\/api\/images\/([a-f0-9]{24})$/i)
        : null
      if (imageDeleteMatch) {
        const owner = await requestUser(request)
        if (!owner) {
          respond(response, 401, { error: 'Sign in to manage restaurant images.' })
          return
        }
        if (owner.role !== 'restaurant_owner') {
          respond(response, 403, { error: 'Restaurant-owner access is required to manage images.' })
          return
        }
        const fileId = new ObjectId(imageDeleteMatch[1])
        const [file, restaurant] = await Promise.all([
          imageBucket.find({ _id: fileId }).limit(1).next(),
          restaurants.findOne({ owner_id: owner.id }, { projection: { _id: 0, id: 1 } }),
        ])
        if (!file || file.metadata?.owner_id !== owner.id || file.metadata?.restaurant_id !== restaurant?.id) {
          respond(response, 404, { error: 'That restaurant image was not found.' })
          return
        }
        const imageUrl = `/api/images/${fileId.toString()}`
        const [chefReference, menuReference] = await Promise.all([
          restaurants.findOne({ owner_id: owner.id, 'chefs.photo_urls': imageUrl }, { projection: { _id: 1 } }),
          menuItems.findOne({ restaurant_id: restaurant.id, image_urls: imageUrl }, { projection: { _id: 1 } }),
        ])
        if (chefReference || menuReference) {
          respond(response, 409, { error: 'Remove this image from its profile before deleting it.' })
          return
        }
        await imageBucket.delete(fileId)
        respond(response, 200, { message: 'Image deleted.' })
        return
      }

      if (request.method === 'GET' && pathname === '/api/restaurants') {
        const restaurantList = await restaurants.find(
          {},
          {
            projection: {
              _id: 0, id: 1, name: 1, address: 1, phone: 1, customer_care_phone: 1,
              latitude: 1, longitude: 1, hours: 1, closures: 1,
            },
          },
        ).sort({ name: 1 }).toArray()
        respond(response, 200, {
          restaurants: restaurantList.map((restaurant) => ({
            ...restaurant,
            customerCarePhone: restaurant.customer_care_phone ?? restaurant.phone,
            isOpen: isRestaurantOpenNow(restaurant),
          })),
        })
        return
      }

      if (request.method === 'GET' && pathname === '/api/chefs') {
        const chefList = await restaurants.find(
          {
            $or: [
              { 'chefs.0': { $exists: true } },
              { chef_name: { $type: 'string', $ne: '' } },
            ],
          },
          {
            projection: {
              _id: 0, id: 1, name: 1, address: 1, phone: 1, customer_care_phone: 1,
              latitude: 1, longitude: 1, hours: 1, closures: 1, chefs: 1,
              chef_name: 1, chef_bio: 1, chef_photo_url: 1,
            },
          },
        ).sort({ chef_name: 1 }).toArray()
        const chefProfiles = chefList.flatMap((restaurant) => (
          restaurant.chefs?.length
            ? restaurant.chefs.map((chef) => ({ restaurant, chef }))
            : [{
              restaurant,
              chef: {
                id: restaurant.id,
                name: restaurant.chef_name,
                bio: restaurant.chef_bio ?? '',
                photo_urls: restaurant.chef_photo_url ? [restaurant.chef_photo_url] : [],
              },
            }]
        ))
        const reviewsByRestaurant = chefProfiles.length
          ? await restaurantReviews.aggregate([
            { $match: { restaurant_id: { $in: [...new Set(chefProfiles.map(({ restaurant }) => restaurant.id))] } } },
            { $sort: { created_at: -1 } },
            {
              $group: {
                _id: '$restaurant_id',
                reviewCount: { $sum: 1 },
                averageRating: { $avg: '$rating' },
                reviews: {
                  $push: {
                    id: '$id',
                    name: '$reviewer_name',
                    rating: '$rating',
                    comment: '$comment',
                    createdAt: '$created_at',
                  },
                },
              },
            },
            {
              $project: {
                reviewCount: 1,
                averageRating: { $round: ['$averageRating', 1] },
                reviews: { $slice: ['$reviews', 6] },
              },
            },
          ]).toArray()
          : []
        const reviewDetails = new Map(reviewsByRestaurant.map((entry) => [entry._id, entry]))
        respond(response, 200, {
          chefs: chefProfiles.map(({ restaurant, chef }) => {
            const review = reviewDetails.get(restaurant.id)
            return {
              id: chef.id,
              chef: {
                name: chef.name,
                bio: chef.bio ?? '',
                photoUrls: chef.photo_urls ?? [],
              },
              restaurant: {
                id: restaurant.id,
                name: restaurant.name,
                address: restaurant.address,
                phone: restaurant.phone,
                customerCarePhone: restaurant.customer_care_phone ?? restaurant.phone,
                latitude: restaurant.latitude,
                longitude: restaurant.longitude,
                hours: restaurant.hours,
                closures: restaurant.closures,
                isOpen: isRestaurantOpenNow(restaurant),
              },
              reviewCount: review?.reviewCount ?? 0,
              averageRating: review?.averageRating ?? null,
              reviews: review?.reviews ?? [],
            }
          }),
        })
        return
      }

      const restaurantReviewMatch = pathname.match(/^\/api\/restaurants\/([a-f0-9]+)\/reviews$/i)
      if (request.method === 'POST' && restaurantReviewMatch) {
        const reviewer = await requestUser(request)
        if (!reviewer) {
          respond(response, 401, { error: 'Sign in with a customer account to leave a review.' })
          return
        }
        if (reviewer.role !== 'customer') {
          respond(response, 403, { error: 'Only customer accounts can leave restaurant reviews.' })
          return
        }
        const body = await readJsonBody(request)
        const errors = validateRestaurantReview(body)
        if (Object.keys(errors).length) {
          respond(response, 400, { error: 'Check the highlighted fields.', errors })
          return
        }
        const restaurant = await restaurants.findOne(
          { id: restaurantReviewMatch[1] },
          { projection: { _id: 0, id: 1, chef_name: 1, chefs: 1 } },
        )
        if (!restaurant || !(restaurant.chefs?.length || restaurant.chef_name)) {
          respond(response, 404, { error: 'That chef profile is not available for review.' })
          return
        }
        const review = {
          id: randomBytes(16).toString('hex'),
          restaurant_id: restaurant.id,
          user_id: reviewer.id,
          reviewer_name: reviewer.name,
          rating: Number(body.rating),
          comment: body.comment.trim(),
          created_at: new Date(),
        }
        try {
          await restaurantReviews.insertOne(review)
        } catch (error) {
          if (error.code !== 11000) throw error
          respond(response, 409, { error: 'You have already reviewed this restaurant.' })
          return
        }
        respond(response, 201, {
          review: {
            id: review.id,
            name: review.reviewer_name,
            rating: review.rating,
            comment: review.comment,
            createdAt: review.created_at,
          },
        })
        return
      }

      if (request.method === 'GET' && pathname === '/api/menu') {
        const [restaurantList, categoryList, itemList] = await Promise.all([
          restaurants.find(
            {},
            { projection: { _id: 0, id: 1, name: 1, address: 1, phone: 1, customer_care_phone: 1, latitude: 1, longitude: 1, hours: 1, closures: 1, menu_currency: 1 } },
          ).sort({ name: 1 }).toArray(),
          menuCategories.find({}, { projection: { _id: 0, id: 1, restaurant_id: 1, name: 1 } }).toArray(),
          menuItems.find(
            { available: true },
            { projection: { _id: 0, id: 1, restaurant_id: 1, category_id: 1, category_name: 1, name: 1, description: 1, price_minor: 1, image_url: 1, image_urls: 1 } },
          ).toArray(),
        ])
        const restaurantsWithMenus = restaurantList.map((restaurant) => ({
          ...restaurant,
          customerCarePhone: restaurant.customer_care_phone,
          isOpen: isRestaurantOpenNow(restaurant),
          categories: categoryList
            .filter((category) => category.restaurant_id === restaurant.id)
            .map(({ id, name }) => ({ id, name })),
          items: itemList
            .filter((item) => item.restaurant_id === restaurant.id)
            .map((item) => ({
              id: item.id,
              categoryId: item.category_id,
              category: item.category_name,
              name: item.name,
              description: item.description,
              price: item.price_minor / 100,
              imageUrl: item.image_url,
              imageUrls: item.image_urls?.length ? item.image_urls : item.image_url ? [item.image_url] : [],
            })),
          currency: restaurant.menu_currency ?? 'USD',
        })).filter((restaurant) => restaurant.items.length > 0)
        respond(response, 200, { restaurants: restaurantsWithMenus })
        return
      }

      const ownerMenuMatch = pathname === '/api/restaurants/mine/menu'
      const ownerMenuCategoryMatch = pathname === '/api/restaurants/mine/menu/categories'
      const ownerMenuItemMatch = pathname === '/api/restaurants/mine/menu/items'
      const ownerMenuCurrencyMatch = pathname === '/api/restaurants/mine/menu/currency'
      const ownerMenuItemIdMatch = pathname.match(/^\/api\/restaurants\/mine\/menu\/items\/([a-f0-9]{32})$/)
      if (
        (ownerMenuMatch && request.method === 'GET')
        || (ownerMenuCategoryMatch && request.method === 'POST')
        || (ownerMenuCurrencyMatch && request.method === 'PUT')
        || (ownerMenuItemMatch && request.method === 'POST')
        || (ownerMenuItemIdMatch && request.method === 'PUT')
        || (ownerMenuItemIdMatch && request.method === 'DELETE')
      ) {
        const owner = await requestUser(request)
        if (!owner) {
          respond(response, 401, { error: 'Sign in to manage your restaurant menu.' })
          return
        }
        if (owner.role !== 'restaurant_owner') {
          respond(response, 403, { error: 'Restaurant-owner access is required.' })
          return
        }
        const restaurant = await restaurants.findOne(
          { owner_id: owner.id },
          { projection: { _id: 0, id: 1, menu_currency: 1 } },
        )
        if (!restaurant) {
          respond(response, 409, { error: 'Create your restaurant profile before managing menu items.' })
          return
        }

        if (ownerMenuMatch) {
          await menuCategories.bulkWrite(defaultCuisineCategories.map((name) => {
            const normalizedName = name.toLocaleLowerCase()
            return {
              updateOne: {
                filter: { restaurant_id: restaurant.id, normalized_name: normalizedName },
                update: {
                  $setOnInsert: {
                    id: randomBytes(16).toString('hex'),
                    restaurant_id: restaurant.id,
                    name,
                    normalized_name: normalizedName,
                    created_at: new Date(),
                  },
                },
                upsert: true,
              },
            }
          }))
          const [categories, items] = await Promise.all([
            menuCategories.find(
              { restaurant_id: restaurant.id },
              { projection: { _id: 0, id: 1, name: 1 } },
            ).sort({ name: 1 }).toArray(),
            menuItems.find(
              { restaurant_id: restaurant.id },
              { projection: { _id: 0, id: 1, category_id: 1, category_name: 1, name: 1, description: 1, price_minor: 1, image_url: 1, image_urls: 1, available: 1 } },
            ).sort({ created_at: -1 }).toArray(),
          ])
          respond(response, 200, {
            categories,
            currency: restaurant.menu_currency ?? 'USD',
            items: items.map((item) => ({
              id: item.id,
              categoryId: item.category_id,
              category: item.category_name,
              name: item.name,
              description: item.description,
              price: item.price_minor / 100,
              imageUrl: item.image_url,
              imageUrls: item.image_urls?.length ? item.image_urls : item.image_url ? [item.image_url] : [],
              available: item.available,
            })),
          })
          return
        }

        if (ownerMenuCurrencyMatch) {
          const body = await readJsonBody(request)
          if (!supportedCurrencies.has(body.currency)) {
            respond(response, 400, {
              error: 'Choose a supported menu currency.',
              errors: { currency: 'Choose a supported menu currency.' },
            })
            return
          }
          await restaurants.updateOne(
            { id: restaurant.id },
            { $set: { menu_currency: body.currency, updated_at: new Date() } },
          )
          respond(response, 200, { currency: body.currency })
          return
        }

        if (ownerMenuCategoryMatch) {
          const body = await readJsonBody(request)
          const categoryName = typeof body.name === 'string' ? body.name.trim() : ''
          if (!categoryName || categoryName.length > 40) {
            respond(response, 400, {
              error: 'Check the category name.',
              errors: { name: 'Enter a category name (40 characters or fewer).' },
            })
            return
          }
          const normalizedName = categoryName.toLocaleLowerCase()
          if (await menuCategories.findOne({ restaurant_id: restaurant.id, normalized_name: normalizedName })) {
            respond(response, 409, { error: 'That cuisine category already exists.' })
            return
          }
          const category = {
            id: randomBytes(16).toString('hex'),
            restaurant_id: restaurant.id,
            name: categoryName,
            normalized_name: normalizedName,
            created_at: new Date(),
          }
          try {
            await menuCategories.insertOne(category)
          } catch (error) {
            if (error.code !== 11000) throw error
            respond(response, 409, { error: 'That cuisine category already exists.' })
            return
          }
          respond(response, 201, { category: { id: category.id, name: category.name } })
          return
        }

        if (request.method === 'DELETE' && ownerMenuItemIdMatch) {
          const result = await menuItems.deleteOne({
            id: ownerMenuItemIdMatch[1],
            restaurant_id: restaurant.id,
          })
          if (!result.deletedCount) {
            respond(response, 404, { error: 'That menu item was not found.' })
            return
          }
          respond(response, 200, { message: 'Menu item deleted.' })
          return
        }

        const body = await readJsonBody(request)
        const errors = {}
        const name = typeof body.name === 'string' ? body.name.trim() : ''
        const description = typeof body.description === 'string' ? body.description.trim() : ''
        const priceMinor = amountToMinorUnits(body.price)
        const imageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : ''
        const imageUrls = Array.isArray(body.imageUrls)
          ? body.imageUrls
          : imageUrl ? [imageUrl] : []
        const currency = typeof body.currency === 'string'
          ? body.currency
          : restaurant.menu_currency ?? 'USD'
        if (!name || name.length > 50) errors.name = 'Enter a dish name (50 characters or fewer).'
        if (description.length > 300) errors.description = 'Description must be 300 characters or fewer.'
        if (
          priceMinor === null
          || Number(body.price) > 9999999.99
          || !/^\d{1,7}(?:\.\d{1,2})?$/.test(String(body.price ?? ''))
        ) errors.price = 'Enter a price with up to 7 digits and 2 decimal places.'
        if (imageUrl && (
          imageUrl.length > 500
          || (!/^\/api\/images\/[a-f0-9]{24}$/i.test(imageUrl) && !/^https:\/\//i.test(imageUrl))
        )) {
          errors.imageUrl = 'Use a valid uploaded image or HTTPS image URL.'
        }
        if (
          imageUrls.length > 5
          || imageUrls.some((url) => (
            typeof url !== 'string'
            || url.length > 500
            || (!/^\/api\/images\/[a-f0-9]{24}$/i.test(url) && !/^https:\/\//i.test(url))
          ))
        ) errors.imageUrls = 'Upload up to 5 valid dish images.'
        if (!supportedCurrencies.has(currency)) errors.currency = 'Choose a supported menu currency.'
        const uploadedImageIds = imageUrls
          .filter((url) => typeof url === 'string' && /^\/api\/images\/[a-f0-9]{24}$/i.test(url))
          .map((url) => new ObjectId(url.slice('/api/images/'.length)))
        if (uploadedImageIds.length) {
          const ownedImages = await imageBucket.find({
            _id: { $in: uploadedImageIds },
            'metadata.owner_id': owner.id,
            'metadata.restaurant_id': restaurant.id,
          }).toArray()
          if (ownedImages.length !== uploadedImageIds.length) {
            errors.imageUrls = 'Use only images uploaded to your restaurant.'
          }
        }
        const category = typeof body.categoryId === 'string'
          ? await menuCategories.findOne({ id: body.categoryId, restaurant_id: restaurant.id })
          : null
        if (!category) errors.categoryId = 'Choose a cuisine category.'
        if (ownerMenuItemIdMatch && typeof body.available !== 'boolean') {
          errors.available = 'Choose whether this item is available.'
        }
        if (Object.keys(errors).length) {
          respond(response, 400, { error: 'Check the menu item details.', errors })
          return
        }
        await restaurants.updateOne(
          { id: restaurant.id },
          { $set: { menu_currency: currency, updated_at: new Date() } },
        )

        if (ownerMenuItemIdMatch) {
          const result = await menuItems.updateOne(
            { id: ownerMenuItemIdMatch[1], restaurant_id: restaurant.id },
            {
              $set: {
                category_id: category.id,
                category_name: category.name,
                name,
                description,
                price_minor: priceMinor,
                image_url: imageUrls[0] ?? '',
                image_urls: imageUrls,
                available: body.available,
                updated_at: new Date(),
              },
            },
          )
          if (!result.matchedCount) {
            respond(response, 404, { error: 'That menu item was not found.' })
            return
          }
          respond(response, 200, { message: 'Menu item updated.' })
          return
        }

        const item = {
          id: randomBytes(16).toString('hex'),
          restaurant_id: restaurant.id,
          category_id: category.id,
          category_name: category.name,
          name,
          description,
          price_minor: priceMinor,
          image_url: imageUrls[0] ?? '',
          image_urls: imageUrls,
          available: true,
          created_at: new Date(),
          updated_at: new Date(),
        }
        await menuItems.insertOne(item)
        respond(response, 201, {
          item: {
            id: item.id,
            categoryId: item.category_id,
            category: item.category_name,
            name: item.name,
            description: item.description,
            price: item.price_minor / 100,
            imageUrl: item.image_url,
            imageUrls: item.image_urls,
            available: item.available,
          },
        })
        return
      }

      if (request.method === 'POST' && pathname === '/api/orders') {
        const body = await readJsonBody(request)
        const errors = {}
        const customerName = typeof body.name === 'string' ? body.name.trim() : ''
        const phone = typeof body.phone === 'string' ? body.phone.trim() : ''
        const address = typeof body.address === 'string' ? body.address.trim() : ''
        const instructions = typeof body.instructions === 'string' ? body.instructions.trim() : ''
        if (!customerName || customerName.length > 50) errors.name = 'Enter your name (50 characters or fewer).'
        const phoneDigits = phone.replace(/\D/g, '').length
        if (!/^[+()\d\s-]+$/.test(phone) || phoneDigits < 10 || phoneDigits > 15) {
          errors.phone = 'Enter a phone number with 10 to 15 digits.'
        }
        if (address.length < 5 || address.length > 300) errors.address = 'Enter a delivery address (5–300 characters).'
        if (instructions.length > 300) errors.instructions = 'Delivery instructions must be 300 characters or fewer.'
        if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 30) {
          errors.items = 'Add between 1 and 30 menu items.'
        } else if (body.items.some((item) => (
          !item
          || typeof item.id !== 'string'
          || !Number.isInteger(item.quantity)
          || item.quantity < 1
          || item.quantity > 20
        ))) {
          errors.items = 'Choose valid menu items and quantities (1–20 each).'
        } else if (new Set(body.items.map(({ id }) => id)).size !== body.items.length) {
          errors.items = 'Each menu item can only appear once in the cart.'
        }
        const restaurant = typeof body.restaurantId === 'string'
          ? await restaurants.findOne({ id: body.restaurantId })
          : null
        if (!restaurant) errors.restaurantId = 'Choose a restaurant with an available menu.'
        if (Object.keys(errors).length) {
          respond(response, 400, { error: 'Check the order details.', errors })
          return
        }
        if (!isRestaurantOpenNow(restaurant)) {
          respond(response, 409, { error: 'This restaurant is closed and cannot accept delivery orders right now.' })
          return
        }

        const requestedIds = body.items.map(({ id }) => id)
        const storedItems = await menuItems.find({
          id: { $in: requestedIds },
          restaurant_id: restaurant.id,
          available: true,
        }).toArray()
        if (storedItems.length !== requestedIds.length) {
          respond(response, 409, { error: 'One or more menu items are no longer available. Refresh the menu and try again.' })
          return
        }
        const items = body.items.map(({ id, quantity }) => {
          const item = storedItems.find((storedItem) => storedItem.id === id)
          return {
            id: item.id,
            name: item.name,
            category: item.category_name,
            price_minor: item.price_minor,
            quantity,
          }
        })
        const subtotalMinor = items.reduce((total, item) => total + item.price_minor * item.quantity, 0)
        const order = {
          id: randomBytes(16).toString('hex'),
          restaurant_id: restaurant.id,
          restaurant_name: restaurant.name,
          restaurant_address: restaurant.address,
          customer_name: customerName,
          phone,
          delivery_address: address,
          delivery_instructions: instructions,
          items,
          subtotal_minor: subtotalMinor,
          currency: restaurant.menu_currency ?? 'USD',
          payment_method: 'cash_on_delivery',
          payment_status: 'cash_due',
          status: 'pending_restaurant',
          driver_id: null,
          driver_name: null,
          created_at: new Date(),
          updated_at: new Date(),
        }
        await orders.insertOne(order)
        respond(response, 201, {
          order: {
            id: order.id,
            restaurant: order.restaurant_name,
            status: order.status,
            subtotal: subtotalMinor / 100,
            currency: order.currency,
          },
        })
        return
      }

      const ownerOrdersPath = request.method === 'GET' && pathname === '/api/orders/restaurant'
      const ownerOrderStatusMatch = request.method === 'PATCH'
        ? pathname.match(/^\/api\/orders\/([a-f0-9]{32})\/restaurant-status$/)
        : null
      if (ownerOrdersPath || ownerOrderStatusMatch) {
        const owner = await requestUser(request)
        if (!owner) {
          respond(response, 401, { error: 'Sign in to manage restaurant orders.' })
          return
        }
        if (owner.role !== 'restaurant_owner') {
          respond(response, 403, { error: 'Restaurant-owner access is required.' })
          return
        }
        const restaurant = await restaurants.findOne(
          { owner_id: owner.id },
          { projection: { _id: 0, id: 1 } },
        )
        if (!restaurant) {
          respond(response, 409, { error: 'Create your restaurant profile before managing orders.' })
          return
        }
        if (ownerOrdersPath) {
          const restaurantOrders = await orders.find(
            { restaurant_id: restaurant.id },
            { projection: { _id: 0, id: 1, restaurant_name: 1, customer_name: 1, phone: 1, delivery_address: 1, delivery_instructions: 1, items: 1, subtotal_minor: 1, currency: 1, payment_method: 1, payment_status: 1, status: 1, driver_name: 1, created_at: 1, updated_at: 1 } },
          ).sort({ created_at: -1 }).limit(100).toArray()
          respond(response, 200, { orders: restaurantOrders })
          return
        }
        const body = await readJsonBody(request)
        const transitions = {
          accepted: ['pending_restaurant'],
          declined: ['pending_restaurant'],
          preparing: ['accepted'],
          ready_for_pickup: ['preparing'],
        }
        const fromStatuses = transitions[body.status]
        if (!fromStatuses) {
          respond(response, 400, { error: 'Choose a valid restaurant order action.' })
          return
        }
        const update = await orders.updateOne(
          {
            id: ownerOrderStatusMatch[1],
            restaurant_id: restaurant.id,
            status: { $in: fromStatuses },
          },
          { $set: { status: body.status, updated_at: new Date() } },
        )
        if (!update.matchedCount) {
          respond(response, 409, { error: 'This order has changed or cannot move to that status.' })
          return
        }
        respond(response, 200, { message: 'Order status updated.', status: body.status })
        return
      }

      const availableDriverOrdersPath = request.method === 'GET'
        && pathname === '/api/driver/orders/available'
      const assignedDriverOrdersPath = request.method === 'GET'
        && pathname === '/api/driver/orders'
      const driverWalletPath = request.method === 'GET' && pathname === '/api/driver/wallet'
      const driverOrderActionMatch = request.method === 'POST'
        ? pathname.match(/^\/api\/driver\/orders\/([a-f0-9]{32})\/(claim|pickup|deliver)$/)
        : null
      if (availableDriverOrdersPath || assignedDriverOrdersPath || driverWalletPath || driverOrderActionMatch) {
        const driver = await requestUser(request)
        if (!driver) {
          respond(response, 401, { error: 'Sign in to access your delivery workspace.' })
          return
        }
        if (driver.role !== 'delivery_driver') {
          respond(response, 403, { error: 'A delivery-driver account is required.' })
          return
        }
        if (driver.driver_status !== 'approved') {
          respond(response, 403, { error: 'Your driver account is awaiting admin approval.' })
          return
        }
        if (availableDriverOrdersPath) {
          const availableOrders = await orders.find(
            { status: 'accepted', driver_id: null },
            { projection: { _id: 0, id: 1, restaurant_name: 1, restaurant_address: 1, items: 1, subtotal_minor: 1, currency: 1, created_at: 1 } },
          ).sort({ created_at: 1 }).limit(50).toArray()
          respond(response, 200, { orders: availableOrders })
          return
        }
        if (assignedDriverOrdersPath) {
          const assignedOrders = await orders.find(
            { driver_id: driver.id },
            { projection: { _id: 0, id: 1, restaurant_name: 1, restaurant_address: 1, customer_name: 1, phone: 1, delivery_address: 1, delivery_instructions: 1, items: 1, subtotal_minor: 1, currency: 1, payment_status: 1, status: 1, created_at: 1, updated_at: 1 } },
          ).sort({ created_at: -1 }).limit(100).toArray()
          respond(response, 200, { orders: assignedOrders })
          return
        }
        if (driverWalletPath) {
          const entries = await walletEntries.find(
            { account_type: 'driver', account_id: driver.id },
            { projection: { _id: 0, id: 1, entry_type: 1, amount_minor: 1, currency: 1, note: 1, reference: 1, order_id: 1, created_at: 1 } },
          ).sort({ created_at: -1 }).limit(100).toArray()
          const allEntries = await walletEntries.find(
            { account_type: 'driver', account_id: driver.id },
            { projection: { _id: 0, entry_type: 1, amount_minor: 1, currency: 1 } },
          ).toArray()
          const balances = walletBalances(allEntries)
          respond(response, 200, {
            balances,
            ...(balances.length === 1 ? balances[0] : {}),
            entries: entries.map((entry) => ({
              ...entry,
              currency: entry.currency ?? 'INR',
              amount: entry.amount_minor / 100,
            })),
          })
          return
        }
        const [, orderId, action] = driverOrderActionMatch
        const updateActions = {
          claim: {
            filter: { id: orderId, status: 'accepted', driver_id: null },
            values: { driver_id: driver.id, driver_name: driver.name, updated_at: new Date() },
          },
          pickup: {
            filter: { id: orderId, status: 'ready_for_pickup', driver_id: driver.id },
            values: { status: 'picked_up', updated_at: new Date() },
          },
          deliver: {
            filter: { id: orderId, status: 'picked_up', driver_id: driver.id },
            values: { status: 'delivered', payment_status: 'cash_collected', delivered_at: new Date(), updated_at: new Date() },
          },
        }
        const actionUpdate = updateActions[action]
        const result = await orders.updateOne(actionUpdate.filter, { $set: actionUpdate.values })
        if (!result.matchedCount) {
          respond(response, 409, { error: 'This order is no longer available for that action.' })
          return
        }
        respond(response, 200, { message: 'Order updated.', status: actionUpdate.values.status ?? 'assigned' })
        return
      }

      const ownerWalletPath = request.method === 'GET' && pathname === '/api/restaurants/mine/wallet'
      const adminDriversPath = request.method === 'GET' && pathname === '/api/admin/drivers'
      const adminDriverStatusMatch = request.method === 'PUT'
        ? pathname.match(/^\/api\/admin\/drivers\/([a-f0-9]{32})\/status$/)
        : null
      const adminOrdersPath = request.method === 'GET' && pathname === '/api/admin/orders'
      const adminWalletsPath = request.method === 'GET' && pathname === '/api/admin/wallets'
      const createWalletEntryPath = request.method === 'POST' && pathname === '/api/admin/wallets/entries'
      if (ownerWalletPath) {
        const owner = await requestUser(request)
        if (!owner) {
          respond(response, 401, { error: 'Sign in to view your restaurant wallet.' })
          return
        }
        if (owner.role !== 'restaurant_owner') {
          respond(response, 403, { error: 'Restaurant-owner access is required.' })
          return
        }
        const restaurant = await restaurants.findOne(
          { owner_id: owner.id },
          { projection: { _id: 0, id: 1, menu_currency: 1 } },
        )
        if (!restaurant) {
          respond(response, 409, { error: 'Create your restaurant profile before viewing its wallet.' })
          return
        }
        const [balanceEntries, recentEntries] = await Promise.all([
          walletEntries.find(
            { account_type: 'restaurant', account_id: restaurant.id },
            { projection: { _id: 0, entry_type: 1, amount_minor: 1, currency: 1 } },
          ).toArray(),
          walletEntries.find(
            { account_type: 'restaurant', account_id: restaurant.id },
            { projection: { _id: 0, id: 1, entry_type: 1, amount_minor: 1, currency: 1, note: 1, reference: 1, order_id: 1, created_at: 1 } },
          ).sort({ created_at: -1 }).limit(100).toArray(),
        ])
        const balances = walletBalances(balanceEntries)
        respond(response, 200, {
          currency: restaurant.menu_currency ?? 'USD',
          balances,
          ...(balances.length === 1 ? balances[0] : {}),
          entries: recentEntries.map((entry) => ({
            ...entry,
            currency: entry.currency ?? 'INR',
            amount: entry.amount_minor / 100,
          })),
        })
        return
      }

      if (
        adminDriversPath
        || adminDriverStatusMatch
        || adminOrdersPath
        || adminWalletsPath
        || createWalletEntryPath
      ) {
        const admin = await requestUser(request)
        if (!admin) {
          respond(response, 401, { error: 'Sign in with an admin account to manage delivery operations.' })
          return
        }
        if (admin.role !== 'admin') {
          respond(response, 403, { error: 'Admin access is required.' })
          return
        }
        if (adminDriversPath) {
          const driverList = await users.find(
            { role: 'delivery_driver' },
            { projection: { _id: 0, id: 1, name: 1, email: 1, phone: 1, vehicle_type: 1, driver_status: 1, created_at: 1 } },
          ).sort({ created_at: -1 }).limit(500).toArray()
          respond(response, 200, {
            drivers: driverList.map((driver) => ({ ...driver, status: driver.driver_status ?? 'pending' })),
          })
          return
        }
        if (adminDriverStatusMatch) {
          const body = await readJsonBody(request)
          if (!['approved', 'suspended'].includes(body.status)) {
            respond(response, 400, { error: 'Choose approved or suspended for the driver status.' })
            return
          }
          const update = await users.updateOne(
            { id: adminDriverStatusMatch[1], role: 'delivery_driver' },
            { $set: { driver_status: body.status, updated_at: new Date() } },
          )
          if (!update.matchedCount) {
            respond(response, 404, { error: 'That delivery driver was not found.' })
            return
          }
          respond(response, 200, { message: `Driver ${body.status}.`, status: body.status })
          return
        }
        if (adminOrdersPath) {
          const orderList = await orders.find(
            {},
            { projection: { _id: 0, id: 1, restaurant_id: 1, restaurant_name: 1, customer_name: 1, phone: 1, delivery_address: 1, delivery_instructions: 1, items: 1, subtotal_minor: 1, currency: 1, payment_method: 1, payment_status: 1, status: 1, driver_id: 1, driver_name: 1, created_at: 1, updated_at: 1, delivered_at: 1 } },
          ).sort({ created_at: -1 }).limit(200).toArray()
          respond(response, 200, { orders: orderList })
          return
        }
        if (adminWalletsPath) {
          const [driverList, restaurantList, balances, entries] = await Promise.all([
            users.find(
              { role: 'delivery_driver' },
              { projection: { _id: 0, id: 1, name: 1, driver_status: 1 } },
            ).sort({ name: 1 }).toArray(),
            restaurants.find(
              {},
              { projection: { _id: 0, id: 1, name: 1, menu_currency: 1 } },
            ).sort({ name: 1 }).toArray(),
            walletEntries.aggregate([
              {
                $group: {
                  _id: {
                    account_type: '$account_type',
                    account_id: '$account_id',
                    currency: { $ifNull: ['$currency', 'INR'] },
                  },
                  balance_minor: {
                    $sum: {
                      $cond: [
                        { $eq: ['$entry_type', 'credit'] },
                        '$amount_minor',
                        { $multiply: ['$amount_minor', -1] },
                      ],
                    },
                  },
                },
              },
            ]).toArray(),
            walletEntries.find(
              {},
              { projection: { _id: 0, id: 1, account_type: 1, account_id: 1, entry_type: 1, amount_minor: 1, currency: 1, note: 1, reference: 1, order_id: 1, created_at: 1 } },
            ).sort({ created_at: -1 }).limit(250).toArray(),
          ])
          const balanceMap = new Map()
          for (const item of balances) {
            const key = `${item._id.account_type}:${item._id.account_id}`
            const accountBalances = balanceMap.get(key) ?? []
            accountBalances.push({ currency: item._id.currency, balance: item.balance_minor / 100 })
            balanceMap.set(key, accountBalances)
          }
          const accounts = [
            ...driverList.map((driver) => ({
              id: driver.id,
              type: 'driver',
              name: driver.name,
              status: driver.driver_status ?? 'pending',
              balances: balanceMap.get(`driver:${driver.id}`) ?? [],
            })),
            ...restaurantList.map((restaurant) => ({
              id: restaurant.id,
              type: 'restaurant',
              name: restaurant.name,
              menuCurrency: restaurant.menu_currency ?? 'USD',
              balances: balanceMap.get(`restaurant:${restaurant.id}`) ?? [],
            })),
          ]
          const accountNames = new Map(accounts.map((account) => [`${account.type}:${account.id}`, account.name]))
          respond(response, 200, {
            accounts,
            entries: entries.map((entry) => ({
              ...entry,
              currency: entry.currency ?? 'INR',
              amount: entry.amount_minor / 100,
              account_name: accountNames.get(`${entry.account_type}:${entry.account_id}`) ?? 'Unknown account',
            })),
          })
          return
        }

        const body = await readJsonBody(request)
        const amountMinor = amountToMinorUnits(body.amount)
        const accountType = body.accountType
        const accountId = body.accountId
        const entryType = body.entryType
        const requestedCurrency = typeof body.currency === 'string' ? body.currency : ''
        const note = typeof body.note === 'string' ? body.note.trim() : ''
        const reference = typeof body.reference === 'string' ? body.reference.trim() : ''
        const orderId = typeof body.orderId === 'string' && body.orderId ? body.orderId : null
        if (!['driver', 'restaurant'].includes(accountType) || typeof accountId !== 'string') {
          respond(response, 400, { error: 'Choose a driver or restaurant wallet.' })
          return
        }
        if (!['credit', 'debit'].includes(entryType) || amountMinor === null) {
          respond(response, 400, { error: 'Choose a credit or debit and enter a positive amount up to two decimals.' })
          return
        }
        if (note.length > 240 || reference.length > 80) {
          respond(response, 400, { error: 'Keep notes under 240 characters and references under 80 characters.' })
          return
        }
        const account = accountType === 'driver'
          ? await users.findOne({ id: accountId, role: 'delivery_driver' }, { projection: { _id: 0, id: 1 } })
          : await restaurants.findOne(
            { id: accountId },
            { projection: { _id: 0, id: 1, menu_currency: 1 } },
          )
        if (!account) {
          respond(response, 404, { error: 'That wallet account was not found.' })
          return
        }
        if (entryType === 'credit' && accountType === 'driver' && !orderId) {
          respond(response, 400, { error: 'Driver payout credits must be linked to a completed delivery.' })
          return
        }
        let order = null
        if (orderId) {
          order = await orders.findOne({ id: orderId, status: 'delivered' })
          const ownsOrder = accountType === 'driver'
            ? order?.driver_id === accountId
            : order?.restaurant_id === accountId
          if (!order || !ownsOrder) {
            respond(response, 409, { error: 'Wallet entries can only reference a completed order belonging to this account.' })
            return
          }
        }
        const currency = requestedCurrency
          || order?.currency
          || (accountType === 'restaurant' ? account.menu_currency ?? 'USD' : 'USD')
        if (!supportedCurrencies.has(currency)) {
          respond(response, 400, { error: 'Choose a supported wallet currency.' })
          return
        }
        if (order && order.currency !== currency) {
          respond(response, 409, { error: 'Wallet currency must match the completed order.' })
          return
        }
        if (accountType === 'restaurant' && !order && currency !== (account.menu_currency ?? 'USD')) {
          respond(response, 409, { error: 'Restaurant wallet currency must match its menu currency.' })
          return
        }
        const existingEntries = await walletEntries.find(
          {
            account_type: accountType,
            account_id: accountId,
            currency,
          },
          { projection: { _id: 0, entry_type: 1, amount_minor: 1 } },
        ).toArray()
        const currentBalance = walletBalance(existingEntries)
        if (entryType === 'debit' && amountMinor > currentBalance) {
          respond(response, 409, { error: 'This debit is greater than the available wallet balance.' })
          return
        }
        const entry = {
          id: randomBytes(16).toString('hex'),
          account_type: accountType,
          account_id: accountId,
          entry_type: entryType,
          amount_minor: amountMinor,
          currency,
          note,
          reference,
          order_id: orderId,
          created_by: admin.id,
          created_at: new Date(),
        }
        try {
          await walletEntries.insertOne(entry)
        } catch (error) {
          if (error.code !== 11000) throw error
          respond(response, 409, { error: 'A wallet entry already exists for this account and order.' })
          return
        }
        respond(response, 201, {
          entry: { id: entry.id, entryType, amount: amountMinor / 100, currency },
          balance: (currentBalance + (entryType === 'credit' ? amountMinor : -amountMinor)) / 100,
        })
        return
      }

      const isAdminUsersRequest = request.method === 'GET' && pathname === '/api/admin/users'
      const isRestaurantOwnerRequest = pathname === '/api/restaurants/mine'
        && ['GET', 'PUT'].includes(request.method ?? '')
      const isOwnerReservationsRequest = request.method === 'GET' && pathname === '/api/reservations/mine'
      const isReservationRequest = request.method === 'POST' && pathname === '/api/reservations'
      if (isAdminUsersRequest || isRestaurantOwnerRequest || isOwnerReservationsRequest || isReservationRequest) {
        const token = getCookie(request, 'food_session')
        const admin = token ? await userBySession(token) : null
        if (!admin && !isReservationRequest) {
          if (token) {
            await sessions.deleteOne({ token_hash: tokenDigest(token) })
            response.setHeader('Set-Cookie', clearedSessionCookie(secureCookies))
          }
          respond(response, 401, {
            error: isRestaurantOwnerRequest || isOwnerReservationsRequest
              ? 'Sign in to manage your restaurant.'
              : 'Sign in with an admin account to view users.',
          })
          return
        }
        if (isAdminUsersRequest && admin.role !== 'admin') {
          respond(response, 403, { error: 'Admin access is required.' })
          return
        }
        if ((isRestaurantOwnerRequest || isOwnerReservationsRequest) && admin.role !== 'restaurant_owner') {
          respond(response, 403, { error: 'Restaurant-owner access is required.' })
          return
        }

        if (isOwnerReservationsRequest) {
          const restaurant = await restaurants.findOne(
            { owner_id: admin.id },
            { projection: { _id: 0, id: 1 } },
          )
          const bookingList = restaurant
            ? await reservations.find(
              { restaurant_id: restaurant.id },
              { projection: { _id: 0, id: 1, name: 1, email: 1, phone: 1, date: 1, time: 1, guests: 1, message: 1, created_at: 1 } },
            ).sort({ created_at: -1 }).limit(50).toArray()
            : []
          respond(response, 200, { reservations: bookingList })
          return
        }

        if (isRestaurantOwnerRequest) {
          if (request.method === 'GET') {
            const restaurant = await restaurants.findOne(
              { owner_id: admin.id },
              { projection: { _id: 0, owner_id: 0 } },
            )
            if (!restaurant) {
              respond(response, 200, { restaurant: null })
              return
            }
            const { customer_care_phone: customerCarePhone, ...restaurantDetails } = restaurant
            respond(response, 200, {
              restaurant: {
                ...restaurantDetails,
                customerCarePhone: customerCarePhone ?? restaurant.phone,
              },
            })
            return
          }

          const body = await readJsonBody(request)
          const errors = validateRestaurant(body)
          if (Object.keys(errors).length) {
            respond(response, 400, { error: 'Check the highlighted fields.', errors })
            return
          }
          const now = new Date()
          const existing = await restaurants.findOne({ owner_id: admin.id })
          const submittedChefImageUrls = (body.chefs ?? [])
            .flatMap((chef, index) => chef.photoUrls.map((url) => ({ index, url })))
            .filter(({ url }) => /^\/api\/images\/[a-f0-9]{24}$/i.test(url))
          const submittedChefImageIds = [...new Set(submittedChefImageUrls.map(({ url }) => url.slice('/api/images/'.length)))]
          if (submittedChefImageIds.length) {
            const ownedImages = await imageBucket.find({
              _id: { $in: submittedChefImageIds.map((id) => new ObjectId(id)) },
              'metadata.owner_id': admin.id,
              'metadata.restaurant_id': existing?.id,
            }).toArray()
            const ownedImageUrls = new Set(ownedImages.map((image) => `/api/images/${image._id.toString()}`))
            for (const { index, url } of submittedChefImageUrls) {
              if (!ownedImageUrls.has(url)) {
                errors[`chefs.${index}.photoUrls`] = 'Use only images uploaded to your restaurant.'
              }
            }
          }
          if (Object.keys(errors).length) {
            respond(response, 400, { error: 'Check the highlighted fields.', errors })
            return
          }
          const chefs = Array.isArray(body.chefs)
            ? body.chefs.map((chef) => ({
              id: /^[a-f0-9]{32}$/i.test(chef.id ?? '')
                ? chef.id
                : randomBytes(16).toString('hex'),
              name: chef.name.trim(),
              bio: chef.bio.trim(),
              photo_urls: chef.photoUrls,
            }))
            : (body.chefName?.trim()
              ? [{
                id: randomBytes(16).toString('hex'),
                name: body.chefName.trim(),
                bio: body.chefBio?.trim() ?? '',
                photo_urls: body.chefPhotoUrl?.trim() ? [body.chefPhotoUrl.trim()] : [],
              }]
              : [])
          const restaurant = {
            id: existing?.id ?? randomBytes(16).toString('hex'),
            owner_id: admin.id,
            name: body.name.trim(),
            address: body.address.trim(),
            phone: body.phone.trim(),
            customer_care_phone: typeof body.customerCarePhone === 'string'
              ? body.customerCarePhone.trim()
              : body.phone.trim(),
            latitude: Number(body.latitude),
            longitude: Number(body.longitude),
            chefs,
            menu_currency: existing?.menu_currency ?? 'USD',
            hours: Object.fromEntries(weekDays.map((day) => {
              const { open = '', close = '', closed } = body.hours[day]
              return [day, { open, close, closed }]
            })),
            closures: body.closures.map(({ date, reason = '' }) => ({ date, reason: reason.trim() })),
            created_at: existing?.created_at ?? now,
            updated_at: now,
          }
          await restaurants.replaceOne({ owner_id: admin.id }, restaurant, { upsert: true })
          const { owner_id: _ownerId, ...publicRestaurant } = restaurant
          respond(response, 200, { restaurant: publicRestaurant })
          return
        }

        if (isReservationRequest) {
          const body = await readJsonBody(request)
          const sessionUser = await requestUser(request)
          const errors = {}
          if (typeof body.restaurantId !== 'string' || !body.restaurantId) {
            errors.restaurantId = 'Choose a restaurant.'
          }
          if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 50) {
            errors.name = 'Enter your name (50 characters or fewer).'
          }
          if (!sessionUser && !validateEmail(body.email)) {
            errors.email = 'Enter a valid email address.'
          }
          const digitCount = typeof body.phone === 'string' ? body.phone.replace(/\D/g, '').length : 0
          if (typeof body.phone !== 'string' || !/^[+()\d\s-]+$/.test(body.phone) || digitCount < 10 || digitCount > 15) {
            errors.phone = 'Enter a valid phone number.'
          }
          if (!isCalendarDate(body.date)) {
            errors.date = 'Choose a valid date.'
          } else {
            const selectedDate = new Date(`${body.date}T00:00:00`)
            const today = new Date()
            today.setHours(0, 0, 0, 0)
            if (Number.isNaN(selectedDate.getTime()) || selectedDate < today) errors.date = 'Choose today or a future date.'
          }
          if (typeof body.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.time)) {
            errors.time = 'Choose a valid time.'
          }
          const guests = Number(body.guests)
          if (!Number.isInteger(guests) || guests < 1 || guests > 8) errors.guests = 'Choose between 1 and 8 guests.'
          if (typeof body.message !== 'string' || body.message.length > 500) errors.message = 'Message must be 500 characters or fewer.'
          if (Object.keys(errors).length) {
            respond(response, 400, { error: 'Check the highlighted fields.', errors })
            return
          }

          const restaurant = await restaurants.findOne({ id: body.restaurantId })
          if (!restaurant) {
            respond(response, 404, { error: 'That restaurant is not available.' })
            return
          }
          const selectedDate = new Date(`${body.date}T00:00:00`)
          const day = weekDays[(selectedDate.getDay() + 6) % 7]
          const schedule = restaurant.hours[day]
          if (restaurant.closures.some((closure) => closure.date === body.date)) {
            respond(response, 409, { error: 'This restaurant is closed on the selected date.' })
            return
          }
          if (!isRestaurantOpenAt(restaurant, body.date, body.time)) {
            if (!schedule || schedule.closed) {
              respond(response, 409, { error: 'This restaurant is closed on the selected date.' })
              return
            }
            respond(response, 409, { error: `Choose a time between ${schedule.open} and ${schedule.close}.` })
            return
          }
          if (!isRestaurantReservationSlot(restaurant, body.date, body.time)) {
            respond(response, 409, { error: 'Choose an available one-hour slot during restaurant hours.' })
            return
          }
          const now = new Date()
          if (body.date === `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`) {
            const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
            if (body.time <= currentTime) {
              respond(response, 409, { error: 'Choose a future time.' })
              return
            }
          }

          const email = sessionUser?.email ?? body.email.trim().toLocaleLowerCase()
          let guestUserId = null
          if (!sessionUser) {
            let guestUser = await users.findOne(
              { email },
              { projection: { _id: 0, id: 1, is_guest: 1 } },
            )
            if (!guestUser) {
              const guestAccount = {
                id: randomBytes(16).toString('hex'),
                name: body.name.trim(),
                email,
                role: 'customer',
                phone: body.phone.trim(),
                is_guest: true,
                created_at: new Date(),
              }
              try {
                await users.insertOne(guestAccount)
                guestUser = guestAccount
              } catch (error) {
                if (error.code !== 11000) throw error
                guestUser = await users.findOne(
                  { email },
                  { projection: { _id: 0, id: 1, is_guest: 1 } },
                )
                if (!guestUser) throw error
              }
            }
            if (guestUser.is_guest) {
              guestUserId = guestUser.id
              await users.updateOne(
                { id: guestUserId, is_guest: true },
                { $set: { name: body.name.trim(), phone: body.phone.trim(), updated_at: new Date() } },
              )
            }
          }

          const id = randomBytes(16).toString('hex')
          await reservations.insertOne({
            id,
            restaurant_id: restaurant.id,
            restaurant_name: restaurant.name,
            ...(sessionUser?.id || guestUserId ? { user_id: sessionUser?.id ?? guestUserId } : {}),
            name: body.name.trim(),
            email,
            phone: body.phone.trim(),
            date: body.date,
            time: body.time,
            guests,
            message: body.message.trim(),
            created_at: new Date(),
          })
          respond(response, 201, { reservation: { id, restaurant: restaurant.name, date: body.date, time: body.time } })
          return
        }

        if (isAdminUsersRequest) {
          const userList = await users.find(
            {},
            { projection: { _id: 0, id: 1, name: 1, email: 1, role: 1, created_at: 1 } },
          ).sort({ created_at: -1 }).toArray()
          respond(response, 200, { users: userList })
          return
        }
      }

      if (request.method === 'POST' && pathname === '/api/auth/logout') {
        const token = getCookie(request, 'food_session')
        if (token) {
          await sessions.deleteOne({ token_hash: tokenDigest(token) })
        }
        response.setHeader('Set-Cookie', clearedSessionCookie(secureCookies))
        respond(response, 200, { user: null })
        return
      }

      if (request.method === 'PUT' && pathname === '/api/auth/profile') {
        const token = getCookie(request, 'food_session')
        const sessionUser = token ? await userBySession(token) : null
        if (!sessionUser) {
          if (token) {
            await sessions.deleteOne({ token_hash: tokenDigest(token) })
            response.setHeader('Set-Cookie', clearedSessionCookie(secureCookies))
          }
          respond(response, 401, { error: 'Sign in to update your profile.' })
          return
        }

        const body = await readJsonBody(request)
        const errors = validateProfile(body)
        if (Object.keys(errors).length) {
          respond(response, 400, { error: 'Check the highlighted fields.', errors })
          return
        }
        const values = {
          name: body.name.trim(),
          email: body.email.trim().toLocaleLowerCase(),
          phone: body.phone.trim(),
          updated_at: new Date(),
        }
        try {
          const result = await users.updateOne({ id: sessionUser.id }, { $set: values })
          if (!result.matchedCount) {
            respond(response, 401, { error: 'This account is no longer available. Sign in again.' })
            return
          }
        } catch (error) {
          if (error.code !== 11000) throw error
          respond(response, 409, {
            error: 'That email address is already associated with another account.',
            errors: { email: 'Use a different email address.' },
          })
          return
        }
        respond(response, 200, {
          message: 'Your profile has been updated.',
          user: {
            id: sessionUser.id,
            ...values,
            role: sessionUser.role,
            ...(sessionUser.role === 'delivery_driver'
              ? { driverStatus: sessionUser.driver_status ?? 'pending' }
              : {}),
          },
        })
        return
      }

      if (request.method === 'POST' && pathname === '/api/auth/password') {
        const token = getCookie(request, 'food_session')
        const sessionUser = token ? await userBySession(token) : null
        if (!sessionUser) {
          if (token) {
            await sessions.deleteOne({ token_hash: tokenDigest(token) })
            response.setHeader('Set-Cookie', clearedSessionCookie(secureCookies))
          }
          respond(response, 401, { error: 'Sign in to change your password.' })
          return
        }

        const body = await readJsonBody(request)
        const errors = {}
        if (typeof body.currentPassword !== 'string' || body.currentPassword.length === 0) {
          errors.currentPassword = 'Enter your current password.'
        } else if (Buffer.byteLength(body.currentPassword, 'utf8') > 128) {
          errors.currentPassword = 'Use no more than 128 bytes.'
        }
        if (typeof body.newPassword !== 'string') {
          errors.newPassword = 'Enter a new password.'
        } else if (Buffer.byteLength(body.newPassword, 'utf8') > 128) {
          errors.newPassword = 'Use no more than 128 bytes.'
        } else {
          const missing = getPasswordRequirementFailures(body.newPassword, sessionUser.name)
          if (missing.length) errors.newPassword = `Password needs ${missing.join(', ')}.`
        }
        if (typeof body.confirmPassword !== 'string' || body.confirmPassword !== body.newPassword) {
          errors.confirmPassword = 'Passwords do not match.'
        }
        if (Object.keys(errors).length) {
          respond(response, 400, { error: 'Check the highlighted fields.', errors })
          return
        }

        const user = await users.findOne({ id: sessionUser.id })
        if (!user) {
          respond(response, 401, { error: 'Your account could not be found. Sign in again.' })
          return
        }
        const { hash: currentHash } = await hashPassword(
          body.currentPassword,
          Buffer.from(user.password_salt, 'hex'),
        )
        if (!timingSafeEqual(Buffer.from(user.password_hash, 'hex'), currentHash)) {
          respond(response, 400, {
            error: 'Check the highlighted fields.',
            errors: { currentPassword: 'Your current password is incorrect.' },
          })
          return
        }

        const { salt, hash } = await hashPassword(body.newPassword)
        await users.updateOne(
          { id: user.id },
          { $set: { password_salt: salt.toString('hex'), password_hash: hash.toString('hex') } },
        )
        await sessions.deleteMany({ user_id: user.id })
        await issueSession(response, user.id)
        respond(response, 200, { message: 'Your password has been updated.' })
        return
      }

      if (request.method === 'POST' && pathname === '/api/auth/signup') {
        const body = await readJsonBody(request)
        const errors = validateSignup(body)
        if (Object.keys(errors).length) {
          respond(response, 400, { error: 'Check the highlighted fields.', errors })
          return
        }

        const email = body.email.trim().toLowerCase()
        const existingUser = await users.findOne({ email })
        if (existingUser && (!existingUser.is_guest || body.role !== 'customer')) {
          respond(response, 409, { error: 'An account with that email already exists.' })
          return
        }

        const id = existingUser?.id ?? randomBytes(16).toString('hex')
        const { salt, hash } = await hashPassword(body.password)
        const accountFields = {
          name: body.name.trim(),
          email,
          password_salt: salt.toString('hex'),
          password_hash: hash.toString('hex'),
          role: body.role,
          phone: body.phone.trim(),
          ...(body.role === 'delivery_driver' ? { driver_status: 'pending' } : {}),
          ...(body.role === 'delivery_driver' ? { vehicle_type: body.vehicleType } : {}),
        }
        try {
          if (existingUser) {
            await users.updateOne(
              { id, is_guest: true },
              { $set: { ...accountFields, updated_at: new Date() }, $unset: { is_guest: '' } },
            )
          } else {
            await users.insertOne({ id, ...accountFields, created_at: new Date() })
          }
        } catch (error) {
          if (error.code === 11000) {
            respond(response, 409, { error: 'An account with that email already exists.' })
            return
          }
          throw error
        }

        respond(response, 201, {
          user: {
            id,
            name: body.name.trim(),
            email,
            role: body.role,
            phone: body.phone.trim(),
            ...(body.role === 'delivery_driver' ? { driverStatus: 'pending' } : {}),
            ...(body.role === 'delivery_driver'
              ? { vehicleType: body.vehicleType }
              : {}),
          },
        })
        return
      }

      if (request.method === 'POST' && pathname === '/api/auth/login') {
        const body = await readJsonBody(request)
        const errors = validateLogin(body)
        if (Object.keys(errors).length) {
          respond(response, 400, { error: 'Check the highlighted fields.', errors })
          return
        }

        const email = body.email.trim().toLowerCase()
        const user = await users.findOne({ email })
        const salt = user?.password_salt ? Buffer.from(user.password_salt, 'hex') : Buffer.alloc(16)
        const storedHash = user?.password_hash ? Buffer.from(user.password_hash, 'hex') : Buffer.alloc(64)
        const { hash: submittedHash } = await hashPassword(body.password, salt)
        if (!user?.password_hash || !timingSafeEqual(storedHash, submittedHash)) {
          respond(response, 401, { error: 'Email or password is incorrect.' })
          return
        }
        await issueSession(response, user.id)
        respond(response, 200, {
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            phone: user.phone ?? '',
            role: user.role,
            ...(user.role === 'delivery_driver'
              ? { driverStatus: user.driver_status ?? 'pending' }
              : {}),
          },
        })
        return
      }

      respond(response, 404, { error: 'That API route was not found.' })
    } catch (error) {
      if (error instanceof RequestError) {
        respond(response, error.status, { error: error.message })
        return
      }
      console.error('Authentication request failed:', error)
      if (!response.headersSent) {
        respond(response, 500, { error: 'Something went wrong. Please try again.' })
      } else {
        response.destroy()
      }
    }
  })

  server.on('close', () => {
    client.close().catch((error) => {
      console.error('Could not close the MongoDB connection:', error.message)
    })
  })
  return server
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT ?? 3000)
  const host = process.env.HOST ?? '127.0.0.1'
  try {
    await seedDefaultBanners()
    const server = await createAuthServer()
    server.listen(port, host, () => {
      console.log(`Restaurant and account API listening at http://${host}:${port}`)
    })
  } catch (error) {
    console.error('Could not start the API. Check MongoDB availability and MONGODB_URI.')
    console.error(error.message)
    process.exitCode = 1
  }
}
