import { describe, expect, test, tier } from 'claude-code/testing'

import { run } from './fixtures/run'
import { setup } from './fixtures/setup'

tier('user')

describe('register', () => {
  test('/sh runs the command in the shell with the latest snapshot, for the person only', async ($, on) => {
    const state = setup(on, { stdout: 'out\n', stderr: 'err\n' })
    const result = await run($, ' ll | head -3 ')
    expect(state.argv).toEqual([
      [
        '/bin/zsh',
        '-c',
        '[ -n "$0" ] && . "$0" 2>/dev/null; eval "$1" </dev/null',
        '/work/.claude/shell-snapshots/snapshot-zsh-2-new.sh',
        'll | head -3',
      ],
    ])
    expect(result.text).toBe('\n```output\nout\nerr\n```')
    expect(result.isTextDisplayOnly).toBe(true)
  })
})
