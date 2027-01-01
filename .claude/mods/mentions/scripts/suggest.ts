import type { EngineInterface } from 'claude-code'

import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'

import { listArtifactNames } from '../hooks/artifacts.ts'
import { searchItems } from '../hooks/folders.ts'
import { findNames } from '../hooks/names.ts'
import { parseOptions, typeNames } from '../hooks/options.ts'
import { listPaths } from '../hooks/paths.ts'
import { listSessionNames } from '../hooks/sessions.ts'
import { findFiles } from './files.ts'

const FILES_ABOVE_NAMES = 2

type Input = { query?: string; cwd?: string; session_id?: string }

const input = JSON.parse(readFileSync(0, 'utf8')) as Input
const preparedType = process.argv[2]
const mentions = parseOptions(JSON.parse(process.env.MENTIONS_OPTIONS ?? '{}'))
const types = typeNames(mentions)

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

async function mentionRows(name: string, text: string) {
  if (name === 'session') return listSessionNames($, text)
  if (name === 'artifact') return listArtifactNames($, text)
  return (await searchItems($, name, text, mentions)).map(rowPath)
}

async function rows(query: string, isTypedInTerminal: boolean) {
  const [, name = '', text = ''] = /^([a-z][\w-]*):(.*)$/i.exec(query) ?? []
  if (types.includes(name.toLowerCase())) {
    return isTypedInTerminal ? [] : mentionRows(name.toLowerCase(), text)
  }
  if (/^(?:~|\.{1,2})?\//.test(query)) return (await listPaths($, query)).map(rowPath)
  const found = types.filter(type => type.startsWith(query.toLowerCase())).map(type => type + ':')
  const shown = isTypedInTerminal && mentions.areTypesShown ? found : []
  const names = await findNames($, query, mentions)
  const { strong, weak } = findFiles(query)
  const above = strong.slice(0, FILES_ABOVE_NAMES)
  const below = strong.slice(FILES_ABOVE_NAMES)
  return [...shown, ...above, ...names, ...below, ...weak]
}

if (input.cwd) process.chdir(input.cwd)
if (preparedType) {
  for (let end = 0; end <= preparedType.length; end++) {
    const query = preparedType.slice(0, end)
    process.stdout.write(['\t@' + query, ...(await rows(query, true))].join('\n') + '\n')
  }
} else {
  const query = input.query ?? ''
  const isTypedInTerminal = process.env.MENTIONS_TYPED === '@' + query
  process.stdout.write((await rows(query, isTypedInTerminal)).join('\n') + '\n')
}
