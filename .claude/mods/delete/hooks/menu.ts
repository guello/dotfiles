import type { ClientKeyEvent, ClientSurface, RenderElement } from 'claude-code'

import type { Preview } from './preview'

export type MenuRow = {
  id: string
  title: string
  project: string
  state: string
  age: string
  size: string
}
export type MenuFilter = {
  query: string
  isAllProjects: boolean
  isBranchOnly: boolean
  id: string
  index: number
  start: number
  offset: number
}
export type MenuProps = MenuFilter & {
  rows: MenuRow[]
  total: number
  label: string
  columns: number
  height: number
  listWidth: number
  previews: Preview[]
  question: string
  asking: string
  notice: string
}
type MenuState = MenuFilter & { isSearching: boolean }

const PAGE_STEP = 100
const PAGE_MARGIN = 50
const PLACEHOLDER = 'type to search'
const CONFIRM = 'enter again to delete'
export const CHROME_ROWS = 9
const STATE_COLORS: Record<string, 'text' | 'warning'> = {
  Working: 'text',
  Running: 'text',
  'Needs input': 'warning',
}
const NAMED_KEY =
  /^(left|right|tab|enter|escape|delete|home|end|insert|clear|wheel\w+|mouse\w*|f\d+)$/

export default function Menu(props: MenuProps, surface: ClientSurface<MenuState>): RenderElement {
  const { Box, Text, Markdown } = surface.elements
  const { rows, total, asking } = props
  const isWide = props.listWidth < props.columns - 4
  let state = surface.state ?? {
    query: props.query,
    isAllProjects: props.isAllProjects,
    isBranchOnly: props.isBranchOnly,
    id: props.id,
    index: props.index,
    start: props.start,
    offset: props.offset,
    isSearching: false,
  }
  const hints = [
    state.isSearching ? '↓ to navigate' : '↑/↓ to navigate',
    rows.length ? 'enter to delete' : '',
    state.isAllProjects ? 'ctrl+a to only show current repo' : 'ctrl+a to show all projects',
    state.isBranchOnly ? 'ctrl+b to show all branches' : 'ctrl+b to only show current branch',
  ]
    .filter(Boolean)
    .join(' · ')
  const visible = Math.max(
    1,
    props.height - CHROME_ROWS + 1 - Math.ceil(hints.length / (props.columns - 4))
  )
  const last = Math.max(0, total - 1)
  const position = rows.findIndex(({ id }) => id === state.id)
  const index = position < 0 ? Math.min(state.index, last) : position + props.offset
  const start = Math.max(
    0,
    Math.min(Math.max(state.start, index - visible + 1), index, total - visible)
  )

  const update = (patch: Partial<MenuState>) => {
    state = { ...state, ...patch }
    surface.setState(state)
  }
  const send = (patch: Partial<MenuState>) => {
    update(patch)
    const { query, isAllProjects, isBranchOnly, id, start, offset } = state
    surface.post({ query, isAllProjects, isBranchOnly, id, start, offset, index: state.index })
  }
  const filter = (patch: Partial<MenuState>) =>
    send({ ...patch, id: '', index: 0, start: 0, offset: 0 })
  const move = (step: number) => {
    if (state.isSearching) return step > 0 ? update({ isSearching: false, start }) : undefined
    const next = Math.max(0, Math.min(last, index + step))
    const top = Math.min(Math.max(start, next - visible + 1), next)
    const offset = Math.max(0, Math.floor((top - PAGE_MARGIN) / PAGE_STEP) * PAGE_STEP)
    send({ id: rows[next - props.offset]?.id ?? '', index: next, start: top, offset })
  }
  const enter = () => {
    update({ isSearching: false, id: rows[index - props.offset]?.id ?? '', index, start })
    const row = rows[index - props.offset]
    const isCurrent =
      props.query === state.query &&
      props.isAllProjects === state.isAllProjects &&
      props.isBranchOnly === state.isBranchOnly
    surface.post({ enter: row && isCurrent ? row.id : '' })
  }

  surface.onKey(({ key, ctrl, meta }: ClientKeyEvent) => {
    const text = key === 'space' ? ' ' : key
    if (key === 'return') return enter()
    if (asking) return send({})
    if (key === 'up' || (ctrl && key === 'p')) return move(-1)
    if (key === 'down' || (ctrl && key === 'n')) return move(1)
    if (key === 'pageup') return move(-visible)
    if (key === 'pagedown') return move(visible)
    if (ctrl && key === 'a') return filter({ isAllProjects: !state.isAllProjects })
    if (ctrl && key === 'b') return filter({ isBranchOnly: !state.isBranchOnly })
    if (ctrl && key === 'u') return filter({ query: '', isSearching: false })
    if (key === 'backspace') {
      if (!state.query) return
      return filter({ query: [...state.query].slice(0, -1).join(''), isSearching: true })
    }
    if (ctrl || meta || NAMED_KEY.test(text)) return
    const query = ((state.isSearching ? state.query : '') + text).replace(/\s+/g, ' ').trimStart()
    if (query) filter({ query, isSearching: true })
  })

  const dim = (children: string) => Text({ dimColor: true, wrap: 'truncate-end', children })
  const shown = rows.slice(
    Math.max(0, start - props.offset),
    Math.max(0, start - props.offset + visible)
  )
  const cell = (width: number, text: string) =>
    Box({
      width,
      flexShrink: 0,
      justifyContent: 'flex-end',
      children: [dim(text || ' ')],
    })
  const items = shown.map((row, offset) => {
    const isSelected = start + offset === index
    const isFocused = isSelected && !state.isSearching
    const color = isFocused ? ({ color: 'suggestion' } as const) : {}
    const stateColor = STATE_COLORS[row.state]
    return Box({
      key: row.id,
      width: props.listWidth,
      children: [
        Box({
          flexGrow: 1,
          flexShrink: 1,
          children: [
            Text({
              ...color,
              wrap: 'truncate-end',
              children: (isSelected ? '❯ ' : '  ') + row.title,
            }),
            ...(row.project
              ? [Text({ dimColor: true, wrap: 'truncate-end', children: '  ' + row.project })]
              : []),
          ],
        }),
        ...(row.id === asking
          ? [Text({ color: 'error', children: '  ' + CONFIRM })]
          : [
              Box({
                width: 13,
                flexShrink: 0,
                justifyContent: 'flex-end',
                children: [
                  Text({
                    ...(stateColor ? { color: stateColor } : { dimColor: true }),
                    children: row.state || ' ',
                  }),
                ],
              }),
              cell(6, row.age),
              cell(9, row.size),
            ]),
      ],
    })
  })
  const search = state.isSearching
    ? [
        Text({ color: 'suggestion', children: '⌕ ' }),
        ...(state.query
          ? [Text({ children: state.query }), Text({ inverse: true, children: ' ' })]
          : [
              Text({ inverse: true, children: PLACEHOLDER.slice(0, 1) }),
              dim(PLACEHOLDER.slice(1)),
            ]),
      ]
    : [dim('⌕ ' + (state.query || PLACEHOLDER))]
  const below = rows.length ? total - start - shown.length : 0
  const footer = asking
    ? dim(props.question + ' · ' + CONFIRM + ' · any other key to cancel')
    : props.notice
      ? Text({
          ...(props.notice.startsWith("Couldn't") ? { color: 'error' } : { dimColor: true }),
          wrap: 'truncate-end',
          children: props.notice,
        })
      : Text({ dimColor: true, children: hints })
  const drawMessage = (role: string, text: string, width: number) =>
    Box({
      width,
      flexShrink: 0,
      marginTop: 1,
      ...(role === 'user' ? { backgroundColor: 'userMessageBackground' } : {}),
      children: [
        Box({
          width: 2,
          flexShrink: 0,
          children: [role === 'user' ? dim('❯') : Text({ color: 'text', children: '⏺' })],
        }),
        Box({
          width: width - 2,
          flexDirection: 'column',
          children: [
            role === 'user' ? Text({ color: 'text', children: text }) : Markdown({ text }),
          ],
        }),
      ],
    })
  const list = Box({
    flexDirection: 'column',
    width: props.listWidth,
    flexShrink: 0,
    children: [
      Box({
        children: [
          Text({ bold: true, children: 'Delete session' }),
          Text({
            bold: true,
            dimColor: true,
            children: total ? ' (' + (index + 1) + ' of ' + total + ')' : '',
          }),
        ],
      }),
      dim(' '),
      Box({ children: search }),
      ...(props.label ? [dim('  ' + props.label)] : []),
      dim(start > 0 ? '  ↑ ' + start + ' more' : ' '),
      ...(items.length
        ? items
        : [
            dim(
              state.query
                ? 'No sessions match "' + state.query + '".'
                : state.isAllProjects
                  ? 'No sessions yet'
                  : 'No sessions in this project yet'
            ),
          ]),
      ...(below > 0 ? [dim('  ↓ ' + below + ' more')] : []),
    ],
  })
  const selected = rows[index - props.offset]
  const { title, detail, messages } = props.previews.find(({ id }) => id === selected?.id) ?? {
    title: selected?.title ?? '',
    detail: '',
    messages: null,
  }
  const previewWidth = props.columns - props.listWidth - 8
  const previewHeight = props.height - 7
  const preview = Box({
    flexDirection: 'column',
    width: previewWidth,
    flexShrink: 0,
    marginLeft: 4,
    children: [
      Text({ bold: true, wrap: 'truncate-end', children: title || ' ' }),
      dim(detail || ' '),
      Box({
        flexDirection: 'column',
        justifyContent: 'flex-end',
        height: previewHeight,
        overflow: 'hidden',
        children: [
          Box({
            flexDirection: 'column',
            flexShrink: 0,
            minHeight: previewHeight,
            children: messages?.length
              ? messages.map(({ role, text }) => drawMessage(role, text, previewWidth))
              : [
                  Box({
                    marginTop: 1,
                    children: [dim(messages && selected ? 'No messages' : ' ')],
                  }),
                ],
          }),
        ],
      }),
    ],
  })
  return Box({
    flexDirection: 'column',
    height: props.height,
    children: [
      Text({ wrap: 'truncate-end', children: '▔'.repeat(props.columns) }),
      Box({ paddingX: 2, flexGrow: 1, children: isWide ? [list, preview] : [list] }),
      Box({ paddingX: 2, flexShrink: 0, children: [footer] }),
    ],
  })
}
