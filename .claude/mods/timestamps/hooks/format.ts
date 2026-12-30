export type Format = 'relative' | 'short' | 'full'

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS
const MONTH_MS = 30 * DAY_MS
const YEAR_MS = 365 * DAY_MS

const time = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' })
const dayTime = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})
const yearTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const fullTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'short' })
const ago = new Intl.RelativeTimeFormat(undefined, { numeric: 'always' })

function formatRelative(at: number, now: number) {
  const age = now - at
  if (age < MINUTE_MS) return 'just now'
  if (age < HOUR_MS) return ago.format(-Math.floor(age / MINUTE_MS), 'minute')
  if (age < DAY_MS) return ago.format(-Math.floor(age / HOUR_MS), 'hour')
  if (age < MONTH_MS) return ago.format(-Math.floor(age / DAY_MS), 'day')
  if (age < YEAR_MS) return ago.format(-Math.floor(age / MONTH_MS), 'month')
  return ago.format(-Math.floor(age / YEAR_MS), 'year')
}

function formatShort(at: number, now: number) {
  const date = new Date(at)
  const today = new Date(now)
  if (date.toDateString() === today.toDateString()) return time.format(date)
  const formatter = date.getFullYear() === today.getFullYear() ? dayTime : yearTime
  return formatter.format(date)
}

export function formatTime(at: number, now: number, format: Format) {
  if (format === 'relative') return formatRelative(at, now)
  if (format === 'full') return fullTime.format(new Date(at))
  return formatShort(at, now)
}
