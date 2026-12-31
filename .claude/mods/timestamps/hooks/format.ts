import { strftime } from './strftime'

export const FORMATS = ['auto', 'full date', 'time', 'iso', 'custom'] as const

export type Format = { name: (typeof FORMATS)[number]; pattern: string }

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS
const WEEK_DAYS = 7
const ISO_PATTERN = '%Y-%m-%d %H:%M'

const monthDay = { month: 'short', day: 'numeric' } as const
const hourMinute = { hour: 'numeric', minute: '2-digit' } as const
const time = new Intl.DateTimeFormat(undefined, hourMinute)
const day = new Intl.DateTimeFormat(undefined, monthDay)
const dayYear = new Intl.DateTimeFormat(undefined, { ...monthDay, year: 'numeric' })
const dayTime = new Intl.DateTimeFormat(undefined, { ...monthDay, ...hourMinute })
const dayYearTime = new Intl.DateTimeFormat(undefined, {
  ...monthDay,
  year: 'numeric',
  ...hourMinute,
})
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'long' })
const fullDate = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
})
const ago = new Intl.RelativeTimeFormat(undefined, { numeric: 'always' })
const yesterday = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(-1, 'day')

function daysBetween(from: Date, to: Date) {
  const start = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())
  return (Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) - start) / DAY_MS
}

function formatAuto(date: Date, now: Date) {
  const age = now.getTime() - date.getTime()
  if (age < MINUTE_MS) return 'just now'
  if (age < HOUR_MS) return ago.format(-Math.floor(age / MINUTE_MS), 'minute')
  const days = daysBetween(date, now)
  if (days === 0) return time.format(date)
  if (days === 1) return `${yesterday} at ${time.format(date)}`
  if (days < WEEK_DAYS) return `${weekday.format(date)} at ${time.format(date)}`
  return (date.getFullYear() === now.getFullYear() ? day : dayYear).format(date)
}

function formatShort(date: Date, now: Date) {
  if (daysBetween(date, now) === 0) return time.format(date)
  return (date.getFullYear() === now.getFullYear() ? dayTime : dayYearTime).format(date)
}

export function formatTime(at: number, now: number, { name, pattern }: Format) {
  const date = new Date(at)
  if (name === 'auto') return formatAuto(date, new Date(now))
  if (name === 'time') return formatShort(date, new Date(now))
  if (name === 'full date') return fullDate.format(date)
  return strftime(date, name === 'iso' ? ISO_PATTERN : pattern)
}
