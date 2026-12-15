const managementRouteTitles = {
  '/admin/banners': 'Homepage banners',
  '/admin/menu-items': 'Guest menu review',
  '/admin/users': 'Users',
  '/admin/drivers': 'Drivers',
  '/admin/orders': 'Food orders',
  '/admin/bookings': 'Recent table bookings',
  '/admin/wallets': 'Wallets & payouts',
  '/admin/profile': 'Profile',
  '/admin/restaurant': 'Restaurant',
  '/admin/menu': 'Menu',
  '/driver': 'Driver dashboard',
  '/driver/orders': 'Delivery orders',
  '/driver/wallet': 'My wallet',
  '/driver/profile': 'Profile',
}

export function managementRouteTitle(pathname) {
  return managementRouteTitles[pathname] ?? 'Dashboard'
}
