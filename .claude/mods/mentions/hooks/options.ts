import type { EngineInterface } from 'claude-code'

const NAME = /^[a-z][\w-]*$/
const PATTERN = /^[~/]/
const SUGGEST_SCRIPT = 'mentions/scripts/suggest.'
const BUILT_IN = ['artifact', 'session']

export type Mentions = {
  patterns: Map<string, string[]>
  invalid: string[]
  areTypesShown: boolean
}

type PluginConfigs = Record<string, { options?: Record<string, unknown> } | undefined>

export async function readOptions($: EngineInterface) {
  const settings = await $.settings.read({ source: 'user' })
  const configs = settings.pluginConfigs as PluginConfigs | undefined
  return (configs?.['mentions@inline'] ?? configs?.mentions)?.options ?? {}
}

export async function isSuggestScriptSet($: EngineInterface) {
  const { fileSuggestion } = await $.settings.read()
  return JSON.stringify(fileSuggestion ?? '').includes(SUGGEST_SCRIPT)
}

export function parseOptions({ show_types, ...definitions }: Record<string, unknown> = {}) {
  const mentions: Mentions = {
    patterns: new Map(),
    invalid: [],
    areTypesShown: show_types !== false,
  }
  const { patterns, invalid } = mentions
  for (const [key, value] of Object.entries(definitions)) {
    const type = key.toLowerCase()
    const values = [value].flat().map(String)
    const isValid =
      NAME.test(type) &&
      !BUILT_IN.includes(type) &&
      !patterns.has(type) &&
      values.length > 0 &&
      values.every(pattern => PATTERN.test(pattern))
    if (isValid) patterns.set(type, values)
    else invalid.push(key)
  }
  return mentions
}

export function typeNames({ patterns }: Mentions) {
  return [...BUILT_IN, ...patterns.keys()].sort()
}
