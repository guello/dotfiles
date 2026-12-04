import { describe, expect, test, tier } from 'claude-code/testing'

import { parseDefaultBranch, parseRemote, parseStatus } from '../hooks/git'
import { PORCELAIN } from './fixtures/porcelain'

tier('user')

describe('git', () => {
  test('status counts match git diff --cached, git diff and its deletions', () => {
    expect(parseStatus(PORCELAIN)).toEqual({
      branch: 'fix/editor',
      changes: { added: 4, modified: 3, deleted: 1 },
    })
  })

  test('a detached head or no output has no branch', () => {
    expect(parseStatus('# branch.head (detached)\n').branch).toBe(undefined)
    expect(parseStatus('')).toEqual({
      branch: undefined,
      changes: { added: 0, modified: 0, deleted: 0 },
    })
  })

  test('the default branch drops its remote', () => {
    expect(parseDefaultBranch('origin/main\n')).toBe('main')
    expect(parseDefaultBranch('')).toBe(undefined)
  })

  test('remotes parse in every common form', () => {
    const repo = { host: 'github.com', owner: 'acme', name: 'glore' }
    expect(parseRemote('git@github.com:acme/glore.git')).toEqual(repo)
    expect(parseRemote('https://github.com/acme/glore')).toEqual(repo)
    expect(parseRemote('ssh://git@github.com:22/acme/glore.git')).toEqual(repo)
    expect(parseRemote('https://gitlab.com/group/sub/app.git')).toEqual({
      host: 'gitlab.com',
      owner: 'group/sub',
      name: 'app',
    })
    expect(parseRemote(null)).toBe(undefined)
  })
})
