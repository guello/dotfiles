import type { ClientElements, RenderChildren, RenderElement, TextProps } from 'claude-code'

const GUTTER = '  ⎿  '
const ECHO_MARK = '!! '
export const MARK_COLOR = 'bashBorder'
const ECHO_BACKGROUND = 'bashMessageBackgroundColor'
const NO_OUTPUT = '(Bash completed with no output)'
const NO_OUTPUT_FAILED = '(No output)'
const EXIT = 'Exit code '
const PROMPT = '$ '
const STORED = /^<bash-(stdout|stderr)>([\s\S]*)<\/bash-\1>$/
const FENCED = /^\n?(`{3,})\n([\s\S]*)\n\1(\nExit code \d+)?$/
const SGR = /\x1b\[([\d;]*)m/
const ALL_SGR = /\x1b\[[\d;]*m/g
const OTHER_ESCAPES = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[\d;?]*[A-Za-ln-z]|\x1b[^[\]]/g
const CONTROLS = /[\x00-\x08\x0b-\x1a\x1c-\x1f\x7f]/g

type Style = Pick<
  TextProps,
  | 'color'
  | 'backgroundColor'
  | 'bold'
  | 'dimColor'
  | 'italic'
  | 'underline'
  | 'strikethrough'
  | 'inverse'
>

const hex = (...values: number[]) =>
  '#' +
  values.map(value => Math.max(0, Math.min(255, value)).toString(16).padStart(2, '0')).join('')

const palette = (index: number) => 'ansi256(' + index + ')'

function paint(style: Style, key: 'color' | 'backgroundColor', color: string) {
  style[key] = color
  if (key === 'color') delete style.dimColor
}

function apply(style: Style, codes: number[], reset: Style): Style {
  let next: Style = { ...style }
  for (let i = 0; i < codes.length; i++) {
    const code = codes[i] ?? 0
    if (code === 0) next = { ...reset }
    else if (code === 1) next.bold = true
    else if (code === 2) next.dimColor = true
    else if (code === 3) next.italic = true
    else if (code === 4) next.underline = true
    else if (code === 7) next.inverse = true
    else if (code === 9) next.strikethrough = true
    else if (code === 22) {
      delete next.bold
      delete next.dimColor
    } else if (code === 23) delete next.italic
    else if (code === 24) delete next.underline
    else if (code === 27) delete next.inverse
    else if (code === 29) delete next.strikethrough
    else if (code >= 30 && code <= 37) paint(next, 'color', palette(code - 30))
    else if (code >= 90 && code <= 97) paint(next, 'color', palette(code - 82))
    else if (code === 39) {
      if (reset.color) next.color = reset.color
      else delete next.color
    } else if (code >= 40 && code <= 47) paint(next, 'backgroundColor', palette(code - 40))
    else if (code >= 100 && code <= 107) paint(next, 'backgroundColor', palette(code - 92))
    else if (code === 49) delete next.backgroundColor
    else if (code === 38 || code === 48) {
      const key = code === 38 ? 'color' : 'backgroundColor'
      const [mode, a, b, c] = codes.slice(i + 1, i + 5)
      if (mode === 5 && a !== undefined) {
        paint(next, key, palette(a))
        i += 2
      } else if (mode === 2 && a !== undefined && b !== undefined && c !== undefined) {
        paint(next, key, hex(a, b, c))
        i += 4
      }
    }
  }
  return next
}

export function segments(text: string, base: Style = {}, reset: Style = {}) {
  const clean = text.replace(/\r\n/g, '\n').replace(OTHER_ESCAPES, '').replace(CONTROLS, '')
  const parts = clean.split(SGR)
  const result: { text: string; style: Style }[] = []
  let style: Style = base
  parts.forEach((part, i) => {
    if (i % 2 === 1) style = apply(style, part === '' ? [0] : part.split(';').map(Number), reset)
    else if (part) result.push({ text: part, style })
  })
  return result
}

function joined(stdout: string, stderr: string) {
  return [stdout, stderr]
    .map(text => text.replace(/\n+$/, ''))
    .filter(Boolean)
    .join('\n')
}

export function stored(exitCode: number, stdout: string, stderr: string) {
  const output = joined(stdout, stderr)
  if (exitCode !== 0 && output) return '<bash-stderr>' + output + '</bash-stderr>'
  return (
    '<bash-stdout>' + (output || (exitCode === 0 ? NO_OUTPUT : NO_OUTPUT_FAILED)) + '</bash-stdout>'
  )
}

export function plain(exitCode: number, stdout: string, stderr: string, command: string) {
  const body =
    joined(stdout, stderr)
      .replace(/\r\n/g, '\n')
      .replace(OTHER_ESCAPES, '')
      .replace(ALL_SGR, '')
      .replace(CONTROLS, '') || (exitCode === 0 ? NO_OUTPUT : NO_OUTPUT_FAILED)
  const output = PROMPT + command.replace(/\s*\n\s*/g, ' ') + '\n' + body
  const longest = Math.max(0, ...Array.from(output.matchAll(/`+/g), match => match[0].length))
  const fence = '`'.repeat(Math.max(3, longest + 1))
  return (
    '\n' + fence + '\n' + output + '\n' + fence + (exitCode === 0 ? '' : '\n' + EXIT + exitCode)
  )
}

function parse(text: string) {
  const [, stream, rich] = STORED.exec(text) ?? []
  if (stream && rich !== undefined) return { output: rich, isError: stream === 'stderr' }
  const [whole, , body, exit] = FENCED.exec(text) ?? []
  if (!whole || !body?.startsWith(PROMPT)) return null
  const lineEnd = body.indexOf('\n')
  if (lineEnd < 0) return null
  const output = body.slice(lineEnd + 1)
  const command = body.slice(PROMPT.length, lineEnd)
  return { output, command, isError: exit !== undefined && output !== NO_OUTPUT_FAILED }
}

export function draw(
  { Box, Text }: Pick<ClientElements, 'Box' | 'Text'>,
  text: string
): RenderElement | null {
  const parsed = parse(text)
  if (!parsed) return null
  const { output, isError } = parsed
  const command = 'command' in parsed ? parsed.command : undefined
  const base: Style = isError ? { color: 'error' } : { dimColor: true }
  const children: RenderChildren = segments(output, base, isError ? base : {}).map(
    ({ text, style }) => Text({ ...style, children: text })
  )
  return Box({
    flexDirection: 'row',
    children: [
      Text({ dimColor: true, children: GUTTER }),
      Box({
        flexShrink: 1,
        flexDirection: 'column',
        children: command
          ? [Text({ color: 'text', children: command }), Text({ children })]
          : Text({ children }),
      }),
    ],
  })
}

export function drawRun(
  elements: Pick<ClientElements, 'Box' | 'Text'>,
  command: string,
  text: string
): RenderElement | null {
  const output = draw(elements, text)
  if (!output) return null
  const { Box, Text } = elements
  return Box({
    flexDirection: 'column',
    marginTop: 1,
    children: [
      Box({
        backgroundColor: ECHO_BACKGROUND,
        children: [
          Text({ color: MARK_COLOR, children: ECHO_MARK }),
          Text({ color: 'text', children: command }),
        ],
      }),
      output,
    ],
  })
}
