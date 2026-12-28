import { join } from 'node:path'
import { HOOKS_DIR } from './guards.ts'
import { runHook } from './run-hook.ts'

const TIMEOUT = 5000

export async function writtenQuestion(message: string, cwd: string, signal?: AbortSignal) {
  if (!message.includes('?')) return undefined
  const result = await runHook(join(HOOKS_DIR, 'check-question.sh'), {
    cwd,
    input: JSON.stringify({ hook_event_name: 'Stop', last_assistant_message: message }),
    env: { CLAUDE_CODE_ENTRYPOINT: '' },
    timeout: TIMEOUT,
    signal,
  })
  return result?.code === 2 ? result.stderr.trim() : undefined
}
