import type { EngineInterface, Register } from 'claude-code'

import { MARK_COLOR, draw, drawRun, plain, stored } from './output'

const COMMAND = 'sh'
const PREFIX = /^shell: /
const DEFAULT_TIMEOUT_MS = 120_000
const MAX_TIMEOUT_MS = 600_000
const SCRIPT = '[ -n "$0" ] && . "$0" 2>/dev/null; eval "$1" </dev/null'
const DOUBLE_HINT = '!! for shell mode (no context)'
const RUNNING = 'running '
const MARKER = '\u200b'
const DOUBLE_TEXT = /^[!\u200b]+/
const APPEND = 'printf "%s\\n" "$1" >> "$2"'

let isShellMode = false
let isDouble = false
let running: string[] = []

async function configDir($: EngineInterface) {
  return (await $.env.get('CLAUDE_CONFIG_DIR')) || (await $.env.get('HOME')) + '/.claude'
}

async function snapshot($: EngineInterface, shell: string) {
  const dir = (await configDir($)) + '/shell-snapshots'
  const prefix = 'snapshot-' + shell.split('/').pop() + '-'
  const entries = await $.fs.list(dir).catch(() => [])
  const latest = entries
    .filter(entry => entry.kind === 'file' && entry.name.startsWith(prefix))
    .sort((a, b) => b.mtimeMs - a.mtimeMs)[0]
  return latest ? dir + '/' + latest.name : ''
}

async function timeoutMs($: EngineInterface) {
  const value = Number(await $.env.get('BASH_DEFAULT_TIMEOUT_MS'))
  return value > 0 ? Math.min(value, MAX_TIMEOUT_MS) : DEFAULT_TIMEOUT_MS
}

async function execute($: EngineInterface, command: string) {
  const shell = (await $.env.get('SHELL')) || '/bin/sh'
  running = [...running, command]
  $.ui.invalidate('ui.render')
  try {
    return await $.process.run([shell, '-c', SCRIPT, await snapshot($, shell), command], {
      timeoutMs: await timeoutMs($),
    })
  } catch (error) {
    const cwd = await $.session.cwd()
    const isGone = !(await $.fs.exists(cwd).catch(() => true))
    return { exitCode: 1, stdout: '', stderr: isGone ? 'The session folder does not exist: ' + cwd : String(error) }
  } finally {
    running = running.filter((_, i) => i !== running.indexOf(command))
    $.ui.invalidate('ui.render')
  }
}

async function isTerminalOnly($: EngineInterface, origin: string) {
  if (origin !== 'composer') return false
  const surfaces = await $.session.surfaces()
  return surfaces.length > 0 && surfaces.every(surface => surface === 'terminal')
}

async function remember($: EngineInterface, command: string) {
  try {
    const entry = JSON.stringify({
      display: '!' + MARKER + command,
      pastedContents: {},
      timestamp: Date.now(),
      project: await $.session.root(),
      sessionId: await $.session.id(),
    })
    const path = (await configDir($)) + '/history.jsonl'
    await $.process.run(['/bin/sh', '-c', APPEND, 'sh', entry, path])
  } catch (error) {
    $.ui.log('could not add !! to the prompt history: ' + String(error), { to: 'debug' })
  }
}

async function runBang($: EngineInterface, command: string) {
  await $.prompt.fill({ text: '' })
  if (!command) return
  await remember($, command)
  const result = await execute($, command)
  const output = stored(result.exitCode, result.stdout, result.stderr)
  try {
    await $.session.append({
      message: {
        type: 'system',
        name: 'shell.run',
        content: [{ type: 'text', text: '!! ' + command }],
        data: { command, output },
      },
    })
  } catch (error) {
    $.ui.log('could not draw !! ' + command + ': ' + String(error), { to: 'debug' })
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    try {
      await $.command.register({
        name: COMMAND,
        description: 'Run a shell command without passing its output to Claude',
        argumentHint: '<command>',
        immediate: true,
      })
    } catch (error) {
      $.ui.log('could not register /' + COMMAND + ': ' + String(error), { to: 'debug' })
    }
    return next(e)
  })

  on('command.run', { command: COMMAND }, async ($, e) => {
    const command = e.args.trim()
    if (!command) return { text: 'Usage: /' + COMMAND + ' <command>', isTextDisplayOnly: true }
    const { exitCode, stdout, stderr } = await execute($, command)
    const text = (await isTerminalOnly($, e.origin.kind))
      ? stored(exitCode, stdout, stderr)
      : plain(exitCode, stdout, stderr, command)
    return { text, isTextDisplayOnly: true }
  })

  on('ui.render', { component: 'PromptHint' }, ($, e, next) => {
    isShellMode = e.props.isShellMode === true
    if (!isShellMode) isDouble = false
    const tail = running.length ? RUNNING + running.join(', ') : undefined
    if (!isDouble) return next(tail ? { ...e, props: { ...e.props, tail } } : e)
    const { Text } = $.ui.resolve(e)
    return Text({ children: [Text({ color: MARK_COLOR, children: DOUBLE_HINT }), tail ? Text({ dimColor: true, children: ' · ' + tail }) : ''] })
  })

  on('prompt.edit', ($, e, next) => {
    if (e.text !== '' || !e.inputText.startsWith(isDouble || isShellMode ? '!' : '!!')) return next(e)
    isDouble = true
    $.ui.invalidate('ui.render')
    return next({ ...e, inputText: e.inputText.slice(1) })
  })

  on('prompt.change', { origin: { kind: 'history' } }, ($, e, next) => {
    isDouble = DOUBLE_TEXT.test(e.text)
    $.ui.invalidate('ui.render')
    return next(e)
  })

  on('ui.key', { component: 'Prompt', key: 'backspace' }, async ($, e, next) => {
    if (!isDouble || (await $.prompt.read()).text) return next(e)
    isDouble = false
    $.ui.invalidate('ui.render')
    return {}
  })

  on('ui.key', { component: 'Prompt', key: 'return' }, async ($, e, next) => {
    if (!isShellMode || e.action !== 'chat:submit') return next(e)
    const { text } = await $.prompt.read()
    if (!isDouble && !text.startsWith('!')) return next(e)
    const command = text.replace(DOUBLE_TEXT, '').trim()
    isDouble = false
    void runBang($, command)
    return {}
  })

  on('ui.render', { component: 'CommandOutput', props: { command: COMMAND } }, ($, e, next) => {
    const text = e.props.text.replace(PREFIX, '')
    return draw($.ui.resolve(e), text) ?? next({ ...e, props: { ...e.props, text } })
  })

  on('ui.render', { plugin: 'shell', component: 'run' }, ($, e, next) => {
    const data = e.props.data as { command?: unknown; output?: unknown } | undefined
    if (typeof data?.command !== 'string' || typeof data.output !== 'string') return next(e)
    return drawRun($.ui.resolve(e), data.command, data.output) ?? next(e)
  })
}
