import type { ExtensionAPI } from '@earendil-works/pi-coding-agent'
import { endMemory, memorySection, startMemory } from '../../lib/memory.ts'

export default function (pi: ExtensionAPI) {
  let section: string | undefined

  pi.on('session_start', async (_event, ctx) => {
    section = undefined
    const message = await startMemory(ctx.cwd, '/skill:memory-review')
    if (message && ctx.hasUI) ctx.ui.notify(message, 'warning')
    else if (message) console.warn(message)
    section = await memorySection(ctx.cwd)
  })

  pi.on('before_agent_start', event => {
    if (section) event.systemPromptOptions.sections.memory = section
  })

  pi.on('session_shutdown', async (_event, ctx) => {
    await endMemory(ctx.cwd)
  })
}
