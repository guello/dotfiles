type Formatter = (date: Date) => string

const two = (value: number) => String(value).padStart(2, '0')
const intl = (options?: Intl.DateTimeFormatOptions): Formatter => {
  const formatter = new Intl.DateTimeFormat(undefined, options)
  return date => formatter.format(date)
}

function formatOffset(date: Date) {
  const offset = -date.getTimezoneOffset()
  const minutes = Math.abs(offset)
  return `${offset < 0 ? '-' : '+'}${two(Math.floor(minutes / 60))}${two(minutes % 60)}`
}

function formatZone(date: Date) {
  const parts = new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' }).formatToParts(date)
  return parts.find(part => part.type === 'timeZoneName')?.value ?? ''
}

function dayOfYear(date: Date) {
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  return (day - Date.UTC(date.getFullYear(), 0, 0)) / 86_400_000
}

const CODES: Record<string, Formatter | string> = {
  a: intl({ weekday: 'short' }),
  A: intl({ weekday: 'long' }),
  b: intl({ month: 'short' }),
  B: intl({ month: 'long' }),
  c: '%a %b %e %H:%M:%S %Y',
  d: date => two(date.getDate()),
  D: '%m/%d/%y',
  e: date => String(date.getDate()).padStart(2),
  F: '%Y-%m-%d',
  h: '%b',
  H: date => two(date.getHours()),
  I: date => two(date.getHours() % 12 || 12),
  j: date => String(dayOfYear(date)).padStart(3, '0'),
  m: date => two(date.getMonth() + 1),
  M: date => two(date.getMinutes()),
  p: date => (date.getHours() < 12 ? 'AM' : 'PM'),
  r: '%I:%M:%S %p',
  R: '%H:%M',
  S: date => two(date.getSeconds()),
  T: '%H:%M:%S',
  u: date => String(date.getDay() || 7),
  w: date => String(date.getDay()),
  x: '%m/%d/%y',
  X: '%H:%M:%S',
  y: date => two(date.getFullYear() % 100),
  Y: date => String(date.getFullYear()),
  z: formatOffset,
  Z: formatZone,
  '%': () => '%',
}

export function strftime(date: Date, pattern: string): string {
  return pattern.replace(/%(-?)([a-zA-Z%])/g, (match, flag: string, code: string) => {
    const format = CODES[code]
    if (format === undefined) return match
    const text = typeof format === 'string' ? strftime(date, format) : format(date)
    return flag ? text.replace(/^[0 ]+(?=\d)/, '') : text
  })
}
