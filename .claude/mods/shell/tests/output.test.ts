import { describe, expect, test, tier } from 'claude-code/testing'

import { segments } from '../hooks/output'

tier('user')

describe('output', () => {
  test('segments drop other escapes and control characters', () => {
    expect(segments('\x1b]8;;https://x\x07link\x1b]8;;\x07\x1b[2K\r\nok\x07')).toEqual([
      { text: 'link\nok', style: {} },
    ])
  })
})
