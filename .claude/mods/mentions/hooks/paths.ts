import type { EngineInterface } from 'claude-code'

import { expandPath, homeFolder, MAX_ROWS, mentionText } from './shared.ts'

export async function listPaths($: EngineInterface, text: string) {
  const split = text.lastIndexOf('/') + 1
  const parent = text.slice(0, split)
  const start = text.slice(split).toLowerCase()
  const entries = await $.fs.list(expandPath(parent, await homeFolder($))).catch(() => [])
  return entries
    .filter(({ name }) => name.toLowerCase().startsWith(start))
    .filter(({ name }) => start.startsWith('.') || !name.startsWith('.'))
    .sort((a, b) => Number(b.kind === 'dir') - Number(a.kind === 'dir'))
    .slice(0, MAX_ROWS)
    .map(({ name, kind }) => ({ name, path: parent + name, isFolder: kind === 'dir' }))
}

export async function suggestPaths($: EngineInterface, token: string) {
  return (await listPaths($, token.slice(1))).map(({ name, path, isFolder }) => ({
    text: mentionText(path, isFolder),
    label: name + (isFolder ? '/' : ''),
    description: isFolder ? 'folder' : 'file',
  }))
}
