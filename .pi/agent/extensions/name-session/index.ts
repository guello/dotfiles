import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import { canName, requestName } from '../../lib/session-name.ts'

export default function (pi: ExtensionAPI) {
  let pending: Promise<void> | undefined
  let controller: AbortController | undefined

  const nameSession = async (prompt: string, ctx: ExtensionContext, signal: AbortSignal) => {
    const sessionId = ctx.sessionManager.getSessionId()
    const title = pi.getSessionName() ?? ''
    const name = await requestName({
      sessionId,
      title,
      prompt,
      cwd: ctx.cwd,
      transcript: ctx.sessionManager.getSessionFile(),
      signal,
    })
    if (!name || ctx.sessionManager.getSessionId() !== sessionId) return
    if ((pi.getSessionName() ?? '') === title) pi.setSessionName(name)
  }

  pi.on('before_agent_start', (event, ctx) => {
    if (event.messageType !== 'user' || pending || ctx.mode === 'rpc') return
    if (!ctx.sessionManager.getSessionFile()) return
    const prompt = event.prompt.trim()
    if (!canName(pi.getSessionName() ?? '', prompt)) return
    controller = new AbortController()
    pending = nameSession(prompt, ctx, controller.signal).finally(() => {
      pending = undefined
    })
  })

  pi.on('session_shutdown', async event => {
    if (event.reason !== 'quit') controller?.abort()
    await pending
  })
}
