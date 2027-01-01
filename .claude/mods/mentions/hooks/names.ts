import type { EngineInterface } from 'claude-code'

import { listArtifactNames } from './artifacts.ts'
import { listItemNames } from './folders.ts'
import type { Mentions } from './options.ts'
import { listEndedSessionNames } from './sessions.ts'

const MAX_NAMES = 3
const SEARCHABLE = /^[\p{L}\p{N}][\p{L}\p{N}_-]+$/u

export async function findNames($: EngineInterface, text: string, mentions: Mentions) {
  if (!SEARCHABLE.test(text)) return []
  const groups = await Promise.all([
    ...[...mentions.patterns.keys()].map(type => listItemNames($, type, text, mentions)),
    listArtifactNames($, text),
    listEndedSessionNames($, text),
  ])
  const isPrefixed = (name: string) =>
    name
      .slice(Math.max(name.lastIndexOf('/'), name.indexOf(':')) + 1)
      .toLowerCase()
      .replace(/^@/, '')
      .startsWith(text.toLowerCase())
  return groups
    .flat()
    .sort((a, b) => Number(isPrefixed(b)) - Number(isPrefixed(a)))
    .slice(0, MAX_NAMES)
}
