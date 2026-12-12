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
    expect(result.text).toBe('<bash-stdout>out\nerr</bash-stdout>')
    expect(result.isTextDisplayOnly).toBe(true)
  })

  test('/sh answers a client other than the terminal in plain markdown', async ($, on) => {
    setup(on, { exitCode: 1, stderr: 'boom\n' })
    const result = await run($, 'false', 'desktop')
    expect(result.text).toBe('\n```\n$ false\nboom\n```\nExit code 1')
  })

  test('/sh answers a command from the bridge in plain markdown, also with a terminal attached', async ($, on) => {
    setup(on, { stdout: 'hi\n' })
    const result = await run($, 'echo hi', 'terminal', 'bridge')
    expect(result.text).toBe('\n```\n$ echo hi\nhi\n```')
  })

  test('/sh without a command prints its usage and runs nothing', async ($, on) => {
    const state = setup(on)
    const result = await run($, '')
    expect(result.text).toBe('Usage: /sh <command>')
    expect(state.argv).toEqual([])
  })

  test('/sh draws its row with the gutter and without the plugin name', async ($, on) => {
    setup(on)
    await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
    const ui = await $.ui.mount({
      plugin: 'shell',
      surface: 'terminal',
      component: 'CommandOutput',
      props: { command: 'sh', args: 'echo hi', text: 'shell: <bash-stdout>hi</bash-stdout>', isErrored: false },
    })
    expect(await ui.find({ type: 'Text', text: '  ⎿  ' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: 'hi' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /shell: |bash-stdout/ })).toBeUndefined()
    await ui.unmount()
  })
})
