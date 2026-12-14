import { useEffect, useMemo, useRef, useState } from 'react'
import {
  RecentTableBookings,
  RestaurantBookingForm,
  RestaurantDiscoveryPage,
  RestaurantOwnerSettings,
} from './RestaurantFeatures.jsx'
import {
  AdminDriversPage,
  AdminMenuCatalogPage,
  AdminOrdersPage,
  AdminWalletsPage,
  DriverWorkspace,
  GuestOrderPage,
  OwnerMenuManager,
  OwnerOrdersPage,
  RestaurantWalletPanel,
} from './OrderFeatures.jsx'
import { AdminBannersPage } from './BannerFeatures.jsx'
import { countryCallingCodes } from './countryCallingCodes.js'
import { showToast } from './toast.js'
import './App.css'

const emptyMenuItems = []
const sampleMenuItems = [
  {
    id: 'preview-butter-chicken',
    name: 'Butter Chicken',
    category: 'Punjabi',
    description: 'Tender chicken simmered in a rich tomato, butter, and spice sauce.',
    detail: 'Tender chicken simmered in a rich tomato, butter, and spice sauce.',
    price: 18.5,
    currency: 'USD',
    restaurantId: 'preview-kitchen',
    restaurantName: 'Sample kitchen',
    isPreview: true,
    imageUrls: [
      'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=1200&q=85',
      'https://images.unsplash.com/photo-1588166524941-3bf61a9c41db?auto=format&fit=crop&w=1200&q=85',
      'https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=1200&q=85',
    ],
  },
  {
    id: 'preview-paneer-tikka',
    name: 'Paneer Tikka',
    category: 'Vegetarian',
    description: 'Char-grilled paneer with peppers, yogurt, and a bright tandoori marinade.',
    detail: 'Char-grilled paneer with peppers, yogurt, and a bright tandoori marinade.',
    price: 15,
    currency: 'USD',
    restaurantId: 'preview-kitchen',
    restaurantName: 'Sample kitchen',
    isPreview: true,
    imageUrls: [
      'https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?auto=format&fit=crop&w=1200&q=85',
      'https://images.unsplash.com/photo-1603360946369-dc9bb6258143?auto=format&fit=crop&w=1200&q=85',
    ],
  },
  {
    id: 'preview-vegetable-biryani',
    name: 'Vegetable Biryani',
    category: 'Indian',
    description: 'Fragrant basmati rice layered with seasonal vegetables and warming spices.',
    detail: 'Fragrant basmati rice layered with seasonal vegetables and warming spices.',
    price: 16.25,
    currency: 'USD',
    restaurantId: 'preview-kitchen',
    restaurantName: 'Sample kitchen',
    isPreview: true,
    imageUrls: [
      'https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=1200&q=85',
      'https://images.unsplash.com/photo-1563379091339-03246963d96c?auto=format&fit=crop&w=1200&q=85',
      'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=1200&q=85',
    ],
  },
]

const diningReasons = [
  {
    title: 'SKILLED CHEFS',
    image:
      'https://images.unsplash.com/photo-1577219491135-ce391730fb2c?auto=format&fit=crop&w=900&q=85',
    alt: 'Chef preparing a dish in a restaurant kitchen',
  },
  {
    title: 'FRESH INGREDIENTS',
    image:
      'https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=900&q=85',
    alt: 'Fresh vegetables and greens',
  },
  {
    title: 'WARM AMBIENCE',
    image:
      'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=900&q=85',
    alt: 'Warmly lit restaurant dining room',
  },
  {
    title: 'FAMILY RECIPES',
    image:
      'https://images.unsplash.com/photo-1596040033229-a9821ebd058d?auto=format&fit=crop&w=900&q=85',
    alt: 'A selection of colorful spices',
  },
]

const diningHighlights = [
  { title: 'Freshly made', detail: 'A little care in every plate.' },
  { title: 'Good food', detail: 'Bright spices and familiar favorites.' },
  { title: 'Good people', detail: 'A warm welcome for every guest.' },
  { title: 'Room for everyone', detail: 'There is always space at our table.' },
]

const faqs = [
  {
    question: 'Can I order ahead?',
    answer:
      'Absolutely. Choose your favorites from the menu and place an order for pickup whenever it suits you.',
  },
  {
    question: 'Do you have vegetarian options?',
    answer:
      'Yes—our menu includes plenty of vegetable-forward dishes and comforting vegetarian favorites.',
  },
  {
    question: 'Can you cater a gathering?',
    answer:
      'We would love to bring a little more flavor to your next get-together. Get in touch and tell us what you are planning.',
  },
]

function ArrowIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
      <path d="M4.25 10h11.5m-4.5-4.5 4.5 4.5-4.5 4.5" />
    </svg>
  )
}

function EyeIcon({ visible }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
      <path d="M2.5 12s3.2-6 9.5-6 9.5 6 9.5 6-3.2 6-9.5 6-9.5-6-9.5-6Z" />
      <circle cx="12" cy="12" r="2.7" />
      {!visible && <path d="m4 4 16 16" />}
    </svg>
  )
}

function isPanelRole(role) {
  return role === 'admin' || role === 'restaurant_owner'
}

function authDestination(role) {
  if (role === 'delivery_driver') return '/driver'
  return isPanelRole(role) ? '/admin' : '/'
}

function AccountDropdown({ user, onLogout, compact = false }) {
  const [open, setOpen] = useState(false)
  const menuRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined

    const closeOnOutsideClick = (event) => {
      if (!menuRef.current?.contains(event.target)) setOpen(false)
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  return (
    <div className={`account-menu${compact ? ' account-menu-compact' : ''}`} ref={menuRef}>
      <button
        className="account-menu-trigger"
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls="account-menu-popover"
        aria-label={`Account options for ${user.name}`}
        title={user.name}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="account-menu-avatar" aria-hidden="true">{user.name.slice(0, 1).toUpperCase()}</span>
        <span className="account-menu-trigger-copy">
          <strong>{user.name}</strong>
          {compact && <small>{user.role.replaceAll('_', ' ')}</small>}
        </span>
        <span className="account-menu-chevron" aria-hidden="true">{open ? '⌃' : '⌄'}</span>
      </button>
      {open && (
        <div
          className="account-menu-popover"
          id="account-menu-popover"
          role="dialog"
          aria-label="Account options"
        >
          <div className="account-menu-identity">
            <strong>{user.name}</strong>
            <span>{user.email}</span>
            <small>{user.role.replaceAll('_', ' ')}</small>
          </div>
          <a className="account-menu-link" href={isPanelRole(user.role) ? '/admin' : '/restaurants'}>
            {isPanelRole(user.role) ? 'Management dashboard' : 'Find a restaurant'}
          </a>
          <button className="account-menu-logout" type="button" onClick={() => {
            setOpen(false)
            onLogout()
          }}>
            Log out
          </button>
        </div>
      )}
    </div>
  )
}

function LogoutConfirmationDialog({ open, onClose, onSuccess }) {
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')
  const cancelButton = useRef(null)

  useEffect(() => {
    if (open) cancelButton.current?.focus()
  }, [open])

  if (!open) return null

  const closeDialog = () => {
    if (isSubmitting) return
    setError('')
    onClose()
  }

  const confirmLogout = async () => {
    setError('')
    setIsSubmitting(true)
    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      const contentType = response.headers.get('content-type') ?? ''
      if (!contentType.includes('application/json')) {
        throw new Error('Account services are unavailable. Try again shortly.')
      }
      const data = await response.json()
      if (!response.ok) throw new Error(data.error ?? 'Could not sign out.')
      onSuccess()
    } catch (logoutError) {
      setError(logoutError.message || 'Could not sign out. Try again shortly.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div
      className="logout-dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeDialog()
      }}
    >
      <section
        className="logout-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="logout-dialog-title"
        onKeyDown={(event) => {
          if (event.key === 'Escape') closeDialog()
        }}
      >
        <span className="eyebrow"><span /> SIGN OUT</span>
        <h2 id="logout-dialog-title">Ready to leave?</h2>
        <p>You can sign in again whenever you are ready.</p>
        {error && <p className="logout-dialog-error" role="alert">{error}</p>}
        <div className="logout-dialog-actions">
          <button
            ref={cancelButton}
            className="button button-green"
            type="button"
            disabled={isSubmitting}
            onClick={closeDialog}
          >
            Stay signed in
          </button>
          <button
            className="button button-red"
            type="button"
            disabled={isSubmitting}
            onClick={confirmLogout}
          >
            {isSubmitting ? 'Signing out…' : 'Log out'}
          </button>
        </div>
      </section>
    </div>
  )
}

function PanelPasswordField({
  id,
  label,
  name,
  value,
  onChange,
  error,
  autoComplete,
}) {
  const [visible, setVisible] = useState(false)

  return (
    <div className="panel-field">
      <label htmlFor={id}>{label}</label>
      <span className="password-input-wrap">
        <input
          id={id}
          name={name}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          value={value}
          onChange={onChange}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        <button
          className="password-visibility"
          type="button"
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={visible}
          onClick={() => setVisible((current) => !current)}
        >
          <EyeIcon visible={visible} />
        </button>
      </span>
      {error && <small className="auth-field-error" id={`${id}-error`} role="alert">{error}</small>}
    </div>
  )
}

function VideoBannerShowcase() {
  const [activeBanner, setActiveBanner] = useState(0)
  const [banners, setBanners] = useState(emptyMenuItems)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const touchStartX = useRef(null)
  const pointerStartX = useRef(null)

  useEffect(() => {
    let active = true
    fetch('/api/banners')
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error ?? 'Featured banners could not be loaded.')
        return data
      })
      .then((data) => {
        if (!active) return
        setBanners(data.banners ?? emptyMenuItems)
        setActiveBanner(0)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (banners.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return undefined
    }

    const timer = window.setInterval(() => {
      setActiveBanner((active) => (active + 1) % banners.length)
    }, 6500)

    return () => window.clearInterval(timer)
  }, [banners.length])

  const changeBanner = (offset) => {
    setActiveBanner((active) => (active + offset + banners.length) % banners.length)
  }
  const handleTouchStart = (event) => {
    touchStartX.current = event.touches[0].clientX
  }
  const handleTouchEnd = (event) => {
    if (touchStartX.current === null) return

    const swipeDistance = event.changedTouches[0].clientX - touchStartX.current
    if (Math.abs(swipeDistance) > 50 && banners.length > 1) {
      changeBanner(swipeDistance > 0 ? -1 : 1)
    }

    touchStartX.current = null
  }
  const handlePointerDown = (event) => {
    if (event.pointerType === 'mouse') pointerStartX.current = event.clientX
  }
  const handlePointerUp = (event) => {
    if (pointerStartX.current === null) return
    const dragDistance = event.clientX - pointerStartX.current
    if (Math.abs(dragDistance) > 55 && banners.length > 1) {
      changeBanner(dragDistance > 0 ? -1 : 1)
    }
    pointerStartX.current = null
  }
  const banner = banners[activeBanner]

  if (!banner) {
    return (
      <section className="video-showcase video-showcase-empty" aria-label="Featured banners">
        <p role={error ? 'alert' : 'status'}>
          {isLoading ? 'Loading featured banners…' : error || 'New flavors are coming soon.'}
        </p>
      </section>
    )
  }

  return (
    <section
      className="video-showcase"
      aria-label="Featured banners"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div
        className="video-showcase-copy"
        key={banner.id}
        aria-live="polite"
        aria-atomic="true"
      >
        <div className="eyebrow eyebrow-light"><span /> {banner.category}</div>
        <h2>{banner.title}</h2>
        <p>{banner.description}</p>
        <div className="video-showcase-actions">
          <a className="button button-red" href="/menu">
            Explore the menu <ArrowIcon />
          </a>
          <a className="text-link" href="/#chefs">Get to know us <span>↗</span></a>
        </div>
        <div className="video-showcase-review">
          <span aria-label="Five stars">★★★★★</span>
          <p>Good food. Good people. Always.</p>
        </div>
      </div>
      <div
        className="video-showcase-media"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => { pointerStartX.current = null }}
      >
        <div className="video-showcase-sticker" aria-hidden="true">
          <span>A LITTLE SPICE</span>
          <strong>♥</strong>
          <span>A LOT OF LOVE</span>
        </div>
        {banner.mediaType?.startsWith('video/') ? (
          <video
            className="video-showcase-video"
            key={banner.mediaUrl}
            autoPlay
            muted
            loop
            playsInline
            aria-label={banner.title}
          >
            <source src={banner.mediaUrl} type={banner.mediaType} />
          </video>
        ) : (
          <img className="video-showcase-video" src={banner.mediaUrl} alt={banner.title} />
        )}
        <div className="video-showcase-caption">{banner.category}</div>
        {banners.length > 1 && (
          <>
            <button
              className="video-showcase-control video-showcase-previous"
              type="button"
              aria-label="Previous featured banner"
              onClick={() => changeBanner(-1)}
            >
              <ArrowIcon />
            </button>
            <button
              className="video-showcase-control video-showcase-next"
              type="button"
              aria-label="Next featured banner"
              onClick={() => changeBanner(1)}
            >
              <ArrowIcon />
            </button>
            <div className="video-showcase-pagination" aria-label="Choose a featured banner">
              {banners.map((slide, index) => (
                <button
                  className={index === activeBanner ? 'is-active' : ''}
                  type="button"
                  aria-label={`Show banner ${index + 1}: ${slide.title}`}
                  aria-current={index === activeBanner ? 'true' : undefined}
                  key={slide.id}
                  onClick={() => setActiveBanner(index)}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  )
}

function SocialIcon({ platform }) {
  if (platform === 'instagram') {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
        <rect x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="17.5" cy="6.8" r="1" fill="currentColor" />
      </svg>
    )
  }

  if (platform === 'facebook') {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
        <path d="M13.5 21v-8h2.7l.4-3.1h-3.1v-2c0-.9.3-1.5 1.6-1.5h1.7V3.6c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.1H7.3V13h2.8v8h3.4Z" />
      </svg>
    )
  }

  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
      <path d="M16.8 4.2c.6.7 1.4 1.1 2.4 1.2v3a7 7 0 0 1-3-.8v6.2c0 3-2.4 5.4-5.4 5.4a5.4 5.4 0 0 1-5.4-5.4c0-3 2.4-5.4 5.4-5.4.4 0 .8 0 1.1.1v3.2a2.3 2.3 0 1 0 1.2 2.1V3h3c.1.4.3.8.7 1.2Z" />
    </svg>
  )
}

function dishPath(dish) {
  return `/menu/${encodeURIComponent(dish.id)}`
}

function navigateTo(path, { replace = false } = {}) {
  const destination = new URL(path, window.location.href)
  if (destination.origin !== window.location.origin) return

  if (replace) {
    window.history.replaceState(null, '', destination.href)
  } else {
    window.history.pushState(null, '', destination.href)
  }
  window.dispatchEvent(new Event('app:navigate'))
}

function useScrollReveal() {
  useEffect(() => {
    const items = document.querySelectorAll('.reveal')
    if (!('IntersectionObserver' in window)) {
      items.forEach((item) => item.classList.add('is-visible'))
      return undefined
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible')
            observer.unobserve(entry.target)
          }
        })
      },
      { threshold: 0.12 },
    )

    items.forEach((item) => observer.observe(item))
    return () => observer.disconnect()
  }, [])
}

function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [currentUser, setCurrentUser] = useState(null)
  const [authStatusError, setAuthStatusError] = useState('')
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false)
  const closeMenu = () => setMenuOpen(false)

  useEffect(() => {
    let active = true
    fetch('/api/auth/session', { credentials: 'same-origin' })
      .then(async (response) => {
        const contentType = response.headers.get('content-type') ?? ''
        if (!contentType.includes('application/json')) {
          throw new Error('Account services are unavailable.')
        }
        if (!response.ok) throw new Error('Could not load your account status.')
        return response.json()
      })
      .then((data) => {
        if (active) setCurrentUser(data.user)
      })
      .catch(() => {
        if (active) setAuthStatusError('Account status is unavailable.')
      })

    return () => {
      active = false
    }
  }, [])

  const openLogoutDialog = () => {
    setAuthStatusError('')
    setLogoutDialogOpen(true)
  }

  const completeLogout = () => {
    setCurrentUser(null)
    setLogoutDialogOpen(false)
    closeMenu()
    navigateTo('/')
  }

  return (
    <>
      <div className="announcement">
        <span className="announcement-dot" />
        A little spice, a lot of heart. Come hungry.
        <a href="/menu">
          Take a look at the menu <ArrowIcon />
        </a>
      </div>

      <header className="site-header" id="home">
        <a className="brand" href="/" aria-label="Indian Food home" onClick={closeMenu}>
          <img src="/logo.png" alt="Spice & Spoon Family Restaurant" />
        </a>
        <button
          className={`menu-toggle${menuOpen ? ' is-open' : ''}`}
          type="button"
          aria-expanded={menuOpen}
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          <span />
          <span />
        </button>
        <nav className={menuOpen ? 'navigation is-open' : 'navigation'} aria-label="Main navigation">
          <a href="/restaurants" onClick={closeMenu}>Restaurants</a>
          <a href="/menu" onClick={closeMenu}>Our menu</a>
          <a href="/order" onClick={closeMenu}>Order online</a>
          <a href="/#chefs" onClick={closeMenu}>Our chefs</a>
          <a href="/catering" onClick={closeMenu}>Catering</a>
          <a href="/reservations" onClick={closeMenu}>Reservations</a>
          {currentUser ? (
            <AccountDropdown user={currentUser} onLogout={openLogoutDialog} />
          ) : (
            <a className="button button-red nav-order" href="/login" onClick={closeMenu}>Sign in</a>
          )}
          <a className="button button-green nav-order" href="/reservations" onClick={closeMenu}>
            Book a table <ArrowIcon />
          </a>
        </nav>
        {authStatusError && <p className="auth-nav-error" role="status">{authStatusError}</p>}
      </header>
      <LogoutConfirmationDialog
        open={logoutDialogOpen}
        onClose={() => setLogoutDialogOpen(false)}
        onSuccess={completeLogout}
      />
    </>
  )
}

function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-main">
        <div className="footer-brand-block">
          <a className="footer-brand" href="/" aria-label="Indian Food home">
            <img src="/logo.png" alt="Spice & Spoon Family Restaurant" />
          </a>
          <p>Made with a little spice and a lot of love.</p>
        </div>
        <div className="footer-column">
          <h2>Explore</h2>
          <nav aria-label="Explore">
            <a href="/restaurants">Find a restaurant</a>
            <a href="/menu">Our menu</a>
            <a href="/#chefs">Our chefs</a>
            <a href="/catering">Catering</a>
            <a href="/signup?role=delivery_driver">Become a delivery driver</a>
          </nav>
        </div>
        <div className="footer-column">
          <h2>Come on in</h2>
          <nav aria-label="Visit">
            <a href="/#visit">Find us</a>
            <a href="/order">Order online</a>
            <a href="/reservations">Book a table</a>
            <a href="/">Back to top</a>
          </nav>
        </div>
        <div className="footer-column footer-social">
          <h2>Find us on</h2>
          <div className="social-list" aria-label="Social platforms">
            <a href="https://www.instagram.com/" aria-label="Instagram" target="_blank" rel="noreferrer">
              <SocialIcon platform="instagram" />
            </a>
            <a href="https://www.facebook.com/" aria-label="Facebook" target="_blank" rel="noreferrer">
              <SocialIcon platform="facebook" />
            </a>
            <a href="https://www.tiktok.com/" aria-label="TikTok" target="_blank" rel="noreferrer">
              <SocialIcon platform="tiktok" />
            </a>
          </div>
        </div>
      </div>
      <div className="footer-bottom">
        <p>© {new Date().getFullYear()} Indian Food. All rights reserved. <span>Made for sharing <b>♥</b></span></p>
      </div>
    </footer>
  )
}

function PageLayout({ children }) {
  useScrollReveal()

  return (
    <main>
      <SiteHeader />
      {children}
      <SiteFooter />
    </main>
  )
}

function usePublicMenu() {
  const [items, setItems] = useState(emptyMenuItems)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    fetch('/api/menu')
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error ?? 'The menu could not be loaded.')
        return data
      })
      .then((data) => {
        if (!active) return
        const menuItems = (data.restaurants ?? []).flatMap((restaurant) => (
          (restaurant.items ?? []).map((item) => {
            const imageUrls = item.imageUrls?.length
              ? item.imageUrls
              : item.imageUrl ? [item.imageUrl] : []
            return {
              ...item,
              restaurantId: restaurant.id,
              restaurantName: restaurant.name,
              currency: restaurant.currency ?? 'USD',
              category: item.category || 'Other',
              detail: item.description ?? '',
              imageUrls,
              image: imageUrls[0] ?? '',
              tag: restaurant.name,
            }
          })
        ))
        setItems(import.meta.env.DEV ? [...menuItems, ...sampleMenuItems] : menuItems)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => { active = false }
  }, [])

  return { items, isLoading, error }
}

function MenuDishCard({ dish }) {
  const [imageIndex, setImageIndex] = useState(0)
  const dragStartX = useRef(null)
  const images = dish.imageUrls?.length ? dish.imageUrls : dish.image ? [dish.image] : []

  const changeImage = (offset) => {
    setImageIndex((current) => (current + offset + images.length) % images.length)
  }
  const finishDrag = (event) => {
    if (dragStartX.current === null) return
    const distance = event.clientX - dragStartX.current
    if (Math.abs(distance) > 40 && images.length > 1) changeImage(distance > 0 ? -1 : 1)
    dragStartX.current = null
  }

  return (
    <article className="menu-dish-card">
      <div
        className="menu-dish-media"
        onPointerDown={(event) => { dragStartX.current = event.clientX }}
        onPointerUp={finishDrag}
        onPointerCancel={() => { dragStartX.current = null }}
      >
        {images.length ? (
          <img src={images[imageIndex]} alt={`${dish.name}${images.length > 1 ? ` photo ${imageIndex + 1}` : ''}`} loading="lazy" />
        ) : (
          <div className="menu-dish-no-image"><span aria-hidden="true">✦</span><p>Photos coming soon</p></div>
        )}
        {dish.isPreview && <span className="menu-preview-tag">Preview dish</span>}
        {images.length > 1 && (
          <>
            <button type="button" className="menu-dish-image-control is-previous" aria-label={`Previous ${dish.name} photo`} onClick={() => changeImage(-1)}>‹</button>
            <button type="button" className="menu-dish-image-control is-next" aria-label={`Next ${dish.name} photo`} onClick={() => changeImage(1)}>›</button>
            <span className="menu-dish-image-count">{imageIndex + 1} / {images.length}</span>
          </>
        )}
      </div>
      <div className="menu-dish-copy">
        <div className="menu-dish-meta">
          <span>{dish.category}</span>
          {Number.isFinite(Number(dish.price)) && (
            <strong>{new Intl.NumberFormat('en-US', { style: 'currency', currency: dish.currency || 'USD' }).format(dish.price)}</strong>
          )}
        </div>
        <h3>{dish.name}</h3>
        <p>{dish.detail || 'Freshly prepared with care.'}</p>
        <div className="menu-dish-footer">
          <small>{dish.restaurantName}</small>
          <a href={dishPath(dish)} aria-label={`View ${dish.name} details`}>View details <ArrowIcon /></a>
        </div>
      </div>
    </article>
  )
}

function MenuExplorer({ fullPage = false }) {
  const { items, isLoading, error } = usePublicMenu()
  const [activeMenuCategory, setActiveMenuCategory] = useState('All')
  const [selectedRestaurantId, setSelectedRestaurantId] = useState('All')
  const menuCategories = [...new Set(items.map((dish) => dish.category))]
  const restaurants = [...new Map(items.map((dish) => [dish.restaurantId, dish.restaurantName])).entries()]
  const visibleDishes = items.filter((dish) => (
    (activeMenuCategory === 'All' || dish.category === activeMenuCategory)
    && (selectedRestaurantId === 'All' || dish.restaurantId === selectedRestaurantId)
  ))
  const displayedDishes = fullPage ? visibleDishes : visibleDishes.slice(0, 4)

  return (
    <>
      <div className="menu-filter-row">
        <div className="menu-categories" aria-label="Filter menu items">
          {['All', ...menuCategories].map((category) => (
            <button
              className={activeMenuCategory === category ? 'is-active' : ''}
              type="button"
              aria-pressed={activeMenuCategory === category}
              key={category}
              onClick={() => setActiveMenuCategory(category)}
            >
              {category === 'All' ? 'All items' : category}
            </button>
          ))}
        </div>
        {fullPage && (
          <label className="menu-restaurant-filter">
            <span>Restaurant</span>
            <select value={selectedRestaurantId} onChange={(event) => setSelectedRestaurantId(event.target.value)}>
              <option value="All">All restaurants</option>
              {restaurants.map(([id, name]) => <option value={id} key={id}>{name}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="menu-dish-grid" id="menu-items">
        {isLoading ? <p role="status">Loading menu…</p> : error ? (
          <p className="menu-load-error" role="alert">{error}</p>
        ) : !displayedDishes.length ? (
          <p className="menu-empty-state">No available menu items match these filters.</p>
        ) : displayedDishes.map((dish) => <MenuDishCard dish={dish} key={dish.id} />)}
      </div>
      {!fullPage && (
        <div className="menu-cta">
          <span>Freshly made, with room for every kind of craving.</span>
          <a className="button button-green" href="/menu">View all menu items <ArrowIcon /></a>
        </div>
      )}
    </>
  )
}

function ReservationSection() {
  return (
    <section className="reservation-section" id="reservations">
      <RestaurantBookingForm />
      <div className="reservation-image">
        <img
          src="https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1400&q=85"
          alt="A warmly lit dining room set for guests"
          loading="lazy"
        />
      </div>
    </section>
  )
}

function getPasswordChecks(password, name) {
  const nameParts = name.toLocaleLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []
  const lowerPassword = password.toLocaleLowerCase()

  return [
    { label: 'At least 8 characters', message: 'at least 8 characters', valid: Array.from(password).length >= 8 },
    { label: 'One lowercase letter', message: 'one lowercase letter', valid: /[a-z]/.test(password) },
    { label: 'One uppercase letter', message: 'one uppercase letter', valid: /[A-Z]/.test(password) },
    { label: 'One number', message: 'one number', valid: /\d/.test(password) },
    {
      label: 'One special character',
      message: 'one special character',
      valid: /[^A-Za-z0-9\s]/.test(password),
    },
    { label: 'One alphabetic letter', message: 'one alphabetic letter', valid: /[A-Za-z]/.test(password) },
    {
      label: 'Does not contain your name',
      message: 'not include your name',
      valid: !nameParts.some((part) => lowerPassword.includes(part)),
    },
  ]
}

function validateAuthFields(mode, fields) {
  const errors = {}
  const email = fields.email.trim()
  const passwordBytes = new TextEncoder().encode(fields.password).length

  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Enter a valid email address.'
  }

  if (mode === 'signup') {
    if (!fields.name.trim()) errors.name = 'Enter your name.'
    else if (fields.name.trim().length > 50) errors.name = 'Your name must be 50 characters or fewer.'
    if (!['customer', 'restaurant_owner', 'delivery_driver'].includes(fields.role)) {
      errors.role = 'Choose an account type.'
    }
    const countryCode = countryCallingCodes.find(({ code }) => code === fields.countryCode)?.code
    const countryDigits = countryCode?.replace(/\D/g, '').length ?? 0
    const phoneDigits = fields.phone.replace(/\D/g, '').length
    if (
      !countryCode
      || !/^[()\d\s-]+$/.test(fields.phone)
      || phoneDigits + countryDigits < 10
      || phoneDigits + countryDigits > 15
    ) {
      errors.phone = 'Enter a phone number with 10 to 15 digits, including its country code.'
    }
    if (fields.role === 'delivery_driver') {
      if (!['bicycle', 'motorcycle', 'car'].includes(fields.vehicleType)) {
        errors.vehicleType = 'Choose your delivery vehicle.'
      }
    }
    if (passwordBytes > 128) {
      errors.password = 'Use no more than 128 bytes.'
    } else {
      const missing = getPasswordChecks(fields.password, fields.name)
        .filter((check) => !check.valid)
        .map((check) => check.message)
      if (missing.length) errors.password = `Password needs ${missing.join(', ')}.`
    }
    if (fields.confirmPassword !== fields.password) {
      errors.confirmPassword = 'Passwords do not match.'
    }
  } else if (!fields.password) {
    errors.password = 'Enter a password.'
  } else if (passwordBytes > 128) {
    errors.password = 'Use no more than 128 bytes.'
  }
  return errors
}

function AuthPage({ initialMode, onNavigate, panelLogin = false }) {
  const [mode, setMode] = useState(initialMode)
  const searchParams = new URLSearchParams(window.location.search)
  const initialRole = initialMode === 'signup'
    && searchParams.get('role') === 'delivery_driver'
    ? 'delivery_driver'
    : 'customer'
  const [fields, setFields] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    role: initialRole,
    phone: '',
    countryCode: '+1',
    vehicleType: '',
  })
  const [errors, setErrors] = useState({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmation, setShowConfirmation] = useState(false)

  const changeMode = (nextMode) => {
    setMode(nextMode)
    setFields({
      name: '',
      email: '',
      password: '',
      confirmPassword: '',
      role: nextMode === 'signup' && new URLSearchParams(window.location.search).get('role') === 'delivery_driver'
        ? 'delivery_driver'
        : 'customer',
      phone: '',
      countryCode: '+1',
      vehicleType: '',
    })
    setErrors({})
    setShowPassword(false)
    setShowConfirmation(false)
    window.history.replaceState(null, '', nextMode === 'signup' ? '/signup' : '/login')
  }

  const handleChange = (event) => {
    const { name, value } = event.target
    setFields((current) => ({ ...current, [name]: value }))
    setErrors((current) => ({ ...current, [name]: undefined }))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    const validationErrors = validateAuthFields(mode, fields)
    setErrors(validationErrors)
    if (Object.keys(validationErrors).length) {
      showToast('Please correct the highlighted account fields.', 'error')
      return
    }

    setIsSubmitting(true)
    try {
      const payload = {
        email: fields.email.trim(),
        password: fields.password,
      }
      if (mode === 'signup') {
        payload.name = fields.name.trim()
        payload.confirmPassword = fields.confirmPassword
        payload.role = fields.role
        payload.phone = `${fields.countryCode} ${fields.phone.trim()}`
        if (fields.role === 'delivery_driver') {
          payload.vehicleType = fields.vehicleType
        }
      }
      const response = await fetch(`/api/auth/${mode}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const contentType = response.headers.get('content-type') ?? ''
      if (!contentType.includes('application/json')) {
        throw new Error('Account services are unavailable. Start the backend and try again.')
      }
      const data = await response.json()
      if (!response.ok) {
        setErrors(data.errors ?? {})
        showToast(data.error ?? 'Please check your details and try again.', 'error')
        return
      }

      if (mode === 'signup') {
        showToast('Your account was created. Sign in to continue.', 'success')
        onNavigate('/login?signup=success', { replace: true })
      } else {
        onNavigate(authDestination(data.user.role), { replace: true })
      }
    } catch (error) {
      showToast(error.message || 'Could not reach the account service. Try again shortly.', 'error')
    } finally {
      setIsSubmitting(false)
    }
  }

  const renderError = (field) => errors[field] && (
    <small className="auth-field-error" id={`auth-${field}-error`} role="alert">
      {errors[field]}
    </small>
  )

  return (
    <PageLayout>
      <section className="auth-page section-pad">
        <div className="auth-card reveal">
          <div className="eyebrow"><span /> {panelLogin ? 'MANAGEMENT PANEL ACCESS' : 'YOUR PLACE AT OUR TABLE'}</div>
          <h1>{panelLogin ? 'Panel sign in.' : mode === 'signup' ? 'Join the table.' : 'Welcome back.'}</h1>
          <p className="auth-intro">
            {panelLogin
              ? 'Administrators and restaurant owners can sign in to their workspace.'
              : mode === 'signup'
              ? fields.role === 'delivery_driver'
                ? 'Create a delivery driver account and tell us how you plan to make deliveries.'
                : 'Create an account to make your next visit feel like coming home.'
              : 'Sign in to pick up where your next great meal begins.'}
          </p>
          <form className="auth-form" noValidate onSubmit={handleSubmit}>
            {mode === 'signup' && (
              <label>
                Your name
                <input
                  autoComplete="name"
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? 'auth-name-error' : undefined}
                  name="name"
                  value={fields.name}
                  onChange={handleChange}
                  placeholder="Your name"
                />
                {renderError('name')}
              </label>
            )}
            {mode === 'signup' && (
              <label>
                Account type
                <select
                  aria-invalid={Boolean(errors.role)}
                  aria-describedby={errors.role ? 'auth-role-error' : undefined}
                  name="role"
                  value={fields.role}
                  onChange={handleChange}
                >
                  <option value="customer">Customer</option>
                  <option value="restaurant_owner">Restaurant owner</option>
                  <option value="delivery_driver">Delivery driver</option>
                </select>
                {renderError('role')}
              </label>
            )}
            {mode === 'signup' && (
              <label className="auth-phone-label">
                Phone number
                <span className="auth-phone-controls">
                  <select
                    aria-label="Country calling code"
                    autoComplete="tel-country-code"
                    name="countryCode"
                    value={fields.countryCode}
                    onChange={handleChange}
                  >
                    {countryCallingCodes.map(({ code, name }) => (
                      <option value={code} key={code}>{code} — {name}</option>
                    ))}
                  </select>
                  <input
                    autoComplete="tel-national"
                    aria-invalid={Boolean(errors.phone)}
                    aria-describedby={errors.phone ? 'auth-phone-error' : undefined}
                    name="phone"
                    type="tel"
                    value={fields.phone}
                    onChange={handleChange}
                    placeholder="Phone number"
                  />
                </span>
                {renderError('phone')}
              </label>
            )}
            {mode === 'signup' && fields.role === 'delivery_driver' && (
              <label>
                Delivery vehicle
                <select
                  aria-invalid={Boolean(errors.vehicleType)}
                  aria-describedby={errors.vehicleType ? 'auth-vehicleType-error' : undefined}
                  name="vehicleType"
                  value={fields.vehicleType}
                  onChange={handleChange}
                >
                  <option value="">Choose a vehicle</option>
                  <option value="bicycle">Bicycle</option>
                  <option value="motorcycle">Motorcycle</option>
                  <option value="car">Car</option>
                </select>
                {renderError('vehicleType')}
              </label>
            )}
            <label>
              Email address
              <input
                autoComplete="email"
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'auth-email-error' : undefined}
                inputMode="email"
                name="email"
                value={fields.email}
                onChange={handleChange}
                placeholder="you@example.com"
              />
              {renderError('email')}
            </label>
            <div className="auth-password-field">
              <label htmlFor="auth-password">Password</label>
              <span className="password-input-wrap">
                <input
                  id="auth-password"
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? 'auth-password-error' : undefined}
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  value={fields.password}
                  onChange={handleChange}
                  placeholder={mode === 'signup' ? 'Create a strong password' : 'Your password'}
                />
                <button
                  className="password-visibility"
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  <EyeIcon visible={showPassword} />
                </button>
              </span>
              {renderError('password')}
              {mode === 'signup' && (
                <ul className="password-criteria" aria-label="Password requirements">
                  {getPasswordChecks(fields.password, fields.name).map((check) => (
                    <li className={check.valid ? 'is-valid' : ''} key={check.label}>
                      <span aria-hidden="true">{check.valid ? '✓' : '○'}</span>
                      {check.label}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {mode === 'signup' && (
              <div className="auth-password-field">
                <label htmlFor="auth-confirmPassword">Confirm password</label>
                <span className="password-input-wrap">
                  <input
                    id="auth-confirmPassword"
                    autoComplete="new-password"
                    aria-invalid={Boolean(errors.confirmPassword)}
                    aria-describedby={errors.confirmPassword ? 'auth-confirmPassword-error' : undefined}
                    name="confirmPassword"
                    type={showConfirmation ? 'text' : 'password'}
                    value={fields.confirmPassword}
                    onChange={handleChange}
                    placeholder="Enter your password again"
                  />
                  <button
                    className="password-visibility"
                    type="button"
                    aria-label={showConfirmation ? 'Hide confirmation password' : 'Show confirmation password'}
                    aria-pressed={showConfirmation}
                    onClick={() => setShowConfirmation((visible) => !visible)}
                  >
                    <EyeIcon visible={showConfirmation} />
                  </button>
                </span>
                {renderError('confirmPassword')}
              </div>
            )}
            <button className="button button-green auth-submit" type="submit" disabled={isSubmitting}>
              {isSubmitting
                ? 'Please wait…'
                : mode === 'signup' ? 'Create account' : 'Log in'}
              {!isSubmitting && <ArrowIcon />}
            </button>
          </form>
          {!panelLogin && (
            <p className="auth-mode-link">
              {mode === 'signup' ? 'Already have an account? ' : "Don't have an account? "}
              <a
                href={mode === 'signup' ? '/login' : '/signup'}
                onClick={(event) => {
                  event.preventDefault()
                  changeMode(mode === 'signup' ? 'login' : 'signup')
                }}
              >
                {mode === 'signup' ? 'Sign in' : 'Sign up'}
              </a>
            </p>
          )}
          <p className="auth-password-note">
            {mode === 'signup'
              ? 'Meet every password requirement and do not include your name.'
              : 'Your account is protected with a secure, private session.'}
          </p>
        </div>
      </section>
    </PageLayout>
  )
}

function PanelDashboardPage({ user }) {
  const isAdmin = user.role === 'admin'

  return (
    <section className="panel-page">
      <div className="panel-page-heading">
        <div className="eyebrow"><span /> {isAdmin ? 'ADMINISTRATION' : 'RESTAURANT OWNER'}</div>
        <h1>{isAdmin ? 'Dashboard' : 'Owner dashboard'}</h1>
        <p>Welcome back, {user.name}. Manage your account from your workspace.</p>
      </div>
      <div className="panel-overview-grid">
        <article className="panel-overview-card">
          <span className="panel-overview-mark">01</span>
          <h2>{isAdmin ? 'User directory' : 'Restaurant listing'}</h2>
          <p>
            {isAdmin
              ? 'Search and review customer, owner, and administrator accounts.'
              : 'Add your map location, weekly opening times, and special closure dates for guests.'}
          </p>
          {isAdmin
            ? <a className="text-link" href="/admin/users">Open users <span>↗</span></a>
            : <a className="text-link" href="/admin/restaurant">Manage restaurant <span>↗</span></a>}
        </article>
        <article className="panel-overview-card">
          <span className="panel-overview-mark">02</span>
          <h2>Your profile</h2>
          <p>Review your account details and update your password securely.</p>
          <a className="text-link" href="/admin/profile">Manage profile <span>↗</span></a>
        </article>
      </div>
      {!isAdmin && (
        <>
          <RestaurantWalletPanel />
        </>
      )}
    </section>
  )
}

function PanelUsersPage() {
  const [users, setUsers] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')
  const [sortColumn, setSortColumn] = useState('created_at')
  const [sortDirection, setSortDirection] = useState('desc')

  useEffect(() => {
    let active = true
    fetch('/api/admin/users', { credentials: 'same-origin' })
      .then(async (response) => {
        const contentType = response.headers.get('content-type') ?? ''
        if (!contentType.includes('application/json')) {
          throw new Error('Account services are unavailable.')
        }
        const data = await response.json()
        if (!response.ok) throw new Error(data.error ?? 'Could not load the user list.')
        if (!Array.isArray(data.users)) throw new Error('The user list response was invalid.')
        return data
      })
      .then((data) => {
        if (active) setUsers(data.users)
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Could not load the user list.')
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  const visibleUsers = useMemo(() => {
    const query = searchTerm.trim().toLocaleLowerCase()
    return users
      .filter((user) => roleFilter === 'all' || user.role === roleFilter)
      .filter((user) => (
        !query
        || [user.name, user.email, user.role]
          .some((value) => String(value).toLocaleLowerCase().includes(query))
      ))
      .sort((first, second) => {
        const firstValue = first[sortColumn]
        const secondValue = second[sortColumn]
        const comparison = sortColumn === 'created_at'
          ? new Date(firstValue).getTime() - new Date(secondValue).getTime()
          : String(firstValue).localeCompare(String(secondValue), undefined, { sensitivity: 'base' })
        return sortDirection === 'asc' ? comparison : -comparison
      })
  }, [users, searchTerm, roleFilter, sortColumn, sortDirection])

  const toggleSort = (column) => {
    if (sortColumn === column) {
      setSortDirection((current) => current === 'asc' ? 'desc' : 'asc')
    } else {
      setSortColumn(column)
      setSortDirection(column === 'created_at' ? 'desc' : 'asc')
    }
  }
  const sortLabel = (column, label) => (
    <button
      className="panel-table-sort"
      type="button"
      onClick={() => toggleSort(column)}
      aria-label={`Sort by ${label} ${sortColumn === column && sortDirection === 'asc' ? 'descending' : 'ascending'}`}
    >
      {label}{sortColumn === column ? (sortDirection === 'asc' ? ' ↑' : ' ↓') : ''}
    </button>
  )

  return (
    <section className="panel-page">
      <div className="panel-page-heading">
        {/* <div className="eyebrow"><span /> ACCOUNT MANAGEMENT</div> */}
        <h1>Users</h1>
        <p>Search, filter, and sort registered accounts.</p>
      </div>
      {isLoading ? (
        <p className="dashboard-status" role="status">Loading users…</p>
      ) : error ? (
        <div className="panel-message panel-message-error" role="alert">
          <p>{error}</p>
          <a className="button button-green" href="/admin/login">Panel sign in <ArrowIcon /></a>
        </div>
      ) : (
        <>
          <div className="panel-user-tools">
            <label>
              <span>Search users</span>
              <input
                type="search"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search name, email, or role"
              />
            </label>
            <label>
              <span>Filter by account type</span>
              <select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}>
                <option value="all">All account types</option>
                <option value="admin">Administrator</option>
                <option value="restaurant_owner">Restaurant owner</option>
                <option value="customer">Customer</option>
                <option value="delivery_driver">Delivery driver</option>
              </select>
            </label>
            <p className="panel-user-count" role="status">
              Showing {visibleUsers.length} of {users.length} accounts
            </p>
          </div>
          <div className="panel-table-wrap">
            <table className="panel-users-table">
              <caption>Registered user accounts</caption>
              <thead>
                <tr>
                  <th scope="col">{sortLabel('name', 'Name')}</th>
                  <th scope="col">{sortLabel('email', 'Email')}</th>
                  <th scope="col">{sortLabel('role', 'Account type')}</th>
                  <th scope="col">{sortLabel('created_at', 'Joined')}</th>
                </tr>
              </thead>
              <tbody>
                {visibleUsers.map((user) => (
                  <tr key={user.id}>
                    <td>{user.name}</td>
                    <td><a href={`mailto:${user.email}`}>{user.email}</a></td>
                    <td><span className={`panel-role-badge role-${user.role}`}>{user.role.replace('_', ' ')}</span></td>
                    <td>{new Date(user.created_at).toLocaleString()}</td>
                  </tr>
                ))}
                {visibleUsers.length === 0 && (
                  <tr>
                    <td className="panel-table-empty" colSpan="4">
                      {users.length ? 'No accounts match your search and filters.' : 'No user accounts have been registered yet.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}

function PanelProfilePage({ user, onProfileUpdate }) {
  const [activeTab, setActiveTab] = useState('details')
  const [profileFields, setProfileFields] = useState({
    name: user.name,
    email: user.email,
    phone: user.phone ?? '',
  })
  const [profileErrors, setProfileErrors] = useState({})
  const [isProfileSaving, setIsProfileSaving] = useState(false)
  const [fields, setFields] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  })
  const [errors, setErrors] = useState({})
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleProfileChange = (event) => {
    const { name, value } = event.target
    setProfileFields((current) => ({ ...current, [name]: value }))
    setProfileErrors((current) => ({ ...current, [name]: undefined }))
  }

  const handleProfileSubmit = async (event) => {
    event.preventDefault()
    const nextErrors = {}
    const phoneDigits = profileFields.phone.replace(/\D/g, '').length
    if (!profileFields.name.trim()) nextErrors.name = 'Enter your name.'
    else if (profileFields.name.trim().length > 50) nextErrors.name = 'Use 50 characters or fewer.'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profileFields.email.trim()) || profileFields.email.length > 254) {
      nextErrors.email = 'Enter a valid email address.'
    }
    if (!/^[+()\d\s-]+$/.test(profileFields.phone) || phoneDigits < 10 || phoneDigits > 15) {
      nextErrors.phone = 'Enter a phone number with 10 to 15 digits, including its country code.'
    }
    setProfileErrors(nextErrors)
    if (Object.keys(nextErrors).length) {
      showToast('Please correct the highlighted profile fields.', 'error')
      return
    }

    setIsProfileSaving(true)
    try {
      const response = await fetch('/api/auth/profile', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profileFields),
      })
      const contentType = response.headers.get('content-type') ?? ''
      if (!contentType.includes('application/json')) {
        throw new Error('Account services are unavailable. Try again shortly.')
      }
      const data = await response.json()
      if (!response.ok) {
        setProfileErrors(data.errors ?? {})
        showToast(data.error ?? 'Could not update your profile.', 'error')
        return
      }
      setProfileFields({
        name: data.user.name,
        email: data.user.email,
        phone: data.user.phone,
      })
      onProfileUpdate(data.user)
      setProfileErrors({})
      showToast(data.message ?? 'Your profile has been updated.', 'success')
    } catch (requestError) {
      showToast(requestError.message || 'Could not update your profile.', 'error')
    } finally {
      setIsProfileSaving(false)
    }
  }

  const handlePasswordChange = (event) => {
    const { name, value } = event.target
    setFields((current) => ({ ...current, [name]: value }))
    setErrors((current) => ({ ...current, [name]: undefined }))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    const nextErrors = {}
    if (!fields.currentPassword) nextErrors.currentPassword = 'Enter your current password.'
    if (new TextEncoder().encode(fields.newPassword).length > 128) {
      nextErrors.newPassword = 'Use no more than 128 bytes.'
    } else {
      const missing = getPasswordChecks(fields.newPassword, user.name)
        .filter((check) => !check.valid)
        .map((check) => check.message)
      if (missing.length) nextErrors.newPassword = `Password needs ${missing.join(', ')}.`
    }
    if (fields.confirmPassword !== fields.newPassword) {
      nextErrors.confirmPassword = 'Passwords do not match.'
    }
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) {
      showToast('Please correct the highlighted password fields.', 'error')
      return
    }

    setIsSubmitting(true)
    try {
      const response = await fetch('/api/auth/password', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
      })
      const contentType = response.headers.get('content-type') ?? ''
      if (!contentType.includes('application/json')) {
        throw new Error('Account services are unavailable. Try again shortly.')
      }
      const data = await response.json()
      if (!response.ok) {
        setErrors(data.errors ?? {})
        showToast(data.error ?? 'Could not update your password.', 'error')
        return
      }
      setFields({ currentPassword: '', newPassword: '', confirmPassword: '' })
      setErrors({})
      showToast(data.message ?? 'Your password has been updated.', 'success')
    } catch (requestError) {
      showToast(requestError.message || 'Could not update your password.', 'error')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <section className="panel-page">
      <div className="panel-page-heading">
        <div className="eyebrow"><span /> ACCOUNT SETTINGS</div>
        <h1>Profile</h1>
        <p>Edit your contact details or update your password.</p>
      </div>
      <div className="panel-tabs" role="tablist" aria-label="Profile settings">
        <button id="profile-details-tab" type="button" role="tab" aria-selected={activeTab === 'details'} aria-controls="profile-details-panel" className={activeTab === 'details' ? 'is-active' : ''} onClick={() => setActiveTab('details')}>Personal details</button>
        <button id="profile-password-tab" type="button" role="tab" aria-selected={activeTab === 'password'} aria-controls="profile-password-panel" className={activeTab === 'password' ? 'is-active' : ''} onClick={() => setActiveTab('password')}>Change password</button>
      </div>
      {activeTab === 'details' ? (
        <section className="panel-profile-card panel-profile-tab-panel" id="profile-details-panel" role="tabpanel" aria-labelledby="profile-details-tab">
          <h2>Personal details</h2>
          <form className="panel-form profile-details-form" noValidate onSubmit={handleProfileSubmit}>
            <label className="panel-field" htmlFor="profile-name">Full name
              <input id="profile-name" name="name" value={profileFields.name} onChange={handleProfileChange} autoComplete="name" aria-invalid={Boolean(profileErrors.name)} />
              {profileErrors.name && <small role="alert">{profileErrors.name}</small>}
            </label>
            <label className="panel-field" htmlFor="profile-email">Email address
              <input id="profile-email" name="email" type="text" inputMode="email" value={profileFields.email} onChange={handleProfileChange} autoComplete="email" aria-invalid={Boolean(profileErrors.email)} />
              {profileErrors.email && <small role="alert">{profileErrors.email}</small>}
            </label>
            <label className="panel-field" htmlFor="profile-phone">Contact number
              <input id="profile-phone" name="phone" type="text" inputMode="tel" value={profileFields.phone} onChange={handleProfileChange} autoComplete="tel" aria-invalid={Boolean(profileErrors.phone)} />
              {profileErrors.phone && <small role="alert">{profileErrors.phone}</small>}
            </label>
            <p className="profile-account-type">Account type <strong>{user.role.replaceAll('_', ' ')}</strong></p>
            <button className="button button-green" type="submit" disabled={isProfileSaving}>
              {isProfileSaving ? 'Saving…' : 'Save profile'}
            </button>
          </form>
        </section>
      ) : (
        <section className="panel-profile-card panel-profile-tab-panel" id="profile-password-panel" role="tabpanel" aria-labelledby="profile-password-tab">
          <h2>Change password</h2>
          <form className="panel-form" noValidate onSubmit={handleSubmit}>
            <PanelPasswordField
              id="panel-current-password"
              name="currentPassword"
              label="Current password"
              autoComplete="current-password"
              value={fields.currentPassword}
              onChange={handlePasswordChange}
              error={errors.currentPassword}
            />
            <PanelPasswordField
              id="panel-new-password"
              name="newPassword"
              label="New password"
              autoComplete="new-password"
              value={fields.newPassword}
              onChange={handlePasswordChange}
              error={errors.newPassword}
            />
            <ul className="password-criteria" aria-label="Password requirements">
              {getPasswordChecks(fields.newPassword, user.name).map((check) => (
                <li className={check.valid ? 'is-valid' : ''} key={check.label}>
                  <span aria-hidden="true">{check.valid ? '✓' : '○'}</span>
                  {check.label}
                </li>
              ))}
            </ul>
            <PanelPasswordField
              id="panel-confirm-password"
              name="confirmPassword"
              label="Confirm new password"
              autoComplete="new-password"
              value={fields.confirmPassword}
              onChange={handlePasswordChange}
              error={errors.confirmPassword}
            />
            <button className="button button-green" type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Updating…' : 'Update password'}
            </button>
          </form>
        </section>
      )}
    </section>
  )
}

function ManagementPanel({ pathname }) {
  const [user, setUser] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false)

  useEffect(() => {
    let active = true
    fetch('/api/auth/session', { credentials: 'same-origin' })
      .then(async (response) => {
        const contentType = response.headers.get('content-type') ?? ''
        if (!contentType.includes('application/json')) throw new Error('Account services are unavailable.')
        if (!response.ok) throw new Error('Could not verify your account.')
        return response.json()
      })
      .then((data) => {
        if (!active) return
        if (!data.user) {
          navigateTo('/login', { replace: true })
        } else if (data.user.role === 'customer') {
          navigateTo('/', { replace: true })
        } else if (
          !isPanelRole(data.user.role)
          && data.user.role !== 'delivery_driver'
        ) {
          setError('This account does not have access to the management panel.')
        } else if (data.user.role === 'delivery_driver' && pathname.startsWith('/admin')) {
          navigateTo('/driver', { replace: true })
        } else if (data.user.role !== 'delivery_driver' && pathname.startsWith('/driver')) {
          navigateTo(authDestination(data.user.role), { replace: true })
        } else {
          setUser(data.user)
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Could not verify your account.')
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [pathname])

  const isAdmin = user?.role === 'admin'
  const isOwner = user?.role === 'restaurant_owner'
  const isDriver = user?.role === 'delivery_driver'
  const pageTitle = ({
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
  })[pathname] ?? 'Dashboard'
  const noAccess = (
    <section className="panel-page">
      <div className="panel-message panel-message-error" role="alert">
        <h1>This section is not available for your role</h1>
        <a className="button button-green" href={isDriver ? '/driver' : '/admin'}>Return to dashboard <ArrowIcon /></a>
      </div>
    </section>
  )
  let pageContent = null
  if (user && pathname === '/admin/banners') {
    pageContent = isAdmin ? <AdminBannersPage /> : noAccess
  } else if (user && pathname === '/admin/menu-items') {
    pageContent = isAdmin ? <AdminMenuCatalogPage /> : noAccess
  } else if (user && pathname === '/admin/users') {
    pageContent = isAdmin ? <PanelUsersPage /> : noAccess
  } else if (user && pathname === '/admin/drivers') {
    pageContent = isAdmin ? <AdminDriversPage /> : noAccess
  } else if (user && pathname === '/admin/wallets') {
    pageContent = isAdmin ? <AdminWalletsPage /> : noAccess
  } else if (user && pathname === '/admin/profile') {
    pageContent = <PanelProfilePage user={user} onProfileUpdate={setUser} />
  } else if (user && pathname === '/admin/restaurant') {
    pageContent = isOwner ? <RestaurantOwnerSettings /> : noAccess
  } else if (user && pathname === '/admin/menu') {
    pageContent = isOwner ? <OwnerMenuManager /> : noAccess
  } else if (user && pathname === '/admin/orders') {
    pageContent = isAdmin ? <AdminOrdersPage /> : isOwner ? <OwnerOrdersPage /> : noAccess
  } else if (user && pathname === '/admin/bookings') {
    pageContent = isOwner ? <RecentTableBookings /> : noAccess
  } else if (user && pathname.startsWith('/driver/')) {
    const driverPage = pathname === '/driver/wallet'
      ? 'wallet'
      : pathname === '/driver/orders'
        ? 'orders'
        : 'dashboard'
    pageContent = isDriver && pathname === '/driver/profile'
      ? <PanelProfilePage user={user} onProfileUpdate={setUser} />
      : isDriver
        ? <DriverWorkspace user={user} page={driverPage} />
        : noAccess
  } else if (user && pathname === '/driver') {
    pageContent = isDriver ? <DriverWorkspace user={user} /> : noAccess
  } else if (user) {
    pageContent = isAdmin || isOwner ? <PanelDashboardPage user={user} /> : noAccess
  }

  const navItems = isAdmin
    ? [
      { href: '/admin', label: 'Dashboard', icon: '⌂' },
      { href: '/admin/banners', label: 'Banners', icon: '▧' },
      { href: '/admin/menu-items', label: 'Guest menu', icon: '▤' },
      { href: '/admin/users', label: 'Users', icon: '▦' },
      { href: '/admin/drivers', label: 'Drivers', icon: '⇄' },
      { href: '/admin/orders', label: 'Orders', icon: '▤' },
      { href: '/admin/wallets', label: 'Wallets', icon: '◉' },
      { href: '/admin/profile', label: 'Profile', icon: '⚙' },
    ]
    : isOwner
      ? [
        { href: '/admin', label: 'Dashboard', icon: '⌂' },
        { href: '/admin/restaurant', label: 'Restaurant', icon: '⌖' },
        { href: '/admin/menu', label: 'Menu', icon: '▤' },
        { href: '/admin/orders', label: 'Orders', icon: '⇄' },
        { href: '/admin/bookings', label: 'Recent table bookings', icon: '▣' },
        { href: '/admin/profile', label: 'Profile', icon: '◉' },
      ]
      : [
        { href: '/driver', label: 'Dashboard', icon: '⌂' },
        { href: '/driver/orders', label: 'Delivery orders', icon: '⇄' },
        { href: '/driver/wallet', label: 'Wallet', icon: '◉' },
        { href: '/driver/profile', label: 'Profile', icon: '⚙' },
      ]

  const closeLogoutDialog = () => setLogoutDialogOpen(false)
  const completeLogout = () => {
    setLogoutDialogOpen(false)
    navigateTo('/')
  }

  return (
    <div className="management-shell">
      <aside className="panel-sidebar">
        <a className="panel-brand" href={isDriver ? '/driver' : '/admin'} aria-label="Management dashboard">
          <img src="/logo.png" alt="" />
          <span>{isDriver ? 'Driver panel' : 'Management'}</span>
        </a>
        <nav className="panel-navigation" aria-label="Management">
          {navItems.map((item) => (
            <a className={pathname === item.href ? 'is-active' : ''} href={item.href} aria-current={pathname === item.href ? 'page' : undefined} key={item.href}>
              <span aria-hidden="true">{item.icon}</span> {item.label}
            </a>
          ))}
        </nav>
      </aside>
      <div className="panel-main">
        <header className="panel-header">
          <div>
            <span>{isDriver ? 'DELIVERY PARTNER' : isOwner ? 'RESTAURANT OWNER' : 'ADMINISTRATION'}</span>
            <h2>{pageTitle}</h2>
          </div>
          {user && (
            <AccountDropdown user={user} onLogout={() => setLogoutDialogOpen(true)} compact />
          )}
        </header>
        <main className="panel-content">
          {isLoading ? (
            <p className="dashboard-status" role="status">Verifying account…</p>
          ) : error ? (
            <div className="panel-message panel-message-error" role="alert">
              <p>{error}</p>
              <a className="button button-green" href="/login">Sign in <ArrowIcon /></a>
            </div>
          ) : pageContent}
        </main>
        <footer className="panel-footer">
          © {new Date().getFullYear()} Indian Food. All rights reserved.
        </footer>
      </div>
      <LogoutConfirmationDialog
        open={logoutDialogOpen}
        onClose={closeLogoutDialog}
        onSuccess={completeLogout}
      />
    </div>
  )
}

function DashboardPage() {
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    fetch('/api/auth/session', { credentials: 'same-origin' })
      .then(async (response) => {
        const contentType = response.headers.get('content-type') ?? ''
        if (!contentType.includes('application/json')) {
          throw new Error('Account services are unavailable.')
        }
        if (!response.ok) throw new Error('Could not load your account.')
        return response.json()
      })
      .then((data) => {
        if (!active) return
        if (!data.user) {
          navigateTo('/login', { replace: true })
          return
        }
        if (isPanelRole(data.user.role)) {
          navigateTo('/admin', { replace: true })
          return
        }
        if (data.user.role === 'delivery_driver') {
          navigateTo('/driver', { replace: true })
          return
        }
        if (data.user.role === 'customer') {
          navigateTo('/', { replace: true })
          return
        }
        setError('This account does not have dashboard access.')
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Could not load your account.')
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  return (
    <PageLayout>
      <section className="dashboard-page section-pad">
        <div className="dashboard-card">
          <div className="eyebrow"><span /> YOUR PLACE AT OUR TABLE</div>
          {isLoading ? (
            <p className="dashboard-status" role="status">Loading your dashboard…</p>
          ) : error ? (
            <>
              <h1>We could not load your account.</h1>
              <p className="dashboard-status" role="alert">{error}</p>
              <a className="button button-green" href="/login">Log in again <ArrowIcon /></a>
            </>
          ) : (
            <>
              <h1>Taking you home…</h1>
              <p className="dashboard-intro">Customer accounts continue to the home page.</p>
            </>
          )}
        </div>
      </section>
    </PageLayout>
  )
}

function MenuPage() {
  return (
    <PageLayout>
      <section className="menu-page menu-section section-pad">
        <div className="page-intro reveal">
          <div className="eyebrow"><span /> SOMETHING FOR EVERY CRAVING</div>
          <h1>Our menu</h1>
          <p>Browse guest-ready dishes by cuisine or restaurant. Open any dish to explore its photos and details.</p>
        </div>
        <MenuExplorer fullPage />
      </section>
    </PageLayout>
  )
}

function DishDetailPage({ dishId }) {
  const { items, isLoading, error } = usePublicMenu()
  const [imageIndex, setImageIndex] = useState(0)
  const dish = items.find((item) => item.id === dishId)
  const relatedDishes = items
    .filter((item) => item.id !== dish?.id && item.restaurantId === dish?.restaurantId)
    .slice(0, 3)
  const images = dish?.imageUrls ?? []
  const changeImage = (offset) => {
    setImageIndex((current) => (current + offset + images.length) % images.length)
  }

  if (isLoading) {
    return <PageLayout><section className="dish-detail-page section-pad"><p role="status">Loading dish details…</p></section></PageLayout>
  }
  if (!dish) {
    return error
      ? <PageLayout><section className="dish-detail-page section-pad"><p role="alert">{error}</p></section></PageLayout>
      : <NotFoundPage />
  }

  return (
    <PageLayout>
      <section className="dish-detail-page section-pad">
        <a className="text-link dish-detail-back" href="/menu">← Back to all menu items</a>
        <article className="dish-detail-card">
          <div className="dish-detail-gallery">
            <div className="dish-detail-image">
              {images[imageIndex] ? (
                <img src={images[imageIndex]} alt={`${dish.name}${images.length > 1 ? ` photo ${imageIndex + 1}` : ''}`} />
              ) : (
                <div className="dish-detail-no-image"><span aria-hidden="true">✦</span><p>Photos coming soon</p></div>
              )}
              <span>{dish.restaurantName}</span>
              {images.length > 1 && (
                <div className="dish-detail-image-controls">
                  <button type="button" aria-label="Previous dish image" onClick={() => changeImage(-1)}>‹</button>
                  <span>{imageIndex + 1} / {images.length}</span>
                  <button type="button" aria-label="Next dish image" onClick={() => changeImage(1)}>›</button>
                </div>
              )}
            </div>
            {images.length > 1 && (
              <div className="dish-detail-thumbnails" aria-label={`${dish.name} photos`}>
                {images.map((image, index) => (
                  <button
                    className={index === imageIndex ? 'is-active' : ''}
                    type="button"
                    aria-label={`Show dish photo ${index + 1}`}
                    aria-pressed={index === imageIndex}
                    key={`${image}-${index}`}
                    onClick={() => setImageIndex(index)}
                  >
                    <img src={image} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="dish-detail-copy">
            <div className="eyebrow"><span /> {dish.category}</div>
            <h1>{dish.name}</h1>
            <p>{dish.detail || 'Freshly prepared with care.'}</p>
            <p className="dish-detail-price">
              {new Intl.NumberFormat('en-US', { style: 'currency', currency: dish.currency }).format(dish.price)}
            </p>
            <p className="dish-detail-restaurant">From {dish.restaurantName}</p>
            {dish.isPreview && <span className="menu-preview-tag dish-preview-tag">Preview dish</span>}
            <div className="dish-detail-actions">
              <a className="button button-yellow" href={`/reservations?restaurant=${encodeURIComponent(dish.restaurantId)}`}>Plan a visit <ArrowIcon /></a>
              <a className="text-link" href="/menu">Explore the full menu <span>↗</span></a>
            </div>
          </div>
        </article>
        {relatedDishes.length > 0 && (
          <div className="related-menu">
            <div className="related-menu-heading">
              <div className="eyebrow"><span /> FROM THE SAME KITCHEN</div>
              <h2>More from {dish.restaurantName}</h2>
              <p>Keep exploring the dishes guests love at this restaurant.</p>
            </div>
            <div className="related-menu-grid">
              {relatedDishes.map((item) => {
                const image = item.imageUrls?.[0] ?? item.image
                return (
                  <a className="related-menu-item" href={dishPath(item)} key={item.id}>
                    {image ? <img src={image} alt="" loading="lazy" /> : <span className="related-menu-placeholder" aria-hidden="true">✦</span>}
                    <span className="related-menu-copy">
                      <span className="related-menu-category">{item.category}</span>
                      <strong>{item.name}</strong>
                      <span className="related-menu-price">
                        {new Intl.NumberFormat('en-US', { style: 'currency', currency: item.currency }).format(item.price)}
                      </span>
                    </span>
                    <span className="related-menu-arrow"><ArrowIcon /></span>
                  </a>
                )
              })}
            </div>
          </div>
        )}
      </section>
    </PageLayout>
  )
}

function CateringPage() {
  return (
    <PageLayout>
      <section className="catering-page section-pad">
        <div className="page-intro reveal">
          <div className="eyebrow"><span /> YOUR PEOPLE. OUR FAVORITE FOOD.</div>
          <h1>Let's plan a gathering</h1>
          <p>Bring everyone together over generous plates and a table full of good food.</p>
          <a className="button button-red" href="/reservations">Plan your gathering <ArrowIcon /></a>
        </div>
        <div className="catering-page-content">
          <img
            src="https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=1200&q=85"
            alt="A colorful meal prepared for sharing"
            loading="lazy"
          />
          <div>
            <div className="eyebrow"><span /> MADE FOR YOUR TABLE</div>
            <h2>Celebrate the moments that bring us together.</h2>
            <p>
              From family celebrations to casual get-togethers, tell us what
              you are planning and our team can help you explore the options.
            </p>
            <a className="text-link" href="/reservations">Get in touch <span>↗</span></a>
          </div>
        </div>
      </section>
    </PageLayout>
  )
}

function ReservationPage() {
  return (
    <PageLayout>
      <section className="reservation-page-intro">
        <div className="page-intro reveal">
          <div className="eyebrow"><span /> SAVE YOUR SEAT</div>
          <h1>Come on in</h1>
          <p>Choose a date and time for your next visit.</p>
        </div>
      </section>
      <ReservationSection />
    </PageLayout>
  )
}

function RestaurantsPage() {
  return (
    <PageLayout>
      <RestaurantDiscoveryPage />
    </PageLayout>
  )
}

function NotFoundPage() {
  return (
    <PageLayout>
      <section className="not-found-page page-intro">
        <div className="eyebrow"><span /> THE MENU IS STILL OPEN</div>
        <h1>We couldn't find that page.</h1>
        <a className="button button-green" href="/menu">Browse the menu <ArrowIcon /></a>
      </section>
    </PageLayout>
  )
}

function ChefDirectory() {
  const [chefs, setChefs] = useState([])
  const [selectedChefId, setSelectedChefId] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reviewForms, setReviewForms] = useState({})
  const [reviewErrors, setReviewErrors] = useState({})
  const [reviewNeedsSignIn, setReviewNeedsSignIn] = useState({})
  const [submittingReviewId, setSubmittingReviewId] = useState('')

  useEffect(() => {
    let active = true
    fetch('/api/chefs')
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error ?? 'Could not load chef profiles.')
        return data.chefs
      })
      .then((chefRecords) => {
        if (!active) return
        setChefs(chefRecords)
      })
      .catch((error) => { if (active) setLoadError(error.message || 'Could not load chef profiles.') })
      .finally(() => { if (active) setIsLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!selectedChefId) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setSelectedChefId('')
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [selectedChefId])

  const selectedChef = chefs.find((entry) => entry.id === selectedChefId)
  const updateReview = (chefId, field, value) => {
    setReviewForms((current) => ({
      ...current,
      [chefId]: { rating: 5, comment: '', ...current[chefId], [field]: value },
    }))
    setReviewErrors((current) => ({
      ...current,
      [chefId]: { ...current[chefId], [field]: undefined },
    }))
    setReviewNeedsSignIn((current) => ({ ...current, [chefId]: false }))
  }

  const submitReview = async (event, chefId) => {
    event.preventDefault()
    const form = reviewForms[chefId] ?? { rating: 5, comment: '' }
    const errors = {}
    if (!Number.isInteger(Number(form.rating)) || Number(form.rating) < 1 || Number(form.rating) > 5) {
      errors.rating = 'Choose a rating from 1 to 5 stars.'
    }
    if (!form.comment.trim()) errors.comment = 'Write a short review.'
    else if (form.comment.trim().length > 500) errors.comment = 'Use 500 characters or fewer.'
    setReviewErrors((current) => ({ ...current, [chefId]: errors }))
    setReviewNeedsSignIn((current) => ({ ...current, [chefId]: false }))
    if (Object.keys(errors).length) {
      showToast('Please correct the highlighted review fields.', 'error')
      return
    }

    setSubmittingReviewId(chefId)
    try {
      const selectedRestaurantId = chefs.find((entry) => entry.id === chefId)?.restaurant.id
      const response = await fetch(`/api/restaurants/${encodeURIComponent(selectedRestaurantId)}/reviews`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating: Number(form.rating), comment: form.comment.trim() }),
      })
      const data = await response.json()
      if (!response.ok) {
        setReviewErrors((current) => ({ ...current, [chefId]: data.errors ?? {} }))
        setReviewNeedsSignIn((current) => ({ ...current, [chefId]: response.status === 401 }))
        showToast(data.error ?? 'Could not submit your review.', 'error')
        return
      }

      const reviewedChef = chefs.find((entry) => entry.id === chefId)
      if (!reviewedChef) {
        showToast('Could not find this chef profile to update its review.', 'error')
        return
      }
      const newReview = data.review
      setChefs((current) => current.map((entry) => {
        if (entry.restaurant.id !== reviewedChef.restaurant.id) return entry
        const reviewCount = entry.reviewCount + 1
        const averageRating = Math.round((
          ((entry.averageRating ?? 0) * entry.reviewCount + newReview.rating) / reviewCount
        ) * 10) / 10
        return {
          ...entry,
          reviewCount,
          averageRating,
          reviews: [newReview, ...entry.reviews].slice(0, 6),
        }
      }))
      setReviewForms((current) => ({ ...current, [chefId]: { rating: 5, comment: '' } }))
      showToast(`Thanks, ${reviewedChef.chef.name} and ${reviewedChef.restaurant.name} appreciate your review.`, 'success')
    } catch (error) {
      showToast(error.message || 'Could not reach the review service.', 'error')
    } finally {
      setSubmittingReviewId('')
    }
  }

  return (
    <div className="chef-directory">
      {isLoading && <p className="chef-directory-status" role="status">Loading chef profiles…</p>}
      {loadError && <p className="chef-directory-error" role="alert">{loadError}</p>}
      {!isLoading && !loadError && chefs.length === 0 && (
        <p className="chef-directory-empty">Chef profiles will appear here when restaurant owners add their chef details.</p>
      )}
      {chefs.length > 0 && (
        <>
          <div className="chef-card-grid">
            {chefs.map(({ id, chef, restaurant, averageRating, reviewCount }) => (
              <article className={`chef-card${id === selectedChefId ? ' is-selected' : ''}`} key={id}>
                {chef.photoUrls?.[0]
                  ? <img src={chef.photoUrls[0]} alt={`${chef.name}, chef at ${restaurant.name}`} loading="lazy" />
                  : <div className="chef-card-placeholder" aria-hidden="true">{chef.name.trim().charAt(0).toLocaleUpperCase()}</div>}
                <div className="chef-card-copy">
                  <p className="eyebrow"><span /> {restaurant.isOpen ? 'RESTAURANT OPEN' : 'RESTAURANT CLOSED'}</p>
                  <h3>{chef.name}</h3>
                  <p className="chef-card-restaurant">{restaurant.name}</p>
                  <p className="chef-card-rating">
                    <span aria-label={averageRating ? `${averageRating} out of 5 stars` : 'No ratings yet'}>
                      {averageRating ? `★ ${averageRating}` : 'No ratings yet'}
                    </span>
                    <small>{reviewCount} {reviewCount === 1 ? 'review' : 'reviews'}</small>
                  </p>
                  <button className="button button-green" type="button" aria-haspopup="dialog" onClick={() => setSelectedChefId(id)}>
                    View chef profile
                  </button>
                </div>
              </article>
            ))}
          </div>

          {selectedChef && (
            <div className="chef-detail-backdrop" onMouseDown={(event) => {
              if (event.target === event.currentTarget) setSelectedChefId('')
            }}>
            <section className="chef-detail-panel" role="dialog" aria-modal="true" aria-labelledby="chef-detail-title">
              <button className="chef-detail-close" type="button" aria-label="Close chef details" autoFocus onClick={() => setSelectedChefId('')}>×</button>
              <div className="chef-detail-heading">
                <div className="eyebrow"><span /> MEET THE CHEF</div>
                <h3 id="chef-detail-title">{selectedChef.chef.name}</h3>
                <p>{selectedChef.chef.bio || `The chef behind ${selectedChef.restaurant.name}.`}</p>
                {selectedChef.chef.photoUrls?.[0]
                  ? <img className="chef-detail-portrait" src={selectedChef.chef.photoUrls[0]} alt={`${selectedChef.chef.name}, chef portrait`} />
                  : <div className="chef-detail-avatar" role="img" aria-label={`${selectedChef.chef.name} profile placeholder`}>{selectedChef.chef.name.trim().charAt(0).toLocaleUpperCase()}</div>}
                {selectedChef.chef.photoUrls?.length > 1 && (
                  <div className="chef-photo-gallery" aria-label={`${selectedChef.chef.name} photos`}>
                    {selectedChef.chef.photoUrls.slice(1).map((photoUrl, photoIndex) => (
                      <img src={photoUrl} alt={`${selectedChef.chef.name}, photo ${photoIndex + 2}`} key={photoUrl} loading="lazy" />
                    ))}
                  </div>
                )}
              </div>
              <div className="chef-restaurant-details">
                <div>
                  <div className="eyebrow"><span /> RESTAURANT DETAILS</div>
                  <h4>{selectedChef.restaurant.name}</h4>
                  <p>{selectedChef.restaurant.address}</p>
                  <p><strong>Restaurant:</strong> <a href={`tel:${selectedChef.restaurant.phone}`}>{selectedChef.restaurant.phone}</a></p>
                  <p><strong>Customer care:</strong> <a href={`tel:${selectedChef.restaurant.customerCarePhone}`}>{selectedChef.restaurant.customerCarePhone}</a></p>
                  <p className={selectedChef.restaurant.isOpen ? 'chef-open-status' : 'chef-closed-status'}>
                    {selectedChef.restaurant.isOpen ? 'Open now' : 'Closed now'}
                  </p>
                  <a
                    className="text-link"
                    href={`https://www.openstreetmap.org/?mlat=${selectedChef.restaurant.latitude}&mlon=${selectedChef.restaurant.longitude}#map=16/${selectedChef.restaurant.latitude}/${selectedChef.restaurant.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View restaurant on map <span>↗</span>
                  </a>
                  <a className="button button-yellow chef-booking-link" href={`/reservations?restaurant=${encodeURIComponent(selectedChef.restaurant.id)}`}>
                    Book a table
                  </a>
                </div>
                <details className="chef-hours-details">
                  <summary>Weekly opening hours</summary>
                  <ul>
                    {[
                      ['monday', 'Monday'], ['tuesday', 'Tuesday'], ['wednesday', 'Wednesday'],
                      ['thursday', 'Thursday'], ['friday', 'Friday'], ['saturday', 'Saturday'], ['sunday', 'Sunday'],
                    ].map(([key, day]) => {
                      const hours = selectedChef.restaurant.hours?.[key]
                      return <li key={key}>{day}: {!hours || hours.closed ? 'Closed' : `${hours.open}–${hours.close}${hours.close < hours.open ? ' (next day)' : ''}`}</li>
                    })}
                  </ul>
                </details>
              </div>

              <div className="chef-reviews">
                <div className="chef-reviews-heading">
                  <div>
                    <div className="eyebrow"><span /> GUEST REVIEWS</div>
                    <h4>Notes from the table</h4>
                  </div>
                  <strong>{selectedChef.averageRating ? `★ ${selectedChef.averageRating} / 5` : 'Not rated yet'}</strong>
                </div>
                {selectedChef.reviews.length > 0
                  ? <div className="chef-review-list">
                    {selectedChef.reviews.map((review) => (
                      <blockquote className="chef-review-card" key={review.id}>
                        <div className="review-stars" aria-label={`${review.rating} out of 5 stars`}>{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</div>
                        <p>{review.comment}</p>
                        <footer><b>{review.name}</b><small>{new Date(review.createdAt).toLocaleDateString()}</small></footer>
                      </blockquote>
                    ))}
                  </div>
                  : <p className="chef-no-reviews">No guest reviews yet. Be the first to share your experience.</p>}

                <form className="chef-review-form" noValidate onSubmit={(event) => submitReview(event, selectedChef.id)}>
                  <h5>Share your experience</h5>
                  <fieldset>
                    <legend>Your rating</legend>
                    <div className="chef-rating-picker">
                      {[1, 2, 3, 4, 5].map((rating) => (
                        <button
                          aria-label={`${rating} ${rating === 1 ? 'star' : 'stars'}`}
                          aria-pressed={(reviewForms[selectedChef.id]?.rating ?? 5) === rating}
                          className={(reviewForms[selectedChef.id]?.rating ?? 5) >= rating ? 'is-active' : ''}
                          key={rating}
                          onClick={() => updateReview(selectedChef.id, 'rating', rating)}
                          type="button"
                        >★</button>
                      ))}
                    </div>
                    {reviewErrors[selectedChef.id]?.rating && <small className="chef-review-error">{reviewErrors[selectedChef.id].rating}</small>}
                  </fieldset>
                  <label>
                    Your review
                    <textarea
                      rows="3"
                      value={reviewForms[selectedChef.id]?.comment ?? ''}
                      onChange={(event) => updateReview(selectedChef.id, 'comment', event.target.value)}
                      aria-invalid={Boolean(reviewErrors[selectedChef.id]?.comment)}
                    />
                    {reviewErrors[selectedChef.id]?.comment && <small className="chef-review-error">{reviewErrors[selectedChef.id].comment}</small>}
                  </label>
                  {reviewNeedsSignIn[selectedChef.id] && <a className="text-link" href="/login">Sign in to leave a review <span>↗</span></a>}
                  <button className="button button-green" type="submit" disabled={submittingReviewId === selectedChef.id}>
                    {submittingReviewId === selectedChef.id ? 'Submitting…' : 'Submit review'}
                  </button>
                </form>
              </div>
            </section>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function HomePage() {
  const [openFaq, setOpenFaq] = useState(0)
  useScrollReveal()

  return (
    <main>
      <SiteHeader />

      <VideoBannerShowcase />

      <section className="intro-strip" aria-label="Our promise">
        <div className="strip-inner">
          <span>THE GOOD STUFF, MADE FROM SCRATCH</span>
          <i>✳</i><span>BIG FLAVORS, NO SHORTCUTS</span>
          <i>✳</i><span>ALWAYS ROOM FOR ONE MORE</span>
          <i>✳</i><span>THE GOOD STUFF, MADE FROM SCRATCH</span>
        </div>
      </section>

      <section className="why-dine-section section-pad" id="why-dine">
        <div className="why-dine-heading reveal">
          <div className="eyebrow eyebrow-light"><span /> GOOD FOOD, GOOD PEOPLE</div>
          <h2>Why Dine With Us</h2>
        </div>
        <div className="why-dine-grid">
          {diningReasons.map((reason) => (
            <article className="why-dine-card reveal" key={reason.title}>
              <img src={reason.image} alt={reason.alt} loading="lazy" />
              <div className="why-dine-card-shade" />
              <h3>{reason.title}</h3>
            </article>
          ))}
        </div>
        <div className="dining-highlights">
          {diningHighlights.map((highlight, index) => (
            <article className="dining-highlight reveal" key={highlight.title}>
              <span className="dining-highlight-number">{String(index + 1).padStart(2, '0')}</span>
              <h3>{highlight.title}</h3>
              <p>{highlight.detail}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="menu-section section-pad" id="menu">
        <div className="section-heading reveal">
          <div>
            <div className="eyebrow"><span /> SOMETHING FOR EVERY CRAVING</div>
            <h2>Meet your <em>new</em><br />favorite dish.</h2>
          </div>
          <div className="heading-side">
            <p>Browse the complete menu and choose a dish to see its ingredients and story.</p>
            <a className="text-link" href="#menu-items">Browse the menu <span>↗</span></a>
          </div>
        </div>
        <MenuExplorer />
      </section>

      <section className="chef-section section-pad" id="chefs">
        <div className="chef-section-heading">
          <div className="eyebrow"><span /> THE PEOPLE BEHIND THE PLATE</div>
          <h2>Meet our <em>chefs.</em></h2>
          <p>Discover the chefs, their restaurants, opening hours, and guest reviews.</p>
        </div>
        <ChefDirectory />
      </section>

      <section className="gather-section section-pad" id="catering">
        <div className="gather-copy reveal">
          <div className="eyebrow"><span /> YOUR PEOPLE. OUR FAVORITE FOOD.</div>
          <h2>Make room<br />for <em>one more.</em></h2>
          <p>
            Birthday dinner, big family gathering, or a Tuesday that deserves
            celebrating—we will bring the good stuff to your table.
          </p>
          <a className="button button-red" href="/catering">Let's plan a gathering <ArrowIcon /></a>
        </div>
        <div className="gather-collage reveal">
          <img
            className="gather-main"
            src="https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=1000&q=85"
            alt="A freshly prepared, colorful meal"
            loading="lazy"
          />
          <img
            className="gather-detail"
            src="https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=650&q=85"
            alt="Indian curry served family style"
            loading="lazy"
          />
          <div className="collage-note">BIG TABLE ENERGY <span>↗</span></div>
        </div>
      </section>

      <section className="faq-section section-pad">
        <div className="faq-intro reveal">
          <div className="eyebrow"><span /> THE LITTLE DETAILS</div>
          <h2>Good to <em>know.</em></h2>
          <p>A few quick answers before you come by.</p>
        </div>
        <div className="faq-list reveal">
          {faqs.map((faq, index) => (
            <article className={`faq-item${openFaq === index ? ' faq-open' : ''}`} key={faq.question}>
              <button
                type="button"
                aria-expanded={openFaq === index}
                onClick={() => setOpenFaq(openFaq === index ? -1 : index)}
              >
                {faq.question}<span>{openFaq === index ? '−' : '+'}</span>
              </button>
              {openFaq === index && <p>{faq.answer}</p>}
            </article>
          ))}
        </div>
      </section>

      <ReservationSection />

      <section className="visit-section" id="visit">
        <div className="visit-content reveal">
          <div className="eyebrow eyebrow-light"><span /> COME AS YOU ARE</div>
          <h2>There's always<br />room at <em>our table.</em></h2>
          <p>Bring your appetite. We will take care of the rest.</p>
          <a className="button button-yellow" href="/menu">Find your next favorite <ArrowIcon /></a>
        </div>
        <div className="visit-doodle doodle-one">✳</div>
        <div className="visit-doodle doodle-two">✳</div>
        <div className="visit-bottom">GOOD FOOD <span>♥</span> GOOD COMPANY <span>♥</span> COME BACK SOON</div>
      </section>

      <SiteFooter />
    </main>
  )
}

function App() {
  const [location, setLocation] = useState(() => ({
    pathname: window.location.pathname,
    hash: window.location.hash,
  }))

  useEffect(() => {
    const updateLocation = () => {
      setLocation({
        pathname: window.location.pathname,
        hash: window.location.hash,
      })
    }

    window.addEventListener('popstate', updateLocation)
    window.addEventListener('app:navigate', updateLocation)
    return () => {
      window.removeEventListener('popstate', updateLocation)
      window.removeEventListener('app:navigate', updateLocation)
    }
  }, [])

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const targetId = location.hash ? decodeURIComponent(location.hash.slice(1)) : ''
      const target = targetId ? document.getElementById(targetId) : null
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' })
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    })
    return () => window.cancelAnimationFrame(frame)
  }, [location])

  const handleInternalNavigation = (event) => {
    if (
      event.defaultPrevented
      || event.button !== 0
      || event.metaKey
      || event.ctrlKey
      || event.shiftKey
      || event.altKey
      || !(event.target instanceof Element)
    ) {
      return
    }

    const link = event.target.closest('a[href]')
    if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return

    const destination = new URL(link.href, window.location.href)
    if (destination.origin !== window.location.origin) return

    event.preventDefault()
    if (destination.href === window.location.href) return
    navigateTo(destination.href)
  }

  const pathname = location.pathname.replace(/\/+$/, '') || '/'
  let page

  if (pathname === '/login') page = <AuthPage key={pathname} initialMode="login" onNavigate={navigateTo} />
  else if (pathname === '/signup') page = <AuthPage key={pathname} initialMode="signup" onNavigate={navigateTo} />
  else if (pathname === '/admin/login') {
    page = <AuthPage key={pathname} initialMode="login" onNavigate={navigateTo} panelLogin />
  } else if ([
    '/admin',
    '/admin/banners',
    '/admin/menu-items',
    '/admin/users',
    '/admin/drivers',
    '/admin/orders',
    '/admin/bookings',
    '/admin/wallets',
    '/admin/profile',
    '/admin/restaurant',
    '/admin/menu',
    '/driver',
    '/driver/orders',
    '/driver/wallet',
    '/driver/profile',
  ].includes(pathname)) {
    page = <ManagementPanel pathname={pathname} />
  } else if (pathname === '/dashboard') page = <DashboardPage />
  else if (pathname === '/restaurants') page = <RestaurantsPage />
  else if (pathname === '/menu') page = <MenuPage />
  else if (pathname === '/order') page = <PageLayout><GuestOrderPage /></PageLayout>
  else if (pathname === '/catering') page = <CateringPage />
  else if (pathname === '/reservations') page = <ReservationPage />
  else if (pathname.startsWith('/menu/')) {
    const dishId = decodeURIComponent(pathname.slice('/menu/'.length))
    page = dishId ? <DishDetailPage key={dishId} dishId={dishId} /> : <NotFoundPage />
  } else if (pathname === '/') {
    page = <HomePage />
  } else {
    page = <NotFoundPage />
  }

  return (
    <div onClick={handleInternalNavigation}>
      {page}
      <ToastViewport />
    </div>
  )
}

function ToastViewport() {
  const [toasts, setToasts] = useState([])
  const nextId = useRef(0)
  const timers = useRef(new Map())

  useEffect(() => {
    const activeTimers = timers.current
    const removeToast = (id) => {
      setToasts((current) => current.filter((toast) => toast.id !== id))
      const timer = activeTimers.get(id)
      if (timer) window.clearTimeout(timer)
      activeTimers.delete(id)
    }
    const handleToast = (event) => {
      const id = nextId.current + 1
      nextId.current = id
      const toast = { id, ...event.detail }
      setToasts((current) => [...current, toast])
      activeTimers.set(id, window.setTimeout(() => removeToast(id), 5000))
    }
    window.addEventListener('app:toast', handleToast)
    return () => {
      window.removeEventListener('app:toast', handleToast)
      activeTimers.forEach((timer) => window.clearTimeout(timer))
      activeTimers.clear()
    }
  }, [])

  return (
    <div className="toast-viewport" aria-live="polite" aria-relevant="additions removals">
      {toasts.map((toast) => (
        <div
          className={`app-toast is-${toast.type}`}
          key={toast.id}
          role={toast.type === 'error' ? 'alert' : 'status'}
        >
          <span>{toast.message}</span>
          <button type="button" aria-label="Dismiss notification" onClick={() => {
            setToasts((current) => current.filter((item) => item.id !== toast.id))
            const timer = timers.current.get(toast.id)
            if (timer) window.clearTimeout(timer)
            timers.current.delete(toast.id)
          }}>×</button>
        </div>
      ))}
    </div>
  )
}

export default App
