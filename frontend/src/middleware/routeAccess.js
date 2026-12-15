export function isPanelRole(role) {
  return role === 'admin' || role === 'restaurant_owner'
}

export function authDestination(role) {
  if (role === 'delivery_driver') return '/driver'
  return isPanelRole(role) ? '/admin' : '/'
}

export function panelRedirect(role, pathname) {
  if (!role) return '/login'
  if (role === 'customer') return '/'
  if (!isPanelRole(role) && role !== 'delivery_driver') return null
  if (role === 'delivery_driver' && pathname.startsWith('/admin')) return '/driver'
  if (role !== 'delivery_driver' && pathname.startsWith('/driver')) return authDestination(role)
  return null
}
