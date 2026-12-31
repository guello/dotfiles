import type {
  EngineInterface,
  PluginOptions,
  Register,
  RenderElement,
  RenderInput,
  Timer,
} from 'claude-code'

import { FORMATS, type Format, formatTime } from './format'

const REFRESH_MS = 30_000
const PLACEHOLDER = 'placeholder'
const CONFIG_PREFIX = 'timestamps.'
const VISIBILITIES = ['on', 'hover', 'both', 'off'] as const
const DEFAULT_PATTERN = '%a %b %-d, %-I:%M %p'
const AGING_FORMATS: readonly (Format['name'] | undefined)[] = ['auto', 'time']
const PRINT_TIMES = 'print "$1 $2\\n" if /"uuid":"([0-9a-f-]{36})","timestamp":"([^"]+)"/'

type Visibility = (typeof VISIBILITIES)[number]
type MessageInput = RenderInput<'UserMessage' | 'AssistantMessage', 'terminal'>

const times = new Map<string, number>()
const agingLabels = new Map<string, string>()
let visibility: Visibility = 'on'
let format: Format = { name: 'auto', pattern: '' }
let hoverFormat: Format | undefined
let loadedPath: string | undefined
let timer: Timer | undefined
let isExpanded = false

function readFormat(name: unknown, pattern: unknown, fallback: Format['name']): Format {
  return {
    name: FORMATS.find(value => value === name) ?? fallback,
    pattern: typeof pattern === 'string' && pattern.trim() ? pattern : DEFAULT_PATTERN,
  }
}

function readOptions(options: PluginOptions) {
  visibility = VISIBILITIES.find(value => value === options.visibility) ?? 'on'
  format = readFormat(options.format, options.format_pattern, 'auto')
  hoverFormat =
    visibility === 'both'
      ? readFormat(options.hover_format, options.hover_format_pattern, 'full date')
      : undefined
}

function isUnused(field: string) {
  if (visibility === 'off') return field !== 'visibility'
  switch (field) {
    case 'format_pattern':
      return format.name !== 'custom'
    case 'hover_format':
      return !hoverFormat
    case 'hover_format_pattern':
      return hoverFormat?.name !== 'custom'
    default:
      return false
  }
}

function getLabels(at: number, now: number) {
  const label = formatTime(at, now, format)
  if (!hoverFormat) return { label }
  return { label, hoverLabel: formatTime(at, now, hoverFormat).padStart(label.length) }
}

async function loadTimes($: EngineInterface) {
  const { transcriptPath } = await $.session.info()
  if (!transcriptPath || transcriptPath === loadedPath) return
  loadedPath = transcriptPath
  const { exitCode, stdout } = await $.process.run(['perl', '-ne', PRINT_TIMES, transcriptPath])
  if (exitCode !== 0) {
    loadedPath = undefined
    return
  }
  for (const line of stdout.split('\n')) {
    const [uuid, timestamp] = line.split(' ')
    if (uuid && timestamp && !times.has(uuid)) times.set(uuid, Date.parse(timestamp))
  }
  $.ui.invalidate('ui.render')
}

function keepFresh($: EngineInterface) {
  timer ??= $.clock.every(REFRESH_MS, () => {
    const now = Date.now()
    for (const [id, text] of agingLabels) {
      const at = times.get(id)
      if (at === undefined || Object.values(getLabels(at, now)).join() === text) continue
      agingLabels.clear()
      $.ui.invalidate('ui.render')
      return
    }
  })
}

function addTime($: EngineInterface, e: MessageInput, row: RenderElement) {
  if (e.requestId === PLACEHOLDER) return row
  const at = times.get(e.requestId)
  if (at === undefined) {
    void loadTimes($).catch(error =>
      $.ui.log(`timestamps load failed: ${String(error)}`, { to: 'debug' })
    )
    return row
  }
  const { Box, Text } = $.ui.resolve(e)
  const labels = getLabels(at, Date.now())
  if (AGING_FORMATS.includes(format.name) || AGING_FORMATS.includes(hoverFormat?.name)) {
    agingLabels.set(e.requestId, Object.values(labels).join())
    keepFresh($)
  }
  const place = (label: string, isRevealed: boolean) =>
    Box({
      position: 'absolute',
      top: 0,
      right: 1,
      ...(isRevealed && { display: 'none', hover: { display: 'flex' } }),
      children: Text({ dimColor: true, children: label }),
    })
  return Box({
    key: `message:${e.requestId}`,
    flexDirection: 'column',
    children: [
      place(labels.label, visibility === 'hover'),
      ...(labels.hoverLabel ? [place(labels.hoverLabel, true)] : []),
      row,
    ],
  })
}

export const register: Register = (on, options) => {
  readOptions(options)

  on('config.describe', ($, e, next) => {
    if (!e.key.startsWith(CONFIG_PREFIX)) return next(e)
    const field = e.key.slice(CONFIG_PREFIX.length)
    return next({ ...e, isHidden: e.isHidden || isUnused(field) })
  })

  on('session.start', ($, e, next) => {
    $.ui.invalidate('config.describe')
    return next(e)
  })

  if (visibility === 'off') return

  on('session.append', { door: ['prompt', 'response', 'delivery'] }, ($, e, next) => {
    times.set(e.uuid, Date.now())
    return next(e)
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'UserMessage', surface: 'terminal' }, async ($, e, next) => {
    if (!e.props.from && e.props.isExpanded !== isExpanded) {
      isExpanded = e.props.isExpanded
      $.ui.invalidate('ui.render')
    }
    return addTime($, e, await next(e))
  })

  on('ui.render', { component: 'AssistantMessage', surface: 'terminal' }, async ($, e, next) => {
    const row = await next(e)
    return isExpanded ? row : addTime($, e, row)
  })
}
