import type { EngineInterface, Register } from 'claude-code'

const TOKEN = /^[("'`[]*#/
const REFERENCE = /(?<![^\s("'`[])#([a-z0-9][\w-]*)/gi
const PLAIN_NAME = /^[a-z0-9][\w-]*$/i
const SHORT_ID = 8
const MAX_ROWS = 8
const CACHE_MS = 3000

type Session = {
  id: string
  name: string
  transcript: string
  status: string
  cwd: string
  date: string
  pid?: number
}

type LiveRecord = {
  pid?: number
  sessionId?: string
  name?: string
  cwd?: string
  status?: string
  entrypoint?: string
  updatedAt?: number
}

let cache: { sessions: Session[]; readAt: number } | undefined

async function locations($: EngineInterface) {
  const home = (await $.env.get('HOME')) ?? ''
  const config = (await $.env.get('CLAUDE_CONFIG_DIR')) || home + '/.claude'
  const state = (await $.env.get('XDG_STATE_HOME')) || home + '/.local/state'
  return { home, registry: config + '/sessions', index: state + '/name-session/index.tsv' }
}

async function readRecord($: EngineInterface, path: string) {
  try {
    return JSON.parse(await $.fs.read(path)) as LiveRecord
  } catch {
    return undefined
  }
}

async function readLive($: EngineInterface, registry: string) {
  const entries = await $.fs.list(registry).catch(() => [])
  const files = entries.filter(entry => entry.kind === 'file' && entry.name.endsWith('.json'))
  const records = await Promise.all(files.map(file => readRecord($, registry + '/' + file.name)))
  return records.flatMap((record): Session[] =>
    record?.pid && record.sessionId && record.name && !record.entrypoint?.startsWith('sdk-')
      ? [
          {
            id: record.sessionId,
            name: record.name,
            transcript: '',
            status: record.status ?? 'running',
            cwd: record.cwd ?? '',
            date: new Date(record.updatedAt ?? 0).toISOString(),
            pid: record.pid,
          },
        ]
      : []
  )
}

async function readPast($: EngineInterface, index: string) {
  const text = await $.fs.read(index).catch(() => '')
  return text
    .split('\n')
    .slice(1)
    .flatMap((line): Session[] => {
      const [name, id, harness, date, transcript] = line.split('\t')
      const status = harness === 'claude' ? 'ended' : harness
      return name && id && status && date && transcript
        ? [{ id, name, transcript, status, cwd: '', date }]
        : []
    })
}

async function readSessions($: EngineInterface) {
  const { registry, index } = await locations($)
  const [live, past, self] = await Promise.all([
    readLive($, registry),
    readPast($, index),
    $.session.id(),
  ])
  const sessions = new Map(past.map(session => [session.id, session]))
  for (const session of live) {
    const transcript = sessions.get(session.id)?.transcript ?? ''
    sessions.set(session.id, { ...session, transcript })
  }
  sessions.delete(self)
  return [...sessions.values()].sort(
    (a, b) => Number(!!b.pid) - Number(!!a.pid) || b.date.localeCompare(a.date)
  )
}

async function cachedSessions($: EngineInterface, signal: AbortSignal) {
  const now = await $.clock.now()
  if (cache && now - cache.readAt < CACHE_MS) return cache.sessions
  const sessions = await readSessions($)
  if (!signal.aborted) cache = { sessions, readAt: now }
  return sessions
}

async function isReadable($: EngineInterface, session: Session) {
  return !!session.pid || $.fs.exists(session.transcript).catch(() => false)
}

function search(sessions: Session[], query: string) {
  const prefixed: Session[] = []
  const included: Session[] = []
  for (const session of sessions) {
    const name = session.name.toLowerCase()
    if (name.startsWith(query) || session.id.startsWith(query)) prefixed.push(session)
    else if (name.includes(query)) included.push(session)
  }
  return [...prefixed, ...included]
}

function reference(session: Session, sessions: Session[]) {
  const isUnique = sessions.every(
    ({ id, name }) => id === session.id || name.toLowerCase() !== session.name.toLowerCase()
  )
  return (
    '#' + (isUnique && PLAIN_NAME.test(session.name) ? session.name : session.id.slice(0, SHORT_ID))
  )
}

async function suggest($: EngineInterface, token: string, signal: AbortSignal) {
  const { home } = await locations($)
  const sessions = await cachedSessions($, signal)
  const mark = token.indexOf('#')
  const rows = []
  for (const session of search(sessions, token.slice(mark + 1).toLowerCase())) {
    if (rows.length === MAX_ROWS) break
    if (!(await isReadable($, session))) continue
    const place = session.pid ? session.cwd.replace(home, '~') : session.date.slice(0, 10)
    rows.push({
      text: token.slice(0, mark) + reference(session, sessions) + ' ',
      label: '#' + session.name,
      description: session.status + ' · ' + place,
    })
  }
  return rows
}

function matches(session: Session, target: string) {
  return (
    session.name.toLowerCase() === target ||
    session.id === target ||
    (target.length >= SHORT_ID && session.id.startsWith(target))
  )
}

async function isRunning($: EngineInterface, session: Session) {
  if (!session.pid) return false
  const { exitCode } = await $.process.run(['/bin/ps', '-p', String(session.pid)])
  return exitCode === 0
}

async function describe($: EngineInterface, target: string, session: Session) {
  const isLive = await isRunning($, session)
  const name = JSON.stringify(session.name)
  const facts = [
    'session id ' + session.id,
    'status ' + (session.pid && !isLive ? 'ended' : session.status),
    session.cwd && 'folder ' + JSON.stringify(session.cwd),
    session.transcript && 'transcript ' + JSON.stringify(session.transcript),
  ].filter(Boolean)
  const reach = isLive
    ? 'It is running: SendMessage reaches it with to: ' + name + '.'
    : 'It is not running in Claude Code, so SendMessage does not reach it.'
  return `With #${target} the user refers to another session: ${name} (${facts.join(', ')}). ${reach}`
}

async function resolve($: EngineInterface, text: string) {
  const targets = new Set([...text.matchAll(REFERENCE)].map(([, target = '']) => target))
  if (!targets.size) return []
  const sessions = await readSessions($)
  const found: string[] = []
  for (const target of targets) {
    for (const session of sessions) {
      if (!matches(session, target.toLowerCase()) || !(await isReadable($, session))) continue
      found.push(await describe($, target, session))
    }
  }
  return found
}

export const register: Register = on => {
  on('prompt.autocomplete', { token: TOKEN }, async ($, e, next) => {
    const own = await next(e)
    try {
      const rows = await suggest($, e.token, next.signal)
      return { suggestions: [...own.suggestions, ...rows] }
    } catch (error) {
      if (next.signal.aborted) return own
      throw error
    }
  })

  on('prompt.submit', { text: /#/ }, async ($, e, next) => {
    if (e.isMeta) return next(e)
    const found = await resolve($, e.text)
    return next(found.length ? { ...e, context: [...(e.context ?? []), ...found] } : e)
  })
}
