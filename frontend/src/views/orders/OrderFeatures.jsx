import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FileImagePreview } from '../../FileImagePreview.jsx'
import { apiFetch, apiUrl } from '../../controllers/apiController.js'
import { deleteImage, uploadImage, validateImageFile, maximumImagesPerProfile } from '../../imageUploads.js'
import { showToast } from '../../toast.js'
import './OrderFeatures.css'

const cuisineDefaults = ['Chinese', 'Italian', 'Punjabi', 'Gujarati', 'Indian', 'Other']
const emptyList = []
const currencies = [
  ['USD', 'US Dollar ($)', '$'],
  ['INR', 'Indian Rupee (₹)', '₹'],
  ['CAD', 'Canadian Dollar (CA$)', 'CA$'],
  ['GBP', 'British Pound (£)', '£'],
  ['EUR', 'Euro (€)', '€'],
  ['AUD', 'Australian Dollar (A$)', 'A$'],
]

async function apiRequest(path, options = {}) {
  const response = await apiFetch(path, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  })
  const data = await response.json()
  if (!response.ok) {
    const error = new Error(data.error ?? 'The request could not be completed.')
    error.fieldErrors = data.errors ?? {}
    throw error
  }
  return data
}

function formatMoney(value, currency = 'INR') {
  return new Intl.NumberFormat(currency === 'USD' ? 'en-US' : 'en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(value)
}

function readableStatus(status) {
  return String(status ?? '').replaceAll('_', ' ')
}

function ApiMessage({ error, message }) {
  if (error) return <p className="commerce-message is-error" role="alert">{error}</p>
  if (message) return <p className="commerce-message" role="status">{message}</p>
  return null
}

function useResource(path, enabled = true, refreshMs = 0) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(enabled)

  const reload = useCallback(async () => {
    if (!enabled) return null
    try {
      const nextData = await apiRequest(path)
      setData(nextData)
      setError('')
      setLoading(false)
      return nextData
    } catch (requestError) {
      setError(requestError.message)
      setLoading(false)
      return null
    }
  }, [enabled, path])

  useEffect(() => {
    if (!enabled) return undefined
    let active = true
    const load = async () => {
      try {
        const nextData = await apiRequest(path)
        if (active) {
          setData(nextData)
          setError('')
          setLoading(false)
        }
      } catch (requestError) {
        if (active) {
          setError(requestError.message)
          setLoading(false)
        }
      }
    }
    load()
    if (!refreshMs) return () => { active = false }
    const interval = window.setInterval(load, refreshMs)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [enabled, path, refreshMs])

  return { data, error, loading, reload }
}

export function GuestOrderPage() {
  const { data, error: loadError, loading } = useResource('/api/menu')
  const [restaurantId, setRestaurantId] = useState('')
  const [categoryId, setCategoryId] = useState('all')
  const [cart, setCart] = useState({})
  const [fieldErrors, setFieldErrors] = useState({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const restaurants = data?.restaurants ?? emptyList
  const selectedRestaurant = restaurants.find((restaurant) => restaurant.id === restaurantId)
    ?? restaurants[0]

  const items = (selectedRestaurant?.items ?? []).filter((item) => (
    categoryId === 'all' || item.categoryId === categoryId
  ))
  const cartItems = useMemo(() => (
    Object.entries(cart).map(([id, quantity]) => {
      const item = selectedRestaurant?.items.find((candidate) => candidate.id === id)
      return item ? { ...item, quantity } : null
    }).filter(Boolean)
  ), [cart, selectedRestaurant])
  const total = cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0)

  const changeRestaurant = (id) => {
    setRestaurantId(id)
    setCategoryId('all')
    setCart({})
  }

  const adjustItem = (id, delta) => {
    setCart((current) => {
      const quantity = (current[id] ?? 0) + delta
      if (quantity <= 0) {
        const next = { ...current }
        delete next[id]
        return next
      }
      return { ...current, [id]: Math.min(quantity, 20) }
    })
  }

  const submitOrder = async (event) => {
    event.preventDefault()
    setFieldErrors({})
    if (!selectedRestaurant?.isOpen) {
      showToast('This restaurant is closed and cannot accept orders right now.', 'error')
      return
    }
    if (!cartItems.length) {
      showToast('Add at least one item to your order.', 'error')
      return
    }
    const formData = new FormData(event.currentTarget)
    const name = String(formData.get('name') ?? '').trim()
    const phone = String(formData.get('phone') ?? '').trim()
    const address = String(formData.get('address') ?? '').trim()
    const nextErrors = {}
    if (!name || name.length > 50) nextErrors.name = 'Enter your name (50 characters or fewer).'
    const phoneDigits = phone.replace(/\D/g, '').length
    if (!/^[+()\d\s-]+$/.test(phone) || phoneDigits < 10 || phoneDigits > 15) {
      nextErrors.phone = 'Enter a phone number with 10 to 15 digits.'
    }
    if (!address || address.length > 300) nextErrors.address = 'Enter a delivery address (300 characters or fewer).'
    const instructions = String(formData.get('instructions') ?? '').trim()
    if (instructions.length > 300) nextErrors.instructions = 'Use 300 characters or fewer.'
    if (Object.keys(nextErrors).length) {
      setFieldErrors(nextErrors)
      showToast('Please correct the highlighted checkout fields.', 'error')
      return
    }
    setIsSubmitting(true)
    try {
      const result = await apiRequest('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          restaurantId: selectedRestaurant.id,
          name,
          phone,
          address,
          instructions,
          items: cartItems.map(({ id, quantity }) => ({ id, quantity })),
        }),
      })
      setCart({})
      event.currentTarget.reset()
      showToast(`Order ${result.order.id.slice(0, 8)} is with ${result.order.restaurant}. The restaurant will confirm it shortly.`, 'success')
    } catch (requestError) {
      setFieldErrors(requestError.fieldErrors ?? {})
      showToast(requestError.message, 'error')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <section className="guest-order-page section-pad">
      <header className="page-intro">
        <div className="eyebrow"><span /> FRESH FROM LOCAL RESTAURANTS</div>
        <h1>Order for delivery</h1>
        <p>Choose a restaurant, build your order, and pay cash when it arrives.</p>
      </header>
      {loading ? <p role="status">Loading restaurant menus…</p> : loadError ? (
        <ApiMessage error={loadError} />
      ) : !restaurants.length ? (
        <div className="commerce-empty">
          <h2>No online menus yet</h2>
          <p>Restaurant owners will appear here after publishing available menu items.</p>
          <a href="/restaurants">Explore restaurants</a>
        </div>
      ) : (
        <>
          <label className="order-restaurant-select">
            Restaurant
            <select value={selectedRestaurant?.id ?? ''} onChange={(event) => changeRestaurant(event.target.value)}>
              {restaurants.map((restaurant) => (
                <option key={restaurant.id} value={restaurant.id}>
                  {restaurant.name}{restaurant.isOpen ? '' : ' — Closed'}
                </option>
              ))}
            </select>
          </label>
          <div className="guest-order-layout">
            <div className="guest-menu">
              <div className="guest-menu-heading">
                <div>
                  <h2>{selectedRestaurant?.name}</h2>
                  <p>{selectedRestaurant?.address}</p>
                </div>
                <span className={selectedRestaurant?.isOpen ? 'order-open-badge' : 'order-closed-badge'}>
                  {selectedRestaurant?.isOpen ? 'Accepting orders' : 'Currently closed'}
                </span>
              </div>
              <div className="order-category-list" aria-label="Filter menu by cuisine">
                <button type="button" className={categoryId === 'all' ? 'is-active' : ''} onClick={() => setCategoryId('all')}>All</button>
                {selectedRestaurant?.categories.map((category) => (
                  <button
                    type="button"
                    className={categoryId === category.id ? 'is-active' : ''}
                    key={category.id}
                    onClick={() => setCategoryId(category.id)}
                  >
                    {category.name}
                  </button>
                ))}
              </div>
              {items.length ? (
                <div className="guest-menu-grid">
                  {items.map((item) => (
                    <article className="guest-menu-item" key={item.id}>
                      {(item.imageUrls?.length || item.imageUrl) > 0 && (
                        <div className={`guest-menu-item-gallery${item.imageUrls?.length > 1 ? ' has-multiple' : ''}`}>
                          {(item.imageUrls?.length ? item.imageUrls : [item.imageUrl]).map((imageUrl, index) => (
                            <img src={apiUrl(imageUrl)} alt={`${item.name}${index ? ` photo ${index + 1}` : ''}`} key={imageUrl} loading="lazy" />
                          ))}
                        </div>
                      )}
                      <div className="guest-menu-item-copy">
                        <span className="guest-menu-cuisine">{item.category}</span>
                        <h3>{item.name}</h3>
                        {item.description && <p>{item.description}</p>}
                        <div className="guest-menu-item-action">
                          <strong>{formatMoney(item.price, selectedRestaurant.currency)}</strong>
                          <button type="button" disabled={!selectedRestaurant.isOpen} onClick={() => adjustItem(item.id, 1)}>
                            Add{cart[item.id] ? ` (${cart[item.id]})` : ''}
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              ) : <p className="commerce-empty">No items in this cuisine category yet.</p>}
            </div>
            <aside className="guest-order-checkout">
              <h2>Your order</h2>
              {!cartItems.length ? <p className="order-cart-empty">Your cart is empty. Add a dish to get started.</p> : (
                <ul className="order-cart-list">
                  {cartItems.map((item) => (
                    <li key={item.id}>
                      <span>{item.name}<small>{formatMoney(item.price, selectedRestaurant.currency)} each</small></span>
                      <div className="order-quantity-control">
                        <button type="button" aria-label={`Remove one ${item.name}`} onClick={() => adjustItem(item.id, -1)}>−</button>
                        <b>{item.quantity}</b>
                        <button type="button" aria-label={`Add one ${item.name}`} onClick={() => adjustItem(item.id, 1)}>+</button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <div className="order-total"><span>Food total</span><strong>{formatMoney(total, selectedRestaurant.currency)}</strong></div>
              <p className="order-payment-note">Cash on delivery. No online payment is collected by this app.</p>
              <form className="order-checkout-form" noValidate onSubmit={submitOrder}>
                <label>Name<input name="name" autoComplete="name" aria-invalid={Boolean(fieldErrors.name)} />{fieldErrors.name && <small role="alert">{fieldErrors.name}</small>}</label>
                <label>Phone<input name="phone" type="tel" autoComplete="tel" aria-invalid={Boolean(fieldErrors.phone)} />{fieldErrors.phone && <small role="alert">{fieldErrors.phone}</small>}</label>
                <label>Delivery address<textarea name="address" autoComplete="street-address" rows="2" aria-invalid={Boolean(fieldErrors.address)} />{fieldErrors.address && <small role="alert">{fieldErrors.address}</small>}</label>
                <label>Instructions (optional)<textarea name="instructions" rows="2" aria-invalid={Boolean(fieldErrors.instructions)} />{fieldErrors.instructions && <small role="alert">{fieldErrors.instructions}</small>}</label>
                <button className="button button-green" type="submit" disabled={isSubmitting || !cartItems.length || !selectedRestaurant?.isOpen}>
                  {isSubmitting ? 'Placing order…' : 'Place cash-on-delivery order'}
                </button>
              </form>
            </aside>
          </div>
        </>
      )}
    </section>
  )
}

function RestaurantProfileRequired({ feature }) {
  return (
    <div className="restaurant-profile-required" role="alert">
      <div>
        <h2>Set up your restaurant first</h2>
        <p>Save your restaurant name, address, location, and hours before managing {feature}.</p>
      </div>
      <a className="button button-green" href="/admin/restaurant">Set up restaurant</a>
    </div>
  )
}

function ConfirmDeleteMenuItem({ item, isDeleting, onCancel, onConfirm }) {
  return (
    <div className="commerce-dialog-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !isDeleting) onCancel()
    }}>
      <section className="commerce-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-menu-item-title">
        <h2 id="delete-menu-item-title">Delete menu item?</h2>
        <p><strong>{item.name}</strong> will be removed from your menu. Existing orders will keep their saved item details.</p>
        <div className="commerce-dialog-actions">
          <button className="commerce-small-button" type="button" disabled={isDeleting} onClick={onCancel}>Cancel</button>
          <button className="button button-red" type="button" disabled={isDeleting} onClick={onConfirm}>
            {isDeleting ? 'Deleting…' : 'Delete item'}
          </button>
        </div>
      </section>
    </div>
  )
}

function MenuItemDetailsDialog({ item, currency, onClose }) {
  const imageUrls = item.imageUrls?.length ? item.imageUrls : item.imageUrl ? [item.imageUrl] : []

  return (
    <div className="commerce-dialog-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section className="commerce-item-details-dialog" role="dialog" aria-modal="true" aria-labelledby="menu-item-details-title">
        <button className="commerce-menu-modal-close" type="button" aria-label="Close menu item details" autoFocus onClick={onClose}>×</button>
        <div className="commerce-item-details-main">
          {imageUrls[0]
            ? <img className="commerce-item-details-image" src={apiUrl(imageUrls[0])} alt={item.name} />
            : <div className="commerce-item-details-placeholder" aria-hidden="true">{item.name.trim().charAt(0).toLocaleUpperCase()}</div>}
          <div className="commerce-item-details-copy">
            <div className="eyebrow"><span /> MENU ITEM DETAILS</div>
            <h2 id="menu-item-details-title">{item.name}</h2>
            <p className="commerce-item-details-category">{item.category}</p>
            <strong className="commerce-item-details-price">{formatMoney(item.price, currency)}</strong>
            <span className={`commerce-item-status-pill${item.available ? ' is-active' : ' is-inactive'}`}>
              {item.available ? 'Active' : 'Inactive'}
            </span>
            <p className="commerce-item-details-description">{item.description || 'No description has been added.'}</p>
          </div>
        </div>
        {imageUrls.length > 1 && (
          <div className="commerce-item-details-gallery" aria-label={`${item.name} photos`}>
            {imageUrls.slice(1).map((imageUrl, index) => (
              <img src={apiUrl(imageUrl)} alt={`${item.name}, photo ${index + 2}`} key={imageUrl} />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function MenuActionIcon({ action }) {
  if (action === 'edit') {
    return <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m4 16.5-.8 4.3 4.3-.8L20 7.5 16.5 4 4 16.5Z" /><path d="m14.8 5.7 3.5 3.5" /></svg>
  }
  if (action === 'delete') {
    return <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" /></svg>
  }
  return <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M2.5 12s3.2-6 9.5-6 9.5 6 9.5 6-3.2 6-9.5 6-9.5-6-9.5-6Z" /><circle cx="12" cy="12" r="2.7" /></svg>
}

const emptyMenuItem = {
  name: '',
  categoryId: '',
  description: '',
  price: '',
  currency: 'USD',
  imageUrl: '',
  imageUrls: [],
  newImages: [],
  available: true,
}

export function OwnerMenuManager() {
  const { data, error, loading, reload } = useResource('/api/restaurants/mine/menu')
  const [activeTab, setActiveTab] = useState('items')
  const [categoryName, setCategoryName] = useState('')
  const [item, setItem] = useState(emptyMenuItem)
  const [editingItemId, setEditingItemId] = useState('')
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [detailsTarget, setDetailsTarget] = useState(null)
  const [fieldErrors, setFieldErrors] = useState({})
  const [categoryError, setCategoryError] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [togglingItemId, setTogglingItemId] = useState('')
  const categories = data?.categories ?? emptyList
  const items = data?.items ?? emptyList
  const menuCurrency = data?.currency ?? 'USD'
  const selectedCategoryId = item.categoryId || categories[0]?.id || ''

  useEffect(() => {
    if (!isFormOpen && !detailsTarget) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isSaving) setIsFormOpen(false)
      if (event.key === 'Escape') setDetailsTarget(null)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [detailsTarget, isFormOpen, isSaving])

  const beginNewItem = () => {
    setItem({ ...emptyMenuItem, currency: menuCurrency })
    setEditingItemId('')
    setFieldErrors({})
    setIsFormOpen(true)
  }

  const beginEditingItem = (menuItem) => {
    setItem({
      name: menuItem.name,
      categoryId: menuItem.categoryId,
      description: menuItem.description ?? '',
      price: String(menuItem.price),
      currency: menuCurrency,
      imageUrl: menuItem.imageUrl ?? '',
      imageUrls: menuItem.imageUrls?.length ? menuItem.imageUrls : menuItem.imageUrl ? [menuItem.imageUrl] : [],
      newImages: [],
      available: menuItem.available,
    })
    setEditingItemId(menuItem.id)
    setFieldErrors({})
    setIsFormOpen(true)
  }

  const addMenuImages = (files) => {
    const selected = Array.from(files)
    const validationError = selected.map(validateImageFile).find(Boolean)
    if (validationError) {
      showToast(validationError, 'error')
      return
    }
    if (item.imageUrls.length + item.newImages.length + selected.length > maximumImagesPerProfile) {
      showToast(`Upload up to ${maximumImagesPerProfile} photos for each dish.`, 'error')
      return
    }
    setItem((current) => ({ ...current, newImages: [...current.newImages, ...selected] }))
    setFieldErrors((current) => ({ ...current, imageUrls: undefined }))
  }

  const removeMenuImage = (index, isNewImage) => {
    setItem((current) => isNewImage
      ? { ...current, newImages: current.newImages.filter((_, imageIndex) => imageIndex !== index) }
      : { ...current, imageUrls: current.imageUrls.filter((_, imageIndex) => imageIndex !== index) })
    setFieldErrors((current) => ({ ...current, imageUrls: undefined }))
  }

  const addCategory = async (event) => {
    event.preventDefault()
    setCategoryError('')
    const trimmedName = categoryName.trim()
    if (!trimmedName) {
      setCategoryError('Enter a cuisine category name.')
      return
    }
    if (trimmedName.length > 40) {
      setCategoryError('Use 40 characters or fewer.')
      return
    }
    try {
      await apiRequest('/api/restaurants/mine/menu/categories', {
        method: 'POST',
        body: JSON.stringify({ name: trimmedName }),
      })
      setCategoryName('')
      showToast('Cuisine category added.', 'success')
      await reload()
    } catch (requestError) {
      setCategoryError(requestError.fieldErrors.name ?? '')
      showToast(requestError.message, 'error')
    }
  }

  const saveItem = async (event) => {
    event.preventDefault()
    const nextErrors = {}
    const name = item.name.trim()
    const description = item.description.trim()
    const price = Number(item.price)
    if (!name) nextErrors.name = 'Enter a dish name.'
    else if (name.length > 50) nextErrors.name = 'Use 50 characters or fewer.'
    if (description.length > 300) nextErrors.description = 'Use 300 characters or fewer.'
    if (!selectedCategoryId || !categories.some((category) => category.id === selectedCategoryId)) {
      nextErrors.categoryId = 'Choose a cuisine category.'
    }
    if (!Number.isFinite(price) || price < 0.01 || price > 9999999.99
      || !/^\d{1,7}(?:\.\d{1,2})?$/.test(item.price)) {
      nextErrors.price = 'Enter a price with up to 7 digits and 2 decimal places.'
    }
    if (item.imageUrls.length + item.newImages.length > maximumImagesPerProfile) {
      nextErrors.imageUrls = `Upload up to ${maximumImagesPerProfile} photos for each dish.`
    }
    setFieldErrors(nextErrors)
    if (Object.keys(nextErrors).length) {
      showToast('Please correct the highlighted menu item fields.', 'error')
      return
    }

    setIsSaving(true)
    const uploadedImages = []
    try {
      const newImageUrls = []
      for (const image of item.newImages) {
        const imageUrl = await uploadImage(image)
        uploadedImages.push(imageUrl)
        newImageUrls.push(imageUrl)
      }
      const imageUrls = [...item.imageUrls, ...newImageUrls]
      await apiRequest(editingItemId
        ? `/api/restaurants/mine/menu/items/${editingItemId}`
        : '/api/restaurants/mine/menu/items', {
        method: editingItemId ? 'PUT' : 'POST',
        body: JSON.stringify({
          ...item,
          name,
          categoryId: selectedCategoryId,
          description,
          price,
          currency: item.currency,
          imageUrl: imageUrls[0] ?? '',
          imageUrls,
        }),
      })
      const removedImages = item.imageUrls.filter((imageUrl) => !imageUrls.includes(imageUrl))
      setIsFormOpen(false)
      setItem({ ...emptyMenuItem, currency: item.currency })
      setEditingItemId('')
      setFieldErrors({})
      showToast(editingItemId ? 'Menu item updated.' : 'Menu item added to your menu.', 'success')
      await reload()
      const cleanupResults = await Promise.allSettled(removedImages.map(deleteImage))
      if (cleanupResults.some((result) => result.status === 'rejected')) {
        showToast('Some removed dish photos could not be deleted. Try again later.', 'error')
      }
    } catch (requestError) {
      await Promise.allSettled(uploadedImages.map(deleteImage))
      setFieldErrors(requestError.fieldErrors ?? {})
      showToast(requestError.message || 'Could not save this menu item.', 'error')
    } finally {
      setIsSaving(false)
    }
  }

  const toggleItem = async (menuItem) => {
    if (togglingItemId) return
    setTogglingItemId(menuItem.id)
    try {
      await apiRequest(`/api/restaurants/mine/menu/items/${menuItem.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: menuItem.name,
          categoryId: menuItem.categoryId,
          description: menuItem.description ?? '',
          price: menuItem.price,
          currency: menuCurrency,
          imageUrl: menuItem.imageUrl ?? '',
          imageUrls: menuItem.imageUrls ?? (menuItem.imageUrl ? [menuItem.imageUrl] : []),
          available: !menuItem.available,
        }),
      })
      showToast(`Menu item ${menuItem.available ? 'deactivated' : 'activated'}.`, 'success')
      await reload()
    } catch (requestError) {
      showToast(requestError.message, 'error')
    } finally {
      setTogglingItemId('')
    }
  }

  const deleteItem = async () => {
    if (!deleteTarget) return
    setIsDeleting(true)
    try {
      await apiRequest(`/api/restaurants/mine/menu/items/${deleteTarget.id}`, { method: 'DELETE' })
      const imageUrls = deleteTarget.imageUrls ?? (deleteTarget.imageUrl ? [deleteTarget.imageUrl] : [])
      setDeleteTarget(null)
      showToast('Menu item deleted.', 'success')
      await reload()
      const cleanupResults = await Promise.allSettled(imageUrls.map(deleteImage))
      if (cleanupResults.some((result) => result.status === 'rejected')) {
        showToast('Some deleted dish photos could not be removed. Try again later.', 'error')
      }
    } catch (requestError) {
      showToast(requestError.message, 'error')
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <section className="panel-page commerce-panel-page">
      <div className="panel-page-heading">
        <div className="eyebrow"><span /> YOUR RESTAURANT MENU</div>
        <h1>Menu</h1>
        <p>Create cuisine categories and manage dishes shown to guests.</p>
      </div>
      {loading ? <p role="status">Loading your menu…</p> : error ? (
        error.includes('Create your restaurant profile')
          ? <RestaurantProfileRequired feature="your menu" />
          : <ApiMessage error={error} />
      ) : (
        <>
          <div className="panel-tabs commerce-tabs" role="tablist" aria-label="Menu management">
            <button type="button" role="tab" aria-selected={activeTab === 'items'} className={activeTab === 'items' ? 'is-active' : ''} onClick={() => setActiveTab('items')}>Menu items ({items.length})</button>
            <button type="button" role="tab" aria-selected={activeTab === 'categories'} className={activeTab === 'categories' ? 'is-active' : ''} onClick={() => setActiveTab('categories')}>Cuisine categories ({categories.length})</button>
          </div>
          {activeTab === 'items' ? (
            <section className="commerce-card commerce-item-manager">
              <div className="commerce-section-toolbar">
                <div>
                  <h2>Your dishes</h2>
                  <p>Add items to a cuisine category and control guest visibility.</p>
                </div>
                <div className="commerce-menu-toolbar-actions">
                  <span className="commerce-menu-currency">Prices in <strong>{menuCurrency}</strong></span>
                  <button className="button button-green" type="button" onClick={beginNewItem}>Add menu item</button>
                </div>
              </div>
              {isFormOpen && (
                <div className="commerce-dialog-backdrop commerce-menu-dialog-backdrop" onMouseDown={(event) => {
                  if (event.target === event.currentTarget && !isSaving) setIsFormOpen(false)
                }}>
                <form className="commerce-form commerce-menu-item-form commerce-menu-modal" role="dialog" aria-modal="true" aria-labelledby="menu-item-form-title" noValidate onSubmit={saveItem}>
                  <button className="commerce-menu-modal-close" type="button" aria-label="Close menu item form" disabled={isSaving} onClick={() => setIsFormOpen(false)}>×</button>
                  <h3 id="menu-item-form-title">{editingItemId ? 'Edit menu item' : 'Add menu item'}</h3>
                  <div className="commerce-menu-form-grid">
                    <label>Dish name
                      <input value={item.name} onChange={(event) => setItem((current) => ({ ...current, name: event.target.value }))} aria-invalid={Boolean(fieldErrors.name)} />
                      {fieldErrors.name && <small role="alert">{fieldErrors.name}</small>}
                    </label>
                    <label>Cuisine category
                      <select value={selectedCategoryId} onChange={(event) => setItem((current) => ({ ...current, categoryId: event.target.value }))}>
                        <option value="">Choose category</option>
                        {categories.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}
                      </select>
                      {fieldErrors.categoryId && <small role="alert">{fieldErrors.categoryId}</small>}
                    </label>
                    <label>Price and currency
                      <span className={`commerce-price-fields${fieldErrors.price ? ' is-invalid' : ''}`}>
                        <select aria-label="Menu currency" value={item.currency} onChange={(event) => setItem((current) => ({ ...current, currency: event.target.value }))}>
                          {currencies.map(([code, label, symbol]) => <option value={code} title={label} key={code}>{code} ({symbol})</option>)}
                        </select>
                        <input className="commerce-price-input" type="text" inputMode="decimal" placeholder="0.00" value={item.price} onChange={(event) => setItem((current) => ({ ...current, price: event.target.value }))} aria-invalid={Boolean(fieldErrors.price)} />
                      </span>
                      {fieldErrors.price && <small role="alert">{fieldErrors.price}</small>}
                      <small className="commerce-price-hint">Currency applies to every dish and new order.</small>
                    </label>
                    <div className="commerce-upload-field">
                      <span className="commerce-upload-label">Dish photos (up to 5)</span>
                      <div className="commerce-upload-control">
                        <label className="commerce-upload-button" htmlFor="menu-item-photos">
                          <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 14v5h14v-5" /></svg>
                          Choose photos
                        </label>
                        <span className="commerce-upload-selection">{item.newImages.length ? `${item.newImages.length} selected` : 'No new photos selected'}</span>
                        <input id="menu-item-photos" className="commerce-file-input" type="file" accept="image/jpeg,.jpg,.jpeg,image/png,image/svg+xml,image/webp" multiple onChange={(event) => {
                          addMenuImages(event.target.files)
                          event.target.value = ''
                        }} aria-invalid={Boolean(fieldErrors.imageUrls)} />
                      </div>
                      <small className="commerce-upload-hint">JPEG/JPG, PNG, SVG, or WebP; up to 2 MB per photo.</small>
                      {fieldErrors.imageUrls && <small role="alert">{fieldErrors.imageUrls}</small>}
                    </div>
                    <label className="commerce-menu-form-wide">Description
                      <textarea value={item.description} onChange={(event) => setItem((current) => ({ ...current, description: event.target.value }))} rows="3" aria-invalid={Boolean(fieldErrors.description)} />
                      {fieldErrors.description && <small role="alert">{fieldErrors.description}</small>}
                    </label>
                  </div>
                  {(item.imageUrls.length > 0 || item.newImages.length > 0) && (
                    <div className="commerce-menu-photo-previews commerce-menu-form-wide">
                      <strong>{item.imageUrls.length ? 'Already uploaded photos' : 'New photo previews'}</strong>
                      <div className="commerce-image-list">
                      {item.imageUrls.map((imageUrl, imageIndex) => (
                        <div className="commerce-image-item" key={imageUrl}>
                          <img src={apiUrl(imageUrl)} alt={`Dish photo ${imageIndex + 1}`} />
                          <span className="commerce-image-status">Uploaded</span>
                          <button type="button" aria-label={`Remove dish photo ${imageIndex + 1}`} onClick={() => removeMenuImage(imageIndex, false)}>×</button>
                        </div>
                      ))}
                      {item.newImages.map((image, imageIndex) => (
                        <div className="commerce-image-item commerce-image-pending" key={`${image.name}-${image.lastModified}-${imageIndex}`}>
                          <FileImagePreview file={image} alt={`Selected dish photo ${imageIndex + 1}`} />
                          <span className="commerce-image-status">New</span>
                          <button type="button" aria-label={`Remove selected dish photo ${imageIndex + 1}`} onClick={() => removeMenuImage(imageIndex, true)}>×</button>
                        </div>
                      ))}
                      </div>
                    </div>
                  )}
                  <div className="commerce-dialog-actions">
                    <button className="commerce-small-button" type="button" disabled={isSaving} onClick={() => setIsFormOpen(false)}>Cancel</button>
                    <button className="button button-green" type="submit" disabled={isSaving || !categories.length}>
                      {isSaving ? 'Saving…' : editingItemId ? 'Save changes' : 'Add item'}
                    </button>
                  </div>
                </form>
                </div>
              )}
              {!items.length ? <p className="commerce-empty">No menu items yet. Add a dish to get started.</p> : (
                <div className="commerce-table-wrap">
                  <table>
                    <thead><tr><th>Dish</th><th>Photos</th><th>Cuisine</th><th>Price</th><th>Status</th><th>Actions</th></tr></thead>
                    <tbody>{items.map((menuItem) => {
                      const menuItemImages = menuItem.imageUrls?.length
                        ? menuItem.imageUrls
                        : menuItem.imageUrl ? [menuItem.imageUrl] : []
                      return (
                      <tr key={menuItem.id}>
                        <td>
                          <strong>{menuItem.name}</strong>{menuItem.description && <small>{menuItem.description}</small>}
                        </td>
                        <td>
                          <div className="commerce-menu-thumbnails">
                            {menuItemImages.length ? menuItemImages.slice(0, 3).map((imageUrl, imageIndex) => (
                              <button
                                type="button"
                                className="commerce-menu-thumbnail"
                                key={imageUrl}
                                aria-label={`View ${menuItem.name} photo ${imageIndex + 1}`}
                                onClick={() => setDetailsTarget(menuItem)}
                              >
                                <img src={apiUrl(imageUrl)} alt="" loading="lazy" />
                              </button>
                            )) : <span className="commerce-menu-no-photos">No photos</span>}
                            {menuItemImages.length > 3 && <span className="commerce-menu-photo-count">+{menuItemImages.length - 3}</span>}
                          </div>
                        </td>
                        <td>{menuItem.category}</td>
                        <td>{formatMoney(menuItem.price, menuCurrency)}</td>
                        <td>
                          <div className="commerce-menu-status">
                            <span className={`commerce-item-status-pill${menuItem.available ? ' is-active' : ' is-inactive'}`}>
                              {menuItem.available ? 'Active' : 'Inactive'}
                            </span>
                            <button
                              className={`commerce-status-toggle${menuItem.available ? ' is-active' : ''}`}
                              type="button"
                              role="switch"
                              aria-checked={menuItem.available}
                              aria-label={`${menuItem.available ? 'Deactivate' : 'Activate'} ${menuItem.name}`}
                              title={menuItem.available ? 'Deactivate item' : 'Activate item'}
                              disabled={Boolean(togglingItemId)}
                              onClick={() => toggleItem(menuItem)}
                            ><span /></button>
                          </div>
                        </td>
                        <td>
                          <div className="commerce-row-actions">
                            <button className="commerce-icon-button" type="button" aria-label={`Edit ${menuItem.name}`} title="Edit" onClick={() => beginEditingItem(menuItem)}>
                              <MenuActionIcon action="edit" />
                            </button>
                            <button className="commerce-icon-button" type="button" aria-label={`View details for ${menuItem.name}`} title="View details" onClick={() => setDetailsTarget(menuItem)}>
                              <MenuActionIcon action="details" />
                            </button>
                            <button className="commerce-icon-button is-danger" type="button" aria-label={`Delete ${menuItem.name}`} title="Delete" onClick={() => setDeleteTarget(menuItem)}>
                              <MenuActionIcon action="delete" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )})}</tbody>
                  </table>
                </div>
              )}
            </section>
          ) : (
            <section className="commerce-card commerce-category-manager">
              <div className="commerce-section-toolbar">
                <div>
                  <h2>Cuisine categories</h2>
                  <p>Organize your dishes by cuisine. Starter categories: {cuisineDefaults.join(', ')}.</p>
                </div>
              </div>
              <form className="commerce-category-form" noValidate onSubmit={addCategory}>
                <label htmlFor="menu-category-name">New category</label>
                <input id="menu-category-name" value={categoryName} onChange={(event) => {
                  setCategoryName(event.target.value)
                  setCategoryError('')
                }} aria-invalid={Boolean(categoryError)} />
                {categoryError && <small role="alert">{categoryError}</small>}
                <button className="button button-green" type="submit">Add category</button>
              </form>
              {!categories.length ? <p className="commerce-empty">No cuisine categories yet.</p> : (
                <div className="commerce-table-wrap">
                  <table>
                    <thead><tr><th>Category</th><th>Menu items</th></tr></thead>
                    <tbody>{categories.map((category) => (
                      <tr key={category.id}>
                        <td>{category.name}</td>
                        <td>{items.filter((menuItem) => menuItem.categoryId === category.id).length}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </>
      )}
      {deleteTarget && <ConfirmDeleteMenuItem item={deleteTarget} isDeleting={isDeleting} onCancel={() => setDeleteTarget(null)} onConfirm={deleteItem} />}
      {detailsTarget && <MenuItemDetailsDialog item={detailsTarget} currency={menuCurrency} onClose={() => setDetailsTarget(null)} />}
    </section>
  )
}

export function RestaurantWalletPanel() {
  const { data, error, loading } = useResource('/api/restaurants/mine/wallet')
  return (
    <section className="commerce-card restaurant-wallet-card">
      <div>
        <div className="eyebrow"><span /> RESTAURANT WALLET</div>
        {loading ? <h2>Loading balance…</h2> : <WalletBalanceSummary balances={data?.balances} fallbackCurrency={data?.currency ?? 'USD'} />}
        <p>Admin-managed internal balance. Credits and debits are recorded in the ledger.</p>
      </div>
      {error && <ApiMessage error={error} />}
      {data?.entries?.length > 0 && (
        <ul className="wallet-entry-list">
          {data.entries.slice(0, 5).map((entry) => (
            <li key={entry.id}>
              <span>{entry.note || entry.reference || readableStatus(entry.entry_type)}</span>
              <strong className={entry.entry_type === 'credit' ? 'is-credit' : 'is-debit'}>
                {entry.entry_type === 'credit' ? '+' : '−'}{formatMoney(entry.amount, entry.currency)}
              </strong>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function OrderSummary({ order, children }) {
  return (
    <article className="operations-order-card">
      <div className="operations-order-heading">
        <div><strong>Order {order.id.slice(0, 8)}</strong><small>{new Date(order.created_at).toLocaleString()}</small></div>
        <span className={`order-status-badge status-${order.status}`}>{readableStatus(order.status)}</span>
      </div>
      <p className="operations-order-restaurant">{order.restaurant_name}</p>
      <ul>{order.items.map((item) => <li key={item.id}>{item.quantity} × {item.name} <span>{formatMoney(item.price_minor * item.quantity / 100, order.currency)}</span></li>)}</ul>
      <div className="operations-order-total"><span>{order.payment_status === 'cash_collected' ? 'COD collected' : 'Cash due on delivery'}</span><strong>{formatMoney(order.subtotal_minor / 100, order.currency)}</strong></div>
      {order.customer_name && <p className="operations-order-customer">{order.customer_name} · <a href={`tel:${order.phone}`}>{order.phone}</a><br />{order.delivery_address}</p>}
      {order.driver_name && <p className="operations-order-customer">Driver: {order.driver_name}</p>}
      {order.delivery_instructions && <p className="operations-order-instructions">Instructions: {order.delivery_instructions}</p>}
      {children}
    </article>
  )
}

export function DriverWorkspace({ user, page = 'dashboard' }) {
  const approved = user.driverStatus === 'approved'
  const [orders, setOrders] = useState([])
  const [available, setAvailable] = useState([])
  const [wallet, setWallet] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(approved)
  const [newOffers, setNewOffers] = useState(0)
  const availableIds = useRef(new Set())

  const refreshOrders = useCallback(async (trackNew = false) => {
    if (!approved) return
    try {
      const [availableData, assignedData] = await Promise.all([
        apiRequest('/api/driver/orders/available'),
        apiRequest('/api/driver/orders'),
      ])
      if (trackNew) {
        const count = availableData.orders.filter((order) => !availableIds.current.has(order.id)).length
        if (count) setNewOffers((current) => current + count)
      }
      availableIds.current = new Set(availableData.orders.map((order) => order.id))
      setAvailable(availableData.orders)
      setOrders(assignedData.orders)
      setError('')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [approved])

  useEffect(() => {
    if (!approved || page === 'wallet') return undefined
    refreshOrders(false)
    const interval = window.setInterval(() => refreshOrders(true), 12000)
    return () => window.clearInterval(interval)
  }, [approved, page, refreshOrders])

  useEffect(() => {
    if (!approved || page !== 'wallet') return undefined
    let active = true
    apiRequest('/api/driver/wallet')
      .then((data) => { if (active) setWallet(data) })
      .catch((requestError) => { if (active) setError(requestError.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [approved, page])

  const performAction = async (orderId, action) => {
    setError('')
    try {
      const result = await apiRequest(`/api/driver/orders/${orderId}/${action}`, { method: 'POST' })
      showToast(result.message, 'success')
      await refreshOrders(false)
    } catch (requestError) {
      showToast(requestError.message, 'error')
    }
  }

  if (!approved) {
    return (
      <section className="panel-page">
        <div className="panel-page-heading"><div className="eyebrow"><span /> DELIVERY PARTNER</div><h1>Driver account</h1></div>
        <div className="commerce-empty">
          <h2>{user.driverStatus === 'suspended' ? 'Account suspended' : 'Approval pending'}</h2>
          <p>{user.driverStatus === 'suspended' ? 'Contact the administrator if you believe this is an error.' : 'An administrator must approve your driver account before you can receive delivery offers.'}</p>
        </div>
      </section>
    )
  }

  if (page === 'wallet') {
    return (
      <section className="panel-page">
        <div className="panel-page-heading"><div className="eyebrow"><span /> DRIVER PAYOUTS</div><h1>My wallet</h1><p>Completed deliveries become eligible for admin-recorded payout.</p></div>
        {loading ? <p role="status">Loading your wallet…</p> : <ApiMessage error={error} />}
        {wallet && <WalletLedger balances={wallet.balances} entries={wallet.entries} />}
      </section>
    )
  }

  const activeOrders = orders.filter((order) => !['delivered', 'declined'].includes(order.status))
  const finishedOrders = orders.filter((order) => ['delivered', 'declined'].includes(order.status))
  const shownAvailable = page === 'orders' ? available : available.slice(0, 3)
  const shownOrders = page === 'orders' ? orders : activeOrders

  return (
    <section className="panel-page">
      <div className="panel-page-heading">
        <div className="eyebrow"><span /> DELIVERY PARTNER</div>
        <h1>{page === 'orders' ? 'Delivery orders' : `Welcome, ${user.name}`}</h1>
        <p>New orders appear here after a restaurant accepts them. This page checks for offers every 12 seconds while open.</p>
      </div>
      <div className="driver-workspace-summary">
        <a href="/driver/orders"><strong>{available.length}</strong><span>Available offers</span></a>
        <a href="/driver/orders"><strong>{activeOrders.length}</strong><span>Active deliveries</span></a>
        <a href="/driver/wallet"><strong>{finishedOrders.length}</strong><span>Completed deliveries</span></a>
      </div>
      {newOffers > 0 && (
        <p className="driver-new-offers" role="status" aria-live="polite">
          {newOffers} new delivery {newOffers === 1 ? 'offer' : 'offers'} available.
          <button type="button" onClick={() => setNewOffers(0)}>Dismiss</button>
        </p>
      )}
      <ApiMessage error={error} />
      {loading ? <p role="status">Loading delivery orders…</p> : (
        <>
          <section className="operations-order-section">
            <h2>Available offers</h2>
            {!shownAvailable.length ? <p>No accepted orders are waiting for a driver.</p> : (
              <div className="operations-order-grid">
                {shownAvailable.map((order) => (
                  <OrderSummary key={order.id} order={order}>
                    <button className="button button-green" type="button" onClick={() => performAction(order.id, 'claim')}>Accept delivery</button>
                  </OrderSummary>
                ))}
              </div>
            )}
          </section>
          <section className="operations-order-section">
            <h2>My deliveries</h2>
            {!shownOrders.length ? <p>You have no assigned deliveries.</p> : (
              <div className="operations-order-grid">
                {shownOrders.map((order) => (
                  <OrderSummary key={order.id} order={order}>
                    {order.status === 'ready_for_pickup' && <button className="button button-green" type="button" onClick={() => performAction(order.id, 'pickup')}>Confirm pickup</button>}
                    {order.status === 'picked_up' && <button className="button button-green" type="button" onClick={() => performAction(order.id, 'deliver')}>Mark delivered & cash collected</button>}
                  </OrderSummary>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </section>
  )
}

export function AdminDriversPage() {
  const { data, error, loading, reload } = useResource('/api/admin/drivers')
  const [busyDriver, setBusyDriver] = useState('')

  const setStatus = async (driver, status) => {
    setBusyDriver(driver.id)
    try {
      const result = await apiRequest(`/api/admin/drivers/${driver.id}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      })
      showToast(result.message, 'success')
      await reload()
    } catch (requestError) {
      showToast(requestError.message, 'error')
    } finally {
      setBusyDriver('')
    }
  }

  return (
    <section className="panel-page commerce-panel-page">
      <div className="panel-page-heading"><div className="eyebrow"><span /> DELIVERY OPERATIONS</div><h1>Drivers</h1><p>Approve drivers before they can claim restaurant orders.</p></div>
      <ApiMessage error={error} />
      {loading ? <p role="status">Loading drivers…</p> : !data?.drivers.length ? <p>No delivery-driver signups yet.</p> : (
        <div className="commerce-table-wrap">
          <table>
            <thead><tr><th>Driver</th><th>Contact</th><th>Vehicle</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>{data.drivers.map((driver) => (
              <tr key={driver.id}>
                <td>{driver.name}<small>{driver.email}</small></td>
                <td><a href={`tel:${driver.phone}`}>{driver.phone}</a></td>
                <td>{driver.vehicle_type ?? '—'}</td>
                <td><span className={`order-status-badge status-${driver.status}`}>{driver.status}</span></td>
                <td>
                  {driver.status !== 'approved'
                    ? (
                      <button className="commerce-icon-button" type="button" aria-label={`Approve ${driver.name}`} title="Approve driver" disabled={busyDriver === driver.id} onClick={() => setStatus(driver, 'approved')}>
                        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m5 12 4.5 4.5L19 7" /></svg>
                      </button>
                    ) : (
                      <button className="commerce-icon-button is-danger" type="button" aria-label={`Suspend ${driver.name}`} title="Suspend driver" disabled={busyDriver === driver.id} onClick={() => setStatus(driver, 'suspended')}>
                        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v18M6 6h12M6 18h12" /></svg>
                      </button>
                    )}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export function AdminMenuCatalogPage() {
  const { data, error, loading } = useResource('/api/menu')
  const [restaurantFilter, setRestaurantFilter] = useState('All')
  const [search, setSearch] = useState('')
  const [viewingItem, setViewingItem] = useState(null)
  const restaurants = data?.restaurants ?? []
  const menuItems = restaurants.flatMap((restaurant) => restaurant.items.map((item) => ({
    ...item,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    currency: restaurant.currency ?? 'USD',
    imageUrls: item.imageUrls?.length ? item.imageUrls : item.imageUrl ? [item.imageUrl] : [],
  })))
  const filteredItems = menuItems.filter((item) => (
    (restaurantFilter === 'All' || item.restaurantId === restaurantFilter)
    && `${item.name} ${item.category} ${item.restaurantName}`.toLowerCase().includes(search.trim().toLowerCase())
  ))
  const viewingImages = viewingItem?.imageUrls ?? []

  return (
    <section className="panel-page commerce-panel-page">
      <div className="panel-page-heading">
        <div className="eyebrow"><span /> GUEST MENU REVIEW</div>
        <h1>Restaurant menus</h1>
        <p>Review the available menu items guests can see, with restaurant and photo filters.</p>
      </div>
      <ApiMessage error={error} />
      <div className="admin-menu-filters">
        <label>
          <span>Restaurant</span>
          <select value={restaurantFilter} onChange={(event) => setRestaurantFilter(event.target.value)}>
            <option value="All">All restaurants</option>
            {restaurants.map((restaurant) => <option value={restaurant.id} key={restaurant.id}>{restaurant.name}</option>)}
          </select>
        </label>
        <label>
          <span>Search menu</span>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Dish, cuisine, or restaurant" />
        </label>
        <strong>{filteredItems.length} guest-visible {filteredItems.length === 1 ? 'item' : 'items'}</strong>
      </div>
      {loading ? <p role="status">Loading guest menus…</p> : error ? null : !filteredItems.length ? (
        <p className="commerce-empty">No available menu items match this filter. Owners can add dishes from their menu management page.</p>
      ) : (
        <div className="commerce-table-wrap admin-menu-table-wrap">
          <table>
            <thead><tr><th>Dish</th><th>Restaurant</th><th>Cuisine</th><th>Price</th><th>Photos</th><th>Details</th></tr></thead>
            <tbody>{filteredItems.map((item) => (
              <tr key={`${item.restaurantId}:${item.id}`}>
                <td>{item.name}<small>{item.description || 'No description provided.'}</small></td>
                <td>{item.restaurantName}</td>
                <td>{item.category}</td>
                <td>{formatMoney(item.price, item.currency)}</td>
                <td>
                  {item.imageUrls.length ? (
                    <div className="admin-menu-photo-cell">
                      <img src={apiUrl(item.imageUrls[0])} alt="" loading="lazy" />
                      <span>{item.imageUrls.length} {item.imageUrls.length === 1 ? 'photo' : 'photos'}</span>
                    </div>
                  ) : <span className="admin-menu-no-photos">No photos</span>}
                </td>
                <td>
                  <button
                    className="commerce-icon-button"
                    type="button"
                    aria-label={`View ${item.name}`}
                    title="View item"
                    onClick={() => setViewingItem({ ...item, imageIndex: 0 })}
                  >
                    <MenuActionIcon action="details" />
                  </button>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {viewingItem && (
        <div className="commerce-menu-detail-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setViewingItem(null)
        }}>
          <section className="commerce-menu-detail" role="dialog" aria-modal="true" aria-labelledby="admin-menu-detail-title">
            <button className="commerce-menu-detail-close" type="button" aria-label="Close menu item details" onClick={() => setViewingItem(null)}>×</button>
            <div className="commerce-menu-detail-media">
              {viewingImages.length ? (
                <img src={apiUrl(viewingImages[viewingItem.imageIndex])} alt={`${viewingItem.name} photo ${viewingItem.imageIndex + 1}`} />
              ) : <div className="admin-menu-detail-no-photo">No photos uploaded</div>}
              {viewingImages.length > 1 && (
                <div className="commerce-menu-detail-controls">
                  <button type="button" aria-label="Previous photo" onClick={() => setViewingItem((current) => ({ ...current, imageIndex: (current.imageIndex - 1 + viewingImages.length) % viewingImages.length }))}>‹</button>
                  <span>{viewingItem.imageIndex + 1} / {viewingImages.length}</span>
                  <button type="button" aria-label="Next photo" onClick={() => setViewingItem((current) => ({ ...current, imageIndex: (current.imageIndex + 1) % viewingImages.length }))}>›</button>
                </div>
              )}
            </div>
            <div className="commerce-menu-detail-copy">
              <div className="eyebrow"><span /> {viewingItem.category}</div>
              <h2 id="admin-menu-detail-title">{viewingItem.name}</h2>
              <p>{viewingItem.description || 'No description provided.'}</p>
              <strong>{formatMoney(viewingItem.price, viewingItem.currency)}</strong>
              <small>{viewingItem.restaurantName} · {viewingImages.length} {viewingImages.length === 1 ? 'photo' : 'photos'}</small>
            </div>
          </section>
        </div>
      )}
    </section>
  )
}

export function AdminOrdersPage() {
  const { data, error, loading } = useResource('/api/admin/orders', true, 15000)
  const orders = data?.orders ?? []
  return (
    <section className="panel-page">
      <div className="panel-page-heading"><div className="eyebrow"><span /> ORDER MONITORING</div><h1>Delivery orders</h1><p>Review restaurant confirmations, driver assignments, completion, and cash-on-delivery status.</p></div>
      <ApiMessage error={error} />
      {loading ? <p role="status">Loading orders…</p> : !orders.length ? <p>No food orders yet.</p> : (
        <div className="operations-order-grid">
          {orders.map((order) => <OrderSummary key={order.id} order={order} />)}
        </div>
      )}
    </section>
  )
}

export function OwnerOrdersPage() {
  const { data, error, loading, reload } = useResource('/api/orders/restaurant', true, 12000)
  const [busyOrder, setBusyOrder] = useState('')
  const orders = data?.orders ?? []

  const updateStatus = async (order, status) => {
    setBusyOrder(order.id)
    try {
      const result = await apiRequest(`/api/orders/${order.id}/restaurant-status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })
      showToast(result.message, 'success')
      await reload()
    } catch (requestError) {
      showToast(requestError.message, 'error')
    } finally {
      setBusyOrder('')
    }
  }

  return (
    <section className="panel-page">
      <div className="panel-page-heading"><div className="eyebrow"><span /> RESTAURANT OPERATIONS</div><h1>Food orders</h1><p>Accept incoming orders, update preparation status, and coordinate driver pickup.</p></div>
      {error?.includes('Create your restaurant profile')
        ? <RestaurantProfileRequired feature="food orders" />
        : <ApiMessage error={error} />}
      {loading ? <p role="status">Loading restaurant orders…</p> : error?.includes('Create your restaurant profile') ? null : !orders.length ? <p>No food orders yet. Guest delivery orders will appear here.</p> : (
        <div className="operations-order-grid">
          {orders.map((order) => (
            <OrderSummary key={order.id} order={order}>
              {order.status === 'pending_restaurant' && (
                <div className="operations-order-actions">
                  <button className="button button-green" type="button" disabled={busyOrder === order.id} onClick={() => updateStatus(order, 'accepted')}>Accept order</button>
                  <button className="commerce-small-button is-danger" type="button" disabled={busyOrder === order.id} onClick={() => updateStatus(order, 'declined')}>Decline</button>
                </div>
              )}
              {order.status === 'accepted' && (
                <button className="button button-green" type="button" disabled={busyOrder === order.id} onClick={() => updateStatus(order, 'preparing')}>Start preparing</button>
              )}
              {order.status === 'preparing' && (
                <button className="button button-green" type="button" disabled={busyOrder === order.id} onClick={() => updateStatus(order, 'ready_for_pickup')}>Ready for pickup</button>
              )}
            </OrderSummary>
          ))}
        </div>
      )}
    </section>
  )
}

function WalletBalanceSummary({ balances = [], fallbackCurrency = 'USD' }) {
  const displayedBalances = balances.length ? balances : [{ currency: fallbackCurrency, balance: 0 }]
  return (
    <div className="wallet-balance-values">
      {displayedBalances.map(({ currency, balance }) => (
        <strong key={currency}>{formatMoney(balance, currency)}</strong>
      ))}
    </div>
  )
}

function WalletLedger({ balances = [], fallbackCurrency = 'USD', entries = [] }) {
  return (
    <div className="commerce-card wallet-ledger">
      <div className="wallet-balance"><span>Current balance</span><WalletBalanceSummary balances={balances} fallbackCurrency={fallbackCurrency} /></div>
      {!entries.length ? <p>No wallet entries yet.</p> : (
        <ul className="wallet-entry-list">
          {entries.map((entry) => (
            <li key={entry.id}>
              <span>{entry.note || entry.reference || (entry.order_id ? `Order ${entry.order_id.slice(0, 8)}` : readableStatus(entry.entry_type))}<small>{new Date(entry.created_at).toLocaleString()}</small></span>
              <strong className={entry.entry_type === 'credit' ? 'is-credit' : 'is-debit'}>
                {entry.entry_type === 'credit' ? '+' : '−'}{formatMoney(entry.amount, entry.currency ?? fallbackCurrency)}
              </strong>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function AdminWalletsPage() {
  const { data, error, loading, reload } = useResource('/api/admin/wallets')
  const ordersResource = useResource('/api/admin/orders')
  const [accountKey, setAccountKey] = useState('')
  const [currency, setCurrency] = useState('USD')
  const [entryType, setEntryType] = useState('credit')
  const [orderId, setOrderId] = useState('')
  const [amount, setAmount] = useState('')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [entryFieldErrors, setEntryFieldErrors] = useState({})
  const [entryError, setEntryError] = useState('')
  const accounts = data?.accounts ?? emptyList
  const selectedAccount = accounts.find((account) => `${account.type}:${account.id}` === accountKey)
    ?? accounts[0]
  const selectedAccountKey = selectedAccount ? `${selectedAccount.type}:${selectedAccount.id}` : ''
  const eligibleOrders = (ordersResource.data?.orders ?? []).filter((order) => (
    order.status === 'delivered'
    && selectedAccount
    && (selectedAccount.type === 'driver'
      ? order.driver_id === selectedAccount.id
      : order.restaurant_id === selectedAccount.id)
  ))
  const selectedOrder = eligibleOrders.find((order) => order.id === orderId)
  const entryCurrency = selectedOrder?.currency
    ?? (selectedAccount?.type === 'restaurant' ? selectedAccount.menuCurrency : currency)

  const addEntry = async (event) => {
    event.preventDefault()
    const nextErrors = {}
    const parsedAmount = Number(amount)
    if (!selectedAccount) nextErrors.account = 'Choose a wallet account.'
    if (!amount.trim() || !/^\d+(?:\.\d{1,2})?$/.test(amount.trim())
      || !Number.isFinite(parsedAmount) || parsedAmount < 0.01 || parsedAmount > 10000000) {
      nextErrors.amount = 'Enter a positive amount up to 10,000,000 with no more than 2 decimal places.'
    }
    if (reference.trim().length > 80) nextErrors.reference = 'Use 80 characters or fewer.'
    if (note.trim().length > 240) nextErrors.note = 'Use 240 characters or fewer.'
    if (selectedAccount?.type === 'driver' && entryType === 'credit' && !orderId) {
      nextErrors.orderId = 'Select the completed delivery for this payout.'
    }
    setEntryFieldErrors(nextErrors)
    setEntryError('')
    if (Object.keys(nextErrors).length) {
      showToast('Please correct the highlighted wallet fields.', 'error')
      return
    }
    setIsSaving(true)
    try {
      await apiRequest('/api/admin/wallets/entries', {
        method: 'POST',
        body: JSON.stringify({
          accountType: selectedAccount.type,
          accountId: selectedAccount.id,
          entryType,
          amount,
          currency: entryCurrency,
          reference,
          note,
          orderId,
        }),
      })
      setAmount('')
      setReference('')
      setNote('')
      setOrderId('')
      setCurrency('USD')
      setEntryFieldErrors({})
      showToast('Wallet ledger entry recorded.', 'success')
      await reload()
    } catch (requestError) {
      setEntryError(requestError.message)
      showToast(requestError.message, 'error')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <section className="panel-page commerce-panel-page">
      <div className="panel-page-heading"><div className="eyebrow"><span /> INTERNAL WALLET LEDGERS</div><h1>Wallets & payouts</h1><p>These are accounting records only. Record completed-order payouts and references after settling outside the app.</p></div>
      <ApiMessage error={error || ordersResource.error} />
      {loading || ordersResource.loading ? <p role="status">Loading wallet accounts…</p> : (
        <>
          <div className="commerce-wallet-account-grid">
            {accounts.map((account) => (
              <button className="commerce-wallet-account" type="button" key={`${account.type}:${account.id}`} onClick={() => {
                setAccountKey(`${account.type}:${account.id}`)
                setOrderId('')
                setCurrency(account.menuCurrency ?? 'USD')
              }}>
                <span>{account.type === 'driver' ? 'Driver' : 'Restaurant'} · {account.status ?? 'active'}</span>
                <strong>{account.name}</strong>
                <WalletBalanceSummary balances={account.balances} fallbackCurrency={account.menuCurrency ?? 'USD'} />
              </button>
            ))}
          </div>
          <div className="commerce-two-column">
            <form className="commerce-card commerce-form" noValidate onSubmit={addEntry}>
              <h2>Record wallet entry</h2>
              <ApiMessage error={entryError} />
              {!selectedAccount ? <p>Add a driver or restaurant before recording a balance.</p> : (
                <>
                  <p>Account: <strong>{selectedAccount.name}</strong></p>
                  <label>Entry type<select value={entryType} onChange={(event) => setEntryType(event.target.value)}><option value="credit">Credit / payout</option><option value="debit">Debit / adjustment</option></select></label>
                  {selectedAccount.type === 'driver' && (
                    <label>Currency
                      <select value={selectedOrder?.currency ?? currency} disabled={Boolean(selectedOrder)} onChange={(event) => setCurrency(event.target.value)}>
                        {currencies.map(([code, label]) => <option value={code} key={code}>{label}</option>)}
                      </select>
                    </label>
                  )}
                  <label>Amount ({entryCurrency})
                    <input type="text" inputMode="decimal" value={amount} onChange={(event) => {
                      setAmount(event.target.value)
                      setEntryFieldErrors((current) => ({ ...current, amount: undefined }))
                      setEntryError('')
                    }} aria-invalid={Boolean(entryFieldErrors.amount)} />
                    {entryFieldErrors.amount && <small role="alert">{entryFieldErrors.amount}</small>}
                  </label>
                  <label>Completed order{selectedAccount.type === 'driver' && entryType === 'credit' ? ' (required for driver payout)' : ' (optional)'}
                    <select value={orderId} onChange={(event) => {
                      const nextOrderId = event.target.value
                      setOrderId(nextOrderId)
                      setEntryFieldErrors((current) => ({ ...current, orderId: undefined }))
                      setEntryError('')
                      const order = eligibleOrders.find((candidate) => candidate.id === nextOrderId)
                      if (order) setCurrency(order.currency)
                    }} aria-invalid={Boolean(entryFieldErrors.orderId)}>
                      <option value="">Select a completed order</option>
                      {eligibleOrders.map((order) => <option value={order.id} key={order.id}>#{order.id.slice(0, 8)} · {order.restaurant_name}</option>)}
                    </select>
                    {entryFieldErrors.orderId && <small role="alert">{entryFieldErrors.orderId}</small>}
                  </label>
                  <label>Payout/reference ID
                    <input value={reference} onChange={(event) => {
                      setReference(event.target.value)
                      setEntryFieldErrors((current) => ({ ...current, reference: undefined }))
                      setEntryError('')
                    }} aria-invalid={Boolean(entryFieldErrors.reference)} />
                    {entryFieldErrors.reference && <small role="alert">{entryFieldErrors.reference}</small>}
                  </label>
                  <label>Note
                    <input value={note} onChange={(event) => {
                      setNote(event.target.value)
                      setEntryFieldErrors((current) => ({ ...current, note: undefined }))
                      setEntryError('')
                    }} aria-invalid={Boolean(entryFieldErrors.note)} />
                    {entryFieldErrors.note && <small role="alert">{entryFieldErrors.note}</small>}
                  </label>
                  <button className="button button-green" type="submit" disabled={isSaving}>{isSaving ? 'Saving…' : 'Record entry'}</button>
                </>
              )}
            </form>
            <div className="commerce-card">
              <h2>Wallet ledger</h2>
              <p>Recent credits and debits across all driver and restaurant accounts.</p>
              <WalletLedger balances={selectedAccount?.balances ?? []} fallbackCurrency={selectedAccount?.menuCurrency ?? 'USD'} entries={(data.entries ?? []).filter((entry) => !selectedAccount || `${entry.account_type}:${entry.account_id}` === selectedAccountKey).map((entry) => ({ ...entry, note: `${entry.account_name} · ${entry.note || entry.reference || readableStatus(entry.entry_type)}` }))} />
            </div>
          </div>
        </>
      )}
    </section>
  )
}
