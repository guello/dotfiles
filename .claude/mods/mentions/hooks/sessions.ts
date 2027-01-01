import type { EngineInterface } from 'claude-code'

import type { Described } from './shared.ts'
import { configFolder, elapsed, homeFolder, MAX_ROWS, withoutCode } from './shared.ts'

const MARK = '@session:'
const REFERENCE = /(?<![^\s("'[])@"?session:([a-z0-9][\w-]*)/gi
const SHORT_ID = 8
const MAX_CANDIDATES = 32
const CACHE_MS = 3000

type Session = {
  id: string
  name: string
  transcript: string
  status: string
  cwd: string
  activeAt: number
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

let runningNames: string[] = []
let cache: { sessions: Session[]; readAt: number } | undefined

async function locations($: EngineInterface) {
  const home = await homeFolder($)
  const state = (await $.env.get('XDG_STATE_HOME')) || home + '/.local/state'
  return {
    home,
    registry: (await configFolder($)) + '/sessions',
    index: state + '/name-session/index.tsv',
  }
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
            activeAt: record.updatedAt ?? 0,
            pid: record.pid,
          },
        ]
      : []
  )
}

export async function refreshRunningNames($: EngineInterface) {
  const { registry } = await locations($)
  runningNames = (await readLive($, registry)).map(({ name }) => name.toLowerCase())
}

export function isRunningName(start: string) {
  return runningNames.some(name => name.startsWith(start))
}

async function readPast($: EngineInterface, index: string) {
  const text = await $.fs.read(index).catch(() => '')
  return text
    .split('\n')
    .slice(1)
    .flatMap((line): Session[] => {
      const [name, id, harness, date, transcript] = line.split('\t')
      const status = harness === 'claude' ? 'ended' : harness
      const activeAt = Date.parse(date ?? '')
      return name && id && status && transcript && activeAt
        ? [{ id, name, transcript, status, cwd: '', activeAt }]
        : []
    })
}

function byActivity(a: Session, b: Session) {
  return Number(!!b.pid) - Number(!!a.pid) || b.activeAt - a.activeAt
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
  return [...sessions.values()].sort(byActivity)
}

async function cachedSessions($: EngineInterface, signal: AbortSignal) {
  const now = await $.clock.now()
  if (cache && now - cache.readAt < CACHE_MS) return cache.sessions
  const sessions = await readSessions($)
  if (!signal.aborted) cache = { sessions, readAt: now }
  return sessions
}

async function withLastUse($: EngineInterface, session: Session) {
  if (session.pid) return session
  const file = await $.fs.stat(session.transcript).catch(() => undefined)
  return file && { ...session, activeAt: file.mtimeMs }
}

function startsWith(session: Session, query: string) {
  return session.name.toLowerCase().startsWith(query) || session.id.startsWith(query)
}

async function search($: EngineInterface, sessions: Session[], query: string) {
  const prefixed = sessions.filter(session => startsWith(session, query))
  const included = sessions.filter(
    session => !startsWith(session, query) && session.name.toLowerCase().includes(query)
  )
  const candidates = [...prefixed, ...included].slice(0, MAX_CANDIDATES)
  const found = await Promise.all(candidates.map(session => withLastUse($, session)))
  return found
    .filter(session => session !== undefined)
    .sort((a, b) => Number(startsWith(b, query)) - Number(startsWith(a, query)) || byActivity(a, b))
    .slice(0, MAX_ROWS)
}

function shortId({ id }: Session, sessions: Session[]) {
  let short = id.slice(0, SHORT_ID)
  while (short !== id && sessions.some(other => other.id !== id && other.id.startsWith(short))) {
    short = id.slice(0, short.length + 1)
  }
  return short
}

function slug(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '-')
    .replace(/^[-_]+|-$/g, '')
}

function sessionMention(session: Session, sessions: Session[]) {
  const name = slug(session.name)
  const isUnique = sessions.every(
    ({ id, name: other }) => id === session.id || slug(other) !== name
  )
  const id = shortId(session, sessions)
  return 'session:' + (name && isUnique ? name : [name, id].filter(Boolean).join('-'))
}

export async function listSessionNames($: EngineInterface, text: string) {
  const sessions = await readSessions($)
  const found = await search($, sessions, text.toLowerCase())
  return found.map(session => sessionMention(session, sessions))
}

export async function listEndedSessionNames($: EngineInterface, text: string) {
  const query = text.toLowerCase()
  const sessions = await readSessions($)
  const ended = sessions.filter(({ pid, name }) => !pid && name.toLowerCase().includes(query))
  return (await search($, ended, query)).map(session => sessionMention(session, sessions))
}

export async function suggestSessions($: EngineInterface, token: string, signal: AbortSignal) {
  const { home } = await locations($)
  const sessions = await cachedSessions($, signal)
  const now = await $.clock.now()
  const mark = token.indexOf(MARK)
  const found = await search($, sessions, token.slice(mark + MARK.length).toLowerCase())
  return found.map(session => ({
    text: token.slice(0, mark) + '@' + sessionMention(session, sessions) + ' ',
    label: session.name,
    description: [session.status, elapsed(now - session.activeAt), session.cwd.replace(home, '~')]
      .filter(Boolean)
      .join(' · '),
  }))
}

function matches(session: Session, target: string) {
  const name = slug(session.name)
  const isId = (text: string) => text.length >= SHORT_ID && session.id.startsWith(text)
  return (
    session.name.toLowerCase() === target ||
    name === target ||
    isId(target) ||
    (target.startsWith(name + '-') && isId(target.slice(name.length + 1)))
  )
}

async function isRunning($: EngineInterface, session: Session) {
  if (!session.pid) return false
  const { exitCode } = await $.process.run(['/bin/ps', '-p', String(session.pid)])
  return exitCode === 0
}

function reach({ id, name, status }: Session, isLive: boolean) {
  if (status === 'pi')
    return `It is a Pi session. The claude-pi skill reaches it: \`send ${id}\` while it is open, else \`ask pi --session ${id}\`.`
  if (isLive) return 'It is running: SendMessage reaches it with to: ' + JSON.stringify(name) + '.'
  return 'It is not running in Claude Code, so SendMessage does not reach it.'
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
  return `With ${MARK}${target} the user refers to another session: ${name} (${facts.join(', ')}). ${reach(session, isLive)}`
}

export async function describeSessions($: EngineInterface, text: string) {
  const targets = new Set(
    [...withoutCode(text).matchAll(REFERENCE)].map(([, target = '']) => target)
  )
  const described: Described = { lines: [], missing: [] }
  if (!targets.size) return described
  const sessions = await readSessions($)
  for (const target of targets) {
    const found: string[] = []
    for (const session of sessions) {
      if (!matches(session, target.toLowerCase()) || !(await withLastUse($, session))) continue
      found.push(await describe($, target, session))
    }
    if (!found.length) described.missing.push(MARK + target)
    described.lines.push(...found)
  }
  return described
}
