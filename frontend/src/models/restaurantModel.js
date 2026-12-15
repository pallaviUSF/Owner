export const weekDays = [
  ['monday', 'Monday'],
  ['tuesday', 'Tuesday'],
  ['wednesday', 'Wednesday'],
  ['thursday', 'Thursday'],
  ['friday', 'Friday'],
  ['saturday', 'Saturday'],
  ['sunday', 'Sunday'],
]

export const blankHours = Object.fromEntries(weekDays.map(([key]) => [
  key,
  { open: '11:00', close: '21:00', closed: true },
]))

export function todayString() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function scheduleForDate(restaurant, date) {
  if (!restaurant || !date) return null
  const selectedDate = new Date(`${date}T12:00:00`)
  if (Number.isNaN(selectedDate.getTime())) return null
  if (restaurant.closures?.some((closure) => closure.date === date)) return { closed: true, reason: 'Closed for this date' }
  const day = weekDays[(selectedDate.getDay() + 6) % 7][0]
  return restaurant.hours?.[day] ?? { closed: true }
}

export function readableSchedule(restaurant, date = todayString()) {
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

export function timeOptions(restaurant, date) {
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
