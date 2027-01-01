import type { EngineInterface, Register } from 'claude-code'

import { describeArtifacts, refreshArtifacts, suggestArtifacts } from './artifacts.ts'
import { pickType, tidyPickedType, trackDraft, trackRow } from './draft.ts'
import { describeItems, locateFile, suggestFolderItems } from './folders.ts'
import type { Mentions } from './options.ts'
import { isSuggestScriptSet, parseOptions, readOptions, typeNames } from './options.ts'
import { suggestPaths } from './paths.ts'
import { holdRows, prepareRows } from './prepare.ts'
import { describeSessions, suggestSessions } from './sessions.ts'
import { withoutCode } from './shared.ts'

const SESSION_TOKEN = /^[("'`[]*@session:/
const FOLDER_TOKEN = /^@([a-z][\w-]*):(.*)$/i
const NESTED_AT_TOKEN = /^@[^@":][^":]*\/@/
const TOKEN = /^[("'`[]*@/
const TYPED_MENTION = /(?<![^\s("'[])@"?([a-z][\w-]*):(?!\S*:\/\/)[\p{L}\p{N}][\p{L}\p{N}_-]*/giu

async function suggest($: EngineInterface, token: string, mentions: Mentions, signal: AbortSignal) {
  if (SESSION_TOKEN.test(token)) return suggestSessions($, token, signal)
  if (token.startsWith('@artifact:')) return suggestArtifacts($, token)
  if (NESTED_AT_TOKEN.test(token)) return suggestPaths($, token)
  const [, name, text = ''] = FOLDER_TOKEN.exec(token) ?? []
  return name ? suggestFolderItems($, name.toLowerCase(), text, mentions) : []
}

function unknownTypes(text: string, mentions: Mentions) {
  const types = typeNames(mentions)
  return [...withoutCode(text).matchAll(TYPED_MENTION)]
    .filter(([, type = '']) => !types.includes(type.toLowerCase()) && !type.startsWith('agent-'))
    .map(([mention]) => mention.replace('"', ''))
}

export const register: Register = on => {
  let mentions = parseOptions()
  let shown: string | undefined

  on('session.start', async ($, e, next) => {
    const options = await readOptions($)
    mentions = parseOptions(options)
    mentions.areTypesShown &&= await isSuggestScriptSet($)
    await $.env.set('MENTIONS_OPTIONS', JSON.stringify(options))
    const { invalid } = mentions
    if (invalid.length) await $.ui.toast('mentions: option not valid: ' + invalid.join(', '))
    await refreshArtifacts($)
    return next(e)
  })

  on('prompt.edit', async ($, e, next) => {
    const box = await next(e)
    await trackDraft($, box)
    return box
  })

  on('prompt.change', async ($, e, next) => {
    await trackDraft($, e)
    if (e.origin.kind === 'engine') await tidyPickedType($, e)
    return next(e)
  })

  on(
    'ui.key',
    { component: 'Prompt', action: /^(?:autocomplete:|chat:submit$)/ },
    async ($, e, next) => {
      const isEnter = e.action === 'chat:submit'
      if (!isEnter && e.action !== 'autocomplete:accept') {
        trackRow(e.action)
        return next(e)
      }
      return (await pickType($, mentions, isEnter)) ? {} : next(e)
    }
  )

  on('prompt.autocomplete', { token: TOKEN }, async ($, e, next) => {
    const own = await next(e)
    try {
      const type = typeNames(mentions).find(name => e.token === `@${name}:`)
      if (type && mentions.areTypesShown) {
        $.clock.after(0, () => void prepareRows($, type).catch(() => undefined))
      }
      const rows = await suggest($, e.token, mentions, next.signal)
      if (rows.length) shown = e.token
      else if (shown?.startsWith(e.token)) {
        await holdRows($, e.token, next.signal)
        shown = undefined
      }
      return { suggestions: [...own.suggestions, ...rows] }
    } catch (error) {
      if (next.signal.aborted) return own
      throw error
    }
  })

  on('prompt.mention', { mention: /^[a-z][\w-]*:/i }, async ($, e, next) => {
    const path = await locateFile($, e.mention, mentions)
    return next(path ? { ...e, path } : e)
  })

  on('prompt.submit', { text: /@"?[a-z][\w-]*:/i }, async ($, e, next) => {
    if (e.isMeta) return next(e)
    const described = [
      await describeSessions($, e.text),
      await describeArtifacts($, e.text),
      await describeItems($, e.text, mentions),
    ]
    const missing = new Set([
      ...described.flatMap(group => group.missing),
      ...unknownTypes(e.text, mentions),
    ])
    const isTyped = e.origin.kind === 'composer' || e.origin.kind === 'bridge'
    if (isTyped && missing.size) {
      await $.ui.toast('mentions: no match for ' + [...missing].join(', '))
    }
    const lines = described.flatMap(group => group.lines)
    return next(lines.length ? { ...e, context: [...(e.context ?? []), ...lines] } : e)
  })
}
