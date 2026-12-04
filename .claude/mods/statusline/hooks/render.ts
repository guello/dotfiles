// Pure rendering of the status line: a snapshot of the session and the options in, the ANSI
// text the engine draws out. Nothing here touches `$`, so tests call it directly.

export type Theme = 'default' | 'mono'
export type BarStyle = 'solid' | 'dots' | 'braille' | 'gradient' | 'pacman'
export type EffortStyle = 'colored' | 'plain' | 'symbol'
export type ContextStyle = 'inline' | 'bar'
export type ContextWarning = 'none' | 'color' | 'icon' | 'both'
export type RepoLabel = 'auto' | 'name' | 'path' | 'folder'

/** The normalized `userConfig` values, plus the rows they lay out. */
export interface Options {
  theme: Theme
  barStyle: BarStyle
  pacmanTrail: boolean
  effortStyle: EffortStyle
  contextStyle: ContextStyle
  contextWarning: ContextWarning
  repoLabel: RepoLabel
  gitLinks: boolean
  showGit: boolean
  showEffort: boolean
  showContext: boolean
  showUsage: boolean
  showBurnRate: boolean
  /** Share of a window, in percent, that must elapse before its burn rate shows. */
  burnMinElapsed: number
  /** The theme's colors with the `*_color` settings applied. */
  colors: Palette
  /** Segments in order, `/` between rows; derived from the `show_*` values. */
  layout: Segment[]
}

export interface Repo {
  host: string
  owner: string
  name: string
}

export interface Window {
  /** Used percentage, 0 to 100. */
  pct: number
  /** Reset time, epoch seconds. */
  resetsAt: number
}

export interface Snapshot {
  cwd: string
  home?: string
  repo?: Repo
  branch?: string
  defaultBranch?: string
  changes: { added: number; modified: number; deleted: number }
  model?: string
  effort?: string
  context: { tokens?: number; window: number; percent?: number }
  fiveHour?: Window
  sevenDay?: Window
}

export type Segment =
  | 'logo'
  | 'repo'
  | 'branch'
  | 'status'
  | 'model'
  | 'effort'
  | 'context'
  | 'five-hour'
  | 'seven-day'
  | 'five-hour-burn'
  | 'seven-day-burn'
  | '/'

// Escapes
const ESC = '\x1b['
const RESET = '0'
const DIM = '2'
const sgr = (code: string) => (code ? `${ESC}${code}m` : '')
const paint = (code: string, text: string) => (code ? `${sgr(code)}${text}${sgr(RESET)}` : text)

// Glyphs
const GLYPH = {
  fillShade: '▓',
  emptyShade: '░',
  brailleFull: '⣿',
  dot: '•',
  middleDot: '·',
  pacman: 'ᗧ',
  warn: '⚠︎',
  github: '',
  gitlab: '',
  bitbucket: '',
  flame: '\u{1f525}',
}

const EFFORT_GLYPH: Record<string, string> = {
  low: '○',
  medium: '◐',
  high: '●',
  xhigh: '◉',
  max: '◈',
}

// Colors
export interface Palette {
  accent: string
  pacman: string
  /** Set from `logo_color`: replaces every host's brand color. */
  logo?: string
  repo: string
  branch: string
  context: string
  /** Set from `bar_color`: the fill of every bar style but gradient. */
  bar?: string
  /** Set from `effort_color`: replaces the per-level colors, also in mono. */
  effortOverride?: string
  model: string
  added: string
  modified: string
  deleted: string
  claude: string
  github: string
  gitlab: string
  bitbucket: string
  contextWarn: string
  contextHigh: string
  contextCrit: string
  effort: Record<string, string>
}

const COLORS: Palette = {
  accent: '38;2;10;145;178',
  pacman: '38;2;230;170;20',
  repo: '38;2;10;145;178',
  branch: '',
  context: '2',
  model: '1;38;5;173',
  added: '32',
  modified: '33',
  deleted: '31',
  claude: '38;2;215;119;87',
  github: '38;2;24;23;23',
  gitlab: '38;2;252;109;38',
  bitbucket: '38;2;0;82;204',
  contextWarn: '33',
  contextHigh: '38;5;208',
  contextCrit: '31',
  effort: { low: '33', medium: '32', high: '34', xhigh: '38;5;135' },
}

const MONO: Palette = {
  ...COLORS,
  accent: '',
  pacman: '',
  repo: '',
  model: '1',
  added: '',
  modified: '',
  deleted: '',
  github: '',
  gitlab: '',
  bitbucket: '',
  contextWarn: '',
  contextHigh: '',
  contextCrit: '',
}

const GRADIENT_FROM: Rgb = [255, 194, 0]
const GRADIENT_TO: Rgb = [246, 28, 27]
type Rgb = [number, number, number]

// Context thresholds: a token count, or a share of the window when that is smaller.
const CONTEXT_LEVELS = [
  { level: 'crit', tokens: 190_000, pct: 95 },
  { level: 'high', tokens: 175_000, pct: 85 },
  { level: 'warn', tokens: 150_000, pct: 75 },
] as const

// Burn index: used percentage over elapsed percentage of the window, in hundredths.
const BURN_COOL = 70
const BURN_HOT = 110
const BURN_CRIT = 150
export const FIVE_HOUR_SECONDS = 18_000
export const SEVEN_DAY_SECONDS = 604_800

const BAR_WIDTH = 10

// Options
const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback

const flag = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback)

/** Fixed row order; the `show_*` values drop segments, and a row left empty is dropped. */
function layoutOf(options: Omit<Options, 'layout' | 'colors'>): Segment[] {
  const { showGit, showEffort, showContext, showUsage, showBurnRate } = options
  const inlineContext = showContext && options.contextStyle === 'inline'
  const rows: (Segment | false)[][] = [
    [showGit && 'logo', showGit && 'repo', showGit && 'branch', showGit && 'status'],
    ['model', showEffort && 'effort', inlineContext && 'context'],
    [showContext && !inlineContext && 'context'],
    [showUsage && 'five-hour', showUsage && showBurnRate && 'five-hour-burn'],
    [showUsage && 'seven-day', showUsage && showBurnRate && 'seven-day-burn'],
  ]
  return rows.flatMap((row, i) => [
    ...(i ? (['/'] as const) : []),
    ...row.filter((segment): segment is Segment => segment !== false),
  ])
}

/**
 * Normalizes the `userConfig` values, keyed as the manifest declares them. A value that is
 * missing or of the wrong type falls back to its default.
 */
export function readOptions(raw: Record<string, unknown> = {}): Options {
  const options = {
    theme: pick(raw.theme, ['default', 'mono'], 'default'),
    barStyle: pick(raw.bar_style, ['solid', 'dots', 'braille', 'gradient', 'pacman'], 'solid'),
    pacmanTrail: flag(raw.pacman_trail, false),
    effortStyle: pick(raw.effort_style, ['colored', 'plain', 'symbol'], 'colored'),
    contextStyle: pick(raw.context_style, ['inline', 'bar'], 'inline'),
    contextWarning: pick(raw.context_warning, ['none', 'color', 'icon', 'both'], 'none'),
    repoLabel: pick(raw.repo_label, ['auto', 'name', 'path', 'folder'], 'auto'),
    gitLinks: flag(raw.git_links, true),
    showGit: flag(raw.show_git, true),
    showEffort: flag(raw.show_effort, true),
    showContext: flag(raw.show_context, true),
    showUsage: flag(raw.show_usage, true),
    showBurnRate: flag(raw.show_burn_rate, true),
    burnMinElapsed:
      typeof raw.burn_rate_min_elapsed === 'number' && Number.isFinite(raw.burn_rate_min_elapsed)
        ? Math.min(Math.max(raw.burn_rate_min_elapsed, 0), 100)
        : 0,
  } satisfies Omit<Options, 'layout' | 'colors'>
  return { ...options, colors: paletteOf(options.theme, raw), layout: layoutOf(options) }
}

const ANSI_NAMES = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white']

/**
 * A color setting as an SGR foreground code: `#rgb` or `#rrggbb`, an ANSI name (`red`,
 * `bright-blue`, `gray`), or a 256-color index (`208`). Empty or invalid reads undefined.
 */
export function parseColor(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const color = value.trim().toLowerCase()
  const hex = color.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/)?.[1]
  if (hex) {
    const full = hex.length === 3 ? [...hex].map(c => c + c).join('') : hex
    return `38;2;${[0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16)).join(';')}`
  }
  if (/^\d{1,3}$/.test(color) && Number(color) <= 255) return `38;5;${Number(color)}`
  if (color === 'gray' || color === 'grey') return '90'
  const bright = color.startsWith('bright-')
  const index = ANSI_NAMES.indexOf(bright ? color.slice('bright-'.length) : color)
  return index < 0 ? undefined : String((bright ? 90 : 30) + index)
}

function paletteOf(theme: Theme, raw: Record<string, unknown>): Palette {
  const base = theme === 'mono' ? MONO : COLORS
  const model = parseColor(raw.model_color)
  return {
    ...base,
    logo: parseColor(raw.logo_color),
    repo: parseColor(raw.repo_color) ?? base.repo,
    branch: parseColor(raw.branch_color) ?? base.branch,
    model: model ? `1;${model}` : base.model,
    effortOverride: parseColor(raw.effort_color),
    context: parseColor(raw.context_color) ?? base.context,
    bar: parseColor(raw.bar_color),
  }
}

type HostKind = 'github' | 'gitlab' | 'bitbucket' | ''

function hostKind(host: string | undefined): HostKind {
  if (!host) return ''
  const lower = host.toLowerCase()
  if (lower.includes('github')) return 'github'
  if (lower.includes('gitlab')) return 'gitlab'
  if (lower.includes('bitbucket')) return 'bitbucket'
  return ''
}

const hyperlink = (url: string, text: string) =>
  url ? `\x1b]8;;${url}\x07${text}\x1b]8;;\x07` : text

// Formatting
/**
 * The model's display name as the status line command input has it: `claude-opus-5-5[1m]`
 * reads `Opus 5.5`, as does `Opus 5.5 (1M context)`. An ID of another shape is kept as is.
 */
export function modelName(model: string) {
  const id = model
    .replace(/ \(.*\)$/, '')
    .replace(/\[.*\]$/, '')
    .replace(/^(?:[a-z]{2,}\.)?anthropic\./, '')
    .replace(/^claude-/, '')
    .replace(/(?:-\d{8}|@\d{8}|-v\d+(?::\d+)?)$/, '')
  const title = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)
  const familyFirst = id.match(/^([a-z]+)-(\d+)(?:-(\d{1,2}))?$/)
  if (familyFirst?.[1] && familyFirst[2])
    return `${title(familyFirst[1])} ${familyFirst[2]}${familyFirst[3] ? `.${familyFirst[3]}` : ''}`
  const versionFirst = id.match(/^(\d+)(?:-(\d{1,2}))?-([a-z]+)$/)
  if (versionFirst?.[1] && versionFirst[3])
    return `${title(versionFirst[3])} ${versionFirst[1]}${versionFirst[2] ? `.${versionFirst[2]}` : ''}`
  return id
}

export function formatPct(pct: number) {
  return `${pct.toFixed(1).replace(/\.0$/, '')}%`
}

export function formatTokens(n: number) {
  const scale = n >= 1_000_000 ? [1_000_000, 'M'] : n >= 1_000 ? [1_000, 'k'] : undefined
  if (!scale) return String(n)
  const [unit, suffix] = scale as [number, string]
  const whole = Math.floor(n / unit)
  const frac = Math.floor((n % unit) / (unit / 10))
  return frac ? `${whole}.${frac}${suffix}` : `${whole}${suffix}`
}

export function formatRemaining(resetsAt: number, now: number) {
  const rem = Math.floor(resetsAt - now)
  if (rem <= 0) return 'now'
  const d = Math.floor(rem / 86_400)
  const h = Math.floor((rem % 86_400) / 3_600)
  const m = Math.floor((rem % 3_600) / 60)
  return `${d ? `${d}d` : ''}${d || h ? `${h}h` : ''}${m}m`
}

/**
 * The window's pace in hundredths: 100 uses it up exactly at the reset. Undefined while too
 * little of the window has elapsed, except with nothing used, which is exactly 0 at any time.
 */
export function burnIndex(window: Window, seconds: number, now: number, minElapsed = 0) {
  if (window.pct === 0) return 0
  const elapsed = seconds - Math.max(window.resetsAt - now, 0)
  if (elapsed <= 0 || elapsed * 100 < seconds * minElapsed) return undefined
  return Math.floor((window.pct * seconds) / elapsed + 0.5)
}

// Bars
function ramp(i: number, steps: number, from: Rgb, to: Rgb) {
  const d = steps > 1 ? steps - 1 : 1
  return from.map((c, k) => c + Math.trunc((((to[k] ?? c) - c) * i) / d)).join(';')
}

function rampText(text: string, from: Rgb, mid: Rgb, to: Rgb) {
  const chars = [...text]
  const len = chars.length
  const midIndex = Math.trunc((len - 1) / 2)
  const out = chars.map((char, i) => {
    let rgb: string
    if (i <= midIndex && midIndex > 0) rgb = ramp(i, midIndex + 1, from, mid)
    else if (midIndex < len - 1) rgb = ramp(i - midIndex, len - midIndex, mid, to)
    else rgb = ramp(i, len, from, to)
    return `${ESC}1;38;2;${rgb}m${char}`
  })
  return out.join('') + sgr(RESET)
}

function renderBar(pct: number, options: Options, colors: Palette) {
  const filled = Math.min(Math.floor((Math.trunc(pct) * BAR_WIDTH + 50) / 100), BAR_WIDTH)
  const cells: string[] = []
  if (options.barStyle === 'pacman') {
    const trail = options.pacmanTrail ? sgr(RESET) + paint(DIM, GLYPH.middleDot) : ' '
    for (let i = 0; i < BAR_WIDTH; i++) {
      if (filled > 0 && i === filled - 1)
        cells.push(paint(colors.bar ?? colors.pacman, GLYPH.pacman))
      else if (i < filled) cells.push(trail)
      else cells.push(sgr(RESET) + paint(DIM, GLYPH.dot))
    }
    return cells.join('') + sgr(RESET)
  }
  const dotted = options.barStyle === 'braille' || options.barStyle === 'dots'
  const glyph = options.barStyle === 'dots' ? GLYPH.dot : GLYPH.brailleFull
  const fill = dotted ? glyph : GLYPH.fillShade
  const empty = dotted ? glyph : GLYPH.emptyShade
  for (let i = 0; i < BAR_WIDTH; i++) {
    if (i < filled) {
      if (options.barStyle === 'gradient' && options.theme !== 'mono')
        cells.push(`${ESC}38;2;${ramp(i, BAR_WIDTH, GRADIENT_FROM, GRADIENT_TO)}m${fill}`)
      else if (dotted) cells.push(sgr(colors.bar ?? colors.accent) + fill)
      else cells.push(sgr(colors.bar ?? '') + fill)
    } else {
      cells.push(sgr(RESET) + (dotted ? sgr(DIM) : '') + empty)
    }
  }
  return cells.join('') + sgr(RESET)
}

function usageLine(
  label: string,
  pct: number,
  detail: string,
  options: Options,
  colors: Palette,
  color = DIM
) {
  return `${label.padEnd(7)} ${renderBar(pct, options, colors)} ${formatPct(pct)} ${paint(color, detail)}`
}

// Context
function contextLevel(tokens: number, size: number) {
  for (const { level, tokens: limit, pct } of CONTEXT_LEVELS) {
    const scaled = Math.floor((size * pct) / 100)
    const threshold = size > 0 && scaled < limit ? scaled : limit
    if (tokens >= threshold) return level
  }
  return undefined
}

// Segments
interface Context {
  snapshot: Snapshot
  options: Options
  colors: Palette
  now: number
  repoUrl: string
  branchUrl: string
  kind: HostKind
}

type Render = (context: Context) => string

const SEGMENT_RENDERERS: Record<Exclude<Segment, '/'>, Render> = {
  logo({ kind, colors }) {
    if (!kind) return ''
    return ` ${paint(colors.logo ?? colors[kind], GLYPH[kind])}`
  },

  repo({ snapshot, options, colors, repoUrl }) {
    const { cwd, home, repo } = snapshot
    let text = ''
    if (options.repoLabel === 'path')
      text = home && cwd.startsWith(home) ? `~${cwd.slice(home.length)}` : cwd
    else if (options.repoLabel === 'folder') text = basename(cwd)
    else if (options.repoLabel === 'name') text = repo?.name ?? ''
    else if (repo) text = `${repo.owner}/${repo.name}`
    text ||= basename(cwd)
    if (!text) return ''
    return ` ${paint(colors.repo, hyperlink(repoUrl, text))}`
  },

  branch({ snapshot, colors, branchUrl }) {
    return snapshot.branch ? ` ${paint(colors.branch, hyperlink(branchUrl, snapshot.branch))}` : ''
  },

  status({ snapshot, colors }) {
    const { added, modified, deleted } = snapshot.changes
    const parts = [
      [added, colors.added, '+'],
      [modified, colors.modified, '~'],
      [deleted, colors.deleted, '-'],
    ] as const
    const status = parts
      .filter(([count]) => count > 0)
      .map(([count, color, sign]) => `${sgr(color)}${paint(DIM, `${sign}${count}`)}`)
      .join('')
    return status ? paint(DIM, GLYPH.middleDot) + status : ''
  },

  model({ snapshot, colors }) {
    const model = snapshot.model && modelName(snapshot.model)
    return model ? paint(colors.model, model) : ''
  },

  effort({ snapshot, options, colors }) {
    const { effort } = snapshot
    if (!effort) return ''
    if (options.effortStyle === 'symbol') {
      const glyph = EFFORT_GLYPH[effort] ?? '\u25cf'
      if (colors.effortOverride) return ` ${paint(colors.effortOverride, glyph)}`
      return ` ${options.theme === 'mono' ? glyph : paint(colors.claude, glyph)}`
    }
    if (options.effortStyle === 'plain') return ` ${effort}`
    if (colors.effortOverride) return ` ${paint(colors.effortOverride, effort)}`
    if (options.theme === 'mono') return ` ${effort}`
    if (effort === 'max')
      return ` ${rampText(effort, [150, 90, 255], [230, 90, 200], [255, 110, 120])}`
    const color = colors.effort[effort]
    return ` ${color ? paint(color, effort) : effort}`
  },

  context({ snapshot, options, colors }) {
    const tokens = snapshot.context.tokens ?? 0
    const size = snapshot.context.window
    let detail = formatTokens(tokens)
    if (size > 0) detail += `/${formatTokens(size)}`
    const level = options.contextWarning !== 'none' ? contextLevel(tokens, size) : undefined
    const levelColor = level
      ? { crit: colors.contextCrit, high: colors.contextHigh, warn: colors.contextWarn }[level]
      : ''
    const icon =
      level && (options.contextWarning === 'icon' || options.contextWarning === 'both')
        ? ` ${sgr(levelColor || RESET)}${GLYPH.warn}${sgr(RESET)}`
        : ''
    const tinted = options.contextWarning === 'color' || options.contextWarning === 'both'
    const color = (tinted && levelColor) || colors.context
    const pct = snapshot.context.percent ?? 0
    const body =
      options.contextStyle === 'bar'
        ? usageLine('context', pct, detail, options, colors, color)
        : ` ${paint(color, detail)}`
    return body + icon
  },

  'five-hour': ({ snapshot, options, colors, now }) =>
    snapshot.fiveHour
      ? usageLine(
          '5-hour',
          snapshot.fiveHour.pct,
          formatRemaining(snapshot.fiveHour.resetsAt, now),
          options,
          colors
        )
      : '',

  'seven-day': ({ snapshot, options, colors, now }) =>
    snapshot.sevenDay
      ? usageLine(
          'weekly',
          snapshot.sevenDay.pct,
          formatRemaining(snapshot.sevenDay.resetsAt, now),
          options,
          colors
        )
      : '',

  'five-hour-burn': ({ snapshot, options, now }) =>
    snapshot.fiveHour
      ? renderBurn(
          burnIndex(snapshot.fiveHour, FIVE_HOUR_SECONDS, now, options.burnMinElapsed),
          options
        )
      : '',

  'seven-day-burn': ({ snapshot, options, now }) =>
    snapshot.sevenDay
      ? renderBurn(
          burnIndex(snapshot.sevenDay, SEVEN_DAY_SECONDS, now, options.burnMinElapsed),
          options
        )
      : '',
}

export function renderBurn(burn: number | undefined, options: Options) {
  if (burn === undefined) return ''
  let color = ''
  if (options.theme === 'mono') color = DIM
  else if (burn < BURN_COOL) color = '32'
  else if (burn > BURN_CRIT) color = '31'
  else if (burn >= BURN_HOT) color = '33'
  let value = `${Math.floor(burn / 100)}.${String(burn % 100).padStart(2, '0')}x`
  if (burn > 100) value += GLYPH.flame
  return ` ${paint(color, value)}`
}

function basename(path: string) {
  return path.replace(/\/+$/, '').split('/').pop() ?? ''
}

function remoteUrls(snapshot: Snapshot, options: Options, kind: HostKind) {
  const { repo, branch } = snapshot
  if (!options.gitLinks || !repo) return { repoUrl: '', branchUrl: '' }
  const repoUrl = `https://${repo.host}/${repo.owner}/${repo.name}`
  const base = snapshot.defaultBranch || 'main'
  let branchUrl = ''
  if (branch && branch !== base) {
    if (kind === 'github') branchUrl = `${repoUrl}/compare/${base}...${branch}`
    else if (kind === 'gitlab') branchUrl = `${repoUrl}/-/compare/${base}...${branch}`
    else if (kind === 'bitbucket') branchUrl = `${repoUrl}/branches/compare/${branch}..${base}`
  }
  return { repoUrl, branchUrl }
}

/**
 * Renders the whole status line. `now` is epoch seconds. Segments carry their own left
 * separator, which the first one on a line drops; empty lines are dropped.
 */
export function renderStatusline(snapshot: Snapshot, options: Options, now: number) {
  const { colors } = options
  const kind = hostKind(snapshot.repo?.host)
  const context: Context = {
    snapshot,
    options,
    colors,
    now,
    kind,
    ...remoteUrls(snapshot, options, kind),
  }
  const dot = paint(DIM, GLYPH.middleDot)
  const lines: string[] = []
  let line = ''
  for (const segment of [...options.layout, '/' as const]) {
    if (segment === '/') {
      if (line) lines.push(line)
      line = ''
      continue
    }
    let rendered = SEGMENT_RENDERERS[segment](context)
    if (!rendered) continue
    if (!line) {
      if (rendered.startsWith(' ')) rendered = rendered.slice(1)
      if (rendered.startsWith(dot)) rendered = rendered.slice(dot.length)
    }
    line += rendered
  }
  return lines.join('\n')
}
