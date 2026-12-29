import { spawnSync } from 'node:child_process'
import { existsSync, globSync, realpathSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const PERMISSIONS_FILE = join(homedir(), '.claude/settings.json')

const LISTS = { ask: 'Bash', deny: 'Read' } as const
const ENTRY = /^(\w+)(?:\((.*)\))?$/s
const ASSIGNMENT = /^[A-Za-z_]\w*\+?=/
const KEYWORDS = new Set(['!', '{', 'do', 'elif', 'else', 'if', 'then', 'until', 'while'])
const SHELLS = new Set('bash dash eval fish ksh sh ssh su trap watch zsh'.split(' '))
const WRAPPERS = new Set(
  `arch builtin caffeinate command coproc doas env exec find nice nocorrect noglob nohup
  parallel setsid stdbuf sudo time timeout watch xargs`.split(/\s+/)
)
const GROUP_STARTS = new Set(['{', 'case', 'for', 'if', 'select', 'until', 'while'])
const GROUP_ENDS = new Set(['}', 'done', 'esac', 'fi'])
const STDIN_SHELLS = new Set('bash dash fish ksh sh zsh'.split(' '))
const ARGUMENT_READERS = new Set(['find', 'parallel', 'xargs'])
const PROCESS_INPUT = '<('
const PIPED_SHELL = 'a shell runs piped input'
const FILE_LIST_READERS = new Set(['parallel', 'read', 'xargs'])
const COPIERS = new Set(['cp', 'rsync', 'scp'])
const TREE_READERS = new Set([
  ...COPIERS,
  ...'diff egrep fgrep find ggrep grep gtar rg tar zip'.split(' '),
])
const FIND_COMMANDS = new Set(['-exec', '-execdir', '-ok', '-okdir'])
const FIND_UNSAFE = /^-(?:delete|fls|fprint.*|ls|printf|quit)$/
const NAMES_ONLY = new Set(
  `-c -l -q --count --count-matches --files --files-with-matches --files-without-match --quiet
  --silent`.split(/\s+/)
)
const RECURSIVE_OPTIONS = new Set(['-R', '-a', '-r', '--archive', '--recursive'])
const PATTERN_OPTIONS = new Set(['-e', '-f', '--file', '--files', '--regexp'])
const GREP_VALUE_OPTIONS = new Set(
  `-A -B -C -D -d -e -f -m --after-context --before-context --binary-files --devices
  --directories --exclude --exclude-dir --exclude-from --file --include --include-dir --label
  --max-count --regexp`.split(/\s+/)
)
const RG_VALUE_OPTIONS = new Set(
  `-A -B -C -E -G -M -T -d -e -f -g -j -m -r -t --after-context --before-context --color --colors
  --context --context-separator --dfa-size-limit --encoding --engine --field-context-separator
  --field-match-separator --file --generate --glob --glob-not --hostname-bin --hyperlink-format --iglob
  --ignore-file --in --in0 --max-bytes --max-columns --max-count --max-depth --max-filesize
  --path-separator --pre --pre-glob --regex-size-limit --regexp --replace --sort --sortr
  --threads --type --type-add --type-clear --type-not`.split(/\s+/)
)
const TAR_VALUE_OPTIONS = new Set(
  `-C -T -X -b -f -s --directory --exclude --exclude-from --file --files-from --format --gid
  --gname --include --newer --newer-mtime --newer-mtime-than --newer-than --older --older-mtime
  --older-mtime-than --older-than --options --passphrase --strip-components --uid --uname
  --use-compress-program`.split(/\s+/)
)
const RSYNC_VALUE_OPTIONS = new Set(
  `-B -M -T -e -f --address --block-size --bwlimit --checksum-seed --chmod --chown
  --compare-dest --compress-level --config --contimeout --copy-dest --exclude --exclude-from
  --files-from --filter --include --include-from --link-dest --log-file --log-file-format
  --max-size --min-size --only-write-batch --out-format --partial-dir --password-file --port
  --protocol --read-batch --rsh --rsync-path --sockopts --temp-dir --timeout --write-batch`.split(
    /\s+/
  )
)
const DIFF_VALUE_OPTIONS = new Set(
  `-C -D -F -I -L -S -U -W -X -x --exclude --exclude-from --ifdef --ignore-matching-lines
  --label --show-function-line --starting-file --width`.split(/\s+/)
)
const VALUE_OPTIONS: Record<string, Set<string>> = {
  diff: DIFF_VALUE_OPTIONS,
  egrep: GREP_VALUE_OPTIONS,
  fgrep: GREP_VALUE_OPTIONS,
  grep: GREP_VALUE_OPTIONS,
  rg: RG_VALUE_OPTIONS,
  rsync: RSYNC_VALUE_OPTIONS,
  tar: TAR_VALUE_OPTIONS,
}
const LONG_FLAGS = new Set(
  `--append --archive --brief --checksum --color --compress --context --count --create --delete
  --dereference-recursive --dry-run --extended-regexp --files-with-matches
  --files-without-match --fixed-strings --gzip --human-readable --ignore-case --invert-match
  --line-number --new-file --no-filename --no-messages --null --only-matching --partial
  --perl-regexp --progress --quiet --recursive --silent --stats --text --unified --update --verbose
  --with-filename --word-regexp`.split(/\s+/)
)
const SHORT_FLAGS: Record<string, string> = {
  diff: '0123456789BENTZabcdeinpqrstuwy',
  grep: '0123456789EFGHILPRUVZabchilnoqrsuvwxyz',
  rsync: '0ACDHILOPRSUWXacdghiklnopqrtuvxyz',
  tar: 'JPUachjklmoprtuvxz',
}
const EXCLUDE_OPTIONS = new Set(['--exclude', '--exclude-dir'])
const PLAIN_PATTERN = /^[\w.*@+-]+$/
const INCLUDE_PATTERN = /^[\w.*?{},@+-]+$/
const RG_GLOBS = new Set(['-g', '--glob', '--iglob'])
const RG_SELECTION = new Set(
  `-. -L -T -d -g -t -u --follow --glob --glob-case-insensitive --hidden --iglob --ignore-file
  --max-depth --no-config --no-ignore --no-ignore-dot --no-ignore-exclude --no-ignore-files
  --no-ignore-global --no-ignore-parent --no-ignore-vcs --type --type-add --type-clear
  --type-not --unrestricted`.split(/\s+/)
)
const RSYNC_FILTERS = new Set(['-F', '-f', '--filter', '--include', '--include-from'])
const RG_ALL = ['--no-config', '--hidden', '--no-ignore']
const LIST_LIMITS = { maxBuffer: 2 ** 28, timeout: 3000 }
const UNLISTED = 'the files that it reads cannot be listed'
const GIT_VALUE_OPTIONS = new Set(
  '--attr-source --config-env --git-dir --namespace --work-tree -C -c'.split(' ')
)
const GH_REPOSITORY_OPTIONS = new Set(['-R', '--repo'])
const FOLDER_WORDS = new Set(['-C', 'cd', 'pushd'])
const HEREDOC = /(?<!<)<<-?\s*\\?(['"]?)([\w-]+)\1([^\n]*)\n([\s\S]*?\n)?[\t ]*\2(?=\n|$)/g
const HOME_VARIABLE = /\$(?:HOME\b|\{HOME\})/g
const NAME_SEPARATORS = /[<>=:,@{}]/
const REDIRECT = /&>>?[|!]?|<<<|<<-?|<[>&]?|>>?[|!&]?/y
const ANSI_STRING = /'((?:\\[\s\S]|[^'\\])*)'?/y
const ANSI_ESCAPE = /\\(?:x([\da-fA-F]{1,2})|u([\da-fA-F]{1,4})|([0-7]{1,3})|([\s\S]))/g
const ANSI_CHARACTERS: Record<string, string> = { n: '\n', r: '\r', t: '\t' }
const GLOB = /[*?]|\[.+\]|\{.+\}/
const RECURSIVE_GLOB = /(?:^|\/)\*\*(?:\/|$)/
const UNRESOLVED = new RegExp(`\\$|${GLOB.source}`)
const QUOTED_NAMES = /(['"`])([^'"`\n]+)\1/g
const SCRIPT_CHARACTERS = /[\s'"`()$;|]/
const UNICODE_SPACES = /[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g
const GREP_LOCATION = /[:-]\d+[:-] /g
const FIELD_ACCESS = /^[^/]*\.key$/

type Matcher = (value: string) => boolean

export interface Rule {
  pattern: string
  body: string
  test: Matcher
}

export interface Permissions {
  ask: Rule[]
  deny: Rule[]
  issues: string[]
}

interface Match {
  command: string
  pattern: string
  file?: string
}

interface Command {
  words: string[]
  targets: string[]
  isPiped: boolean
  isCaptured: boolean
}

interface Options {
  options: { name: string; value?: string; at: number }[]
  operands: { value: string; at: number }[]
}

interface Listing {
  program: 'find' | 'rg'
  args: string[]
  cwd: string
  roots: string[]
  isFollowing: boolean
  skipped?: RegExp[]
}

function escape(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function resolvePath(path: string, cwd: string) {
  const unprefixed = path.startsWith('@') ? path.slice(1) : path
  if (unprefixed === '~') return homedir()
  if (unprefixed.startsWith('~/')) return join(homedir(), unprefixed.slice(2))
  if (unprefixed.startsWith('file://')) {
    try {
      return fileURLToPath(unprefixed)
    } catch {
      return resolve(cwd, unprefixed)
    }
  }
  return resolve(cwd, unprefixed)
}

export function askMatcher(body: string): Matcher | undefined {
  if (body.endsWith(':*')) {
    const prefix = body.slice(0, -2)
    if (!prefix.trim() || prefix.includes('*')) return undefined
    return command => command === prefix || command.startsWith(`${prefix} `)
  }
  if (!body.trim()) return undefined
  if (!body.includes('*')) return command => command === body
  const glob = new RegExp(`^${body.split('*').map(escape).join('.*')}$`, 's')
  return command => glob.test(command)
}

export function denyMatcher(body: string): Matcher | undefined {
  const root = body.startsWith('//') ? '' : body.startsWith('~/') ? homedir() : undefined
  if (root === undefined) return undefined
  const segments = body.slice(2).split('/')
  if (segments.some(segment => !segment || (segment.includes('**') && segment !== '**')))
    return undefined
  const source = segments
    .map(segment =>
      segment === '**' ? '(?:/[^/]+)*' : `/${segment.split('*').map(escape).join('[^/]*')}`
    )
    .join('')
  const regex = new RegExp(`^${escape(root)}${source}$`, 'i')
  return path => regex.test(path)
}

function compile(entries: unknown, list: keyof typeof LISTS, issues: string[]) {
  if (!Array.isArray(entries)) return []
  const matcher = list === 'ask' ? askMatcher : denyMatcher
  return entries.flatMap(entry => {
    const match = typeof entry === 'string' ? ENTRY.exec(entry) : null
    if (match && match[1] !== LISTS[list]) return []
    const test = match?.[2] === undefined ? undefined : matcher(match[2])
    if (!match || !test) {
      issues.push(JSON.stringify(entry))
      return []
    }
    return [{ pattern: match[0], body: match[2] ?? '', test }]
  })
}

export function closedPermissions(issue: string): Permissions {
  return {
    ask: [],
    deny: [{ pattern: issue, body: '', test: () => true }],
    issues: [`${issue}, so each read is blocked and each command asks first`],
  }
}

export async function loadPermissions(file = PERMISSIONS_FILE): Promise<Permissions> {
  let content: string
  try {
    content = await readFile(file, 'utf8')
  } catch {
    return closedPermissions(`cannot read ${file}`)
  }
  let settings: unknown
  try {
    settings = JSON.parse(content)
  } catch {
    return closedPermissions(`${file} is not valid JSON`)
  }
  const permissions =
    isRecord(settings) && isRecord(settings.permissions) ? settings.permissions : {}
  for (const list of ['ask', 'deny'])
    if (!Array.isArray(permissions[list]))
      return closedPermissions(`permissions.${list} is not a list in ${file}`)
  const issues: string[] = []
  const ask = compile(permissions.ask, 'ask', issues)
  const deny = compile(permissions.deny, 'deny', issues)
  return { ask, deny, issues }
}

function closingParenthesis(text: string, start: number) {
  let depth = 1
  let quote = ''
  for (let index = start; index < text.length; index++) {
    const char = text[index] ?? ''
    if (char === '\\' && quote !== "'") index++
    else if (quote) quote = char === quote ? '' : quote
    else if (char === "'" || char === '"') quote = char
    else if (char === '(') depth++
    else if (char === ')' && --depth === 0) return index
  }
  return text.length
}

function matchAt(pattern: RegExp, text: string, index: number) {
  pattern.lastIndex = index
  return pattern.exec(text)
}

function decodeAnsi(text: string) {
  return text.replace(
    ANSI_ESCAPE,
    (_escape, hex?: string, unicode?: string, octal?: string, char = '') => {
      const code = hex ?? unicode
      if (code) return String.fromCharCode(Number.parseInt(code, 16))
      return octal
        ? String.fromCharCode(Number.parseInt(octal, 8))
        : (ANSI_CHARACTERS[char] ?? char)
    }
  )
}

function splitCommands(text: string, isInputPiped = false): Command[] {
  const commands: Command[] = []
  const groups: boolean[] = []
  let isGroupPiped = isInputPiped
  let isPiped = isInputPiped
  const newCommand = () => ({ words: [], targets: [], isPiped, isCaptured: false })
  let command: Command = newCommand()
  let word: string | undefined
  let isDoubleQuoted = false
  let isTarget = false
  const endWord = () => {
    if (word === undefined) return
    if (isTarget) command.targets.push(word)
    else command.words.push(word)
    word = undefined
    isTarget = false
  }
  const startGroup = () => {
    groups.push(isGroupPiped)
    isGroupPiped = isPiped
  }
  const endGroup = () => {
    isGroupPiped = groups.pop() ?? isInputPiped
    isPiped = isGroupPiped
  }
  const endCommand = (isPipe = false) => {
    endWord()
    const isEmpty = command.words.length + command.targets.length === 0
    if (!isEmpty) commands.push(command)
    for (const name of command.words) {
      if (GROUP_STARTS.has(name)) startGroup()
      else if (GROUP_ENDS.has(name)) endGroup()
      if (!KEYWORDS.has(name)) break
    }
    if (isPipe || !isEmpty) isPiped = isPipe || isGroupPiped
    command = newCommand()
    isTarget = false
  }
  for (let index = 0; index < text.length; index++) {
    const char = text[index] ?? ''
    const next = text[index + 1] ?? ''
    if (char === '\\') {
      if (next !== '\n') word = (word ?? '') + next
      index++
    } else if (char === '"') {
      isDoubleQuoted = !isDoubleQuoted
      word ??= ''
    } else if (char === '`' || (char === '$' && next === '(')) {
      const start = index + (char === '`' ? 1 : 2)
      const closing = char === '`' ? text.indexOf('`', start) : closingParenthesis(text, start)
      const end = closing === -1 ? text.length : closing
      for (const inner of splitCommands(text.slice(start, end)))
        commands.push({ ...inner, isCaptured: true })
      word = `${word ?? ''}$`
      index = end
    } else if (isDoubleQuoted) {
      word = (word ?? '') + char
    } else if (char === '$' && next === '"') {
      word ??= ''
    } else if (char === '$' && next === "'") {
      const quoted = matchAt(ANSI_STRING, text, index + 1)
      word = (word ?? '') + decodeAnsi(quoted?.[1] ?? '')
      index += quoted?.[0].length ?? 0
    } else if (char === "'") {
      const closing = text.indexOf("'", index + 1)
      const end = closing === -1 ? text.length : closing
      word = (word ?? '') + text.slice(index + 1, end)
      index = end
    } else if (char === '#' && word === undefined) {
      const end = text.indexOf('\n', index)
      index = (end === -1 ? text.length : end) - 1
    } else if (/[<>]/.test(char) || (char === '&' && next === '>')) {
      if (word && /^\d+$/.test(word)) word = undefined
      endWord()
      isTarget = true
      index += (matchAt(REDIRECT, text, index)?.[0].length ?? 1) - 1
    } else if (char === '(') {
      const isOutput = isTarget && word === undefined && text[index - 1] === '>'
      if (isTarget && word === undefined && text[index - 1] === '<')
        command.words.push(PROCESS_INPUT)
      const wasPiped = isPiped
      endCommand()
      isPiped = isOutput || wasPiped
      startGroup()
      command = newCommand()
    } else if (char === ')') {
      endCommand()
      endGroup()
      command = newCommand()
    } else if (/[;|&\n]/.test(char)) {
      const isPipe = char === '|' && next !== '|'
      endCommand(isPipe)
      if (/[|&]/.test(char) && (next === char || (isPipe && next === '&'))) index++
    } else if (/\s/.test(char)) {
      endWord()
    } else {
      word = (word ?? '') + char
    }
  }
  endCommand()
  return commands
}

function programName(word: string) {
  return word.replace(/^.*\//s, '')
}

function parse(command: string) {
  const commands: Command[] = []
  const seen = new Set<string>()
  const visit = (text: string, isInputPiped = false) => {
    const key = `${isInputPiped} ${text}`
    if (seen.has(key)) return
    seen.add(key)
    const bodies: string[] = []
    const rest = text.replace(HEREDOC, (...groups: (string | undefined)[]) => {
      bodies.push(...(groups[4] ?? '').split('\n'))
      return `${groups[3]}\n`
    })
    const parts = [
      ...splitCommands(rest, isInputPiped),
      ...bodies.flatMap(line => splitCommands(line)),
    ]
    commands.push(...parts)
    for (const { words, targets, isPiped } of parts) {
      const shell = words.findIndex(word => SHELLS.has(programName(word)))
      if (shell === -1) continue
      const args = words.slice(shell + 1)
      for (const part of [args.join(' '), ...args, ...targets]) visit(part, isPiped)
    }
  }
  visit(command)
  return commands
}

function withoutGlobalOptions(name: string, args: string[]) {
  if (name === 'git') {
    let start = 0
    while (args[start]?.startsWith('-')) start += GIT_VALUE_OPTIONS.has(args[start] ?? '') ? 2 : 1
    return args.slice(start)
  }
  if (name !== 'gh') return args
  return args.filter(
    (arg, index) =>
      !/^(?:-R|--repo(?:=|$))/.test(arg) && !GH_REPOSITORY_OPTIONS.has(args[index - 1] ?? '')
  )
}

function ruleWords(body: string) {
  return (body.replace(/:\*$/, '').split('*')[0] ?? '').trim().split(/\s+/)
}

function couldMatch(rule: Rule, words: string[]) {
  const expected = ruleWords(rule.body)
  const isUnknownProgram = UNRESOLVED.test(words[0] ?? '')
  for (const [index, name] of expected.entries()) {
    const word = words[index] ?? ''
    if (word === name || (index === 0 && isUnknownProgram)) continue
    const isKnownSoFar = index > 1 || !isUnknownProgram
    if (index > 0 && isKnownSoFar && !name.startsWith('-') && UNRESOLVED.test(word)) return true
    return rule.test(words.join(' '))
  }
  if (isUnknownProgram && expected.length === 1) return false
  return rule.test([expected[0], ...words.slice(1)].join(' '))
}

function programIndex(words: string[]) {
  return words.findIndex(word => !KEYWORDS.has(word) && !ASSIGNMENT.test(word))
}

function runsPipedInput({ words, isPiped }: Command) {
  const start = programIndex(words)
  const shell = words.findIndex(
    (word, index) => index >= start && STDIN_SHELLS.has(programName(word))
  )
  if (start === -1 || shell === -1) return false
  const isLaunched = words.slice(start, shell).every((word, index, before) => {
    const name = programName(word)
    return (
      (WRAPPERS.has(name) && !ARGUMENT_READERS.has(name)) ||
      /^[-\d]/.test(word) ||
      ASSIGNMENT.test(word) ||
      (before[index - 1] ?? '').startsWith('-')
    )
  })
  if (!isLaunched) return false
  const args = words.slice(shell + 1)
  for (let index = 0; index < args.length; index++) {
    const arg = args[index] ?? ''
    if (arg === PROCESS_INPUT) return true
    if (/^\/dev\/(?:stdin|fd\/0)$/.test(arg)) return isPiped
    if (!/^[-+]/.test(arg) || /^(?:-\w*c|--(?:command|help|version)\b)/.test(arg)) return false
    if (/^-\w*s/.test(arg)) return isPiped
    if (/^(?:[-+]\w*[oO]|--(?:rcfile|init-file))$/.test(arg)) index++
  }
  return isPiped
}

export function askMatches(rules: Rule[], command: string): Match[] {
  const programs = new Set(rules.map(rule => ruleWords(rule.body)[0]))
  const found = new Map<string, Match>()
  for (const part of parse(command)) {
    if (runsPipedInput(part)) found.set(PIPED_SHELL, { command, pattern: PIPED_SHELL })
    const { words } = part
    const start = programIndex(words)
    const isWrapped = WRAPPERS.has(programName(words[start] ?? ''))
    for (const [index, word] of words.entries()) {
      const name = programName(word)
      const isUnknownProgram = index === start && UNRESOLVED.test(name)
      if (!programs.has(name) && !isUnknownProgram) continue
      const simple = [name, ...withoutGlobalOptions(name, words.slice(index + 1))]
      const rule = rules.find(
        candidate =>
          (index === start || isWrapped || ruleWords(candidate.body).length > 1) &&
          couldMatch(candidate, simple)
      )
      if (rule) found.set(simple.join(' '), { command: simple.join(' '), pattern: rule.pattern })
    }
  }
  return [...found.values()]
}

function realPath(file: string) {
  try {
    return realpathSync.native(file)
  } catch {
    return file
  }
}

function denyRule(rules: Rule[], file: string) {
  const spellings = [file, file.replace(UNICODE_SPACES, ' ')]
  const paths = new Set([...spellings, ...spellings.map(realPath)])
  return rules.find(rule => [...paths].some(path => rule.test(path)))
}

function fileNames(word: string) {
  const path = word.replace(HOME_VARIABLE, homedir())
  const names = [
    path,
    ...(/^-\w/.test(path) ? [path.slice(2)] : []),
    ...path.split(NAME_SEPARATORS),
    ...[...path.matchAll(QUOTED_NAMES)].map(match => match[2] ?? ''),
  ]
  return names
    .flatMap(name => [name.trim(), name.trim().replace(/[*?]+$/, '')])
    .filter(name => name !== '')
}

function matchingFiles(name: string, folder: string) {
  const path = resolvePath(name, folder)
  const named = FIELD_ACCESS.test(name) && !existsSync(path) ? [] : [path]
  if (!GLOB.test(name) || RECURSIVE_GLOB.test(name) || SCRIPT_CHARACTERS.test(name)) return named
  try {
    return [...named, ...globSync(path)]
  } catch {
    return named
  }
}

function longOption(name: string, valued: Set<string>) {
  if (valued.has(name) || LONG_FLAGS.has(name)) return name
  const candidates = [...valued, ...LONG_FLAGS].filter(option => option.startsWith(name))
  return candidates.length === 1 ? (candidates[0] ?? name) : name
}

function parseOptions(args: string[], valued: Set<string>): Options {
  const options: Options['options'] = []
  const operands: Options['operands'] = []
  for (let index = 0; index < args.length; index++) {
    const arg = args[index] ?? ''
    if (arg === '--') {
      for (let at = index + 1; at < args.length; at++) operands.push({ value: args[at] ?? '', at })
      break
    }
    if (arg.startsWith('--')) {
      const equals = arg.indexOf('=')
      const written = equals === -1 ? arg : arg.slice(0, equals)
      const name = valued === RG_VALUE_OPTIONS ? written : longOption(written, valued)
      if (equals > 0) options.push({ name, value: arg.slice(equals + 1), at: index })
      else if (valued.has(name)) options.push({ name, value: args[++index] ?? '', at: index })
      else options.push({ name, at: index })
    } else if (/^-./.test(arg)) {
      for (let char = 1; char < arg.length; char++) {
        const name = `-${arg[char]}`
        if (!valued.has(name)) {
          options.push({ name, at: index })
          continue
        }
        const attached = arg.slice(char + 1).replace(/^=/, '')
        options.push({ name, value: attached || (args[++index] ?? ''), at: index })
        break
      }
    } else operands.push({ value: arg, at: index })
  }
  return { options, operands }
}

function treeReader(words: string[]) {
  const start = programIndex(words)
  const isWrapped = WRAPPERS.has(programName(words[start] ?? ''))
  const index = isWrapped
    ? words.findIndex((word, at) => at >= start && TREE_READERS.has(programName(word)))
    : start
  const program = programName(words[index] ?? '').replace(/^g(?=grep$|tar$)/, '')
  const args = words.slice(index + 1)
  const isGrep = /^[ef]?grep$/.test(program)
  if (program === 'tar') args[0] = (args[0] ?? '').replace(/^(?=\w)/, '-')
  const valued = VALUE_OPTIONS[program] ?? new Set()
  return { program, args, isGrep, first: index + 1, parsed: parseOptions(args, valued) }
}

type TreeReader = ReturnType<typeof treeReader>

function isUnderstood({ program, isGrep, parsed }: TreeReader) {
  if (program === 'rg') return true
  const valued = VALUE_OPTIONS[program]
  const flags = SHORT_FLAGS[isGrep ? 'grep' : program] ?? ''
  return parsed.options.every(
    ({ name }) =>
      valued?.has(name) ||
      (name.startsWith('--') ? LONG_FLAGS.has(name) : flags.includes(name.slice(1)))
  )
}

function exclusions(reader: TreeReader) {
  const { program, isGrep, parsed } = reader
  const { options } = parsed
  if (program === 'rg')
    return options.filter(({ name, value }) => RG_GLOBS.has(name) && value?.startsWith('!'))
  if (!isUnderstood(reader)) return []
  if (program === 'rsync' && options.some(({ name }) => RSYNC_FILTERS.has(name))) return []
  const lastInclude = options.findLastIndex(({ name }) => name.startsWith('--include'))
  const firstOperand = (program === 'tar' && parsed.operands[0]?.at) || Infinity
  return options.filter(
    ({ name, value = '', at }, index) =>
      at < firstOperand &&
      EXCLUDE_OPTIONS.has(name) &&
      PLAIN_PATTERN.test(value) &&
      (!isGrep ||
        index > lastInclude ||
        (name === '--exclude-dir' && !options.some(option => option.name === '--include-dir')))
  )
}

function withoutExcluded(words: string[]) {
  const reader = treeReader(words)
  const excluded = new Set(exclusions(reader).map(({ at }) => at + reader.first))
  return words.filter((_word, index) => !excluded.has(index))
}

function selectionFlags(reader: TreeReader) {
  const { isGrep, parsed } = reader
  const excluded = new Set(exclusions(reader))
  const includes = parsed.options.filter(({ name }) => isGrep && name === '--include')
  const isSelective =
    isUnderstood(reader) && includes.every(({ value = '' }) => INCLUDE_PATTERN.test(value))
  const flags = parsed.options.flatMap(option => {
    if (excluded.has(option)) {
      if (option.name === '--exclude-dir') return ['-g', `!${option.value}/`]
      return isGrep ? [] : ['-g', `!${option.value}`]
    }
    return isSelective && includes.includes(option) ? ['-g', option.value ?? ''] : []
  })
  return [...RG_ALL, ...flags]
}

function expandHome(word: string) {
  return word.replace(HOME_VARIABLE, homedir()).replace(/^~(?=\/|$)/, homedir())
}

function existingPaths(operands: string[], cwd: string) {
  const paths = operands.flatMap(operand => {
    const path = resolve(cwd, expandHome(operand))
    return existsSync(path) ? [path] : GLOB.test(operand) ? globSync(path) : []
  })
  const isUnknown = operands.some(operand => expandHome(operand).includes('$'))
  return isUnknown ? [...paths, cwd] : paths
}

function rgListing(
  flags: string[],
  roots: string[],
  cwd: string,
  isFollowing = false
): Listing | undefined {
  if (roots.length === 0) return undefined
  const follow = isFollowing ? ['--follow'] : []
  const args = ['--files', ...flags, ...follow, '--', ...roots]
  return { program: 'rg', args, cwd, roots, isFollowing }
}

function findListing(args: string[], cwd: string): Listing | undefined {
  const indexOr = (index: number) => (index === -1 ? args.length : index)
  const first = indexOr(args.findIndex(arg => !/^-[EHLPXdsx]+$/.test(arg)))
  const end = indexOr(args.findIndex((arg, index) => index >= first && /^[-(!]/.test(arg)))
  const roots = first === end ? [cwd] : existingPaths(args.slice(first, end), cwd)
  if (roots.length === 0) return undefined
  const isFollowing = args.slice(0, first).some(arg => arg.includes('L'))
  const command = args.findIndex(arg => FIND_COMMANDS.has(arg))
  const isPruned = command !== -1 && args.includes('-prune', command)
  const expression: string[] = []
  for (let index = end; index < args.length; index++) {
    const arg = args[index] ?? ''
    if (FIND_COMMANDS.has(arg))
      while (
        index < args.length &&
        args[index] !== ';' &&
        !(args[index] === '+' && args[index - 1] === '{}')
      )
        index++
    expression.push(FIND_COMMANDS.has(arg) || arg === '-print0' ? '-print' : expandHome(arg))
  }
  if (isPruned || expression.some(arg => FIND_UNSAFE.test(arg) || arg.includes('$')))
    return rgListing(RG_ALL, roots, cwd, isFollowing)
  const listing = [...args.slice(0, first), ...roots, ...expression]
  return { program: 'find', args: listing, cwd, roots, isFollowing }
}

function reachedPaths(reader: TreeReader, skipped: number[], folderAt: (at: number) => string) {
  const ignored = new Set([...skipped, ...exclusions(reader).map(({ at }) => at)])
  const operands = new Set(reader.parsed.operands.map(({ at }) => at))
  return reader.args.flatMap((arg, at) => {
    if (ignored.has(at)) return []
    if (operands.has(at) || !arg.startsWith('-')) return existingPaths([arg], folderAt(at))
    const values = [arg.slice(2), arg.slice(arg.indexOf('=') + 1 || arg.length)]
    return existingPaths(values.filter(Boolean), folderAt(at))
  })
}

function searchListing(reader: TreeReader, cwd: string, isPiped: boolean, isUsed: boolean) {
  const { isGrep, parsed } = reader
  const { options } = parsed
  const names = new Set(options.map(({ name }) => name))
  const isRecursive = options.some(
    ({ name, value }) =>
      /^(?:-[Rr]|--(?:recu|deref).*)$/.test(name) ||
      (/^(?:-d|--directories)$/.test(name) && value === 'recurse')
  )
  const isNamesOnly = [...names].some(name => NAMES_ONLY.has(name) || (isGrep && name === '-L'))
  if ((isGrep && !isRecursive) || (isNamesOnly && !isUsed)) return undefined
  if (!hasPattern(parsed) && parsed.operands.length === 0) return undefined
  if (names.has('--in') || names.has('--in0')) return UNLISTED
  const named = searchedPaths(parsed)
  if (!isGrep && isPiped && named.length === 0 && !names.has('--files')) return undefined
  const patterns = options.filter(({ name }) => name === '-e' || name === '--regexp')
  const [first] = hasPattern(parsed) ? [] : parsed.operands
  const patternPositions = isUnderstood(reader)
    ? [...patterns, ...(first ? [first] : [])].map(({ at }) => at)
    : []
  const roots = reachedPaths(reader, patternPositions, () => cwd)
  if (named.length === 0 || !isUnderstood(reader)) roots.push(cwd)
  if (isGrep) {
    const isFollowing = [...names].some(name => /^(?:-[RS]|--deref.*)$/.test(name))
    const listing = rgListing(selectionFlags(reader), roots, cwd, isFollowing)
    const skipped = exclusions(reader)
      .filter(({ name }) => name === '--exclude')
      .map(({ value = '' }) => new RegExp(`^${value.split('*').map(escape).join('.*')}$`))
    return listing && { ...listing, skipped }
  }
  const hasUnknownGlob = options.some(
    ({ name, value }) => RG_GLOBS.has(name) && value?.includes('$')
  )
  const flags = options
    .filter(({ name }) => RG_SELECTION.has(name) && !(hasUnknownGlob && RG_GLOBS.has(name)))
    .flatMap(({ name, value }) => (RG_VALUE_OPTIONS.has(name) ? [name, value ?? ''] : [name]))
  return rgListing(flags, roots, cwd, names.has('-L') || names.has('--follow'))
}

function hasPattern({ options }: Options) {
  return options.some(({ name }) => PATTERN_OPTIONS.has(name))
}

function searchedPaths(parsed: Options) {
  const operands = parsed.operands.map(({ value }) => value)
  return hasPattern(parsed) ? operands : operands.slice(1)
}

function tarListing(reader: TreeReader, cwd: string) {
  const { options } = reader.parsed
  if (!options.some(({ name }) => /^(?:-[cru]|--(?:append|create|update))$/.test(name)))
    return undefined
  const folderAt = (position: number) => {
    let folder = cwd
    for (const { name, value = '', at } of options) {
      if (at > position || (name !== '-C' && name !== '--directory')) continue
      const next = resolve(folder, expandHome(value))
      if (existsSync(next)) folder = next
    }
    return folder
  }
  if (reader.args.some(arg => /^(?:-[a-zA-Z]*[IT]|--files)/.test(arg))) return UNLISTED
  const folders = options.filter(({ name }) => name === '-C' || name === '--directory')
  const skipped = folders.map(({ at }) => at)
  const unclear = isUnderstood(reader) ? [] : skipped.map(folderAt)
  const roots = [...unclear, ...reachedPaths(reader, skipped, folderAt)]
  return rgListing(selectionFlags(reader), roots, cwd)
}

function treeListing(
  command: Command,
  cwd: string,
  isListRead: boolean
): Listing | typeof UNLISTED | undefined {
  const reader = treeReader(command.words)
  const { program, args, isGrep, parsed } = reader
  const isUsed = isListRead || command.isCaptured
  if (program === 'find')
    return isUsed || args.some(arg => FIND_COMMANDS.has(arg)) ? findListing(args, cwd) : undefined
  if (program === 'rg' || isGrep) return searchListing(reader, cwd, command.isPiped, isUsed)
  if (program === 'tar') return tarListing(reader, cwd)
  if (!TREE_READERS.has(program)) return undefined
  if (!parsed.options.some(({ name }) => RECURSIVE_OPTIONS.has(name))) return undefined
  const last = parsed.operands.at(-1)?.at
  const isTargetFirst = parsed.options.some(({ name }) => /^(?:-t$|--t)/.test(name))
  const hasTarget =
    COPIERS.has(program) && last === args.length - 1 && !(program === 'cp' && isTargetFirst)
  const skipped = hasTarget ? [last] : []
  return rgListing(
    selectionFlags(reader),
    reachedPaths(reader, skipped, () => cwd),
    cwd
  )
}

function globListings(words: string[], cwd: string) {
  const { program, isGrep, parsed } = treeReader(words)
  if (program === 'git' || program === 'find' || program === 'rg') return []
  return (isGrep ? searchedPaths(parsed) : words).flatMap(word => {
    const path = expandHome(word)
    if (!RECURSIVE_GLOB.test(path) || SCRIPT_CHARACTERS.test(path)) return []
    const segments = path.split('/')
    const first = segments.findIndex(segment => GLOB.test(segment))
    const base = resolve(cwd, segments.slice(0, first).join('/') || (first > 0 ? '/' : '.'))
    if (!existsSync(base)) return []
    const pattern = segments.slice(first)
    const hidden = pattern.some(segment => segment.startsWith('.')) ? [] : ['-g', '!.*']
    const flags = ['--no-config', '--no-ignore', '-g', `/${pattern.join('/')}`, ...hidden]
    return rgListing(flags, [base], base) ?? []
  })
}

function listedSecret(rules: Rule[], listing: Listing | typeof UNLISTED) {
  if (listing === UNLISTED) return { pattern: UNLISTED }
  const { program, args, cwd, roots, isFollowing, skipped = [] } = listing
  const { error, status, stdout } = spawnSync(program, args, {
    ...LIST_LIMITS,
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  const isListed =
    status === 0 || (program === 'rg' && status === 1) || (isFollowing && stdout !== '')
  if (error || !isListed) return { pattern: UNLISTED }
  const links = [cwd, ...roots]
    .map(root => [root, realPath(root)] as const)
    .filter(([root, real]) => root !== real)
  for (const line of stdout.split('\n')) {
    if (line === '' || skipped.some(pattern => pattern.test(programName(line)))) continue
    const file = resolve(cwd, line)
    const paths = [file]
    for (const [root, real] of links)
      if (file === root || file.startsWith(`${root}/`)) paths.push(real + file.slice(root.length))
    if (isFollowing) paths.push(realPath(file))
    const rule = rules.find(({ test }) => paths.some(path => test(path)))
    if (rule) return { pattern: rule.pattern, file }
  }
  return undefined
}

function treeMatches(rules: Rule[], commands: Command[], cwd: string): Match[] {
  if (rules.length === 0) return []
  const isListRead = commands.some(({ words }) =>
    FILE_LIST_READERS.has(programName(words[programIndex(words)] ?? ''))
  )
  let folder = cwd
  return commands.flatMap(command => {
    const { words } = command
    const start = programIndex(words)
    if (words[start] === 'cd' || words[start] === 'pushd') {
      const target = resolve(folder, expandHome(words[start + 1] ?? '~'))
      if (existsSync(target)) folder = target
      return []
    }
    const listing = treeListing(command, folder, isListRead)
    return [...(listing ? [listing] : []), ...globListings(words, folder)].flatMap(item => {
      const secret = listedSecret(rules, item)
      return secret ? [{ command: words.join(' '), ...secret }] : []
    })
  })
}

export function secretMatches(rules: Rule[], command: string, cwd: string): Match[] {
  const parsed = parse(command)
  const commands = parsed.map(({ words, targets }) => [...words, ...targets])
  const namedWords = parsed.map(({ words, targets }) => [...withoutExcluded(words), ...targets])
  const folders = [cwd]
  for (const words of commands)
    for (const [index, word] of words.entries())
      if (FOLDER_WORDS.has(word)) {
        const target = (words[index + 1] ?? '~').replace(HOME_VARIABLE, homedir())
        folders.push(resolvePath(target, folders.at(-1) ?? cwd))
      }
  const found = new Map<string, Match>()
  for (const [index, words] of commands.entries())
    for (const name of new Set(namedWords[index]?.flatMap(fileNames)))
      for (const path of new Set(folders.flatMap(folder => matchingFiles(name, folder)))) {
        const rule = denyRule(rules, path)
        if (rule) found.set(rule.pattern, { command: words.join(' '), pattern: rule.pattern })
      }
  for (const match of treeMatches(rules, parsed, cwd))
    if (!found.has(match.pattern)) found.set(match.pattern, match)
  return [...found.values()]
}

export function describeMatches(matches: Match[]) {
  return matches
    .map(
      ({ command, pattern, file }) =>
        `"${command}" (rule ${pattern}${file ? `, which matches ${file}` : ''})`
    )
    .join(', ')
}

export function denyReason(rules: Rule[], file: string) {
  const rule = denyRule(rules, file)
  if (!rule) return undefined
  return `${file} is on the secret list (deny pattern ${rule.pattern}), so it cannot be read.`
}

export function withoutSecretLines(rules: Rule[], output: string, folder: string) {
  const lines = output.split('\n')
  const kept = lines.filter(line => {
    const files = [...line.matchAll(GREP_LOCATION)].map(match =>
      resolve(folder, line.slice(0, match.index))
    )
    const file = files.find(path => statSync(path, { throwIfNoEntry: false })?.isFile())
    return !(file ? [file] : files).some(path => denyRule(rules, path))
  })
  const removed = lines.length - kept.length
  if (removed === 0) return output
  return `${kept.join('\n')}\n\n[Lines removed from files on the secret list: ${removed}]`.trimStart()
}
