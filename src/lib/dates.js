// Dates as 'yyyy-mm-dd' strings in the university's time zone (Asia/Karachi),
// so "today" matches the database's app_today().
import { DAYS } from './timetable'

export const TIME_ZONE = 'Asia/Karachi'

export const todayIso = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)

const toUtc = (iso) => new Date(`${iso}T00:00:00Z`)

export const addDays = (iso, n) => {
  const d = toUtc(iso)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export const daysBetween = (from, to) => Math.round((toUtc(to) - toUtc(from)) / 86400000)

// 'monday'…'friday', or null at the weekend
export const weekdayOf = (iso) => (iso ? DAYS[toUtc(iso).getUTCDay() - 1] || null : null)

// "Mon 21 Dec 2026"
export const formatDate = (iso) => (iso
  ? toUtc(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  : '')

export const formatDateTime = (ts) => (ts
  ? new Date(ts).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: TIME_ZONE })
  : '')
