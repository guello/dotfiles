import { homedir } from 'node:os'
import { join } from 'node:path'
import { hookField, runHook } from './run-hook.ts'

type Mode = 'pre' | 'post'

export interface Payload {
  tool_name: 'Write' | 'Edit' | 'MultiEdit' | 'Bash' | 'AskUserQuestion'
  tool_input: Record<string, unknown>
  cwd: string
  session_id?: string
  transcript_path?: string
}

export interface Report {
  failed: boolean
  text: string
}

type HookSet = 'file' | 'Bash' | 'AskUserQuestion'

const HOOKS: Record<Mode, Record<HookSet, readonly string[]>> = {
  pre: {
    file: ['check-writing.sh', 'check-new-test.sh'],
    Bash: ['check-writing.sh', 'check-package-manager.sh'],
    AskUserQuestion: ['check-commit-question.sh'],
  },
  post: {
    file: ['format-edited-file.sh', 'check-context-budgets.sh'],
    Bash: [],
    AskUserQuestion: [],
  },
}
const TIMEOUT = { pre: 10_000, post: 30_000 }
const EVENT = { pre: 'PreToolUse', post: 'PostToolUse' }

export const HOOKS_DIR = join(homedir(), '.agents/hooks')

function scripts(mode: Mode, payload: Payload) {
  const { tool_name: name } = payload
  return HOOKS[mode][name === 'Bash' || name === 'AskUserQuestion' ? name : 'file']
}

function run(mode: Mode, name: string, payload: Payload, dir: string, signal?: AbortSignal) {
  return runHook(join(dir, name), {
    cwd: payload.cwd,
    input: JSON.stringify({ ...payload, hook_event_name: EVENT[mode] }),
    timeout: TIMEOUT[mode],
    signal,
  })
}

export async function blockReason(payload: Payload, dir = HOOKS_DIR, signal?: AbortSignal) {
  const names = scripts('pre', payload)
  const results = await Promise.all(names.map(name => run('pre', name, payload, dir, signal)))
  const index = results.findIndex(result => result?.code === 2)
  if (index === -1) return undefined
  return results[index]?.stderr.trim() || `The ${names[index]} hook blocked the call.`
}

export async function reportAfter(
  payload: Payload,
  dir = HOOKS_DIR,
  signal?: AbortSignal
): Promise<Report | undefined> {
  const reports: string[] = []
  let failed = false
  for (const name of scripts('post', payload)) {
    const result = await run('post', name, payload, dir, signal)
    if (!result) continue
    if (result.code === 2) {
      failed = true
      reports.push(result.stderr.trim() || `The ${name} hook reported a failure.`)
      continue
    }
    const context = hookField(result.stdout, 'additionalContext')
    if (context) reports.push(context)
  }
  return reports.length === 0 ? undefined : { failed, text: reports.join('\n\n') }
}
