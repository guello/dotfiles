import type {
  ClientElements,
  EngineInterface,
  PromptAutocompleteSuggestion,
  PromptBox,
  RenderElement,
} from 'claude-code'

const INDENT = 4
const LABEL_GAP = 3
const ELLIPSIS_GAP = 2
const MAX_LABEL_SHARE = 0.4

type Band = { maxRows: number; columns: number }

let rows: PromptAutocompleteSuggestion[] = []
let chosen = 0
let isWanted = false
let isDrawn = false

function close($: EngineInterface) {
  isDrawn = false
  if (!rows.length) return
  rows = []
  $.ui.invalidate('ui.render')
}

export function openRecent($: EngineInterface, found: PromptAutocompleteSuggestion[]) {
  if (!isWanted) return
  rows = found
  chosen = 0
  $.ui.invalidate('ui.render')
}

export function followPrompt($: EngineInterface, box: PromptBox, head: RegExp) {
  const isEmpty = head.exec(box.text)?.[0] === box.text && box.cursor === box.text.length
  if (isEmpty === isWanted) return false
  isWanted = isEmpty
  if (!isEmpty) close($)
  return isEmpty
}

export function hideRecent() {
  isDrawn = false
}

export function drawRecent(
  { Box, Text }: Pick<ClientElements, 'Box' | 'Text'>,
  { maxRows, columns }: Band
): RenderElement | null {
  const visible = Math.min(rows.length, maxRows)
  isDrawn = visible > 0
  if (!isDrawn) return null
  const start = Math.max(0, Math.min(chosen - Math.floor(visible / 2), rows.length - visible))
  const longest = Math.max(...rows.map(({ label = '' }) => label.length))
  const width = Math.min(longest + LABEL_GAP, Math.floor(columns * MAX_LABEL_SHARE))
  return Box({
    flexDirection: 'column',
    children: rows.slice(start, start + visible).map(({ text, label, description }, offset) => {
      const isChosen = start + offset === chosen
      const color = isChosen ? 'suggestion' : 'inactive'
      return Box({
        key: String(start + offset),
        children: [
          Box({
            width: INDENT,
            flexShrink: 0,
            children: [Text({ color, children: isChosen ? '  ❯ ' : ' ' })],
          }),
          Box({
            width,
            flexShrink: 0,
            paddingRight: ELLIPSIS_GAP,
            children: [Text({ color, wrap: 'truncate-end', children: label ?? text })],
          }),
          Text({ color, wrap: 'truncate-end', children: description ?? '' }),
        ],
      })
    }),
  })
}

export function pressRecent($: EngineInterface, key: string, command: string) {
  if (!isDrawn) return false
  if (key === 'escape') {
    close($)
    return true
  }
  if (key === 'up' || key === 'down') {
    const step = key === 'down' ? 1 : -1
    chosen = (chosen + step + rows.length) % rows.length
    $.ui.invalidate('ui.render')
    return true
  }
  const row = rows[chosen]
  if (!row) return false
  close($)
  void $.prompt.fill({ text: command + row.text })
  return true
}
