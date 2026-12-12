import type { ClientElements } from 'claude-code'
import { describe, expect, test, tier } from 'claude-code/testing'

import { draw, drawRun, plain, segments, stored } from '../hooks/output'

tier('user')

const elements = {
  Box: (props: object) => ({ type: 'Box', props }),
  Text: (props: object) => ({ type: 'Text', props }),
} as unknown as Pick<ClientElements, 'Box' | 'Text'>

describe('output', () => {
  test('stored keeps output of a success as stdout and of a failure as stderr', () => {
    expect(stored(0, 'out\n\n', 'err\n')).toBe('<bash-stdout>out\nerr</bash-stdout>')
    expect(stored(3, 'out\n', 'err\n')).toBe('<bash-stderr>out\nerr</bash-stderr>')
  })

  test('stored names empty output as the ! prefix does', () => {
    expect(stored(0, '', '')).toBe('<bash-stdout>(Bash completed with no output)</bash-stdout>')
    expect(stored(1, '', '')).toBe('<bash-stdout>(No output)</bash-stdout>')
  })

  test('segments map SGR colors and drop the base dim under a foreground color', () => {
    expect(segments('a\x1b[1;38;5;33mb\x1b[38;2;10;200;30mc', { dimColor: true })).toEqual([
      { text: 'a', style: { dimColor: true } },
      { text: 'b', style: { bold: true, color: 'ansi256(33)' } },
      { text: 'c', style: { bold: true, color: '#0ac81e' } },
    ])
  })

  test('segments reset to the reset style', () => {
    expect(segments('\x1b[31ma\x1b[0mb\x1b[mc', { color: 'error' }, { color: 'error' })).toEqual([
      { text: 'a', style: { color: 'ansi256(1)' } },
      { text: 'b', style: { color: 'error' } },
      { text: 'c', style: { color: 'error' } },
    ])
    expect(segments('\x1b[31md\x1b[39me', { color: 'error' }, { color: 'error' })).toEqual([
      { text: 'd', style: { color: 'ansi256(1)' } },
      { text: 'e', style: { color: 'error' } },
    ])
  })

  test('segments drop other escapes and control characters', () => {
    expect(segments('\x1b]8;;https://x\x07link\x1b]8;;\x07\x1b[2K\r\nok\x07')).toEqual([
      { text: 'link\nok', style: {} },
    ])
  })

  test('plain puts the output without escapes in a code block and adds the exit code of a failure', () => {
    expect(plain(0, '\x1b[34mhi\x1b[0m\n', '', 'ls')).toBe('\n```\n$ ls\nhi\n```')
    expect(plain(2, '', 'boom\n', 'make')).toBe('\n```\n$ make\nboom\n```\nExit code 2')
    expect(plain(0, '', '', 'true')).toBe('\n```\n$ true\n(Bash completed with no output)\n```')
    expect(plain(0, 'a ``` b', '', 'cat x')).toBe('\n````\n$ cat x\na ``` b\n````')
  })

  test('draw shows plain output dim and a failure in the error color', () => {
    expect(JSON.stringify(draw(elements, plain(0, 'hi', '', 'echo hi')))).toContain('{"dimColor":true,"children":"hi"}')
    expect(JSON.stringify(draw(elements, plain(0, 'hi', '', 'echo hi')))).toContain('{"color":"text","children":"echo hi"}')
    expect(JSON.stringify(draw(elements, plain(1, 'boom', '', 'false')))).toContain('{"color":"error","children":"boom"}')
    expect(JSON.stringify(draw(elements, plain(1, '', '', 'false')))).toContain('{"dimColor":true,"children":"(No output)"}')
    expect(JSON.stringify(draw(elements, plain(0, 'a\nExit code 5', '', 'x')))).toContain('{"dimColor":true,"children":"a\\nExit code 5"}')
  })

  test('drawRun draws the !! echo on the bash background above the output', () => {
    const tree = JSON.stringify(drawRun(elements, 'echo hi', '<bash-stdout>hi</bash-stdout>'))
    expect(tree).toContain('"backgroundColor":"bashMessageBackgroundColor"')
    expect(tree).toContain('{"color":"bashBorder","children":"!! "}')
    expect(tree).toContain('{"color":"text","children":"echo hi"}')
    expect(tree).toContain('{"dimColor":true,"children":"hi"}')
    expect(drawRun(elements, 'echo hi', 'not stored')).toBe(null)
  })
})
