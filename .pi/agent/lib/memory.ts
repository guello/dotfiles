import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { hookOutput, runHook } from './run-hook.ts'

const SYNC_SCRIPT = join(homedir(), '.agents/skills/agent-memory/scripts/sync.sh')
const TIMEOUT = 5000
const INDEX_LINES = 200
const INDEX_BYTES = 25 * 1024
const DASH = String.fromCodePoint(0x2014)

function sync(command: 'start' | 'path' | 'end', cwd: string, reviewCommand = '') {
  return runHook(SYNC_SCRIPT, {
    args: [command],
    cwd,
    env: reviewCommand ? { MEMORY_REVIEW_COMMAND: reviewCommand } : undefined,
    timeout: TIMEOUT,
  })
}

function capIndex(text: string) {
  let index = text.split('\n').slice(0, INDEX_LINES).join('\n')
  const bytes = Buffer.from(index)
  if (bytes.length > INDEX_BYTES) {
    index = bytes.subarray(0, INDEX_BYTES).toString('utf8')
    index = index.slice(0, index.lastIndexOf('\n') + 1)
  }
  const capped = index.trim()
  if (capped === text.trim()) return capped
  return capped + '\n[The index is cut here. Read MEMORY.md for the rest.]'
}

export async function startMemory(cwd: string, reviewCommand: string) {
  const result = await sync('start', cwd, reviewCommand)
  const { systemMessage } = hookOutput(result?.stdout ?? '')
  return typeof systemMessage === 'string' ? systemMessage : undefined
}

export async function endMemory(cwd: string) {
  await sync('end', cwd)
}

export async function memorySection(cwd: string) {
  const found = await sync('path', cwd)
  const dir = found?.stdout.trim()
  if (found?.code !== 0 || !dir) return undefined
  const index = await readFile(join(dir, 'MEMORY.md'), 'utf8').catch(() => '')
  return [
    `Your memory for this project is in ${dir}. Its MEMORY.md index:`,
    capIndex(index) || '(empty)',
    '',
    'Read a note when it is relevant. Save a fact only when it changes future work and stays true across sessions, never a secret: one file per fact,',
    '---',
    'name: <kebab-case>',
    'description: <one line>',
    'metadata:',
    '  type: user|feedback|project|reference',
    '---',
    '<fact>',
    `then add \`- [Title](file.md) ${DASH} hook\` to MEMORY.md.`,
  ].join('\n')
}
