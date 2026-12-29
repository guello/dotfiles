import type { EngineInterface } from 'claude-code'

import { withoutCode } from './shared.ts'

const NAMES = /^[a-z][\w-]*(?::[a-z][\w-]*)*$/
const PATTERN = /^[~/]/
const TYPE = /(?<![^\s("'`[])(@"?)([a-z][\w-]*)(?=:)/gi
const LEADING_TYPE = /^([("'`[]*@)([a-z][\w-]*)(?=:)/i
const BUILT_IN = { artifact: 'a', session: 's' }

export type Mentions = {
  patterns: Map<string, string[]>
  aliases: Map<string, string>
  invalid: string[]
  isShort: boolean
}

type PluginConfigs = Record<string, { options?: Record<string, unknown> } | undefined>

export async function readOptions($: EngineInterface) {
  const settings = await $.settings.read({ source: 'user' })
  const configs = settings.pluginConfigs as PluginConfigs | undefined
  return (configs?.['mentions@inline'] ?? configs?.mentions)?.options ?? {}
}

export function parseOptions({ format, ...definitions }: Record<string, unknown> = {}) {
  const mentions: Mentions = {
    patterns: new Map(),
    aliases: new Map(),
    invalid: [],
    isShort: format === 'short',
  }
  const { patterns, aliases, invalid } = mentions
  const taken = new Set(Object.keys(BUILT_IN))
  for (const [key, value] of Object.entries(definitions)) {
    const names = key.toLowerCase().split(':')
    const [type = '', ...short] = names
    const values = [value].flat().map(String)
    const isValid =
      NAMES.test(key.toLowerCase()) &&
      new Set(names).size === names.length &&
      !names.some(name => taken.has(name)) &&
      values.length > 0 &&
      values.every(pattern => PATTERN.test(pattern))
    if (!isValid) {
      invalid.push(key)
      continue
    }
    patterns.set(type, values)
    for (const name of short) aliases.set(name, type)
    for (const name of names) taken.add(name)
  }
  for (const [type, short] of Object.entries(BUILT_IN)) {
    if (!taken.has(short)) aliases.set(short, type)
  }
  return mentions
}

function aliasesOf(type: string, { aliases }: Mentions) {
  return [...aliases.keys()].filter(name => aliases.get(name) === type)
}

export function typeRows(mentions: Mentions) {
  return [...Object.keys(BUILT_IN), ...mentions.patterns.keys()].sort().map(type => {
    const names = [type, ...aliasesOf(type, mentions)]
    const full = names.map(name => name + ':').join(', ')
    const row = mentions.isShort && names[1] ? `${names[1]}: (${type})` : full
    return { type, names, row }
  })
}

export function shortenType(text: string, mentions: Mentions) {
  if (!mentions.isShort) return text
  return text.replace(
    LEADING_TYPE,
    (_, mark: string, type: string) => mark + (aliasesOf(type, mentions)[0] ?? type)
  )
}

export function expandAliases(text: string, { aliases }: Mentions) {
  return text.replace(
    TYPE,
    (_, mark: string, name: string) => mark + (aliases.get(name.toLowerCase()) ?? name)
  )
}

export function describeAliases(text: string, { aliases }: Mentions) {
  const names = [...withoutCode(text).matchAll(TYPE)].map(([, , name = '']) => name.toLowerCase())
  return [...new Set(names)].flatMap(name => {
    const type = aliases.get(name)
    return type ? [`@${name}: is short for @${type}:.`] : []
  })
}
