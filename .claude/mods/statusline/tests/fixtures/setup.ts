import type { On } from 'claude-code'
import { mock } from 'claude-code/testing'

import { NOW } from './now'
import { PORCELAIN } from './porcelain'

interface Options {
  isRepo?: boolean
  effortLevel?: string
}

const ok = (stdout: string) => ({
  value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
})
const fail = {
  value: {
    exitCode: 128,
    stdout: '',
    stderr: 'not a git repository',
    isStdoutTruncated: false,
    isStderrTruncated: false,
  },
}

/** Stands in for the session, the clock and git; collects what the mod draws and runs. */
export const setup = (on: On, options: Options = {}) => {
  const state = {
    drawn: [] as (string | null)[],
    commands: [] as string[],
    model: 'claude-opus-5-5[1m]',
    effortLevel: options.effortLevel ?? 'high',
    weeklyPct: 0,
  }
  mock.env(on, { HOME: '/work' })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: '/work/glore' }))
  on('session.model', () => ({ value: state.model }))
  on('settings.read', () => ({ value: { effortLevel: state.effortLevel } }))
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      context: { tokens: 341_600, window: 1_000_000, percent: 34 },
      rateLimits: [
        {
          kind: 'five_hour',
          percentUsed: 21,
          resetsAt: new Date((NOW + 34 * 60) * 1000).toISOString(),
        },
        {
          kind: 'seven_day',
          percentUsed: state.weeklyPct,
          resetsAt: new Date((NOW + 604_800) * 1000).toISOString(),
        },
      ],
    },
  }))
  on('clock.now', () => ({ value: NOW * 1000 }))
  on('clock.every', () => ({ value: undefined }))
  on('process.run', (_, e) => {
    const command = e.argv.join(' ')
    state.commands.push(command)
    if (options.isRepo === false) return fail
    if (command === 'git rev-parse --show-toplevel') return ok('/work/glore\n')
    if (command === 'git config --get remote.origin.url')
      return ok('git@github.com:acme/glore.git\n')
    if (command.startsWith('git rev-parse --quiet --verify --abbrev-ref'))
      return ok('origin/main\n')
    if (command.startsWith('git --no-optional-locks status')) return ok(PORCELAIN)
    return fail
  })
  on('ui.render', { component: 'StatusLine' }, (_, e, next) => {
    state.drawn.push(e.props.text)
    return next(e)
  })
  return state
}
