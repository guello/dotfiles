import type { EngineInterface, Register, SessionRateLimit, Timer } from 'claude-code'

import {
  DEFAULT_BRANCH,
  parseDefaultBranch,
  parseRemote,
  parseStatus,
  REMOTE,
  STATUS,
  TOPLEVEL,
} from './git'
import { type Options, readOptions, renderStatusline, type Snapshot, type Window } from './render'

const POLL_MS = 5_000
const LOCATE_MS = 60_000
const GIT_TIMEOUT_MS = 2_000
const EFFORT_LEVELS = new Set(['low', 'medium', 'high', 'xhigh', 'max'])
const USED_UP = 100
const LIMIT_NEAR = 90
const RESET_DRIFT = 60
const CONFIG_PREFIX = 'statusline.'
const LIMIT_NAMES = { fiveHour: /session|5-hour/i, sevenDay: /week/i }

type LimitKey = keyof typeof LIMIT_NAMES

interface Usage {
  context: Snapshot['context']
  rateLimits: readonly SessionRateLimit[]
}

interface EffortSettings {
  effortLevel?: unknown
  modelSettings?: Record<string, { effortLevel?: unknown }>
}

let options: Options = readOptions()
let snapshot: Snapshot = emptySnapshot()
let rendered = ''
let timer: Timer | undefined
let isRefreshing = false
let gitCwd: string | undefined
let gitRoot: string | undefined
let locatedAt = 0
let settingEffort: string | undefined
let limitedUntil: Partial<Record<LimitKey, number>> = {}

function emptySnapshot(): Snapshot {
  return { cwd: '', changes: { added: 0, modified: 0, deleted: 0 }, context: { window: 0 } }
}

function toWindow(
  limits: readonly SessionRateLimit[],
  kind: string,
  limited?: number
): Window | undefined {
  const limit = limits.find(entry => entry.kind === kind)
  if (!limit?.resetsAt) return undefined
  const resetsAt = Date.parse(limit.resetsAt) / 1000
  if (!Number.isFinite(resetsAt)) return undefined
  const isLimited = limited !== undefined && resetsAt <= limited + RESET_DRIFT
  return { pct: isLimited ? USED_UP : limit.percentUsed, resetsAt }
}

function applyUsage({ context, rateLimits }: Usage) {
  snapshot = {
    ...snapshot,
    context: { tokens: context.tokens, window: context.window, percent: context.percent },
    fiveHour: toWindow(rateLimits, 'five_hour', limitedUntil.fiveHour),
    sevenDay: toWindow(rateLimits, 'seven_day', limitedUntil.sevenDay),
  }
}

async function git($: EngineInterface, argv: string[], cwd: string) {
  const result = await $.process
    .run(argv, { cwd, timeoutMs: GIT_TIMEOUT_MS })
    .catch(() => undefined)
  return result?.exitCode === 0 ? result.stdout : undefined
}

async function locate($: EngineInterface, cwd: string, now: number) {
  gitCwd = cwd
  locatedAt = now
  gitRoot = (await git($, TOPLEVEL, cwd))?.trim() || undefined
  if (!gitRoot) {
    snapshot = { ...snapshot, repo: undefined, defaultBranch: undefined }
    return
  }
  const [remote, defaultBranch] = await Promise.all([
    git($, REMOTE, gitRoot),
    git($, DEFAULT_BRANCH, gitRoot),
  ])
  snapshot = {
    ...snapshot,
    repo: parseRemote(remote),
    defaultBranch: defaultBranch === undefined ? undefined : parseDefaultBranch(defaultBranch),
  }
}

async function refreshGit($: EngineInterface, cwd: string, now: number) {
  if (cwd !== gitCwd || now - locatedAt >= LOCATE_MS) await locate($, cwd, now)
  const status = gitRoot ? await git($, STATUS, gitRoot) : undefined
  const { branch, changes } = status === undefined ? parseStatus('') : parseStatus(status)
  snapshot = { ...snapshot, branch, changes }
}

async function readEffort($: EngineInterface, model: string | undefined) {
  const env = await $.env.get('CLAUDE_CODE_EFFORT_LEVEL')
  if (env && EFFORT_LEVELS.has(env)) return env
  const settings: EffortSettings = await $.settings.read()
  const saved = model
    ? settings.modelSettings?.[model.replace(/\[[^\]]*\]$/, '')]?.effortLevel
    : undefined
  const level = saved ?? settings.effortLevel
  return typeof level === 'string' && EFFORT_LEVELS.has(level) ? level : undefined
}

async function redraw($: EngineInterface) {
  const text = renderStatusline(snapshot, options, (await $.clock.now()) / 1000)
  if (text === rendered) return
  rendered = text
  $.ui.invalidate('ui.render')
}

async function refresh($: EngineInterface) {
  if (isRefreshing) return
  isRefreshing = true
  try {
    const [cwd, model, usage, now] = await Promise.all([
      $.session.cwd(),
      $.session.model(),
      $.session.usage(),
      $.clock.now(),
    ])
    applyUsage(usage)
    snapshot = { ...snapshot, cwd, model }
    if (options.showGit) await refreshGit($, cwd, now)
    await redraw($)
  } catch (error) {
    $.ui.log(`statusline refresh failed: ${String(error)}`, { to: 'debug' })
  } finally {
    isRefreshing = false
  }
}

function startPolling($: EngineInterface) {
  timer?.cancel()
  timer = $.clock.every(POLL_MS, () => void refresh($))
}

async function start($: EngineInterface) {
  snapshot = emptySnapshot()
  rendered = ''
  gitCwd = undefined
  gitRoot = undefined
  locatedAt = 0
  const effort = await readEffort($, await $.session.model())
  settingEffort = effort
  snapshot = { ...snapshot, effort }
  await refresh($)
  startPolling($)
}

async function measure($: EngineInterface, usage: Usage) {
  applyUsage(usage)
  await redraw($)
}

async function updateEffort($: EngineInterface, level: string | undefined) {
  if (!level || level === snapshot.effort) return
  snapshot = { ...snapshot, effort: level }
  await redraw($)
}

async function settingsChanged($: EngineInterface) {
  const effort = await readEffort($, snapshot.model)
  if (effort === settingEffort) return
  settingEffort = effort
  await updateEffort($, effort)
}

function limitedWindow(message: string | undefined): LimitKey | undefined {
  const keys: LimitKey[] = ['fiveHour', 'sevenDay']
  const named = keys.find(key => message !== undefined && LIMIT_NAMES[key].test(message))
  if (named) return named
  const fullest =
    (snapshot.sevenDay?.pct ?? 0) > (snapshot.fiveHour?.pct ?? 0) ? 'sevenDay' : 'fiveHour'
  return (snapshot[fullest]?.pct ?? 0) >= LIMIT_NEAR ? fullest : undefined
}

async function limitReached($: EngineInterface, message: string | undefined) {
  const key = limitedWindow(message)
  const window = key && snapshot[key]
  if (!key || !window) return
  limitedUntil = { ...limitedUntil, [key]: window.resetsAt }
  snapshot = { ...snapshot, [key]: { ...window, pct: USED_UP } }
  await redraw($)
}

async function modelSwitched($: EngineInterface, model: string) {
  if (model === snapshot.model) return
  snapshot = { ...snapshot, model }
  await redraw($)
}

function isUnused(field: string) {
  const { showGit, gitRepo, context, contextAlert, showUsage } = options
  switch (field) {
    case 'git_repo':
    case 'git_diff':
      return !showGit
    case 'git_repo_icon':
    case 'git_repo_links':
      return !showGit || gitRepo === 'off'
    case 'bar_style':
      return !showUsage && context !== 'bar'
    case 'context_alert':
      return context === 'off'
    case 'context_threshold':
      return context === 'off' || contextAlert === 'off'
    case 'burn_rate':
      return !showUsage
    default:
      return false
  }
}

export const register: Register = (on, raw) => {
  options = readOptions(raw)

  on('config.describe', ($, e, next) => {
    if (!e.key.startsWith(CONFIG_PREFIX)) return next(e)
    return next({ ...e, isHidden: e.isHidden || isUnused(e.key.slice(CONFIG_PREFIX.length)) })
  })

  on('session.start', async ($, e, next) => {
    $.ui.invalidate('config.describe')
    await start($).catch(error =>
      $.ui.log(`statusline start failed: ${String(error)}`, { to: 'debug' })
    )
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    await measure($, e)
    return next(e)
  })

  on('classic.Stop', async ($, e, next) => {
    await updateEffort($, e.effort?.level)
    return next(e)
  })

  on('classic.StopFailure', async ($, e, next) => {
    if (e.error === 'rate_limit') await limitReached($, e.last_assistant_message)
    return next(e)
  })

  on('classic.PostModelSwitch', async ($, e, next) => {
    await modelSwitched($, e.to_model)
    return next(e)
  })

  on('classic.ConfigChange', async ($, e, next) => {
    await settingsChanged($)
    return next(e)
  })

  on('classic.CwdChanged', async ($, e, next) => {
    gitCwd = undefined
    await refresh($)
    return next(e)
  })

  on('ui.render', { component: 'StatusLine' }, ($, e, next) => {
    if (e.props.text !== null || e.props.isManaged || !rendered) return next(e)
    return next({ ...e, props: { ...e.props, text: rendered } })
  })
}
