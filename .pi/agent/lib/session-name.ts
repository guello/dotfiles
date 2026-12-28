import { join } from 'node:path'
import { HOOKS_DIR } from './guards.ts'
import { hookField, runHook } from './run-hook.ts'

const KEBAB_CASE = /^[a-z0-9]+(-[a-z0-9]+)*$/
const TIMEOUT = 20_000
const PROMPT_LIMIT = 1000

export interface NameRequest {
  sessionId: string
  title: string
  prompt: string
  cwd: string
  transcript?: string
  signal?: AbortSignal
}

export function canName(title: string, prompt: string) {
  return Boolean(prompt) && !/^[/!]/.test(prompt) && (!title || KEBAB_CASE.test(title))
}

export async function requestName(request: NameRequest, dir = HOOKS_DIR) {
  const { sessionId, title, prompt, cwd, transcript = '', signal } = request
  const result = await runHook(join(dir, 'name-session.sh'), {
    args: ['--pi'],
    cwd,
    input: JSON.stringify({
      session_id: `pi-${sessionId}`,
      session_title: title,
      transcript_path: transcript,
      prompt: prompt.slice(0, PROMPT_LIMIT),
    }),
    timeout: TIMEOUT,
    signal,
  })
  if (result?.code !== 0 || signal?.aborted) return undefined
  const name = hookField(result.stdout, 'sessionTitle')
  return name && name.length <= 120 && KEBAB_CASE.test(name) ? name : undefined
}
