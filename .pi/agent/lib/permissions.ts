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
}

interface Command {
  words: string[]
  targets: string[]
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
  if (!Array.isArray(entries)) {
    issues.push(`permissions.${list} is not a list`)
    return []
  }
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

export async function loadPermissions(file = PERMISSIONS_FILE): Promise<Permissions> {
  let content: string
  try {
    content = await readFile(file, 'utf8')
  } catch {
    return { ask: [], deny: [], issues: [`cannot read ${file}`] }
  }
  let settings: unknown
  try {
    settings = JSON.parse(content)
  } catch {
    return { ask: [], deny: [], issues: [`${file} is not valid JSON`] }
  }
  const permissions =
    isRecord(settings) && isRecord(settings.permissions) ? settings.permissions : {}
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

function splitCommands(text: string): Command[] {
  const commands: Command[] = []
  let command: Command = { words: [], targets: [] }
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
  const endCommand = () => {
    endWord()
    if (command.words.length + command.targets.length > 0) commands.push(command)
    command = { words: [], targets: [] }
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
      commands.push(...splitCommands(text.slice(start, end)))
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
    } else if (/[;|&\n()]/.test(char)) {
      endCommand()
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
  const visit = (text: string) => {
    if (seen.has(text)) return
    seen.add(text)
    const bodies: string[] = []
    const rest = text.replace(HEREDOC, (...groups: (string | undefined)[]) => {
      bodies.push(...(groups[4] ?? '').split('\n'))
      return `${groups[3]}\n`
    })
    const parts = [rest, ...bodies].flatMap(splitCommands)
    commands.push(...parts)
    for (const { words, targets } of parts) {
      const shell = words.findIndex(word => SHELLS.has(programName(word)))
      if (shell === -1) continue
      const args = words.slice(shell + 1)
      for (const part of [args.join(' '), ...args, ...targets]) visit(part)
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

export function askMatches(rules: Rule[], command: string): Match[] {
  const programs = new Set(rules.map(rule => ruleWords(rule.body)[0]))
  const found = new Map<string, Match>()
  for (const { words } of parse(command)) {
    const start = words.findIndex(word => !KEYWORDS.has(word) && !ASSIGNMENT.test(word))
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
    return realpathSync(file)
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
  if (!GLOB.test(name) || name.includes('**') || SCRIPT_CHARACTERS.test(name)) return named
  try {
    return [...named, ...globSync(path)]
  } catch {
    return named
  }
}

export function secretMatches(rules: Rule[], command: string, cwd: string): Match[] {
  const commands = parse(command).map(({ words, targets }) => [...words, ...targets])
  const folders = [cwd]
  for (const words of commands)
    for (const [index, word] of words.entries())
      if (FOLDER_WORDS.has(word)) {
        const target = (words[index + 1] ?? '~').replace(HOME_VARIABLE, homedir())
        folders.push(resolvePath(target, folders.at(-1) ?? cwd))
      }
  const found = new Map<string, Match>()
  for (const words of commands)
    for (const name of new Set(words.flatMap(fileNames)))
      for (const path of new Set(folders.flatMap(folder => matchingFiles(name, folder)))) {
        const rule = denyRule(rules, path)
        if (rule) found.set(rule.pattern, { command: words.join(' '), pattern: rule.pattern })
      }
  return [...found.values()]
}

export function describeMatches(matches: Match[]) {
  return matches.map(match => `"${match.command}" (rule ${match.pattern})`).join(', ')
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
