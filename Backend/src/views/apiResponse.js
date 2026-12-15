export function respond(response, status, data, headers = {}) {
  response.writeHead(status, {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  })
  response.end(JSON.stringify(data))
}

export function serializeBanner(banner, index = 0) {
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
