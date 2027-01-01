import type { EngineInterface } from 'claude-code'

const PLAIN_PATH = /^[\w./~@-]+$/

export const MAX_ROWS = 8

export type Described = { lines: string[]; missing: string[] }

export async function homeFolder($: EngineInterface) {
  return (await $.env.get('HOME')) ?? ''
}

export async function configFolder($: EngineInterface) {
  return (await $.env.get('CLAUDE_CONFIG_DIR')) || (await homeFolder($)) + '/.claude'
}

export function expandPath(path: string, home: string) {
  return path.replace(/^~(?=\/|$)/, home).replace(/(?<=.)\/+$/, '')
}

export function mentionText(path: string, isFolder: boolean) {
  const isPlain = PLAIN_PATH.test(path)
  if (isFolder) return (isPlain ? '@' : '@"') + path + '/'
  return (isPlain ? '@' + path : `@"${path}"`) + ' '
}

export function pathMention(path: string, home: string, isFolder: boolean) {
  const short = path.startsWith(home + '/') ? '~' + path.slice(home.length) : path
  return mentionText(short, isFolder)
}

export function withoutCode(text: string) {
  return text.replace(/```[\s\S]*?```|`[^`\n]*`/g, ' ')
}

export function elapsed(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  if (seconds < 60) return seconds + 's ago'
  if (seconds < 3600) return Math.floor(seconds / 60) + 'm ago'
  if (seconds < 86400) return Math.floor(seconds / 3600) + 'h ago'
  return Math.floor(seconds / 86400) + 'd ago'
}
