import type { EngineInterface, Register, RenderElement, RenderInput, Timer } from 'claude-code'

import { type Format, formatTime } from './format'

const REFRESH_MS = 30_000
const PLACEHOLDER = 'placeholder'
const PRINT_TIMES = 'print "$1 $2\\n" if /"uuid":"([0-9a-f-]{36})","timestamp":"([^"]+)"/'

type MessageInput = RenderInput<'UserMessage' | 'AssistantMessage', 'terminal'>

const times = new Map<string, number>()
const labels = new Map<string, string>()
let format: Format = 'short'
let isHoverOnly = false
let loadedPath: string | undefined
let timer: Timer | undefined
let isExpanded = false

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
    for (const [id, label] of labels) {
      const at = times.get(id)
      if (at === undefined || formatTime(at, now, format) === label) continue
      labels.clear()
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
  const label = formatTime(at, Date.now(), format)
  if (format === 'relative') {
    labels.set(e.requestId, label)
    keepFresh($)
  }
  return Box({
    key: `message:${e.requestId}`,
    flexDirection: 'column',
    children: [
      Box({
        position: 'absolute',
        top: 0,
        right: 1,
        ...(isHoverOnly && { display: 'none', hover: { display: 'flex' } }),
        children: Text({ dimColor: true, children: label }),
      }),
      row,
    ],
  })
}

export const register: Register = (on, options) => {
  if (options?.format === 'relative' || options?.format === 'full') format = options.format
  isHoverOnly = options?.visibility === 'hover'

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
