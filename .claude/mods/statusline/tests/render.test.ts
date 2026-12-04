import { describe, expect, test, tier } from 'claude-code/testing'

import {
  burnIndex,
  formatRemaining,
  formatTokens,
  modelName,
  parseColor,
  readOptions,
  renderStatusline,
  SEVEN_DAY_SECONDS,
} from '../hooks/render'
import { NOW } from './fixtures/now'
import { snapshot } from './fixtures/snapshot'
import { strip } from './fixtures/strip'

tier('user')

const draw = (raw: Record<string, unknown> = {}) =>
  renderStatusline(snapshot, readOptions(raw), NOW)

describe('render', () => {
  test('the default options draw four rows with burn rates', () => {
    expect(strip(draw()).split('\n')).toEqual([
      ' acme/glore fix/editor·~4',
      'Opus 5.5 high 341.6k/1M',
      '5-hour  ▓▓░░░░░░░░ 21% 34m 0.24x',
      'weekly  ▓░░░░░░░░░ 7% 6d10h4m 0.84x',
    ])
  })

  test('show settings drop segments and the rows they empty', () => {
    expect(
      strip(draw({ show_git: false, show_effort: false, show_burn_rate: false })).split('\n')
    ).toEqual(['Opus 5.5 341.6k/1M', '5-hour  ▓▓░░░░░░░░ 21% 34m', 'weekly  ▓░░░░░░░░░ 7% 6d10h4m'])
    expect(strip(draw({ show_usage: false, show_context: false })).split('\n')).toEqual([
      ' acme/glore fix/editor·~4',
      'Opus 5.5 high',
    ])
  })

  test('the bar context style draws its own row', () => {
    expect(strip(draw({ context_style: 'bar', show_usage: false })).split('\n')[2]).toBe(
      'context ▓▓▓░░░░░░░ 34% 341.6k/1M'
    )
  })

  test('burn rate start hides the value early in the window', () => {
    const weekly = { pct: 7, resetsAt: NOW + 554_640 }
    expect(burnIndex(weekly, SEVEN_DAY_SECONDS, NOW)).toBe(84)
    expect(burnIndex(weekly, SEVEN_DAY_SECONDS, NOW, 10)).toBe(undefined)
    expect(
      strip(draw({ burn_rate_min_elapsed: 10 }))
        .split('\n')[3]
        ?.endsWith('6d10h4m')
    ).toBe(true)
  })

  test('burn is 0 with nothing used and hidden with no elapsed time', () => {
    expect(burnIndex({ pct: 0, resetsAt: NOW + SEVEN_DAY_SECONDS }, SEVEN_DAY_SECONDS, NOW)).toBe(0)
    expect(burnIndex({ pct: 3, resetsAt: NOW + SEVEN_DAY_SECONDS }, SEVEN_DAY_SECONDS, NOW)).toBe(
      undefined
    )
  })

  test('mono strips colors but keeps dim and bold', () => {
    const text = draw({ theme: 'mono' })
    expect(text.includes('\x1b[1mOpus 5.5')).toBe(true)
    expect(text.includes('38;2;10;145;178')).toBe(false)
  })

  test('color settings override the theme, also in mono', () => {
    const text = draw({
      theme: 'mono',
      repo_color: '#ff0000',
      model_color: 'bright-blue',
      effort_color: '208',
      bar_color: 'green',
    })
    expect(text.includes('\x1b[38;2;255;0;0m\x1b]8;;')).toBe(true)
    expect(text.includes('\x1b[1;94mOpus 5.5')).toBe(true)
    expect(text.includes('\x1b[38;5;208mhigh')).toBe(true)
    expect(text.includes('\x1b[32m▓')).toBe(true)
  })

  test('colors parse from hex, names and indexes', () => {
    expect(parseColor('#0a91b2')).toBe('38;2;10;145;178')
    expect(parseColor('#f00')).toBe('38;2;255;0;0')
    expect(parseColor('Red')).toBe('31')
    expect(parseColor('bright-cyan')).toBe('96')
    expect(parseColor('gray')).toBe('90')
    expect(parseColor('255')).toBe('38;5;255')
    expect(parseColor('256')).toBe(undefined)
    expect(parseColor('')).toBe(undefined)
    expect(parseColor('teal')).toBe(undefined)
  })

  test('model ids read as their display names', () => {
    expect(modelName('claude-opus-5-5[1m]')).toBe('Opus 5.5')
    expect(modelName('claude-fable-5-2')).toBe('Fable 5.2')
    expect(modelName('claude-sonnet-4-5-20250929')).toBe('Sonnet 4.5')
    expect(modelName('claude-opus-4')).toBe('Opus 4')
    expect(modelName('claude-3-5-haiku-20241022')).toBe('Haiku 3.5')
    expect(modelName('us.anthropic.claude-opus-5-5-v1:0')).toBe('Opus 5.5')
    expect(modelName('Opus 5.5 (1M context)')).toBe('Opus 5.5')
    expect(modelName('gpt-oss')).toBe('gpt-oss')
  })

  test('links point at the repo and the compare page', () => {
    expect(draw().includes('\x1b]8;;https://github.com/acme/glore\x07')).toBe(true)
    expect(draw().includes('https://github.com/acme/glore/compare/main...fix/editor')).toBe(true)
    expect(draw({ git_links: false }).includes('\x1b]8')).toBe(false)
  })

  test('invalid settings fall back to their defaults', () => {
    expect(readOptions({ theme: 'neon', show_git: 'yes', burn_rate_min_elapsed: '5' })).toEqual(
      readOptions()
    )
  })

  test('numbers format as the bash script did', () => {
    expect(formatTokens(950)).toBe('950')
    expect(formatTokens(341_600)).toBe('341.6k')
    expect(formatTokens(1_000_000)).toBe('1M')
    expect(formatRemaining(NOW + 3 * 86_400 + 60, NOW)).toBe('3d0h1m')
    expect(formatRemaining(NOW - 1, NOW)).toBe('now')
  })
})
