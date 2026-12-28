import { spawn } from 'node:child_process'
import { basename } from 'node:path'

const EXIT_GRACE = 250
const KILL_GRACE = 1000
const OUTPUT_LIMIT = 16 * 1024

export interface HookResult {
  code: number | null
  stdout: string
  stderr: string
}

export interface HookOptions {
  cwd: string
  timeout: number
  args?: readonly string[]
  input?: string
  env?: Record<string, string>
  signal?: AbortSignal
}

export function runHook(script: string, options: HookOptions) {
  const { cwd, timeout: limit, args = [], input = '', env, signal } = options
  return new Promise<HookResult | undefined>(settle => {
    if (signal?.aborted) {
      settle(undefined)
      return
    }
    const child = spawn('sh', [script, ...args], {
      cwd,
      detached: true,
      env: { ...process.env, ...env, PWD: cwd },
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    let stopped = false
    let settled = false
    let forceKill: ReturnType<typeof setTimeout> | undefined
    const kill = (kind: NodeJS.Signals) => {
      if (!child.pid) return
      try {
        process.kill(-child.pid, kind)
      } catch (error) {
        if (!(error instanceof Error && 'code' in error && error.code === 'ESRCH')) {
          console.warn(`Could not stop ${basename(script)}.`)
        }
      }
    }
    const finish = (result?: HookResult) => {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      signal?.removeEventListener('abort', stop)
      settle(result)
    }
    const stop = () => {
      if (stopped) return
      stopped = true
      kill('SIGTERM')
      forceKill = setTimeout(() => kill('SIGKILL'), KILL_GRACE)
      forceKill.unref()
      finish()
    }
    const timeout = setTimeout(stop, limit)
    signal?.addEventListener('abort', stop, { once: true })
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (data: string) => {
      if (stdout.length < OUTPUT_LIMIT) stdout += data
    })
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (data: string) => {
      if (stderr.length < OUTPUT_LIMIT) stderr += data
    })
    const conclude = (code: number | null) => {
      if (stopped) {
        finish()
        return
      }
      finish({ code, stdout: stdout.slice(0, OUTPUT_LIMIT), stderr: stderr.slice(0, OUTPUT_LIMIT) })
    }
    child.stdin.on('error', () => undefined)
    child.on('error', stop)
    child.on('exit', code => setTimeout(() => conclude(code), EXIT_GRACE).unref())
    child.on('close', code => {
      if (forceKill) clearTimeout(forceKill)
      conclude(code)
    })
    child.stdin.end(input)
  })
}

export function hookOutput(stdout: string): Record<string, unknown> {
  try {
    const output: unknown = JSON.parse(stdout)
    if (output && typeof output === 'object') return output as Record<string, unknown>
  } catch {
    return {}
  }
  return {}
}

export function hookField(stdout: string, field: string) {
  const { hookSpecificOutput: specific } = hookOutput(stdout)
  if (!specific || typeof specific !== 'object') return undefined
  const value = (specific as Record<string, unknown>)[field]
  return typeof value === 'string' ? value.trim() : undefined
}
