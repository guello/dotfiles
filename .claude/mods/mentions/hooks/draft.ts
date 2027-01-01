import type { EngineInterface, PromptBox } from 'claude-code'

import type { Mentions } from './options.ts'
import { typeNames } from './options.ts'
import { isRunningName, refreshRunningNames } from './sessions.ts'

const PICKED_TYPE = /@"?([a-z][\w-]*:)"? ?$/i
const TYPE_START = /(?<!\S)@([\w-]*)$/

let draft: PromptBox = { text: '', cursor: 0 }
let typed: string | undefined
let row = 0

export async function trackDraft($: EngineInterface, { text, cursor }: PromptBox) {
  draft = { text, cursor }
  row = 0
  const token = /@\S*$/.exec(text.slice(0, cursor))?.[0]
  if (token === typed) return
  typed = token
  await $.env.set('MENTIONS_TYPED', token)
  if (token) $.clock.after(0, () => void refreshRunningNames($).catch(() => undefined))
}

export async function tidyPickedType($: EngineInterface, { text, cursor }: PromptBox) {
  const before = text.slice(0, cursor)
  const tidy = before.replace(PICKED_TYPE, '@$1')
  if (tidy === before) return
  await $.prompt.fill({ text: tidy + text.slice(cursor), cursor: tidy.length })
}

export function trackRow(action?: string) {
  if (action === 'autocomplete:next') row += 1
  else if (action === 'autocomplete:previous' && row > 1) row -= 1
  else row = NaN
}

export async function pickType($: EngineInterface, mentions: Mentions, isEnter: boolean) {
  const before = draft.text.slice(0, draft.cursor)
  const after = draft.text.slice(draft.cursor)
  const start = TYPE_START.exec(before)?.[1]?.toLowerCase()
  if (start === undefined || /^\S/.test(after) || (isEnter && !row)) return false
  if (!mentions.areTypesShown || (start && isRunningName(start))) return false
  const type = typeNames(mentions).filter(name => name.startsWith(start))[Math.max(row, 1) - 1]
  if (!type) return false
  const text = before.replace(TYPE_START, `@${type}:`)
  const { isFilled } = await $.prompt.fill({ text: text + after, cursor: text.length })
  return isFilled
}
