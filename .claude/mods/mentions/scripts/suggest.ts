import type { EngineInterface } from 'claude-code'

import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'

import { listArtifactNames } from '../hooks/artifacts.ts'
import { searchItems } from '../hooks/folders.ts'
import { expandAliases, parseOptions, shortenType, typeRows } from '../hooks/options.ts'
import { listPaths } from '../hooks/paths.ts'
import { listSessionNames } from '../hooks/sessions.ts'
import { findFiles } from './files.ts'

type Input = { query?: string; cwd?: string; session_id?: string }

const input = JSON.parse(readFileSync(0, 'utf8')) as Input
const typed = '@' + (input.query ?? '')
const isTypedInTerminal = process.env.MENTIONS_TYPED === typed
const mentions = parseOptions(JSON.parse(process.env.MENTIONS_OPTIONS ?? '{}'))
const query = expandAliases(typed, mentions).slice(1)
const types = typeRows(mentions)

const $ = {
  env: { get: async (name: string) => process.env[name] },
  clock: { now: async () => Date.now() },
  session: { id: async () => input.session_id ?? '' },
  process: {
    run: async ([command = '', ...args]: string[]) => {
      const { status, stdout } = spawnSync(command, args, { encoding: 'utf8' })
      return { exitCode: status, stdout: stdout ?? '' }
    },
  },
  fs: {
    read: (path: string) => readFile(path, 'utf8'),
    stat: async (path: string) => {
      const entry = await stat(path)
      return { kind: entry.isDirectory() ? 'dir' : 'file', mtimeMs: entry.mtimeMs }
    },
    list: async (path: string) =>
      (await readdir(path, { withFileTypes: true })).map(entry => ({
        name: entry.name,
        kind: entry.isDirectory() ? 'dir' : entry.isFile() ? 'file' : 'other',
      })),
  },
} as unknown as EngineInterface

function rowPath({ path, isFolder }: { path: string; isFolder: boolean }) {
  return isFolder ? path + '/' : path
}

function shortRow(row: string) {
  return shortenType('@' + row, mentions).slice(1)
}

async function mentionRows(name: string, text: string) {
  if (name === 'session') return listSessionNames($, text)
  if (name === 'artifact') return listArtifactNames($, text)
  return (await searchItems($, name, text, mentions)).map(rowPath)
}

async function rows() {
  const [, name = '', text = ''] = /^([a-z][\w-]*):(.*)$/i.exec(query) ?? []
  if (types.some(({ type }) => type === name.toLowerCase())) {
    if (isTypedInTerminal) return []
    return (await mentionRows(name.toLowerCase(), text)).map(shortRow)
  }
  if (/^(?:~|\.{1,2})?\//.test(query)) return (await listPaths($, query)).map(rowPath)
  const found = types
    .filter(({ names }) => names.some(name => name.startsWith(query.toLowerCase())))
    .map(({ row }) => row)
  return [...(isTypedInTerminal ? found : []), ...findFiles(query)]
}

if (input.cwd) process.chdir(input.cwd)
process.stdout.write((await rows()).join('\n') + '\n')
