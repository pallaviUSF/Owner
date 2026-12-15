import { GridFSBucket, MongoClient } from 'mongodb'

const defaultMongoUri = 'mongodb://127.0.0.1:27017/owner'
const defaultMongoDatabase = 'owner'

export function getMongoConfig(options = {}) {
  const mongoUri = options.mongoUri ?? process.env.MONGODB_URI ?? defaultMongoUri
  const uriDatabaseName = decodeURIComponent(new URL(mongoUri).pathname.replace(/^\/+|\/+$/g, ''))
  return {
    mongoUri,
    databaseName: options.databaseName
      ?? (uriDatabaseName || process.env.MONGODB_DATABASE || defaultMongoDatabase),
  }
}

export async function connectMongo({ mongoUri, databaseName }) {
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
