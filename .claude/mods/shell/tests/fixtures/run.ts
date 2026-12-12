import type { Engine } from 'claude-code/testing'

export const run = async (
  $: Engine,
  args: string,
  surface: 'terminal' | 'desktop' = 'terminal',
  origin: 'composer' | 'bridge' = 'composer'
) => {
  await $.session.start({ cwd: '/work', surface, isInteractive: true })
  return $.command.run({
    command: 'sh',
    args,
    origin: { kind: origin },
    presentation: { isFullscreen: false, columns: 80 },
  })
}
