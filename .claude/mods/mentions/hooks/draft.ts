import type { EngineInterface, PromptBox } from 'claude-code'

import type { Mentions } from './options.ts'
import { expandAliases } from './options.ts'

const PICKED_TYPE = /@"([a-z][\w-]*:)(?:, [a-z][\w-]*:)*(?: \([\w-]+\))?" ?$/i
const TYPED_ALIAS = /(?<![^\s("'[])@[a-z][\w-]*:$/i

let typed: string | undefined

export async function shareTypedToken($: EngineInterface, { text, cursor }: PromptBox) {
  const token = /@\S*$/.exec(text.slice(0, cursor))?.[0]
  if (token === typed) return
  typed = token
  await $.env.set('MENTIONS_TYPED', token)
}

export async function tidyPickedType($: EngineInterface, { text, cursor }: PromptBox) {
  const before = text.slice(0, cursor)
  if (!PICKED_TYPE.test(before)) return
  const tidy = before.replace(PICKED_TYPE, '@$1')
  await $.prompt.fill({ text: tidy + text.slice(cursor), cursor: tidy.length })
}

export function expandTypedAlias(box: PromptBox, input: string, mentions: Mentions): PromptBox {
  if (mentions.isShort || !input.endsWith(':')) return box
  const before = box.text.slice(0, box.cursor)
  const full = before.replace(TYPED_ALIAS, token => expandAliases(token, mentions))
  return { text: full + box.text.slice(box.cursor), cursor: full.length }
}
