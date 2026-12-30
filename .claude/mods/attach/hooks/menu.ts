import type { ClientKeyEvent, ClientSurface, RenderElement } from 'claude-code'

import type { Message } from './preview'

export type MenuRow = {
  id: string
  title: string
  project: string
  state: string
  age: string
  messages: Message[]
}
export type MenuProps = {
  rows: MenuRow[]
  columns: number
  height: number
  listWidth: number
  notice: string
  isMoving: boolean
  askedId: string
}
type MenuState = { query: string; id: string; asking: string }

const CHROME_ROWS = 9
const WAITING = 'Needs input'
const NAMED_KEY =
  /^(left|right|tab|enter|escape|delete|home|end|insert|clear|pageup|pagedown|wheel\w+|mouse\w*|f\d+)$/

export default function Menu(props: MenuProps, surface: ClientSurface<MenuState>): RenderElement {
  const { Box, Text, Markdown } = surface.elements
  const { columns, height, listWidth, notice, isMoving } = props
  const state = surface.state ?? { query: '', id: props.askedId, asking: props.askedId }
  const query = state.query.trim().toLowerCase()
  const rows = props.rows.filter(({ title }) => title.toLowerCase().includes(query))
  const index = Math.max(
    0,
    rows.findIndex(({ id }) => id === state.id)
  )
  const selected = rows[index]
  const visible = Math.max(1, height - CHROME_ROWS)
  const start = Math.max(0, index - visible + 1)
  const below = rows.length - start - visible

  const update = (patch: Partial<MenuState>) => surface.setState({ ...state, asking: '', ...patch })
  const move = (step: number) =>
    update({ id: rows[Math.max(0, Math.min(rows.length - 1, index + step))]?.id ?? '' })
  const enter = () => {
    if (!selected) return
    if (selected.state === WAITING && state.asking !== selected.id)
      return update({ id: selected.id, asking: selected.id })
    update({ id: selected.id })
    surface.post({ enter: selected.id, isConfirmed: state.asking === selected.id })
  }

  surface.onKey(({ key, ctrl, meta }: ClientKeyEvent) => {
    if (isMoving) return
    if (key === 'return') return enter()
    if (key === 'up' || (ctrl && key === 'p')) return move(-1)
    if (key === 'down' || (ctrl && key === 'n')) return move(1)
    if (ctrl && key === 'u') return update({ query: '' })
    if (key === 'backspace') return update({ query: [...state.query].slice(0, -1).join('') })
    if (ctrl || meta || NAMED_KEY.test(key)) return
    update({ query: (state.query + (key === 'space' ? ' ' : key)).trimStart() })
  })

  const dim = (children: string) => Text({ dimColor: true, wrap: 'truncate-end', children })
  const items = rows.slice(start, start + visible).map(row => {
    const isSelected = row.id === selected?.id
    return Box({
      key: row.id,
      width: listWidth,
      children: [
        Box({
          flexGrow: 1,
          flexShrink: 1,
          children: [
            Text({
              ...(isSelected ? { color: 'suggestion' as const } : {}),
              wrap: 'truncate-end',
              children: (isSelected ? '❯ ' : '  ') + row.title,
            }),
            ...(row.project ? [dim('  ' + row.project)] : []),
          ],
        }),
        Box({
          width: 13,
          flexShrink: 0,
          justifyContent: 'flex-end',
          children: [
            row.state === WAITING
              ? Text({ color: 'warning', children: row.state })
              : dim(row.state),
          ],
        }),
        Box({ width: 6, flexShrink: 0, justifyContent: 'flex-end', children: [dim(row.age)] }),
      ],
    })
  })
  const list = Box({
    flexDirection: 'column',
    width: listWidth,
    flexShrink: 0,
    children: [
      Box({
        children: [
          Text({ bold: true, children: 'Attach session' }),
          Text({
            bold: true,
            dimColor: true,
            children: rows.length ? ' (' + (index + 1) + ' of ' + rows.length + ')' : '',
          }),
        ],
      }),
      dim(' '),
      state.query ? Text({ children: '⌕ ' + state.query }) : dim('⌕ type to search'),
      dim(start > 0 ? '  ↑ ' + start + ' more' : ' '),
      ...(items.length ? items : [dim('No sessions match "' + state.query + '".')]),
      ...(below > 0 ? [dim('  ↓ ' + below + ' more')] : []),
    ],
  })
  const previewWidth = columns - listWidth - 8
  const messages = selected?.messages ?? []
  const preview = Box({
    flexDirection: 'column',
    width: previewWidth,
    flexShrink: 0,
    marginLeft: 4,
    children: [
      Text({ bold: true, wrap: 'truncate-end', children: selected?.title ?? ' ' }),
      Box({
        flexDirection: 'column',
        justifyContent: 'flex-end',
        height: height - 6,
        overflow: 'hidden',
        children: [
          Box({
            flexDirection: 'column',
            flexShrink: 0,
            minHeight: height - 6,
            children: messages.length
              ? messages.map(({ role, text }) =>
                  Box({
                    marginTop: 1,
                    flexShrink: 0,
                    ...(role === 'user'
                      ? { backgroundColor: 'userMessageBackground' as const }
                      : {}),
                    children: [
                      Box({
                        width: 2,
                        flexShrink: 0,
                        children: [dim(role === 'user' ? '❯' : '⏺')],
                      }),
                      Box({
                        width: previewWidth - 2,
                        flexDirection: 'column',
                        children: [role === 'user' ? Text({ children: text }) : Markdown({ text })],
                      }),
                    ],
                  })
                )
              : [dim(selected ? 'No messages' : ' ')],
          }),
        ],
      }),
    ],
  })
  const isAsking = selected !== undefined && state.asking === selected.id
  const footer = notice
    ? Text({ children: notice })
    : isAsking
      ? Text({
          color: 'warning',
          children: 'Its open question will be lost · enter again to attach',
        })
      : dim('↑/↓ to navigate · enter to attach · esc to close')
  return Box({
    flexDirection: 'column',
    height,
    children: [
      Text({ wrap: 'truncate-end', children: '▔'.repeat(columns) }),
      Box({
        paddingX: 2,
        flexGrow: 1,
        children: listWidth < columns - 4 ? [list, preview] : [list],
      }),
      Box({ paddingX: 2, flexShrink: 0, children: [footer] }),
    ],
  })
}
