import { describe, expect, test, tier } from 'claude-code/testing'

import { mount } from './fixtures/mount'
import { setup } from './fixtures/setup'
import { strip } from './fixtures/strip'

tier('user')

const lines = (text: string | null | undefined) => strip(text ?? '').split('\n')

describe('register', () => {
  test('draws the session, the effort setting and the working copy', async ($, on) => {
    const state = setup(on)
    const ui = await mount($)
    expect(lines(state.drawn.at(-1))).toEqual([
      ' acme/glore fix/editor·+4~3-1',
      'Opus 5.5 high 341.6k/1M',
      '5-hour  ▓▓░░░░░░░░ 21% 34m 0.24x',
      'weekly  ░░░░░░░░░░ 0% 7d0h0m 0.00x',
    ])
    await ui.unmount()
  })

  test('git runs one status command once the root is known', async ($, on) => {
    const state = setup(on)
    const ui = await mount($)
    expect(state.commands.filter(c => !c.includes('status'))).toEqual([
      'git rev-parse --show-toplevel',
      'git config --get remote.origin.url',
      'git rev-parse --quiet --verify --abbrev-ref origin/HEAD',
    ])
    expect(state.commands.at(-1)).toBe(
      'git --no-optional-locks status --porcelain=v2 --branch --untracked-files=no'
    )
    await ui.unmount()
  })

  test('the level of a finished turn replaces the effort setting', async ($, on) => {
    const state = setup(on)
    on('classic.Stop', () => ({}))
    const ui = await mount($)
    await ui.unmount()
    await $.classic.Stop({ stop_hook_active: false, effort: { level: 'max' } })
    const again = await mount($, null, { start: false })
    expect(lines(state.drawn.at(-1))[1]).toBe('Opus 5.5 max 341.6k/1M')
    await again.unmount()
  })

  test('a model switch shows at once', async ($, on) => {
    const state = setup(on)
    // The engine reports the new model from then on, as the stand-in does here.
    on('classic.PostModelSwitch', (_, e) => ((state.model = e.to_model), {}))
    const ui = await mount($)
    await ui.unmount()
    await $.classic.PostModelSwitch({
      from_model: 'claude-opus-5-5',
      to_model: 'claude-fable-5-2',
      requested_model: 'fable',
      source: 'command',
      context_tokens: 0,
      prompt_cache_warm: true,
      cache_ttl: '5m',
      estimated_cache_write_usd: 0,
      pricing: 'catalog',
    })
    const again = await mount($, null, { start: false })
    expect(lines(state.drawn.at(-1))[1]).toBe('Fable 5.2 high 341.6k/1M')
    await again.unmount()
  })

  test('a changed effort setting wins over the last turn level', async ($, on) => {
    const state = setup(on)
    on('classic.Stop', () => ({}))
    on('classic.ConfigChange', () => ({}))
    const ui = await mount($)
    await ui.unmount()
    await $.classic.Stop({ stop_hook_active: false, effort: { level: 'max' } })
    await $.classic.ConfigChange({ source: 'user_settings' })
    let again = await mount($, null, { start: false })
    expect(lines(state.drawn.at(-1))[1]).toBe('Opus 5.5 max 341.6k/1M')
    await again.unmount()
    state.effortLevel = 'low'
    await $.classic.ConfigChange({ source: 'user_settings' })
    again = await mount($, null, { start: false })
    expect(lines(state.drawn.at(-1))[1]).toBe('Opus 5.5 low 341.6k/1M')
    await again.unmount()
  })

  test('a refresh reads usage decimals and a new directory reads git again', async ($, on) => {
    const state = setup(on)
    on('classic.CwdChanged', () => ({}))
    const ui = await mount($)
    await ui.unmount()
    const located = state.commands.filter(c => c === 'git rev-parse --show-toplevel').length
    state.weeklyPct = 7.5
    await $.classic.CwdChanged({ old_cwd: '/work/glore', new_cwd: '/work/glore' })
    const again = await mount($, null, { start: false })
    expect(lines(state.drawn.at(-1))[3]?.includes(' 7.5% ')).toBe(true)
    expect(state.commands.filter(c => c === 'git rev-parse --show-toplevel').length).toBe(
      located + 1
    )
    await again.unmount()
  })

  test('a statusLine command in settings passes through unchanged', async ($, on) => {
    const state = setup(on)
    const ui = await mount($, 'from the command')
    expect(state.drawn.at(-1)).toBe('from the command')
    await ui.unmount()
  })

  test('outside a repository the folder name stands in', async ($, on) => {
    const state = setup(on, { isRepo: false })
    const ui = await mount($)
    expect(lines(state.drawn.at(-1))[0]).toBe('glore')
    await ui.unmount()
  })
})
