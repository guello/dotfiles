import type { EngineInterface, Register } from 'claude-code'

import { describeArtifacts, refreshArtifacts, suggestArtifacts } from './artifacts.ts'
import { expandTypedAlias, shareTypedToken, tidyPickedType } from './draft.ts'
import { describeItems, locateFile, suggestFolderItems } from './folders.ts'
import type { Mentions } from './options.ts'
import {
  describeAliases,
  expandAliases,
  parseOptions,
  readOptions,
  shortenType,
} from './options.ts'
import { suggestPaths } from './paths.ts'
import { describeSessions, suggestSessions } from './sessions.ts'

const SESSION_TOKEN = /^[("'`[]*@session:/
const FOLDER_TOKEN = /^@([a-z][\w-]*):(.*)$/i
const NESTED_AT_TOKEN = /^@[^@":][^":]*\/@/
const TOKEN = /^[("'`[]*@(?:[a-z][\w-]*:|[^@":][^":]*\/@)/i

async function suggest($: EngineInterface, token: string, mentions: Mentions, signal: AbortSignal) {
  if (SESSION_TOKEN.test(token)) return suggestSessions($, token, signal)
  if (token.startsWith('@artifact:')) return suggestArtifacts($, token)
  if (NESTED_AT_TOKEN.test(token)) return suggestPaths($, token)
  const [, name, text = ''] = FOLDER_TOKEN.exec(token) ?? []
  return name ? suggestFolderItems($, name.toLowerCase(), text, mentions) : []
}

export const register: Register = on => {
  let mentions = parseOptions()

  on('session.start', async ($, e, next) => {
    const options = await readOptions($)
    mentions = parseOptions(options)
    await $.env.set('MENTIONS_OPTIONS', JSON.stringify(options))
    const { invalid } = mentions
    if (invalid.length) await $.ui.toast('mentions: option not valid: ' + invalid.join(', '))
    await refreshArtifacts($)
    return next(e)
  })

  on('prompt.edit', async ($, e, next) => {
    const box = expandTypedAlias(await next(e), e.inputText, mentions)
    await shareTypedToken($, box)
    return box
  })

  on('prompt.change', async ($, e, next) => {
    await shareTypedToken($, e)
    if (e.origin.kind === 'engine') await tidyPickedType($, e)
    return next(e)
  })

  on('prompt.autocomplete', { token: TOKEN }, async ($, e, next) => {
    const own = await next(e)
    try {
      const rows = await suggest($, expandAliases(e.token, mentions), mentions, next.signal)
      const written = rows.map(row => ({ ...row, text: shortenType(row.text, mentions) }))
      return { suggestions: [...own.suggestions, ...written] }
    } catch (error) {
      if (next.signal.aborted) return own
      throw error
    }
  })

  on('prompt.mention', { mention: /^[a-z][\w-]*:/i }, async ($, e, next) => {
    const mention = expandAliases('@' + e.mention, mentions).slice(1)
    const path = await locateFile($, mention, mentions)
    return next(path ? { ...e, path } : e)
  })

  on('prompt.submit', { text: /@"?[a-z][\w-]*:/i }, async ($, e, next) => {
    if (e.isMeta) return next(e)
    const text = expandAliases(e.text, mentions)
    const found = [
      ...(await describeSessions($, text)),
      ...(await describeArtifacts($, text)),
      ...(await describeItems($, text, mentions)),
    ]
    if (!found.length) return next(e)
    const aliases = describeAliases(e.text, mentions)
    return next({ ...e, context: [...(e.context ?? []), ...aliases, ...found] })
  })
}
