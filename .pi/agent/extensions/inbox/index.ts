import {
  getAgentDir,
  ProjectTrustStore,
  type ExtensionAPI,
  type ExtensionContext,
} from '@earendil-works/pi-coding-agent'
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  watch,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'

const LIVE = join(getAgentDir(), 'live')
const MESSAGE = '.message'
const LINE_LIMIT = 120

function describeStep(tool: string, args: Record<string, unknown>) {
  const target = args.command ?? args.path ?? args.pattern ?? args.query ?? args.url
  const text = typeof target === 'string' ? `${tool} ${target}` : tool
  return text.trim().replace(/\s+/g, ' ').slice(0, LINE_LIMIT)
}

export default function (pi: ExtensionAPI) {
  let close: (() => void) | undefined
  let folder = ''
  let runs = 0
  let status: 'busy' | 'idle' | 'waiting' = 'idle'
  let progress = { model: '', effort: '', step: '', tokens: 0, startedAt: 0 }

  const report = (ctx: ExtensionContext, next = status) => {
    status = next
    if (!folder) return
    const state = {
      ...progress,
      id: ctx.sessionManager.getSessionId(),
      name: pi.getSessionName() ?? '',
      status,
      runs,
      pid: process.pid,
      cwd: ctx.cwd,
      file: ctx.sessionManager.getSessionFile(),
      parent: process.env.CLAUDE_PI_PARENT ?? '',
    }
    writeFileSync(join(folder, 'state.tmp'), JSON.stringify(state))
    renameSync(join(folder, 'state.tmp'), join(folder, 'state.json'))
  }

  const receive = () => {
    if (!folder) return
    for (const name of readdirSync(folder).sort()) {
      if (!name.endsWith(MESSAGE)) continue
      const content = readFileSync(join(folder, name), 'utf8')
      rmSync(join(folder, name))
      pi.sendMessage(
        { customType: 'inbox', content, display: true },
        { triggerTurn: true, deliverAs: 'steer' }
      )
    }
  }

  pi.on('project_trust', ({ cwd }) => {
    const isAnswered = new ProjectTrustStore(getAgentDir()).get(cwd) !== null
    const isDelegated = process.env.CLAUDE_PI_PARENT !== undefined
    return { trusted: isDelegated && !isAnswered ? 'no' : 'undecided' }
  })

  pi.on('session_start', (_event, ctx) => {
    if (!ctx.sessionManager.getSessionFile()) return
    folder = join(LIVE, ctx.sessionManager.getSessionId())
    mkdirSync(folder, { recursive: true, mode: 0o700 })
    report(ctx, 'idle')
    const watcher = watch(folder, receive)
    close = () => watcher.close()
    receive()
  })

  pi.on('session_info_changed', (_event, ctx) => report(ctx))
  pi.on('ui_prompt_start', (_event, ctx) => report(ctx, 'waiting'))
  pi.on('ui_prompt_end', (_event, ctx) => report(ctx, ctx.isIdle() ? 'idle' : 'busy'))

  pi.on('agent_start', (_event, ctx) => {
    if (status === 'idle') progress = { ...progress, step: '', tokens: 0, startedAt: Date.now() }
    report(ctx, 'busy')
  })

  pi.on('tool_execution_start', (event, ctx) => {
    progress.step = describeStep(event.toolName, event.args)
    report(ctx)
  })

  pi.on('message_end', ({ message }, ctx) => {
    if (message.role !== 'assistant') return
    progress.model = message.model
    progress.effort = message.thinkingLevel ?? ''
    progress.tokens += message.usage.output
    report(ctx)
  })

  pi.on('agent_settled', (_event, ctx) => {
    runs += 1
    report(ctx, 'idle')
  })

  pi.on('session_shutdown', () => {
    close?.()
    if (folder) rmSync(folder, { recursive: true, force: true })
    folder = ''
  })
}
