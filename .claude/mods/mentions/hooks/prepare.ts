import type { EngineInterface } from 'claude-code'

const PREPARED_MS = 60
const UNPREPARED_MS = 200
const COMMAND = 'cd ~ && exec node "$0" "$1"'

let prepared: string | undefined

export async function prepareRows($: EngineInterface, type: string) {
  prepared = undefined
  const input = { cwd: await $.session.cwd(), session_id: await $.session.id() }
  const script = $.plugin.root + '/scripts/suggest.ts'
  const { exitCode, stdout } = await $.process.run(['/bin/sh', '-c', COMMAND, script, type], {
    stdin: JSON.stringify(input),
  })
  if (exitCode !== 0) return
  await $.env.set('MENTIONS_PREPARED', stdout)
  prepared = `@${type}:`
}

export async function holdRows($: EngineInterface, token: string, signal: AbortSignal) {
  await $.clock.sleep(prepared?.startsWith(token) ? PREPARED_MS : UNPREPARED_MS, { signal })
}
