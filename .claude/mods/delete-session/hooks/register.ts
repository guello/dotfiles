import type { ClientElements, EngineInterface, Register, RenderElement } from 'claude-code'

import { CHROME_ROWS, type MenuFilter, type MenuProps } from './menu'
import { layPreview, readPreviews, type Message } from './preview'
import { drawRecent, followPrompt, hideRecent, openRecent, pressRecent } from './recent'

const COMMAND = 'delete'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const ID_PREFIX = /^[0-9a-f][0-9a-f-]{3,35}$/
const TITLE_FIELDS: Record<string, string> = {
  'custom-title': 'customTitle',
  'agent-name': 'agentName',
  'ai-title': 'aiTitle',
}
const TITLE_ORDER = ['custom-title', 'agent-name', 'ai-title']
const CONFIRM = 'delete'
const CANCELLED = 'Delete cancelled'
const OPEN_ELSEWHERE = "it's open in another window"
const MAX_CHOICES = 9
const MAX_ASK_CHOICES = 4
const WARM_TEXT = /^\/de/
const STORE_KEY = 'index'
const MENU_ID = 'sessions'
const NO_FILTER: MenuFilter = {
  query: '',
  isAllProjects: false,
  isBranchOnly: false,
  id: '',
  index: 0,
  start: 0,
  offset: 0,
}
const UNNAMED = '(session)'
const MENU_PAGE = 200
const MAX_NAME = 60
const SIZE_UNITS = ['', 'KB', 'MB', 'GB']
const WORKTREES = '--claude-worktrees-'
const AGES: [string, number][] = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['week', 604_800],
  ['day', 86_400],
  ['hour', 3600],
  ['minute', 60],
]
const RESULT_GUTTER = '  ⎿ \u00a0'
const OUTPUT_PREFIX = /^delete-session:/
const SEARCH_TIMEOUT_MS = 120_000
const DELETE_TIMEOUT_MS = 240_000
const COMMAND_ARGS = /^\/delete\s+/
const LIST_KEY = /^(up|down|tab|return|escape)$/
const MAX_SUGGESTIONS = 8
const MAX_RECENT = 5
const INDEX_TTL_MS = 60_000
const JSON_STRING = '"(?:[^"\\\\]|\\\\.)*"'
const TITLE_RECORD =
  '"type":"(custom-title|agent-name|ai-title|agent-setting)","[a-zA-Z]+":' + JSON_STRING
const CWD_RECORD = '"cwd":' + JSON_STRING
const SIDECAR_RECORD = '"customTitle":' + JSON_STRING
const HEAD_RECORD = '"(cwd|gitBranch|sessionKind|entrypoint)":' + JSON_STRING
const TAIL_SCRIPT = [
  'for my $f (glob "*/*.jsonl") {',
  'open(my $h, "<", $f) or next; seek($h, -65536, 2); my ($b, $t);',
  'while (<$h>) {',
  '$b = $1 while /"gitBranch":"([^"]*)"/g;',
  '$t = $1 if /"type":"(?:user|assistant)"/ && /.*"timestamp":"([^"]*)"/;',
  '}',
  'print "e\\t./$f\\t\\t\\"gitBranch\\":\\"$b\\"\\n" if $b;',
  'print "e\\t./$f\\t\\t\\"timestamp\\":\\"$t\\"\\n" if $t;',
  '}',
].join(' ')
const PROMPT_RECORD =
  '"role":"user","content":(\\[\\{"type":"text","text":)?"(?:[^"\\\\]|\\\\.){1,240}'
const INDEX_SCRIPT = [
  'cd "$1" || exit 2',
  'tag() { awk -F: -v k="$1" \'{ f = $1; sub(/^[^:]*:/, ""); print k "\\t" f "\\t\\t" $0 }\'; }',
  'rg --no-ignore --hidden -o -N --with-filename --max-depth 2 -g "*.jsonl" -e "$2" . | awk -F: \'{ f = $1; sub(/^[^:]*:/, ""); split($0, a, "\\""); t[f "\\t" a[4]] = $0 } END { for (k in t) print "t\\t" k "\\t" t[k] }\'',
  'rg --no-ignore --hidden -m 1 -o -N --with-filename --max-depth 2 -g "*.jsonl" -e "$3" . | tag h',
  'rg --no-ignore --hidden -o -N --with-filename --max-depth 3 -g custom-title.json -e "$4" . | tag s',
  'rg --no-ignore --hidden -m 3 -o -N --with-filename --max-depth 2 -g "*.jsonl" -e "$5" . | tag p',
  'perl -e "$6"',
  'find . -mindepth 2 -maxdepth 2 -name "*.jsonl" -exec stat -f "%m %z %N" {} + | awk \'{ m = $1; z = $2; sub(/^[^ ]* [^ ]* /, ""); print "m\\t" $0 "\\t" m "\\t" z }\'',
].join('\n')
const MIN_COLUMNS = 110
const MAX_LIST = 76
const PREVIEW_MARGIN = 20
const PREVIEW_PAGE = 60
const PREVIEW_NEAR = 6
const REPEAT_MS = 150
const POLL_MS = 50
const NOTICE_MS = 6000
const STATUS: Record<string, string> = { busy: 'Working', waiting: 'Needs input', idle: 'Idle' }
const SHORT: Record<string, string> = {
  year: 'y',
  month: 'mo',
  week: 'w',
  day: 'd',
  hour: 'h',
  minute: 'm',
  second: 's',
}

type Session = { id: string; transcript: string; title: string; cwd: string; mtimeMs: number }
type Owner = { pid: number; file: string; kind: string; jobId: string; isAlive: boolean }
type Plan = { owners: Owner[]; jobs: string[] }
type Question = {
  text: string
  options: { label: string; value: string }[]
  answer: (value: string | undefined) => void
}
type IndexEntry = {
  id: string
  title: string
  prompt: string
  project: string
  cwd: string
  mtimeMs: number
  size: number
  branch: string
  agent: string
  isBackground: boolean
}
type IndexSlot = {
  fields: Record<string, string>
  sidecar: string
  prompt: string
  mtimeMs: number
  size: number
}
type Batch = { running: Map<string, string>; deleted: string[]; errors: string[] }
type MenuView = View & { branch: string; config: string }
type View = { now: number; root: string; current: string }

let cache: { entries: IndexEntry[]; builtAt: number } | undefined
let pending: Promise<IndexEntry[]> | undefined
let question: Question | undefined
let isStoreRead = false
let menu: MenuFilter = NO_FILTER
let menuView: MenuView | undefined
let statuses = new Map<string, string>()
let asking = ''
let notice = ''
let enteredAt = 0
let batch: Batch = { running: new Map(), deleted: [], errors: [] }
let queue = Promise.resolve()
const removed = new Set<string>()
const previews = new Map<string, Message[] | undefined>()

type Asker = (text: string, options: Question['options']) => Promise<string | undefined>
type Dialogs = { ask: Asker; pick: () => Promise<string | undefined>; maxChoices: number }

async function locations($: EngineInterface) {
  const home = (await $.env.get('HOME')) || ''
  const config = (await $.env.get('CLAUDE_CONFIG_DIR')) || home + '/.claude'
  return { home, config }
}

function parse(text: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(text)
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : undefined
  } catch {
    return undefined
  }
}

function stem(path: string) {
  return (path.split('/').pop() || '').replace(/\.jsonl$/, '')
}

function pickTitle(titles: Record<string, string>) {
  return TITLE_ORDER.map(type => titles[type]).find(Boolean) || ''
}

function lines(text: string) {
  return text.split('\n').filter(line => line.length > 0)
}

async function exists($: EngineInterface, path: string) {
  return $.fs.exists(path).catch(() => false)
}

async function rg($: EngineInterface, args: string[]) {
  try {
    return await $.process.run(['rg', '--no-ignore', '--hidden', ...args], {
      timeoutMs: SEARCH_TIMEOUT_MS,
    })
  } catch (error) {
    throw new Error("ripgrep isn't installed. To install it, run brew install ripgrep")
  }
}

async function findById($: EngineInterface, projects: string, ref: string) {
  if (!ID_PREFIX.test(ref)) return []
  const { stdout } = await $.process.run([
    'find',
    projects,
    '-mindepth',
    '2',
    '-maxdepth',
    '2',
    '-name',
    ref + '*.jsonl',
  ])
  return lines(stdout).filter(path => UUID.test(stem(path)))
}

async function findByTitle($: EngineInterface, projects: string, ref: string) {
  const globs = ['-g', '*.jsonl', '-g', 'custom-title.json']
  const args = ['-l', '-F', '-i', '--max-depth', '3', ...globs, '-e', JSON.stringify(ref), projects]
  const { exitCode, stdout, stderr } = await rg($, args)
  if (exitCode > 1 && !stdout) throw new Error('ripgrep failed: ' + stderr.trim())
  const depth = projects.split('/').length + 2
  const transcripts = new Set<string>()
  for (const path of lines(stdout)) {
    const transcript = path.replace(/\/custom-title\.json$/, '.jsonl')
    if (UUID.test(stem(transcript)) && transcript.split('/').length === depth)
      transcripts.add(transcript)
  }
  const found: string[] = []
  for (const transcript of transcripts) {
    if (await exists($, transcript)) found.push(transcript)
  }
  return found
}

async function readSession($: EngineInterface, transcript: string): Promise<Session> {
  const id = stem(transcript)
  const titles: Record<string, string> = {}
  const patterns = TITLE_ORDER.flatMap(type => ['-e', '"type":"' + type + '"'])
  const found = await rg($, ['--no-filename', '-F', ...patterns, transcript])
  for (const line of lines(found.stdout)) {
    const record = parse(line)
    const type = typeof record?.type === 'string' ? record.type : ''
    const value = record?.[TITLE_FIELDS[type] ?? '']
    if (typeof value === 'string' && value.trim()) titles[type] = value.trim()
  }
  const sidecar = parse(
    await $.fs.read(transcript.replace(/\.jsonl$/, '/custom-title.json')).catch(() => '')
  )
  if (typeof sidecar?.customTitle === 'string' && sidecar.customTitle.trim()) {
    titles['custom-title'] = sidecar.customTitle.trim()
  }
  const title = pickTitle(titles)
  const cwdMatch = await rg($, ['--no-filename', '-m', '1', '-o', CWD_RECORD, transcript])
  const cwdRecord = parse('{' + lines(cwdMatch.stdout)[0] + '}')
  const cwd = typeof cwdRecord?.cwd === 'string' ? cwdRecord.cwd : ''
  const { mtimeMs } = await $.fs.stat(transcript)
  return { id, transcript, title, cwd, mtimeMs }
}

async function resolve($: EngineInterface, projects: string, ref: string) {
  const byId = await findById($, projects, ref)
  const byTitle = UUID.test(ref) ? [] : await findByTitle($, projects, ref)
  const sessions: Session[] = []
  const seen = new Set<string>()
  for (const transcript of [...byId, ...byTitle]) {
    if (seen.has(transcript)) continue
    seen.add(transcript)
    const session = await readSession($, transcript)
    const isIdMatch = byId.includes(transcript)
    if (isIdMatch || session.title.toLowerCase() === ref.toLowerCase()) sessions.push(session)
  }
  return sessions
}

async function owners($: EngineInterface, config: string, id: string) {
  const dir = config + '/sessions'
  const entries = await $.fs.list(dir).catch(() => [])
  const result: Owner[] = []
  for (const entry of entries) {
    if (entry.kind !== 'file' || !entry.name.endsWith('.json')) continue
    const file = dir + '/' + entry.name
    const record = parse(await $.fs.read(file).catch(() => ''))
    if (record?.sessionId !== id || typeof record.pid !== 'number') continue
    const probe = await $.process
      .run(['/bin/kill', '-0', String(record.pid)])
      .catch(() => ({ exitCode: 1 }))
    result.push({
      pid: record.pid,
      file,
      kind: typeof record.kind === 'string' ? record.kind : '',
      jobId: typeof record.jobId === 'string' ? record.jobId : '',
      isAlive: probe.exitCode === 0,
    })
  }
  return result
}

async function rosterJobs($: EngineInterface, config: string, id: string) {
  const roster = parse(await $.fs.read(config + '/daemon/roster.json').catch(() => ''))
  const workers = roster?.workers
  if (!workers || typeof workers !== 'object') return []
  return Object.entries(workers as Record<string, unknown>)
    .filter(([, worker]) => (worker as Record<string, unknown> | null)?.sessionId === id)
    .map(([jobId]) => jobId)
}

async function plan($: EngineInterface, config: string, id: string): Promise<Plan> {
  const found = await owners($, config, id)
  const jobs = [
    ...new Set([
      ...found.map(owner => owner.jobId).filter(Boolean),
      ...(await rosterJobs($, config, id)),
    ]),
  ]
  return { owners: found, jobs }
}

function ago(ms: number, now: number) {
  const seconds = Math.max(0, Math.trunc((now - ms) / 1000))
  const [unit, length] = AGES.find(([, length]) => seconds >= length) ?? ['second', 1]
  const count = Math.trunc(seconds / length)
  return count + ' ' + unit + (count === 1 ? '' : 's') + ' ago'
}

function bytes(size: number) {
  if (size < 1024) return size + ' bytes'
  const power = Math.min(
    SIZE_UNITS.length - 1,
    Math.floor(Math.log(Math.max(1, size)) / Math.log(1024))
  )
  return (size / 1024 ** power).toFixed(1).replace(/\.0$/, '') + SIZE_UNITS[power]
}

function detail(entry: IndexEntry, view: View, isPathShown = !isInProject(entry, view.root)) {
  return [
    ago(entry.mtimeMs, view.now),
    entry.isBackground ? 'bg' : '',
    entry.branch,
    bytes(entry.size),
    entry.agent ? '@' + entry.agent : '',
    isPathShown ? entry.cwd : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

function shortName(text: string) {
  return text.length > MAX_NAME ? text.slice(0, MAX_NAME - 1) + '…' : text
}

function name(session: Session) {
  const prompt = cache?.entries.find(({ id }) => id === session.id)?.prompt ?? ''
  return session.title || shortName(prompt) || session.id.slice(0, 8)
}

function ask($: EngineInterface, text: string, options: Question['options']) {
  question?.answer(undefined)
  return new Promise<string | undefined>(resolve => {
    const answer = (value: string | undefined) => {
      if (question?.answer !== answer) return
      question = undefined
      $.ui.invalidate('ui.render')
      resolve(value)
    }
    question = { text, options, answer }
    $.ui.invalidate('ui.render')
  })
}

function drawQuestion({
  Box,
  Text,
  Button,
}: Pick<ClientElements, 'Box' | 'Text' | 'Button'>): RenderElement | null {
  const asked = question
  if (!asked) return null
  const buttons = asked.options.map((option, index) =>
    Button({
      key: option.value,
      label: option.label,
      plain: true,
      hotkey: String(index + 1),
      onPress: () => asked.answer(option.value),
    })
  )
  const isList = !asked.options.some(option => option.value === CONFIRM)
  return Box({
    flexDirection: isList ? 'column' : 'row',
    columnGap: 2,
    children: [Text({ children: asked.text }), ...buttons],
  })
}

async function remove(
  $: EngineInterface,
  session: Pick<Session, 'id' | 'transcript'>,
  target: Plan
) {
  const hasLiveJob = target.owners.some(owner => owner.isAlive && owner.kind === 'bg')
  const argv = [
    $.plugin.root + '/delete.sh',
    ...(hasLiveJob ? ['-s'] : []),
    ...target.jobs.flatMap(jobId => ['-j', jobId]),
    '-t',
    session.transcript,
    session.id,
  ]
  const { exitCode, stdout, stderr } = await $.process.run(argv, { timeoutMs: DELETE_TIMEOUT_MS })
  return { isDeleted: exitCode === 0, messages: lines(stdout || stderr) }
}

function promptText(record: string) {
  const quoted = record.replace(/^"role":"user","content":(\[\{"type":"text","text":)?/, '')
  const value = parse('{"text":' + quoted.replace(/\\u[0-9a-f]{0,3}$/i, '') + '"}')?.text
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
  const command = /<command-name>([^<]+)/.exec(text)?.[1]
  const args = /<command-args>([^<]+)/.exec(text)?.[1]
  if (command) return args ? command + ' ' + args : command
  return text.startsWith('<') ? '' : text
}

async function buildIndex($: EngineInterface) {
  const { config } = await locations($)
  const argv = [
    '/bin/sh',
    '-c',
    INDEX_SCRIPT,
    'sh',
    config + '/projects',
    TITLE_RECORD,
    HEAD_RECORD,
    SIDECAR_RECORD,
    PROMPT_RECORD,
    TAIL_SCRIPT,
  ]
  const { stdout } = await $.process.run(argv, { timeoutMs: SEARCH_TIMEOUT_MS })
  const slots = new Map<string, IndexSlot>()
  const slot = (path: string) => {
    const found = slots.get(path) ?? { fields: {}, sidecar: '', prompt: '', mtimeMs: 0, size: 0 }
    slots.set(path, found)
    return found
  }
  for (const line of lines(stdout)) {
    const [kind = '', path = '', extra = '', ...rest] = line.split('\t')
    if (kind === 'm') {
      Object.assign(slot(path), { mtimeMs: Number(extra) * 1000, size: Number(rest[0]) })
      continue
    }
    if (kind === 'p') {
      const found = slot(path)
      found.prompt ||= promptText(rest.join('\t'))
      continue
    }
    const record = parse('{' + rest.join('\t') + '}')
    if (kind === 's' && typeof record?.customTitle === 'string') {
      slot(path.replace(/\/custom-title\.json$/, '.jsonl')).sidecar = record.customTitle.trim()
      continue
    }
    for (const [key, value] of Object.entries(record ?? {})) {
      if (key === 'type' || typeof value !== 'string' || !value.trim()) continue
      const { fields } = slot(path)
      if (kind !== 'h' || !fields[key]) fields[key] = value.trim()
    }
  }
  const entries: IndexEntry[] = []
  for (const [path, { fields, sidecar, prompt, mtimeMs, size }] of slots) {
    const title =
      sidecar || TITLE_ORDER.map(type => fields[TITLE_FIELDS[type] ?? '']).find(Boolean) || ''
    if (!mtimeMs || !UUID.test(stem(path)) || fields.entrypoint?.startsWith('sdk-')) continue
    entries.push({
      id: stem(path),
      title,
      prompt: title ? '' : prompt,
      project: path.split('/').at(-2) ?? '',
      cwd: fields.cwd ?? '',
      mtimeMs: Date.parse(fields.timestamp ?? '') || mtimeMs,
      size,
      branch: fields.gitBranch ?? '',
      agent: fields.agentSetting ?? '',
      isBackground: fields.sessionKind === 'bg',
    })
  }
  return entries.sort((a, b) => b.mtimeMs - a.mtimeMs)
}

async function refresh($: EngineInterface, now: number) {
  try {
    const entries = await buildIndex($)
    cache = { entries, builtAt: now }
    void $.store.set(STORE_KEY, cache).catch(() => undefined)
    return entries
  } catch (error) {
    $.ui.log('could not index sessions for /' + COMMAND + ': ' + String(error), { to: 'debug' })
    return cache?.entries ?? []
  } finally {
    pending = undefined
  }
}

async function readStore($: EngineInterface) {
  isStoreRead = true
  const stored = (await $.store.get(STORE_KEY).catch(() => undefined)) as typeof cache
  if (!cache && typeof stored?.entries?.[0]?.project === 'string') cache = { ...stored, builtAt: 0 }
}

async function sessionIndex($: EngineInterface) {
  if (!isStoreRead) await readStore($)
  const now = await $.clock.now()
  if (cache && now - cache.builtAt < INDEX_TTL_MS) return cache.entries
  pending ??= refresh($, now)
  return cache ? cache.entries : pending
}

function forget($: EngineInterface, id: string) {
  if (!cache) return
  cache = { ...cache, entries: cache.entries.filter(entry => entry.id !== id) }
  void $.store.set(STORE_KEY, cache).catch(() => undefined)
}

async function currentView($: EngineInterface): Promise<View> {
  return {
    now: await $.clock.now(),
    root: await $.session.root(),
    current: await $.session.id(),
  }
}

async function currentBranch($: EngineInterface, root: string) {
  const argv = ['git', '-C', root, 'rev-parse', '--abbrev-ref', 'HEAD']
  const { stdout } = await $.process.run(argv).catch(() => ({ stdout: '' }))
  return stdout.trim()
}

function suggest(entries: IndexEntry[], arg: string, token: string, view: View) {
  const query = arg.toLowerCase()
  const isWord = !/\s/.test(arg)
  const rows: { entry: IndexEntry; rank: number; text: string }[] = []
  for (const entry of entries) {
    if (!entry.title || entry.id === view.current) continue
    const title = entry.title.toLowerCase()
    if (title === query) continue
    const isPrefix = title.startsWith(query)
    if (!isPrefix && !(isWord && title.includes(query))) continue
    const text = isWord ? entry.title : entry.title.slice(arg.length - token.length)
    rows.push({ entry, rank: isPrefix ? 0 : 1, text })
  }
  rows.sort((a, b) => a.rank - b.rank || b.entry.mtimeMs - a.entry.mtimeMs)
  return rows.slice(0, MAX_SUGGESTIONS).map(({ entry, text }) => ({
    text,
    label: entry.title,
    description: detail(entry, view),
  }))
}

async function listNewest($: EngineInterface) {
  const newest = suggest(await sessionIndex($), '', '', await currentView($))
  openRecent($, newest.slice(0, MAX_RECENT))
}

function isInProject(entry: IndexEntry, root: string) {
  const project = root.replace(/[^a-zA-Z0-9]/g, '-')
  return entry.project === project || entry.project.startsWith(project + WORKTREES)
}

async function readStatuses($: EngineInterface, config: string) {
  const dir = config + '/sessions'
  const files = (await $.fs.list(dir).catch(() => [])).filter(({ name }) => name.endsWith('.json'))
  const records = await Promise.all(
    files.map(async ({ name }) => parse(await $.fs.read(dir + '/' + name).catch(() => '')))
  )
  const pids = records.map(record => String(record?.pid ?? '')).filter(Boolean)
  const { stdout } = await $.process
    .run(['/bin/ps', '-o', 'pid=', '-p', pids.join(',')])
    .catch(() => ({ stdout: '' }))
  const alive = new Set(stdout.split(/\s+/))
  statuses = new Map(
    records
      .filter(record => alive.has(String(record?.pid)))
      .map(record => [
        String(record?.sessionId),
        record?.kind === 'bg' ? (STATUS[String(record.status)] ?? 'Running') : 'Open',
      ])
  )
}

function shortAge(ms: number, now: number) {
  const [count, unit = ''] = ago(ms, now).split(' ')
  return count + (SHORT[unit.replace(/s$/, '')] ?? '')
}

function findRows(view: MenuView) {
  const query = menu.query.trim().toLowerCase()
  return (cache?.entries ?? []).filter(
    entry =>
      entry.id !== view.current &&
      !removed.has(entry.id) &&
      (menu.isAllProjects || isInProject(entry, view.root)) &&
      (!menu.isBranchOnly || entry.branch === view.branch) &&
      entryName(entry).toLowerCase().includes(query)
  )
}

function entryName(entry: IndexEntry) {
  return entry.title || entry.prompt || UNNAMED
}

function entryLabel(entry: IndexEntry) {
  return shortName(entry.title || entry.prompt) || entry.id.slice(0, 8)
}

function menuProps($: EngineInterface, view: MenuView, columns: number, height: number): MenuProps {
  const found = findRows(view)
  const rows = found.slice(menu.offset, menu.offset + MENU_PAGE).map(entry => ({
    id: entry.id,
    title: entryName(entry),
    project: menu.isAllProjects ? entry.cwd.split('/').pop() || '' : '',
    state: statuses.get(entry.id) ?? '',
    age: shortAge(entry.mtimeMs, view.now),
    size: bytes(entry.size),
  }))
  const inner = columns - 4
  const listWidth = columns < MIN_COLUMNS ? inner : Math.min(MAX_LIST, Math.floor(inner * 0.48))
  const position = found.findIndex(({ id }) => id === menu.id)
  const index = position < 0 ? Math.min(menu.index, Math.max(0, found.length - 1)) : position
  const isWide = listWidth < inner
  if (isWide) loadAround($, view, found, index)
  const page = height - CHROME_ROWS
  const near = isWide
    ? found.filter((_, row) => {
        const distance = Math.abs(row - index)
        return distance <= PREVIEW_NEAR || distance === page
      })
    : []
  const asked = found.find(({ id }) => id === asking)
  const project = view.root.split('/').pop() || view.root
  return {
    ...menu,
    rows,
    total: found.length,
    label: [menu.isAllProjects ? '' : project, menu.isBranchOnly ? view.branch : '']
      .filter(Boolean)
      .join(' · '),
    columns,
    height,
    listWidth,
    previews: near.map(entry => ({
      id: entry.id,
      title: entryName(entry),
      detail: detail(entry, view),
      messages: layPreview(previews.get(entry.id), inner - listWidth - 6, height),
    })),
    asking,
    question: asked
      ? (statuses.has(asked.id) ? 'Stop and delete "' : 'Delete "') +
        entryLabel(asked) +
        '"? This can\'t be undone'
      : '',
    notice,
  }
}

async function loadPreviews($: EngineInterface, view: MenuView, entries: IndexEntry[]) {
  const missing = entries.filter(({ id }) => !previews.has(id))
  if (!missing.length) return
  for (const { id } of missing) previews.set(id, undefined)
  const paths = missing.map(
    ({ project, id }) => view.config + '/projects/' + project + '/' + id + '.jsonl'
  )
  const messages = await readPreviews($, paths).catch(() => [])
  missing.forEach(({ id }, index) => previews.set(id, messages[index] ?? []))
  $.ui.invalidate('ui.render')
}

function loadAround($: EngineInterface, view: MenuView, found: IndexEntry[], index: number) {
  void loadPreviews($, view, found.slice(index, index + 1))
  const isLoaded = found
    .slice(Math.max(0, index - PREVIEW_MARGIN), index + PREVIEW_MARGIN)
    .every(({ id }) => previews.has(id))
  if (!isLoaded)
    void loadPreviews($, view, found.slice(Math.max(0, index - PREVIEW_PAGE), index + PREVIEW_PAGE))
}

function showNotice($: EngineInterface, text: string) {
  notice = text
  $.ui.invalidate('ui.render')
  void $.clock.sleep(NOTICE_MS).then(() => {
    if (notice !== text) return
    notice = ''
    $.ui.invalidate('ui.render')
  })
}

async function deleteEntry($: EngineInterface, config: string, entry: IndexEntry) {
  const target = await plan($, config, entry.id)
  const open = target.owners.find(owner => owner.isAlive && owner.kind !== 'bg')
  if (open) throw new Error(OPEN_ELSEWHERE)
  const transcript = config + '/projects/' + entry.project + '/' + entry.id + '.jsonl'
  const { isDeleted, messages } = await remove($, { id: entry.id, transcript }, target)
  if (!isDeleted) throw new Error(messages.join(' '))
  forget($, entry.id)
  return messages
}

async function deleteRow($: EngineInterface, config: string, entry: IndexEntry, pressedAt: number) {
  const { running, deleted, errors } = batch
  const label = entryLabel(entry)
  asking = ''
  removed.add(entry.id)
  running.set(entry.id, label)
  notice = 'Deleting "' + label + '"…'
  $.ui.invalidate('ui.render')
  await $.clock.sleep(REPEAT_MS)
  if (enteredAt !== pressedAt) {
    removed.delete(entry.id)
    running.delete(entry.id)
    showNotice($, CANCELLED)
    return
  }
  queue = queue.then(async () => {
    try {
      const messages = await deleteEntry($, config, entry)
      deleted.push(label)
      errors.push(...messages)
      showNotice($, ['Deleted session: ' + label, ...messages].join(' · '))
    } catch (error) {
      removed.delete(entry.id)
      const reason = error instanceof Error ? error.message : String(error)
      const text = 'Couldn\'t delete "' + label + '": ' + reason
      errors.push(text)
      showNotice($, text)
    }
    running.delete(entry.id)
  })
}

async function pressEnter($: EngineInterface, id: string) {
  const now = await $.clock.now()
  const isRepeat = now - enteredAt < REPEAT_MS
  enteredAt = now
  const entry = cache?.entries.find(entry => entry.id === id)
  if (isRepeat || !entry || !menuView || removed.has(id)) return
  if (asking === id) return deleteRow($, menuView.config, entry, now)
  if (statuses.get(id) === 'Open') {
    showNotice($, 'Couldn\'t delete "' + entryLabel(entry) + '": ' + OPEN_ELSEWHERE)
    return
  }
  asking = id
  $.ui.invalidate('ui.render')
}

function menuAnswer({ running, deleted, errors }: Batch) {
  const [first] = running.values()
  if (first)
    return running.size > 1
      ? 'Deleting ' + running.size + ' sessions…'
      : 'Deleting "' + first + '"…'
  const names =
    deleted.length > 1 ? 'Deleted ' + deleted.length + ' sessions: ' : 'Deleted session: '
  const report = [...(deleted.length ? [names + deleted.join(', ')] : []), ...errors]
  return report.join('\n') || CANCELLED
}

async function deleteFromMenu($: EngineInterface) {
  await sessionIndex($)
  const opened: Batch = { running: new Map(), deleted: [], errors: [] }
  batch = opened
  asking = ''
  notice = ''
  previews.clear()
  menu = NO_FILTER
  const { config } = await locations($)
  const view = await currentView($)
  const [branch] = await Promise.all([currentBranch($, view.root), readStatuses($, config)])
  menuView = { ...view, branch, config }
  loadAround($, menuView, findRows(menuView), 0)
  void pending?.then(() => $.ui.invalidate('ui.render'))
  await $.ui.open({
    id: MENU_ID,
    title: ' ',
    placement: 'full',
    focus: true,
    closeOnEscape: true,
    wait: true,
  })
  while (opened.running.size) await $.clock.sleep(POLL_MS)
  return menuAnswer(opened)
}

async function recentSessions($: EngineInterface, max: number) {
  const entries = await sessionIndex($)
  const view = await currentView($)
  const recent = entries.filter(entry => entry.title && entry.id !== view.current).slice(0, max)
  return recent.map(entry => ({
    label: entry.title + ' · ' + detail(entry, view),
    value: entry.id,
  }))
}

async function labelSessions($: EngineInterface, sessions: Session[]) {
  const entries = await sessionIndex($)
  const view = await currentView($)
  return sessions.map(session => {
    const entry = entries.find(({ id }) => id === session.id)
    const label = entry ? detail(entry, view, true) : ago(session.mtimeMs, view.now)
    return { label: session.id.slice(0, 8) + ' · ' + label, value: session.id }
  })
}

async function run($: EngineInterface, arg: string, { ask, pick, maxChoices }: Dialogs) {
  const ref = arg || (await pick())
  if (!ref) return CANCELLED
  const { config } = await locations($)
  const sessions = await resolve($, config + '/projects', ref)
  if (!sessions.length) return 'Session ' + ref + ' was not found.'
  const choices = sessions.length > 1 ? await labelSessions($, sessions) : []
  if (sessions.length > maxChoices) {
    const rows = choices.map(choice => '  ' + choice.label)
    return [
      'Found ' +
        sessions.length +
        ' sessions matching "' +
        ref +
        '". Run /delete with a session ID:',
      ...rows,
    ].join('\n')
  }
  const picked = choices.length ? await ask('Which session?', choices) : sessions[0]?.id
  const session = sessions.find(({ id }) => id === picked)
  if (!session) return CANCELLED
  if (session.id === (await $.session.id())) throw new Error("it's the current session")
  const target = await plan($, config, session.id)
  const open = target.owners.find(owner => owner.isAlive && owner.kind !== 'bg')
  if (open) throw new Error(OPEN_ELSEWHERE)
  const isRunning = target.owners.some(owner => owner.isAlive && owner.kind === 'bg')
  const verb = isRunning ? 'Stop and delete' : 'Delete'
  const answer = await ask(verb + ' "' + name(session) + '"? This can\'t be undone.', [
    { label: verb, value: CONFIRM },
    { label: 'Cancel', value: 'cancel' },
  ])
  if (answer !== CONFIRM) return CANCELLED
  const { isDeleted, messages } = await remove($, session, target)
  if (!isDeleted) throw new Error(messages.join(' '))
  forget($, session.id)
  return ['Deleted session: ' + name(session), ...messages].join('\n')
}

async function outcome(command: Promise<string>) {
  try {
    return await command
  } catch (error) {
    return (
      "Couldn't delete the session: " + (error instanceof Error ? error.message : String(error))
    )
  }
}

async function appendResult($: EngineInterface, text: string) {
  try {
    await $.session.append({
      message: {
        type: 'system',
        name: 'delete-session.result',
        content: [{ type: 'text', text }],
        data: { text },
      },
    })
  } catch (error) {
    $.ui.log(text)
  }
}

async function askInline($: EngineInterface, text: string, labels: string[]) {
  return $.ui.ask(text, { header: 'Delete', options: labels }).catch(() => undefined)
}

async function runRemote($: EngineInterface, ref: string) {
  const command = run($, ref, {
    maxChoices: MAX_ASK_CHOICES,
    ask: async (text, options) => {
      const answer = await askInline(
        $,
        text,
        options.map(option => option.label)
      )
      return options.find(option => option.label === answer)?.value
    },
    pick: async () => {
      const recent = await recentSessions($, MAX_ASK_CHOICES)
      const answer = await askInline(
        $,
        'Which session?',
        recent.map(option => option.label)
      )
      return recent.find(option => option.label === answer)?.value ?? answer
    },
  })
  return outcome(command)
}

async function runTerminal($: EngineInterface, ref: string, isFullscreen: boolean) {
  let markAsked = () => {}
  const asked = new Promise<undefined>(resolve => {
    markAsked = () => resolve(undefined)
  })
  const askBand: Asker = (text, options) => {
    markAsked()
    return ask($, text, options)
  }
  const dialogs: Dialogs = {
    maxChoices: MAX_CHOICES,
    ask: askBand,
    pick: async () => askBand('Which session?', await recentSessions($, MAX_CHOICES)),
  }
  const done = outcome(!ref && isFullscreen ? deleteFromMenu($) : run($, ref, dialogs))
  const first = await Promise.race([done, asked])
  if (first !== undefined) return first
  void done.then(text => appendResult($, text))
  return ''
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    $.ui.invalidate('ui.render')
    try {
      await $.command.register({
        name: COMMAND,
        description: 'Delete a previous session',
        argumentHint: '[session ID or name]',
        immediate: true,
      })
    } catch (error) {
      $.ui.log('could not register /' + COMMAND + ': ' + String(error), { to: 'debug' })
    }
    return next(e)
  })

  on('prompt.autocomplete', { text: WARM_TEXT }, async ($, e, next) => {
    const head = COMMAND_ARGS.exec(e.text)
    if (!head) {
      void sessionIndex($)
      return next(e)
    }
    if (e.start < head[0].length) return next(e)
    const entries = await sessionIndex($)
    const view = await currentView($)
    const arg = e.text.slice(head[0].length, e.cursor)
    const own = await next(e)
    return {
      suggestions: [...own.suggestions, ...suggest(entries, arg, e.token, view)],
    }
  })

  on('prompt.edit', async ($, e, next) => {
    const box = await next(e)
    if (followPrompt($, box, COMMAND_ARGS)) void listNewest($)
    return box
  })

  on('prompt.change', ($, e, next) => {
    if (followPrompt($, e, COMMAND_ARGS)) void listNewest($)
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => {
    const elements = $.ui.resolve(e)
    const asked = drawQuestion(elements)
    if (e.surface !== 'terminal') return asked ?? next(e)
    if (asked || e.props.hasSurvey || e.props.isCollapsed || e.props.view.agentId) {
      hideRecent()
      return asked ?? next(e)
    }
    const { maxRows, bodyColumns } = e.props
    const columns = e.viewport?.columns ?? bodyColumns
    return drawRecent(elements, { maxRows, columns }) ?? next(e)
  })

  on('ui.render', { component: 'Pane', requestId: MENU_ID }, ($, e, next) => {
    if (e.surface !== 'terminal' || !menuView) return next(e)
    const { Client } = $.ui.resolve(e)
    return Client({
      key: 'menu',
      module: './menu.ts',
      props: menuProps($, menuView, e.props.bodyColumns, e.props.scroll.bodyRows),
      width: e.props.bodyColumns,
      height: e.props.scroll.bodyRows,
      autoFocus: true,
    })
  })

  on('ui.message', { element: 'menu' }, async ($, e, next) => {
    const data = e.data as Partial<Record<'enter' | keyof MenuFilter, unknown>> | null
    if (typeof data?.enter === 'string') {
      await pressEnter($, data.enter)
      return {}
    }
    if (typeof data?.query !== 'string') return next(e)
    asking = ''
    menu = {
      query: data.query,
      isAllProjects: data.isAllProjects === true,
      isBranchOnly: data.isBranchOnly === true,
      id: typeof data.id === 'string' ? data.id : '',
      index: typeof data.index === 'number' ? data.index : 0,
      start: typeof data.start === 'number' ? data.start : 0,
      offset: typeof data.offset === 'number' ? data.offset : 0,
    }
    $.ui.invalidate('ui.render')
    return {}
  })

  on('ui.key', { component: 'Prompt', key: LIST_KEY }, ($, e, next) => {
    if (question && e.key === 'escape') {
      question.answer(undefined)
      return {}
    }
    const hasModifier = e.ctrl || e.shift || e.meta
    return !hasModifier && pressRecent($, e.key, '/' + COMMAND + ' ') ? {} : next(e)
  })

  on('ui.render', { plugin: 'delete-session', component: 'result' }, ($, e, next) => {
    const data = e.props.data as { text?: unknown } | undefined
    if (typeof data?.text !== 'string') return next(e)
    const { Box, Text } = $.ui.resolve(e)
    return Box({
      children: [Text({ dimColor: true, children: RESULT_GUTTER }), Text({ children: data.text })],
    })
  })

  on('ui.render', { component: 'CommandOutput', props: { command: COMMAND } }, ($, e, next) => {
    const text = e.props.text.replace(OUTPUT_PREFIX, '').trim()
    if (text) return next({ ...e, props: { ...e.props, text } })
    const { Box } = $.ui.resolve(e)
    return Box({})
  })

  on('command.run', { command: COMMAND }, async ($, e) => {
    const ref = e.args.trim()
    const isTerminal = e.origin.kind === 'composer'
    const text = isTerminal
      ? await runTerminal($, ref, e.presentation.isFullscreen)
      : await runRemote($, ref)
    return { text, isTextDisplayOnly: true }
  })
}
