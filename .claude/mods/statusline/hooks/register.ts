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
// The remote and the default branch rarely change: read them again at most this often.
const LOCATE_MS = 60_000
const GIT_TIMEOUT_MS = 2_000
const EFFORT_LEVELS = new Set(['low', 'medium', 'high', 'xhigh', 'max'])

interface Usage {
  context: Snapshot['context']
  rateLimits: readonly SessionRateLimit[]
}

// Session state. The render hook reads `rendered` alone; every other hook updates the
// snapshot and calls `redraw`, which renders once and invalidates only on a change.
let options: Options = readOptions()
let snapshot: Snapshot = emptySnapshot()
let rendered = ''
let timer: Timer | undefined
let isRefreshing = false
// Git facts that change rarely, read again when the directory changes or LOCATE_MS passes.
let gitCwd: string | undefined
let gitRoot: string | undefined
let locatedAt = 0
// The last effort level read from the environment and settings, to tell a settings change
// from the level a turn reported.
let settingEffort: string | undefined

function emptySnapshot(): Snapshot {
  return { cwd: '', changes: { added: 0, modified: 0, deleted: 0 }, context: { window: 0 } }
}

function toWindow(limits: readonly SessionRateLimit[], kind: string): Window | undefined {
  const limit = limits.find(entry => entry.kind === kind)
  if (!limit?.resetsAt) return undefined
  const resetsAt = Date.parse(limit.resetsAt) / 1000
  return Number.isFinite(resetsAt) ? { pct: limit.percentUsed, resetsAt } : undefined
}

function applyUsage({ context, rateLimits }: Usage) {
  snapshot = {
    ...snapshot,
    context: { tokens: context.tokens, window: context.window, percent: context.percent },
    fiveHour: toWindow(rateLimits, 'five_hour'),
    sevenDay: toWindow(rateLimits, 'seven_day'),
  }
}

async function git($: EngineInterface, argv: string[], cwd: string) {
  const result = await $.process
    .run(argv, { cwd, timeoutMs: GIT_TIMEOUT_MS })
    .catch(() => undefined)
  return result?.exitCode === 0 ? result.stdout : undefined
}

/** Reads the root, the remote and the default branch. */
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

async function readEffort($: EngineInterface) {
  const env = await $.env.get('CLAUDE_CODE_EFFORT_LEVEL')
  if (env && EFFORT_LEVELS.has(env)) return env
  const setting = await $.settings.read({ key: 'effortLevel' })
  return typeof setting === 'string' && EFFORT_LEVELS.has(setting) ? setting : undefined
}

async function redraw($: EngineInterface) {
  const text = renderStatusline(snapshot, options, (await $.clock.now()) / 1000)
  if (text === rendered) return
  rendered = text
  $.ui.invalidate('ui.render')
}

/**
 * Re-reads the directory, the model, the usage figures and the working copy. A poll that
 * overlaps one is skipped. The usage call keeps the rate-limit decimals current, as
 * `session.measure` fires only when a window moves a whole point.
 */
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
    await refreshGit($, cwd, now)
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
  const [home, effort] = await Promise.all([$.env.get('HOME'), readEffort($)])
  settingEffort = effort
  snapshot = { ...snapshot, home, effort }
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

/** A changed effort setting, from `/effort` or an edit, wins over the last turn's level. */
async function settingsChanged($: EngineInterface) {
  const effort = await readEffort($)
  if (effort === settingEffort) return
  settingEffort = effort
  await updateEffort($, effort)
}

async function modelSwitched($: EngineInterface, model: string) {
  if (model === snapshot.model) return
  snapshot = { ...snapshot, model }
  await redraw($)
}

export const register: Register = (on, raw) => {
  options = readOptions(raw)

  on('session.start', async ($, e, next) => {
    await start($).catch(error =>
      $.ui.log(`statusline start failed: ${String(error)}`, { to: 'debug' })
    )
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    await measure($, e)
    return next(e)
  })

  // The level a turn ran at, after any downgrade for the model; once per turn.
  on('classic.Stop', async ($, e, next) => {
    await updateEffort($, e.effort?.level)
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

  // A new directory may be another repository: read git again before the next poll.
  on('classic.CwdChanged', async ($, e, next) => {
    gitCwd = undefined
    await refresh($)
    return next(e)
  })

  // A statusLine command in settings wins: its output passes through unchanged.
  on('ui.render', { component: 'StatusLine' }, ($, e, next) => {
    if (e.props.text !== null || e.props.isManaged || !rendered) return next(e)
    return next({ ...e, props: { ...e.props, text: rendered } })
  })
}
