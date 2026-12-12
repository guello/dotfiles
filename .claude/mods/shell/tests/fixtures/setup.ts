import type { On, RenderSurface } from 'claude-code'
import { mock } from 'claude-code/testing'

interface Options {
  exitCode?: number
  stdout?: string
  stderr?: string
}

export const setup = (on: On, options: Options = {}) => {
  const state = { argv: [] as string[][], surfaces: [] as RenderSurface[] }
  mock.env(on, { HOME: '/work', SHELL: '/bin/zsh' })
  on('command.register', () => ({ value: { command: 'sh' } }))
  on('session.start', (_, e) => {
    state.surfaces = e.surface ? [e.surface] : []
    return { cwd: e.cwd }
  })
  on('session.surfaces', () => ({ value: state.surfaces }))
  on('fs.list', () => ({
    value: [
      { name: 'snapshot-zsh-1-old.sh', kind: 'file', size: 1, mtimeMs: 1, isLink: false },
      { name: 'snapshot-zsh-2-new.sh', kind: 'file', size: 1, mtimeMs: 2, isLink: false },
      { name: 'snapshot-bash-3-other.sh', kind: 'file', size: 1, mtimeMs: 3, isLink: false },
    ],
  }))
  on('process.run', (_, e) => {
    state.argv.push([...e.argv])
    return {
      value: {
        exitCode: options.exitCode ?? 0,
        stdout: options.stdout ?? '',
        stderr: options.stderr ?? '',
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    }
  })
  return state
}
