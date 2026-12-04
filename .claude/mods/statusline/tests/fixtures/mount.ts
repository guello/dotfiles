import type { Engine } from 'claude-code/testing'

/**
 * Mounts the status line with the given command output; starts a terminal session first
 * unless `start` is false, so a test can mount again in the same session.
 */
export const mount = async ($: Engine, text: string | null = null, { start = true } = {}) => {
  if (start) await $.session.start({ cwd: '/work/glore', surface: 'terminal', isInteractive: true })
  return $.ui.mount({
    plugin: 'statusline',
    surface: 'terminal',
    component: 'StatusLine',
    props: { text, isManaged: false, isWorking: false, maxRows: 5, columns: 120 },
  })
}
