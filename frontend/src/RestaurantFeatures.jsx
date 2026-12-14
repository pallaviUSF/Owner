import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { countryCallingCodes } from './countryCallingCodes.js'
import { FileImagePreview } from './FileImagePreview.jsx'
import { deleteImage, uploadImage, validateImageFile, maximumImagesPerProfile } from './imageUploads.js'
import { showToast } from './toast.js'
import './RestaurantFeatures.css'

const weekDays = [
  ['monday', 'Monday'],
  ['tuesday', 'Tuesday'],
  ['wednesday', 'Wednesday'],
  ['thursday', 'Thursday'],
  ['friday', 'Friday'],
  ['saturday', 'Saturday'],
  ['sunday', 'Sunday'],
]

const blankHours = Object.fromEntries(weekDays.map(([key]) => [
  key,
  { open: '11:00', close: '21:00', closed: true },
]))

function todayString() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function scheduleForDate(restaurant, date) {
  if (!restaurant || !date) return null
  const selectedDate = new Date(`${date}T12:00:00`)
  if (Number.isNaN(selectedDate.getTime())) return null
  if (restaurant.closures?.some((closure) => closure.date === date)) return { closed: true, reason: 'Closed for this date' }
  const day = weekDays[(selectedDate.getDay() + 6) % 7][0]
  return restaurant.hours?.[day] ?? { closed: true }
}

function readableSchedule(restaurant, date = todayString()) {
  const schedule = scheduleForDate(restaurant, date)
  if (!restaurant || restaurant.closures?.some((closure) => closure.date === date)) {
    return schedule?.reason ?? 'Closed'
  }
  if (schedule && !schedule.closed) {
    return `${schedule.open}–${schedule.close}${schedule.close < schedule.open ? ' (next day)' : ''}`
  }
  const selectedDate = new Date(`${date}T12:00:00`)
  if (!Number.isNaN(selectedDate.getTime())) {
    selectedDate.setDate(selectedDate.getDate() - 1)
    const previousDate = `${selectedDate.getFullYear()}-${String(selectedDate.getMonth() + 1).padStart(2, '0')}-${String(selectedDate.getDate()).padStart(2, '0')}`
    const previousDay = weekDays[(selectedDate.getDay() + 6) % 7][0]
    const previousSchedule = restaurant.hours?.[previousDay]
    if (
      !restaurant.closures?.some((closure) => closure.date === previousDate)
      && previousSchedule
      && !previousSchedule.closed
      && previousSchedule.close < previousSchedule.open
    ) {
      return `Open until ${previousSchedule.close} (from previous day)`
    }
  }
  return schedule?.reason ?? 'Closed'
}

function timeOptions(restaurant, date) {
  if (!restaurant || !date || restaurant.closures?.some((closure) => closure.date === date)) return []
  const selectedDate = new Date(`${date}T12:00:00`)
  if (Number.isNaN(selectedDate.getTime())) return []
  const dayIndex = (selectedDate.getDay() + 6) % 7
  const schedule = restaurant.hours?.[weekDays[dayIndex][0]]
  const minutesFor = (time) => {
    const [hour, minute] = time.split(':').map(Number)
    return hour * 60 + minute
  }
  const slots = new Set()
  const addRangeSlots = (start, end, selectedDayStart, selectedDayEnd) => {
    for (let minute = start; minute + 60 <= end; minute += 60) {
      if (minute < selectedDayStart || minute >= selectedDayEnd) continue
      const localMinute = minute - selectedDayStart
      slots.add(`${String(Math.floor(localMinute / 60)).padStart(2, '0')}:${String(localMinute % 60).padStart(2, '0')}`)
    }
  }
  if (schedule && !schedule.closed) {
    const open = minutesFor(schedule.open)
    const close = minutesFor(schedule.close)
    if (open < close) addRangeSlots(open, close, 0, 24 * 60)
    else if (open > close) addRangeSlots(open, 24 * 60 + close, 0, 24 * 60)
  }

  const previousDate = new Date(selectedDate)
  previousDate.setDate(previousDate.getDate() - 1)
  const previousDateKey = `${previousDate.getFullYear()}-${String(previousDate.getMonth() + 1).padStart(2, '0')}-${String(previousDate.getDate()).padStart(2, '0')}`
  const previousDayIndex = (dayIndex + 6) % 7
  const previousSchedule = restaurant.hours?.[weekDays[previousDayIndex][0]]
  if (
    !restaurant.closures?.some((closure) => closure.date === previousDateKey)
    && previousSchedule
    && !previousSchedule.closed
    && previousSchedule.close < previousSchedule.open
  ) {
    const opening = minutesFor(previousSchedule.open)
    const closing = 24 * 60 + minutesFor(previousSchedule.close)
    addRangeSlots(opening, closing, 24 * 60, 48 * 60)
  }

  const sortedSlots = [...slots].sort()
  if (date !== todayString()) return sortedSlots
  const now = new Date()
  const currentMinute = now.getHours() * 60 + now.getMinutes()
  return sortedSlots.filter((slot) => minutesFor(slot) > currentMinute)
}

function splitPhoneNumber(phone = '') {
  const matchingCode = [...countryCallingCodes]
    .sort((first, second) => second.code.length - first.code.length)
    .find(({ code }) => phone.trim().startsWith(code))
  if (!matchingCode) return { countryCode: '+1', number: phone.trim() }
  return {
    countryCode: matchingCode.code,
    number: phone.trim().slice(matchingCode.code.length).trim(),
  }
}

function isPhoneNumberValid(countryCode, number) {
  const country = countryCallingCodes.find((entry) => entry.code === countryCode)
  const localDigits = number.replace(/\D/g, '').length
  const countryDigits = country?.code.replace(/\D/g, '').length ?? 0
  return Boolean(
    country
    && /^[()\d\s-]+$/.test(number)
    &&     localDigits + countryDigits >= 10
    && localDigits + countryDigits <= 15,
  )
}

function distanceBetween(first, second) {
  const toRadians = (degrees) => degrees * Math.PI / 180
  const latitudeDelta = toRadians(second.latitude - first.latitude)
  const longitudeDelta = toRadians(second.longitude - first.longitude)
  const value = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(toRadians(first.latitude))
    * Math.cos(toRadians(second.latitude))
    * Math.sin(longitudeDelta / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value))
}

function errorText(errors, key) {
  return errors?.[key] ? <small className="restaurant-field-error" role="alert">{errors[key]}</small> : null
}

function apiError(response, data, fallback) {
  if (response.status === 404 && data.error === 'That API route was not found.') {
    return 'The backend is running without the restaurant routes. Restart it from the Backend folder, then reload this page.'
  }
  return data.error ?? fallback
}

function geocodedAddress(result) {
  const address = result.address ?? {}
  const street = [address.house_number, address.road].filter(Boolean).join(' ')
  const parts = [
    street,
    address.neighbourhood,
    address.suburb,
    address.city ?? address.town ?? address.village,
    address.state,
    address.postcode,
    address.country,
  ].filter((part, index, values) => part && values.indexOf(part) === index)
  return (parts.join(', ') || result.display_name || '').slice(0, 200)
}

function photonPlaceLabel(feature) {
  const place = feature.properties ?? {}
  const street = [place.housenumber, place.street].filter(Boolean).join(' ')
  const parts = [
    street || place.name,
    place.district,
    place.city ?? place.town ?? place.village,
    place.state,
    place.postcode,
    place.country,
  ].filter(Boolean)
  return parts.filter((part, index) => (
    parts.findIndex((candidate) => candidate.toLocaleLowerCase() === part.toLocaleLowerCase()) === index
  )).join(', ')
}

async function findAddressSuggestions(address, signal) {
  const query = new URLSearchParams({ q: address, limit: '5', lang: 'en' })
  const response = await fetch(`https://photon.komoot.io/api/?${query}`, {
    headers: { Accept: 'application/json' },
    signal,
  })
  if (!response.ok) throw new Error('Address suggestions are temporarily unavailable. Try again or choose a point on the map.')
  const data = await response.json()
  if (!Array.isArray(data.features)) throw new Error('Address suggestions returned an invalid response. Try again or choose a point on the map.')
  return data.features.flatMap((feature) => {
    const [longitude, latitude] = feature.geometry?.coordinates ?? []
    if (
      !Number.isFinite(latitude) || latitude < -90 || latitude > 90
      || !Number.isFinite(longitude) || longitude < -180 || longitude > 180
    ) return []
    const label = photonPlaceLabel(feature)
    if (!label) return []
    return [{ label, latitude: latitude.toFixed(6), longitude: longitude.toFixed(6) }]
  })
}

async function findAddressForCoordinates(latitude, longitude, signal) {
  const query = new URLSearchParams({ lat: String(latitude), lon: String(longitude), format: 'jsonv2', addressdetails: '1' })
  const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${query}`, {
    headers: { Accept: 'application/json' },
    signal,
  })
  if (!response.ok) throw new Error('The pin moved, but its address could not be looked up. Enter an address to try again.')
  const result = await response.json()
  const address = geocodedAddress(result)
  if (!address) throw new Error('The pin moved, but no matching address was found. Enter an address to try again.')
  return address
}

function RestaurantAddressSuggestions({ address, suggestions, isSearching, error, onSelect }) {
  if (!address.trim() || address.trim().length < 3) return null
  return (
    <div className="restaurant-address-suggestions">
      {isSearching && <p role="status">Finding nearby places…</p>}
      {!isSearching && error && <p role="alert">{error}</p>}
      {!isSearching && !error && suggestions.length > 0 && (
        <ul id="restaurant-address-suggestions" role="listbox" aria-label="Suggested places">
          {suggestions.map((place) => (
            <li key={`${place.latitude},${place.longitude},${place.label}`}>
              <button
                type="button"
                role="option"
                aria-selected="false"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onSelect(place)}
              >
                <span aria-hidden="true">⌖</span>
                <span>{place.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!isSearching && !error && suggestions.length === 0 && (
        <p>No places found. Refine the address or choose a point on the map.</p>
      )}
    </div>
  )
}

export function RecentTableBookings() {
  const [reservations, setReservations] = useState([])
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    let active = true
    fetch('/api/reservations/mine', { credentials: 'same-origin' })
      .then(async (response) => {
        const contentType = response.headers.get('content-type') ?? ''
        if (!contentType.includes('application/json')) {
          throw new Error('Restaurant booking services are unavailable.')
        }
        const data = await response.json()
        if (!response.ok) throw new Error(apiError(response, data, 'Could not load table bookings.'))
        if (!Array.isArray(data.reservations)) throw new Error('Table booking response was invalid.')
        return data.reservations
      })
      .then((items) => { if (active) setReservations(items) })
      .catch((requestError) => {
        if (!active) return
        setError(requestError.message || 'Could not load table bookings.')
        showToast(requestError.message || 'Could not load table bookings.', 'error')
      })
      .finally(() => { if (active) setIsLoading(false) })
    return () => { active = false }
  }, [])

  return (
    <section className="panel-page restaurant-bookings-page">
      <div className="panel-page-heading">
        <div className="eyebrow"><span /> RESTAURANT BOOKINGS</div>
        <h1>Recent table bookings</h1>
      </div>
      <div className="restaurant-booking-inbox" aria-labelledby="restaurant-bookings-heading">
        <h2 id="restaurant-bookings-heading">Latest requests</h2>
        {isLoading ? (
          <p role="status">Loading recent bookings…</p>
        ) : error ? null : reservations.length === 0 ? (
          <p>No table bookings yet. New bookings will appear here.</p>
        ) : (
          <div className="restaurant-booking-list">
            {reservations.map((reservation) => (
              <article className="restaurant-booking-item" key={reservation.id}>
                <div>
                  <strong>{reservation.name}</strong>
                  <span>{reservation.date} at {reservation.time} · {reservation.guests} {reservation.guests === 1 ? 'guest' : 'guests'}</span>
                  {reservation.email && <a href={`mailto:${reservation.email}`}>{reservation.email}</a>}
                  <a href={`tel:${reservation.phone}`}>{reservation.phone}</a>
                  {reservation.message && <p>{reservation.message}</p>}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

export function RestaurantBookingForm() {
  const [restaurants, setRestaurants] = useState([])
  const [currentUser, setCurrentUser] = useState(null)
  const [restaurantId, setRestaurantId] = useState(
    () => new URLSearchParams(window.location.search).get('restaurant') ?? '',
  )
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [errors, setErrors] = useState({})
  const [loadError, setLoadError] = useState('')
  const [authError, setAuthError] = useState('')
  const [authLoading, setAuthLoading] = useState(true)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let active = true
    fetch('/api/auth/session', { credentials: 'same-origin' })
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error ?? 'Could not check your sign-in status.')
        if (!Object.hasOwn(data, 'user')) throw new Error('Sign-in response was invalid.')
        return data.user
      })
      .then((user) => {
        if (!active) return
        setCurrentUser(user)
        if (user) {
          setName(user.name ?? '')
          setEmail(user.email ?? '')
          setPhone(user.phone ?? '')
        }
      })
      .catch((error) => {
        if (active) setAuthError(error.message || 'Could not check your sign-in status.')
      })
      .finally(() => {
        if (active) setAuthLoading(false)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    fetch('/api/restaurants')
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error ?? 'Could not load restaurants.')
        if (!Array.isArray(data.restaurants)) throw new Error('Restaurant list response was invalid.')
        return data.restaurants
      })
      .then((items) => {
        if (!active) return
        setRestaurants(items)
        setRestaurantId((current) => items.some((item) => item.id === current) ? current : items[0]?.id ?? '')
      })
      .catch((error) => {
        if (!active) return
        setLoadError(error.message || 'Could not load restaurants.')
        showToast(error.message || 'Could not load restaurants.', 'error')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const restaurant = restaurants.find((item) => item.id === restaurantId)
  const schedule = scheduleForDate(restaurant, date)
  const slots = timeOptions(restaurant, date)

  const handleSubmit = async (event) => {
    event.preventDefault()
    const formElement = event.currentTarget
    setErrors({})
    const formData = new FormData(formElement)
    const payload = {
      restaurantId,
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim(),
      date,
      time,
      guests: Number(formData.get('guests')),
      message: String(formData.get('message') ?? '').trim(),
    }
    const nextErrors = {}
    if (!restaurantId) nextErrors.restaurantId = 'Choose a restaurant.'
    if (!payload.name || payload.name.length > 50) nextErrors.name = 'Enter your name (50 characters or fewer).'
    if (!currentUser && (
      !payload.email
      || payload.email.length > 254
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)
    )) nextErrors.email = 'Enter a valid email address.'
    const phoneDigits = payload.phone.replace(/\D/g, '').length
    if (!/^[+()\d\s-]+$/.test(payload.phone) || phoneDigits < 10 || phoneDigits > 15) {
      nextErrors.phone = 'Enter a phone number with 10 to 15 digits.'
    }
    if (!date) nextErrors.date = 'Choose a booking date.'
    if (!time) nextErrors.time = 'Choose an available time.'
    if (!Number.isInteger(payload.guests) || payload.guests < 1 || payload.guests > 8) {
      nextErrors.guests = 'Choose between 1 and 8 guests.'
    }
    if (payload.message.length > 500) nextErrors.message = 'Use 500 characters or fewer.'
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors)
      showToast('Please correct the highlighted booking fields.', 'error')
      return
    }

    setSubmitting(true)
    try {
      const response = await fetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      })
      const data = await response.json()
      if (!response.ok) {
        setErrors(data.errors ?? {})
        showToast(data.error ?? 'Could not request a table.', 'error')
        return
      }
      formElement.reset()
      setDate('')
      setTime('')
      setName(currentUser?.name ?? '')
      setEmail(currentUser?.email ?? '')
      setPhone(currentUser?.phone ?? '')
      showToast(`Your table request at ${data.reservation.restaurant} has been received for ${data.reservation.date} at ${data.reservation.time}.`, 'success')
    } catch (error) {
      showToast(error.message || 'Could not reach the booking service.', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="reservation-panel reveal">
      <div className="eyebrow eyebrow-light"><span /> ONLINE RESERVATION</div>
      <h2>Book a table</h2>
      <p>Choose a restaurant and date to see one-hour reservation times based on its opening hours.</p>
      {loading ? <p role="status">Loading restaurants…</p> : restaurants.length === 0 ? (
        <p>No restaurants are taking bookings yet. <a href="/restaurants">Explore restaurants</a></p>
      ) : (
        <form noValidate onSubmit={handleSubmit}>
          <div className="reservation-fields">
            <label className="reservation-message">
              Restaurant
              <select value={restaurantId} onChange={(event) => setRestaurantId(event.target.value)}>
                {restaurants.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
              </select>
              <span className="restaurant-field-hint">{restaurant?.address}</span>
              {restaurant && (
                <span className="restaurant-field-hint">
                  Restaurant: <a href={`tel:${restaurant.phone}`}>{restaurant.phone}</a>
                  {' · '}Customer care: <a href={`tel:${restaurant.customerCarePhone ?? restaurant.phone}`}>{restaurant.customerCarePhone ?? restaurant.phone}</a>
                </span>
              )}
            </label>
            <label className="reservation-name">
              Your name
              <input aria-invalid={Boolean(errors.name)} autoComplete="name" name="name" onChange={(event) => setName(event.target.value)} placeholder="Your name" value={name} />
              {errorText(errors, 'name')}
            </label>
            {!currentUser && (
              <>
                <label>
                  Email address
                  <input aria-invalid={Boolean(errors.email)} autoComplete="email" name="email" onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" type="email" value={email} />
                  {errorText(errors, 'email')}
                </label>
                <p className="reservation-account-hint">We’ll save your booking details to a guest profile. No password is needed.</p>
              </>
            )}
            <label>
              Phone number
              <input aria-invalid={Boolean(errors.phone)} autoComplete="tel" name="phone" onChange={(event) => setPhone(event.target.value)} placeholder="Phone number" type="tel" value={phone} />
              {errorText(errors, 'phone')}
            </label>
            <label>
              Guests
              <select aria-invalid={Boolean(errors.guests)} name="guests" defaultValue="2">
                {[1, 2, 3, 4, 5, 6, 7, 8].map((guestCount) => (
                  <option key={guestCount} value={guestCount}>{guestCount} {guestCount === 1 ? 'guest' : 'guests'}</option>
                ))}
              </select>
              {errorText(errors, 'guests')}
            </label>
            <label>
              Date
              <input
                aria-invalid={Boolean(errors.date)}
                min={todayString()}
                name="date"
                onChange={(event) => { setDate(event.target.value); setTime('') }}
                type="date"
                value={date}
              />
              {errorText(errors, 'date')}
            </label>
            <label>
              Time
              <select
                aria-invalid={Boolean(errors.time)}
                disabled={!date || !slots.length}
                onChange={(event) => setTime(event.target.value)}
                value={time}
              >
                <option value="">Choose a time</option>
                {slots.map((slot) => <option value={slot} key={slot}>{slot} · 1 hour</option>)}
              </select>
              {errorText(errors, 'time')}
            </label>
            {date && !slots.length && schedule?.closed && (
              <p className="restaurant-closed-note" role="status">
                {schedule.reason ?? 'This restaurant is closed on that day. Choose another date.'}
              </p>
            )}
            {date && !slots.length && schedule && !schedule.closed && (
              <p className="restaurant-closed-note" role="status">
                No one-hour reservation times are available for this date.
              </p>
            )}
            {currentUser && (
              <p className="reservation-account-hint">
                Booking as {currentUser.email}
              </p>
            )}
            <label className="reservation-message">
              Message
              <textarea name="message" placeholder="Anything we should know?" rows="3" />
            </label>
          </div>
          {authError && <p className="restaurant-page-error" role="alert">{authError}</p>}
          {authLoading && <p className="reservation-disclaimer" role="status">Checking your sign-in…</p>}
          <button className="button button-yellow" type="submit" disabled={submitting || authLoading || Boolean(authError) || !restaurant || !slots.length}>
            {submitting ? 'Sending request…' : 'Request a table'}
          </button>
          <p className="reservation-disclaimer">Your request is checked against the restaurant’s opening hours and special closure dates.</p>
        </form>
      )}
      {!loading && restaurants.length === 0 && loadError && <p className="restaurant-page-error" role="alert">{loadError}</p>}
    </div>
  )
}

export function RestaurantDiscoveryPage() {
  const mapElement = useRef(null)
  const mapRef = useRef(null)
  const markerLayer = useRef(null)
  const [restaurants, setRestaurants] = useState([])
  const [selectedId, setSelectedId] = useState('')
  const [userLocation, setUserLocation] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [locationMessage, setLocationMessage] = useState('')

  useEffect(() => {
    let active = true
    fetch('/api/restaurants')
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error ?? 'Could not load restaurants.')
        if (!Array.isArray(data.restaurants)) throw new Error('Restaurant list response was invalid.')
        return data.restaurants
      })
      .then((items) => {
        if (active) {
          setRestaurants(items)
          setSelectedId(items[0]?.id ?? '')
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Could not load restaurants.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!mapElement.current || mapRef.current) return
    const map = L.map(mapElement.current, { scrollWheelZoom: false }).setView([39.5, -98.35], 4)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map)
    mapRef.current = map
    markerLayer.current = L.layerGroup().addTo(map)
    return () => {
      map.remove()
      mapRef.current = null
      markerLayer.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    const layer = markerLayer.current
    if (!map || !layer) return
    layer.clearLayers()
    const bounds = []
    restaurants.forEach((restaurant) => {
      const point = [restaurant.latitude, restaurant.longitude]
      const selected = restaurant.id === selectedId
      const cleanText = (value) => String(value ?? '').replace(/[&<>"']/g, '')
      L.circleMarker(point, {
        radius: selected ? 10 : 7,
        color: '#fffaf0',
        weight: 3,
        fillColor: selected ? '#df3b2e' : '#164b32',
        fillOpacity: 1,
      })
        .bindPopup(`<strong>${cleanText(restaurant.name)}</strong><br>${cleanText(restaurant.address)}<br>Restaurant: ${cleanText(restaurant.phone)}<br>Customer care: ${cleanText(restaurant.customerCarePhone ?? restaurant.phone)}`)
        .on('click', () => setSelectedId(restaurant.id))
        .addTo(layer)
      bounds.push(point)
    })
    if (userLocation) {
      const point = [userLocation.latitude, userLocation.longitude]
      L.circleMarker(point, { radius: 8, color: '#164b32', weight: 3, fillColor: '#f6c63c', fillOpacity: 1 })
        .bindPopup('Your location')
        .addTo(layer)
      bounds.push(point)
    }
    if (bounds.length > 1) map.fitBounds(bounds, { padding: [35, 35], maxZoom: 13 })
    else if (bounds.length === 1) map.setView(bounds[0], 13)
  }, [restaurants, selectedId, userLocation])

  const sortedRestaurants = useMemo(() => {
    if (!userLocation) return restaurants
    return [...restaurants].sort((first, second) => distanceBetween(userLocation, first) - distanceBetween(userLocation, second))
  }, [restaurants, userLocation])

  const findNearby = () => {
    setLocationMessage('')
    if (!navigator.geolocation) {
      setLocationMessage('Location is not available in this browser. You can still browse all restaurants.')
      return
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setUserLocation({ latitude: coords.latitude, longitude: coords.longitude })
        setLocationMessage('Restaurants are sorted by distance from your location.')
      },
      () => setLocationMessage('We could not access your location. Check browser permissions or browse the full list.'),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    )
  }

  return (
    <section className="restaurant-discovery section-pad">
      <div className="page-intro">
        <div className="eyebrow"><span /> FIND A TABLE NEAR YOU</div>
        <h1>Restaurants around you</h1>
        <p>See every restaurant on the map, check today’s hours, and book a table that works for you.</p>
        <button className="button button-green" type="button" onClick={findNearby}>Use my current location</button>
        <p className="restaurant-map-attribution-note">Location sharing is optional. The map uses OpenStreetMap tiles.</p>
        {locationMessage && <p className="restaurant-location-message" role="status">{locationMessage}</p>}
      </div>
      <div className="restaurant-map" ref={mapElement} aria-label="Map showing all listed restaurants" />
      {loading ? <p className="dashboard-status" role="status">Loading restaurants…</p> : error ? (
        <p className="restaurant-page-error" role="alert">{error}</p>
      ) : (
        <>
          {restaurants.length === 0 ? (
            <div className="restaurant-empty">
              <h2>No restaurant listings yet</h2>
              <p>Restaurant owners can add their location and opening hours from the management dashboard.</p>
            </div>
          ) : (
            <div className="restaurant-card-grid">
              {sortedRestaurants.map((restaurant) => (
                <article className={`restaurant-card${selectedId === restaurant.id ? ' is-selected' : ''}`} key={restaurant.id}>
                  <button className="restaurant-card-select" type="button" onClick={() => setSelectedId(restaurant.id)}>
                    <span className="eyebrow"><span /> {restaurant.isOpen ? 'OPEN NOW' : 'CLOSED NOW'}</span>
                    <h2>{restaurant.name}</h2>
                  </button>
                  <p>{restaurant.address}</p>
                  <p className="restaurant-contact-list">
                    <span>Restaurant</span> <a href={`tel:${restaurant.phone}`}>{restaurant.phone}</a>
                    <span>Customer care</span> <a href={`tel:${restaurant.customerCarePhone ?? restaurant.phone}`}>{restaurant.customerCarePhone ?? restaurant.phone}</a>
                  </p>
                  <p className="restaurant-hours">Today: {readableSchedule(restaurant)}</p>
                  {userLocation && <p className="restaurant-distance">{distanceBetween(userLocation, restaurant).toFixed(1)} km away</p>}
                  <details className="restaurant-weekly-hours">
                    <summary>Weekly opening hours</summary>
                    <ul>
                      {weekDays.map(([key, day]) => {
                        const hours = restaurant.hours?.[key]
                        return (
                          <li className={hours?.closed ? 'is-closed' : ''} key={key}>
                              {day}: {!hours || hours.closed ? 'Closed' : `${hours.open}–${hours.close}${hours.close < hours.open ? ' (next day)' : ''}`}
                          </li>
                        )
                      })}
                    </ul>
                  </details>
                  {restaurant.closures?.some((closure) => closure.date >= todayString()) && (
                    <p className="restaurant-special-closures">Special closures: {restaurant.closures.filter((closure) => closure.date >= todayString()).slice(0, 3).map((closure) => (
                      `${closure.date}${closure.reason ? ` (${closure.reason})` : ''}`
                    )).join(', ')}</p>
                  )}
                  <a className="button button-yellow" href={`/reservations?restaurant=${encodeURIComponent(restaurant.id)}`}>Book this restaurant</a>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}

function RestaurantLocationPreview({ latitude, longitude, onLocationChange }) {
  const mapElement = useRef(null)
  const mapRef = useRef(null)
  const markerRef = useRef(null)
  const onLocationChangeRef = useRef(onLocationChange)
  const latitudeValue = Number(latitude)
  const longitudeValue = Number(longitude)
  const isValid = Boolean(
    latitude.trim()
    && longitude.trim()
    && Number.isFinite(latitudeValue)
    && latitudeValue >= -90
    && latitudeValue <= 90
    && Number.isFinite(longitudeValue)
    && longitudeValue >= -180
    && longitudeValue <= 180,
  )

  useEffect(() => {
    onLocationChangeRef.current = onLocationChange
  }, [onLocationChange])

  useEffect(() => {
    if (!mapElement.current || mapRef.current) return undefined
    const map = L.map(mapElement.current, { scrollWheelZoom: false }).setView([20, 0], 2)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map)
    mapRef.current = map
    map.on('click', ({ latlng }) => {
      onLocationChangeRef.current({
        latitude: latlng.lat.toFixed(6),
        longitude: latlng.lng.toFixed(6),
      })
    })
    return () => {
      map.remove()
      mapRef.current = null
      markerRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (!isValid) {
      markerRef.current?.remove()
      markerRef.current = null
      map.setView([20, 0], 2)
      return
    }
    const point = [latitudeValue, longitudeValue]
    if (markerRef.current) {
      markerRef.current.setLatLng(point)
    } else {
      markerRef.current = L.marker(point, {
        draggable: true,
        icon: L.divIcon({
          className: 'restaurant-location-marker',
          html: '<span></span>',
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        }),
      }).addTo(map)
      markerRef.current.on('dragend', (event) => {
        const pointAfterDrag = event.target.getLatLng()
        onLocationChangeRef.current({
          latitude: pointAfterDrag.lat.toFixed(6),
          longitude: pointAfterDrag.lng.toFixed(6),
        })
      })
    }
    map.setView(point, 15)
    window.requestAnimationFrame(() => map.invalidateSize())
  }, [isValid, latitudeValue, longitudeValue])

  return (
    <div className="restaurant-location-preview">
      <div>
        <strong>Map location preview</strong>
        <span>Drag the pin or select a point on the map to update the address and coordinates.</span>
      </div>
      <div className="restaurant-location-map" ref={mapElement} aria-label="Preview of the restaurant map location" />
      {!isValid && <p>Enter valid coordinates to place your restaurant pin.</p>}
    </div>
  )
}

export function RestaurantOwnerSettings() {
  const savedChefImagesRef = useRef([])
  const [form, setForm] = useState({
    name: '',
    address: '',
    phone: '',
    phoneCountryCode: '+1',
    customerCarePhone: '',
    customerCareCountryCode: '+1',
    latitude: '',
    longitude: '',
    chefs: [],
    hours: blankHours,
    closuresText: '',
  })
  const [errors, setErrors] = useState({})
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [locationStatus, setLocationStatus] = useState('')
  const [addressSuggestions, setAddressSuggestions] = useState([])
  const [isSearchingAddress, setIsSearchingAddress] = useState(false)
  const [addressSuggestionError, setAddressSuggestionError] = useState('')
  const locationLookupRef = useRef(null)

  useEffect(() => {
    let active = true
    fetch('/api/restaurants/mine', { credentials: 'same-origin' })
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(apiError(response, data, 'Could not load restaurant details.'))
        return data.restaurant
      })
      .then((restaurant) => {
        if (!active || !restaurant) return
        const restaurantPhone = splitPhoneNumber(restaurant.phone)
        const customerCarePhone = splitPhoneNumber(restaurant.customerCarePhone ?? restaurant.phone)
        const chefProfiles = restaurant.chefs?.length
          ? restaurant.chefs
          : restaurant.chef_name
            ? [{
              id: '',
              name: restaurant.chef_name,
              bio: restaurant.chef_bio ?? '',
              photo_urls: restaurant.chef_photo_url ? [restaurant.chef_photo_url] : [],
            }]
            : []
        const chefs = chefProfiles.map((chef, index) => ({
          key: chef.id || `legacy-${index}`,
          id: chef.id ?? '',
          name: chef.name ?? '',
          bio: chef.bio ?? '',
          photoUrls: chef.photo_urls ?? chef.photoUrls ?? [],
          newPhotos: [],
        }))
        savedChefImagesRef.current = chefs.flatMap((chef) => chef.photoUrls)
        setForm({
          name: restaurant.name,
          address: restaurant.address,
          phone: restaurantPhone.number,
          phoneCountryCode: restaurantPhone.countryCode,
          customerCarePhone: customerCarePhone.number,
          customerCareCountryCode: customerCarePhone.countryCode,
          latitude: String(restaurant.latitude),
          longitude: String(restaurant.longitude),
          chefs,
          hours: restaurant.hours,
          closuresText: restaurant.closures.map(({ date, reason }) => `${date}${reason ? `, ${reason}` : ''}`).join('\n'),
        })
      })
      .catch((error) => { if (active) showToast(error.message || 'Could not load restaurant details.', 'error') })
      .finally(() => { if (active) setIsLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (form.latitude.trim() && form.longitude.trim()) return undefined
    const address = form.address.trim()
    if (address.length < 3) return undefined
    const controller = new AbortController()
    const timeout = window.setTimeout(async () => {
      setIsSearchingAddress(true)
      setAddressSuggestionError('')
      try {
        const suggestions = await findAddressSuggestions(address, controller.signal)
        if (controller.signal.aborted) return
        setAddressSuggestions(suggestions)
      } catch (error) {
        if (controller.signal.aborted) return
        setAddressSuggestionError(error.message || 'Could not load address suggestions.')
      } finally {
        if (!controller.signal.aborted) setIsSearchingAddress(false)
      }
    }, 350)
    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [form.address, form.latitude, form.longitude])

  const selectAddressSuggestion = (place) => {
    locationLookupRef.current?.abort()
    setForm((current) => ({
      ...current,
      address: place.label,
      latitude: place.latitude,
      longitude: place.longitude,
    }))
    setAddressSuggestions([])
    setIsSearchingAddress(false)
    setAddressSuggestionError('')
    setErrors((current) => ({ ...current, address: undefined, latitude: undefined, longitude: undefined }))
    setLocationStatus('Place selected. Coordinates are locked; choose another suggestion or move the map pin to change them.')
  }

  const setField = (name, value) => {
    if (name === 'address') {
      locationLookupRef.current?.abort()
      setAddressSuggestions([])
      setIsSearchingAddress(false)
      setAddressSuggestionError('')
      setLocationStatus('')
      setForm((current) => ({ ...current, address: value, latitude: '', longitude: '' }))
    } else {
      setForm((current) => ({ ...current, [name]: value }))
    }
    const errorField = ({
      phoneCountryCode: 'phone',
      customerCareCountryCode: 'customerCarePhone',
    })[name] ?? name
    setErrors((current) => ({ ...current, [errorField]: undefined }))
  }

  const updateChef = (key, updates) => {
    const chefIndex = form.chefs.findIndex((chef) => chef.key === key)
    setForm((current) => ({
      ...current,
      chefs: current.chefs.map((chef) => chef.key === key ? { ...chef, ...updates } : chef),
    }))
    setErrors((current) => {
      const next = { ...current }
      for (const field of Object.keys(updates)) {
        const apiField = field === 'photoUrls' || field === 'newPhotos' ? 'photoUrls' : field
        delete next[`chefs.${chefIndex}.${apiField}`]
      }
      return next
    })
  }

  const addChef = () => {
    const key = `new-${Date.now()}-${Math.random().toString(36).slice(2)}`
    setForm((current) => ({
      ...current,
      chefs: [...current.chefs, { key, id: '', name: '', bio: '', photoUrls: [], newPhotos: [] }],
    }))
  }

  const removeChef = (key) => {
    setForm((current) => ({ ...current, chefs: current.chefs.filter((chef) => chef.key !== key) }))
  }

  const addChefPhotos = (key, files) => {
    const chef = form.chefs.find((entry) => entry.key === key)
    if (!chef) return
    const selected = Array.from(files)
    const validationError = selected.map(validateImageFile).find(Boolean)
    if (validationError) {
      showToast(validationError, 'error')
      return
    }
    if (chef.photoUrls.length + chef.newPhotos.length + selected.length > maximumImagesPerProfile) {
      showToast(`Upload up to ${maximumImagesPerProfile} photos for each chef.`, 'error')
      return
    }
    updateChef(key, { newPhotos: [...chef.newPhotos, ...selected] })
  }

  const removeChefPhoto = (key, index, isNewPhoto) => {
    const chef = form.chefs.find((entry) => entry.key === key)
    if (!chef) return
    updateChef(key, isNewPhoto
      ? { newPhotos: chef.newPhotos.filter((_, photoIndex) => photoIndex !== index) }
      : { photoUrls: chef.photoUrls.filter((_, photoIndex) => photoIndex !== index) })
  }

  const updateMapLocation = async ({ latitude, longitude }) => {
    locationLookupRef.current?.abort()
    const controller = new AbortController()
    locationLookupRef.current = controller
    setAddressSuggestions([])
    setIsSearchingAddress(false)
    setAddressSuggestionError('')
    setForm((current) => ({ ...current, address: '', latitude, longitude }))
    setErrors((current) => ({ ...current, latitude: undefined, longitude: undefined }))
    setLocationStatus('Finding the address for this map location…')
    try {
      const address = await findAddressForCoordinates(latitude, longitude, controller.signal)
      if (controller.signal.aborted) return
      setForm((current) => ({ ...current, address }))
      setErrors((current) => ({ ...current, address: undefined }))
      setLocationStatus('Map location updated. Coordinates are locked; edit the address or move the pin to change them.')
    } catch (error) {
      if (!controller.signal.aborted) setLocationStatus(error.message || 'Could not find an address for this map location.')
    }
  }

  const setHours = (day, key, value) => {
    setForm((current) => ({
      ...current,
      hours: { ...current.hours, [day]: { ...current.hours[day], [key]: value } },
    }))
    setErrors((current) => ({ ...current, hours: undefined }))
  }

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      showToast('Location is not available in this browser. Enter the restaurant coordinates manually.', 'error')
      return
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        updateMapLocation({
          latitude: coords.latitude.toFixed(6),
          longitude: coords.longitude.toFixed(6),
        })
      },
      () => showToast('Could not access location. Check browser permissions or enter the coordinates manually.', 'error'),
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    const nextErrors = {}
    const latitude = Number(form.latitude)
    const longitude = Number(form.longitude)
    if (!form.name.trim()) nextErrors.name = 'Enter your restaurant name.'
    else if (form.name.trim().length > 50) nextErrors.name = 'Use 50 characters or fewer.'
    if (!form.address.trim()) nextErrors.address = 'Enter your restaurant address.'
    else if (form.address.trim().length > 200) nextErrors.address = 'Use 200 characters or fewer.'
    if (form.chefs.length > 20) nextErrors.chefs = 'Add up to 20 chefs.'
    form.chefs.forEach((chef, index) => {
      if (!chef.name.trim() || chef.name.trim().length > 50) {
        nextErrors[`chefs.${index}.name`] = 'Enter a chef name (50 characters or fewer).'
      }
      if (chef.bio.length > 600) nextErrors[`chefs.${index}.bio`] = 'Use 600 characters or fewer.'
      if (chef.photoUrls.length + chef.newPhotos.length > maximumImagesPerProfile) {
        nextErrors[`chefs.${index}.photoUrls`] = `Upload up to ${maximumImagesPerProfile} photos for this chef.`
      }
    })
    if (!isPhoneNumberValid(form.phoneCountryCode, form.phone)) {
      nextErrors.phone = 'Enter a valid restaurant phone number.'
    }
    if (!isPhoneNumberValid(form.customerCareCountryCode, form.customerCarePhone)) {
      nextErrors.customerCarePhone = 'Enter a valid customer care phone number.'
    }
    if (!form.latitude.trim() || !Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
      nextErrors.latitude = 'Enter a latitude between -90 and 90.'
    }
    if (!form.longitude.trim() || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      nextErrors.longitude = 'Enter a longitude between -180 and 180.'
    }
    for (const [key, day] of weekDays) {
      const schedule = form.hours[key]
      if (!schedule || typeof schedule.closed !== 'boolean') {
        nextErrors.hours = 'Set the opening status for every day.'
        break
      }
      if (!schedule.closed && (
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(schedule.open)
        || !/^([01]\d|2[0-3]):[0-5]\d$/.test(schedule.close)
        || schedule.open === schedule.close
      )) {
        nextErrors.hours = `Enter valid opening and closing times for ${day}.`
        break
      }
    }
    const closures = form.closuresText.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
      const [date, ...reason] = line.split(',')
      return { date: date.trim(), reason: reason.join(',').trim() }
    })
    if (closures.length > 60) nextErrors.closures = 'Add up to 60 special closure dates.'
    else if (closures.some(({ date, reason }) => (
      !/^\d{4}-\d{2}-\d{2}$/.test(date)
      || Number.isNaN(Date.parse(`${date}T00:00:00.000Z`))
      || new Date(`${date}T00:00:00.000Z`).toISOString().slice(0, 10) !== date
      || reason.length > 100
    ))) {
      nextErrors.closures = 'Enter dates as YYYY-MM-DD with reasons under 100 characters.'
    }
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) {
      showToast('Please correct the highlighted fields.', 'error')
      return
    }
    setIsSaving(true)
    const uploadedImages = []
    try {
      const chefs = []
      for (const chef of form.chefs) {
        const newPhotoUrls = []
        for (const photo of chef.newPhotos) {
          const imageUrl = await uploadImage(photo)
          uploadedImages.push(imageUrl)
          newPhotoUrls.push(imageUrl)
        }
        chefs.push({
          id: chef.id,
          name: chef.name.trim(),
          bio: chef.bio.trim(),
          photoUrls: [...chef.photoUrls, ...newPhotoUrls],
        })
      }
      const response = await fetch('/api/restaurants/mine', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name,
          address: form.address,
          phone: `${form.phoneCountryCode} ${form.phone.trim()}`,
          customerCarePhone: `${form.customerCareCountryCode} ${form.customerCarePhone.trim()}`,
          latitude: form.latitude,
          longitude: form.longitude,
          chefs,
          hours: form.hours,
          closures,
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        setErrors(data.errors ?? {})
        await Promise.allSettled(uploadedImages.map(deleteImage))
        showToast(apiError(response, data, 'Could not save your restaurant details.'), 'error')
        return
      }
      const savedChefs = (data.restaurant.chefs ?? chefs).map((chef, index) => ({
        key: chef.id || `saved-${index}`,
        id: chef.id ?? '',
        name: chef.name,
        bio: chef.bio ?? '',
        photoUrls: chef.photo_urls ?? chef.photoUrls ?? [],
        newPhotos: [],
      }))
      const savedImages = savedChefs.flatMap((chef) => chef.photoUrls)
      const removedImages = savedChefImagesRef.current.filter((imageUrl) => !savedImages.includes(imageUrl))
      savedChefImagesRef.current = savedImages
      setForm((current) => ({ ...current, chefs: savedChefs }))
      setErrors({})
      showToast('Restaurant details and availability have been saved.', 'success')
      const cleanupResults = await Promise.allSettled(removedImages.map(deleteImage))
      if (cleanupResults.some((result) => result.status === 'rejected')) {
        showToast('Some removed chef photos could not be deleted. Try again later.', 'error')
      }
    } catch (error) {
      await Promise.allSettled(uploadedImages.map(deleteImage))
      showToast(error.message || 'Could not reach the restaurant service.', 'error')
    } finally {
      setIsSaving(false)
    }
  }

  if (isLoading) return <p className="dashboard-status" role="status">Loading restaurant profile…</p>

  const coordinatesLocked = Boolean(
    form.latitude.trim()
    && form.longitude.trim()
    && Number.isFinite(Number(form.latitude))
    && Number(form.latitude) >= -90
    && Number(form.latitude) <= 90
    && Number.isFinite(Number(form.longitude))
    && Number(form.longitude) >= -180
    && Number(form.longitude) <= 180,
  )

  return (
    <section className="panel-page restaurant-owner-page">
      <div className="panel-page-heading">
        <div className="eyebrow"><span /> GUEST LISTING & AVAILABILITY</div>
        <h1>Your restaurant</h1>
        <p>Set your map location, weekly opening times, and one-off closure dates. Guests will see these details before booking.</p>
      </div>
      <form className="restaurant-owner-form" noValidate onSubmit={handleSubmit}>
        <div className="restaurant-owner-fields">
          <label>Restaurant name<input value={form.name} onChange={(event) => setField('name', event.target.value)} aria-invalid={Boolean(errors.name)} />{errorText(errors, 'name')}</label>
          <label>Restaurant phone
            <span className="restaurant-phone-fields">
              <select aria-label="Restaurant phone country code" autoComplete="tel-country-code" value={form.phoneCountryCode} onChange={(event) => setField('phoneCountryCode', event.target.value)}>
                {countryCallingCodes.map(({ code, name }) => <option value={code} key={code}>{code} · {name}</option>)}
              </select>
              <input type="text" inputMode="tel" autoComplete="tel-national" value={form.phone} onChange={(event) => setField('phone', event.target.value)} aria-invalid={Boolean(errors.phone)} />
            </span>
            {errorText(errors, 'phone')}
          </label>
          <label>Customer care phone
            <span className="restaurant-phone-fields">
              <select aria-label="Customer care phone country code" autoComplete="tel-country-code" value={form.customerCareCountryCode} onChange={(event) => setField('customerCareCountryCode', event.target.value)}>
                {countryCallingCodes.map(({ code, name }) => <option value={code} key={code}>{code} · {name}</option>)}
              </select>
              <input type="text" inputMode="tel" autoComplete="tel-national" value={form.customerCarePhone} onChange={(event) => setField('customerCarePhone', event.target.value)} aria-invalid={Boolean(errors.customerCarePhone)} />
            </span>
            {errorText(errors, 'customerCarePhone')}
          </label>
          <label className="restaurant-owner-wide restaurant-address-field">
            Address
            <input
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={isSearchingAddress || addressSuggestions.length > 0}
              aria-controls={addressSuggestions.length ? 'restaurant-address-suggestions' : undefined}
              autoComplete="off"
              placeholder="Start typing a street, neighborhood, or city"
              value={form.address}
              onChange={(event) => setField('address', event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setAddressSuggestions([])
              }}
              aria-invalid={Boolean(errors.address)}
            />
            <RestaurantAddressSuggestions
              address={form.address}
              suggestions={addressSuggestions}
              isSearching={isSearchingAddress}
              error={addressSuggestionError}
              onSelect={selectAddressSuggestion}
            />
            {errorText(errors, 'address')}
          </label>
          <label>Latitude<input type="text" inputMode="decimal" value={form.latitude} disabled={coordinatesLocked} readOnly aria-invalid={Boolean(errors.latitude)} />{errorText(errors, 'latitude')}</label>
          <label>Longitude<input type="text" inputMode="decimal" value={form.longitude} disabled={coordinatesLocked} readOnly aria-invalid={Boolean(errors.longitude)} />{errorText(errors, 'longitude')}</label>
        </div>
        <button className="button button-green restaurant-location-button" type="button" onClick={useCurrentLocation}>Use this device’s location</button>
        <RestaurantLocationPreview latitude={form.latitude} longitude={form.longitude} onLocationChange={updateMapLocation} />
        <p className="restaurant-location-status" role="status">{locationStatus || 'Choose a suggested place to set coordinates. You can also use device location or select a point on the map.'}</p>
        <h2>Chef profiles</h2>
        <p className="restaurant-chef-hint">Add up to 20 chefs and up to 5 photos for each chef. Reviews are displayed with their restaurant.</p>
        {form.chefs.map((chef, index) => (
          <fieldset className="restaurant-chef-card" key={chef.key}>
            <legend>Chef {index + 1}</legend>
            <button className="restaurant-remove-chef" type="button" onClick={() => removeChef(chef.key)}>Remove chef</button>
            <div className="restaurant-owner-fields">
              <label>Chef name
                <input
                  value={chef.name}
                  onChange={(event) => updateChef(chef.key, { name: event.target.value })}
                  aria-invalid={Boolean(errors[`chefs.${index}.name`])}
                />
                {errorText(errors, `chefs.${index}.name`)}
              </label>
              <label className="restaurant-owner-wide">Chef details
                <textarea
                  rows="3"
                  value={chef.bio}
                  onChange={(event) => updateChef(chef.key, { bio: event.target.value })}
                  aria-invalid={Boolean(errors[`chefs.${index}.bio`])}
                />
                {errorText(errors, `chefs.${index}.bio`)}
              </label>
              <div className="restaurant-owner-wide restaurant-upload-field">
                <span className="restaurant-upload-label">Chef photos (up to 5)</span>
                <div className="restaurant-upload-control">
                  <label className="restaurant-upload-button" htmlFor={`chef-photo-${chef.key}`}>
                    <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 14v5h14v-5" /></svg>
                    Choose photos
                  </label>
                  <span className="restaurant-upload-selection">{chef.newPhotos.length ? `${chef.newPhotos.length} selected` : 'No new photos selected'}</span>
                  <input
                    id={`chef-photo-${chef.key}`}
                    className="restaurant-file-input"
                    type="file"
                    accept="image/jpeg,.jpg,.jpeg,image/png,image/svg+xml,image/webp"
                    multiple
                    onChange={(event) => {
                      addChefPhotos(chef.key, event.target.files)
                      event.target.value = ''
                    }}
                    aria-invalid={Boolean(errors[`chefs.${index}.photoUrls`])}
                  />
                </div>
                <small className="restaurant-upload-hint">JPEG/JPG, PNG, SVG, or WebP; up to 2 MB per photo.</small>
                {errorText(errors, `chefs.${index}.photoUrls`)}
              </div>
            </div>
            {(chef.photoUrls.length > 0 || chef.newPhotos.length > 0) && (
              <div className="restaurant-photo-list">
                {chef.photoUrls.map((photoUrl, photoIndex) => (
                  <div className="restaurant-photo-item" key={photoUrl}>
                    <img src={photoUrl} alt={`${chef.name || `Chef ${index + 1}`} photo ${photoIndex + 1}`} />
                    <button type="button" aria-label={`Remove photo ${photoIndex + 1} for ${chef.name || `chef ${index + 1}`}`} onClick={() => removeChefPhoto(chef.key, photoIndex, false)}>×</button>
                  </div>
                ))}
                {chef.newPhotos.map((photo, photoIndex) => (
                  <div className="restaurant-photo-item restaurant-photo-pending" key={`${photo.name}-${photo.lastModified}-${photoIndex}`}>
                    <FileImagePreview file={photo} alt={`Selected photo ${photoIndex + 1} of ${chef.name || `chef ${index + 1}`}`} />
                    <button type="button" aria-label={`Remove selected photo ${photoIndex + 1} for ${chef.name || `chef ${index + 1}`}`} onClick={() => removeChefPhoto(chef.key, photoIndex, true)}>×</button>
                  </div>
                ))}
              </div>
            )}
          </fieldset>
        ))}
        <button className="button button-green restaurant-add-chef" type="button" disabled={form.chefs.length >= 20} onClick={addChef}>Add chef</button>
        {errorText(errors, 'chefs')}
        <h2>Weekly opening hours</h2>
        <div className="restaurant-hours-editor">
          {weekDays.map(([key, day]) => (
            <div className="restaurant-hours-row" key={key}>
              <strong>{day}</strong>
              <label className="restaurant-closed-toggle">
                <input type="checkbox" checked={form.hours[key]?.closed ?? true} onChange={(event) => setHours(key, 'closed', event.target.checked)} />
                Closed
              </label>
              <label>Opens<input type="time" disabled={form.hours[key]?.closed} value={form.hours[key]?.open ?? '11:00'} onChange={(event) => setHours(key, 'open', event.target.value)} /></label>
              <label>Closes<input type="time" disabled={form.hours[key]?.closed} value={form.hours[key]?.close ?? '21:00'} onChange={(event) => setHours(key, 'close', event.target.value)} /></label>
            </div>
          ))}
        </div>
        {errorText(errors, 'hours')}
        <label className="restaurant-closures-field">
          Special closure dates
          <textarea
            value={form.closuresText}
            onChange={(event) => setField('closuresText', event.target.value)}
            placeholder={'One date per line, YYYY-MM-DD, reason\n2026-12-25, Christmas'}
            rows="4"
          />
          <small>Enter one date per line as YYYY-MM-DD, followed by an optional reason. Guests will see these dates and cannot book them.</small>
          {errorText(errors, 'closures')}
        </label>
        <button className="button button-green" type="submit" disabled={isSaving}>{isSaving ? 'Saving…' : 'Save restaurant details'}</button>
      </form>
    </section>
  )
}
