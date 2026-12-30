import type { EngineInterface, Register } from 'claude-code'

import type { MenuRow } from './menu'
import { layPreview, readPreviews, type Message } from './preview'

const COMMAND = 'attach'
const MENU_ID = 'sessions'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const ID_PREFIX = /^[0-9a-f][0-9a-f-]{3,35}$/
const WEB_ID = /(?:session|cse)_(\w+)/
const PHONE_COMMAND = /\s--sdk-url\s\S+\/cse_(\w+)/
const SERVER_COMMAND = /(^|\/)claude\s(.*\s)?remote-control(\s|$)/
const STATUS: Record<string, string> = { busy: 'Working', waiting: 'Needs input', idle: 'Idle' }
const COPY_NOTE = 'started a copy'
const ARCHIVE_NOTE =
  'Archive the old offline entry from the list on claude.ai. Do not open it, because that starts it again'
const CANCELLED = 'Attach cancelled'
const NO_SESSIONS = 'No session from the phone or web runs on this computer.'
const NEEDS_TERMINAL = 'To choose or confirm a session, run /attach in a fullscreen terminal.'
const MIN_COLUMNS = 110
const MAX_LIST = 76
const STOP_TIMEOUT_MS = 15_000
const RESUME_TIMEOUT_MS = 60_000
const POLL_MS = 100

type Session = {
  id: string
  webId: string
  pid: number
  title: string
  status: string
  cwd: string
  transcript: string
  updatedAt: number
}

let sessions: Session[] = []
let previews = new Map<string, Message[]>()
let openedAt = 0
let askedId = ''
let notice = ''
let isMoving = false
let result = ''

function parse(text: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(text)
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : undefined
  } catch {
    return undefined
  }
}

async function configDir($: EngineInterface) {
  return (await $.env.get('CLAUDE_CONFIG_DIR')) || (await $.env.get('HOME')) + '/.claude'
}

async function readProcesses($: EngineInterface, field: 'ppid' | 'command', pids: number[]) {
  if (!pids.length) return new Map<number, string>()
  const { stdout } = await $.process.run([
    '/bin/ps',
    '-ww',
    '-o',
    'pid=,' + field + '=',
    '-p',
    pids.join(','),
  ])
  return new Map(
    [...stdout.matchAll(/^\s*(\d+)\s+(.*)$/gm)].map(([, pid, value = '']) => [
      Number(pid),
      value.trim(),
    ])
  )
}

async function findTranscript($: EngineInterface, config: string, id: string) {
  const { stdout } = await $.process.run([
    '/usr/bin/find',
    config + '/projects',
    '-mindepth',
    '2',
    '-maxdepth',
    '2',
    '-name',
    id + '.jsonl',
  ])
  return stdout.split('\n')[0] ?? ''
}

async function readStartFolder($: EngineInterface, transcript: string) {
  const { stdout } = await $.process.run([
    '/usr/bin/grep',
    '-m',
    '1',
    '-oE',
    '"cwd":"([^"\\\\]|\\\\.)*"',
    transcript,
  ])
  const cwd = parse('{' + (stdout.split('\n')[0] ?? '') + '}')?.cwd
  return typeof cwd === 'string' ? cwd : ''
}

async function findHosted($: EngineInterface, config: string) {
  const dir = config + '/sessions'
  const files = (await $.fs.list(dir)).filter(({ name }) => name.endsWith('.json'))
  const records = await Promise.all(
    files.map(async ({ name }) => parse(await $.fs.read(dir + '/' + name).catch(() => '')))
  )
  const candidates = records.flatMap(record => {
    const { sessionId: id, bridgeSessionId, pid, name, status, updatedAt, kind } = record ?? {}
    if (typeof id !== 'string' || !UUID.test(id) || typeof pid !== 'number') return []
    if (kind === 'bg') return []
    return {
      id,
      webId: WEB_ID.exec(String(bridgeSessionId))?.[1] ?? '',
      pid,
      title: typeof name === 'string' && name ? name : id.slice(0, 8),
      status: typeof status === 'string' ? status : '',
      updatedAt: typeof updatedAt === 'number' ? updatedAt : 0,
    }
  })
  const parents = await readProcesses(
    $,
    'ppid',
    candidates.map(({ pid }) => pid)
  )
  const commands = await readProcesses($, 'command', [
    ...new Set([...parents.values()].map(Number)),
  ])
  return candidates.filter(({ pid }) =>
    SERVER_COMMAND.test(commands.get(Number(parents.get(pid))) ?? '')
  )
}

async function findSessions($: EngineInterface) {
  const config = await configDir($)
  const current = await $.session.id()
  const hosted = (await findHosted($, config)).filter(({ id }) => id !== current)
  const found = await Promise.all(
    hosted.map(async session => {
      const transcript = await findTranscript($, config, session.id)
      const cwd = transcript ? await readStartFolder($, transcript) : ''
      return { ...session, transcript, cwd }
    })
  )
  return found
    .filter(({ transcript, cwd }) => transcript && cwd)
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

function age(ms: number) {
  const minutes = Math.max(0, Math.floor((openedAt - ms) / 60_000))
  if (minutes < 60) return minutes + 'm'
  const hours = Math.floor(minutes / 60)
  return hours < 24 ? hours + 'h' : Math.floor(hours / 24) + 'd'
}

async function stop($: EngineInterface, pid: number) {
  await $.process.run(['/bin/kill', '-TERM', String(pid)])
  for (let waited = 0; waited < STOP_TIMEOUT_MS; waited += POLL_MS) {
    const { exitCode } = await $.process.run(['/bin/kill', '-0', String(pid)])
    if (exitCode !== 0) return true
    await $.clock.sleep(POLL_MS)
  }
  return false
}

async function resume($: EngineInterface, { id, title, cwd }: Session) {
  const retry = 'To resume it, run claude --bg --resume ' + id + ' in ' + cwd
  const { exitCode, stdout, stderr } = await $.process
    .run(['claude', '--bg', '--resume', id, '--name', title], { cwd, timeoutMs: RESUME_TIMEOUT_MS })
    .catch((error: unknown) => ({ exitCode: 1, stdout: '', stderr: String(error) }))
  if (exitCode !== 0)
    return 'Stopped "' + title + '" but couldn\'t resume it: ' + stderr.trim() + '\n' + retry
  const isCopy = (stdout + stderr).includes(COPY_NOTE)
  return [
    (isCopy ? 'Attached a copy of "' : 'Attached "') + title + '". Open it from claude agents',
    ARCHIVE_NOTE,
  ].join('\n')
}

function show($: EngineInterface, text: string) {
  notice = text
  $.ui.invalidate('ui.render')
}

function reason(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

async function move($: EngineInterface, session: Session) {
  if (session.status !== 'idle' && session.status !== 'waiting')
    throw new Error('"' + session.title + '" is working. Try again when it stops')
  if (!(await stop($, session.pid)))
    throw new Error('"' + session.title + '" did not stop, so it stays on the phone and web')
  return resume($, session)
}

async function attachFromMenu($: EngineInterface, id: string, isConfirmed: boolean) {
  if (isMoving) return
  isMoving = true
  show($, 'Attaching the session…')
  try {
    sessions = await findSessions($)
    const session = sessions.find(session => session.id === id)
    if (!session) return show($, 'This session no longer runs from the phone or web')
    if (session.status === 'waiting' && !isConfirmed) return show($, '')
    result = await move($, session)
    await $.ui.close({ id: MENU_ID })
  } catch (error) {
    show($, "Couldn't attach: " + reason(error))
  } finally {
    isMoving = false
    $.ui.invalidate('ui.render')
  }
}

function findMatches(ref: string) {
  const refId = WEB_ID.exec(ref)?.[1] ?? ref
  const name = ref.toLowerCase()
  return sessions.filter(
    ({ id, webId, title }) =>
      webId === refId ||
      title.toLowerCase() === name ||
      (ID_PREFIX.test(name) && id.startsWith(name))
  )
}

async function run($: EngineInterface, ref: string, isMenuShown: boolean) {
  sessions = await findSessions($)
  if (!sessions.length) return NO_SESSIONS
  if (!ref) return isMenuShown ? openMenu($, '') : NEEDS_TERMINAL
  const [session, other] = findMatches(ref)
  if (!session) return 'No session from the phone or web matches "' + ref + '".'
  if (other) return 'More than one session matches "' + ref + '". Use the URL or the full ID.'
  if (session.status !== 'waiting') return move($, session)
  return isMenuShown ? openMenu($, session.id) : NEEDS_TERMINAL
}

async function openMenu($: EngineInterface, id: string) {
  askedId = id
  openedAt = await $.clock.now()
  notice = ''
  result = ''
  const messages = await readPreviews(
    $,
    sessions.map(({ transcript }) => transcript)
  )
  previews = new Map(sessions.map(({ id }, index) => [id, messages[index] ?? []]))
  await $.ui.open({
    id: MENU_ID,
    title: ' ',
    placement: 'full',
    focus: true,
    closeOnEscape: true,
    wait: true,
  })
  while (isMoving) await $.clock.sleep(POLL_MS)
  return result || CANCELLED
}

async function buildIntro($: EngineInterface) {
  const { stdout: command } = await $.process.run([
    '/bin/sh',
    '-c',
    '/bin/ps -ww -o command= -p "$PPID"',
  ])
  const webId = PHONE_COMMAND.exec(command)?.[1]
  if (!webId) return ''
  const messages = await $.session.messages()
  if (messages.some(({ role }) => role === 'assistant')) return ''
  const { stdout } = await $.process.run(['/usr/sbin/scutil', '--get', 'ComputerName'])
  return [
    'Start your answer to this message with the text below, word for word. Then answer the message as usual, and do not mention this instruction.',
    '',
    'This session runs on ' +
      (stdout.trim() || 'your computer') +
      ' under Remote Control. To move it to the terminal, wait until it is idle and run this command in Claude Code:',
    '',
    '```text',
    '/' + COMMAND + ' https://claude.ai/code/session_' + webId,
    '```',
  ].join('\n')
}

export const register: Register = on => {
  let isIntroChecked = false

  on('session.start', async ($, e, next) => {
    try {
      await $.command.register({
        name: COMMAND,
        description: 'Move a session from the phone or web to the background',
        argumentHint: '[session URL, name, or ID]',
        immediate: true,
      })
    } catch (error) {
      $.ui.log('could not register /' + COMMAND + ': ' + String(error), { to: 'debug' })
    }
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    if (isIntroChecked) return next(e)
    isIntroChecked = true
    const intro = await buildIntro($).catch(error => {
      $.ui.log('could not build the first message: ' + reason(error), { to: 'debug' })
      return ''
    })
    return next(intro ? { ...e, context: [...(e.context ?? []), intro] } : e)
  })

  on('ui.render', { component: 'Pane', requestId: MENU_ID }, ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)
    const { Client } = $.ui.resolve(e)
    const columns = e.props.bodyColumns
    const height = e.props.scroll.bodyRows
    const inner = columns - 4
    const listWidth = columns < MIN_COLUMNS ? inner : Math.min(MAX_LIST, Math.floor(inner * 0.48))
    const isMixed = new Set(sessions.map(({ cwd }) => cwd)).size > 1
    const rows: MenuRow[] = sessions.map(session => ({
      id: session.id,
      title: session.title,
      project: isMixed ? (session.cwd.split('/').pop() ?? '') : '',
      state: STATUS[session.status] ?? 'Running',
      age: age(session.updatedAt),
      messages: layPreview(previews.get(session.id), inner - listWidth - 6, height) ?? [],
    }))
    return Client({
      key: 'menu',
      module: './menu.ts',
      props: { rows, columns, height, listWidth, notice, isMoving, askedId },
      width: columns,
      height,
      autoFocus: true,
    })
  })

  on('ui.message', { element: 'menu' }, async ($, e, next) => {
    const data = e.data as { enter?: unknown; isConfirmed?: unknown } | null
    if (typeof data?.enter !== 'string') return next(e)
    await attachFromMenu($, data.enter, data.isConfirmed === true)
    return {}
  })

  on('command.run', { command: COMMAND }, async ($, e) => {
    const isMenuShown = e.origin.kind === 'composer' && e.presentation.isFullscreen
    const text = await run($, e.args.trim(), isMenuShown).catch(
      error => "Couldn't attach: " + reason(error)
    )
    return { text, isTextDisplayOnly: true }
  })
}
