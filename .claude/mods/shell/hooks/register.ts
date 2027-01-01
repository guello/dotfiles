import type { EngineInterface, Register } from 'claude-code'

import { MARK_COLOR, draw, drawRun, plain, stored } from './output'

const COMMAND = 'sh'
const PREFIX = /^shell: /
const OUTPUT = '<local-command-stdout>shell: '
const LABEL = /^(<local-command-stdout>)shell: \n(?=`{3,}output\n)/
const ARGS =
  /(?<=<command-name>\/sh<\/command-name>[\s\S]*<command-args>)[\s\S]+(?=<\/command-args>)/
const DEFAULT_TIMEOUT_MS = 120_000
const MAX_TIMEOUT_MS = 600_000
const SCRIPT = '[ -n "$0" ] && . "$0" 2>/dev/null; eval "$1" </dev/null'
const DOUBLE_HINT = '!! for shell mode (no context)'
const RUNNING = 'running '
const RUNNING_DELAY_MS = 300
const REDRAW_LIMIT_MS = 100
const MARKER = '\u200b'
const DOUBLE_TEXT = /^[!\u200b]+/
const APPEND = 'printf "%s\\n" "$1" >> "$2"'

let isShellMode = false
let isDouble = false
let isClearing = false
let running: { command: string }[] = []
let settleHint: (() => void) | undefined
let environment: Promise<{ shell: string; config: string; timeoutMs: number }> | undefined
let pending: { command: string; output: string }[] = []
const runs = new Map<string, { command: string; output: string }>()

async function readEnvironment($: EngineInterface) {
  const [shell, config, home, timeout] = await Promise.all([
    $.env.get('SHELL'),
    $.env.get('CLAUDE_CONFIG_DIR'),
    $.env.get('HOME'),
    $.env.get('BASH_DEFAULT_TIMEOUT_MS'),
  ])
  const value = Number(timeout)
  return {
    shell: shell || '/bin/sh',
    config: config || home + '/.claude',
    timeoutMs: value > 0 ? Math.min(value, MAX_TIMEOUT_MS) : DEFAULT_TIMEOUT_MS,
  }
}

async function snapshot($: EngineInterface, shell: string, config: string) {
  const dir = config + '/shell-snapshots'
  const prefix = 'snapshot-' + shell.split('/').pop() + '-'
  const entries = await $.fs.list(dir).catch(() => [])
  const latest = entries
    .filter(entry => entry.kind === 'file' && entry.name.startsWith(prefix))
    .sort((a, b) => b.mtimeMs - a.mtimeMs)[0]
  return latest ? dir + '/' + latest.name : ''
}

async function execute($: EngineInterface, command: string) {
  const run = { command }
  const label = $.clock.after(RUNNING_DELAY_MS, () => {
    running = [...running, run]
    $.ui.invalidate('ui.render')
  })
  try {
    environment ??= readEnvironment($)
    const { shell, config, timeoutMs } = await environment
    const file = await snapshot($, shell, config)
    return await $.process.run([shell, '-c', SCRIPT, file, command], { timeoutMs })
  } catch (error) {
    const cwd = await $.session.cwd()
    const isGone = !(await $.fs.exists(cwd).catch(() => true))
    return {
      exitCode: 1,
      stdout: '',
      stderr: isGone ? 'The session folder does not exist: ' + cwd : String(error),
    }
  } finally {
    label.cancel()
    if (running.includes(run)) {
      running = running.filter(other => other !== run)
      $.ui.invalidate('ui.render')
    }
  }
}

async function leaveDouble($: EngineInterface) {
  isDouble = false
  const drawn = new Promise<void>(resolve => {
    settleHint = resolve
  })
  $.ui.invalidate('ui.render')
  await Promise.race([drawn, $.clock.sleep(REDRAW_LIMIT_MS)])
  await $.clock.sleep(0)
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
    environment ??= readEnvironment($)
    const path = (await environment).config + '/history.jsonl'
    await $.process.run(['/bin/sh', '-c', APPEND, 'sh', entry, path])
  } catch (error) {
    $.ui.log('could not add !! to the prompt history: ' + String(error), { to: 'debug' })
  }
}

async function runBang($: EngineInterface, command: string): Promise<unknown> {
  isClearing = true
  const cleared = leaveDouble($)
    .then(() => $.prompt.fill({ text: '' }))
    .finally(() => {
      isClearing = false
    })
  if (!command) return cleared
  void remember($, command)
  const [result] = await Promise.all([execute($, command), cleared])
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
    const registered = $.command
      .register({
        name: COMMAND,
        description: 'Run a shell command without passing its output to Claude',
        argumentHint: '<command>',
      })
      .catch(error => {
        $.ui.log('could not register /' + COMMAND + ': ' + String(error), { to: 'debug' })
      })
    const [result] = await Promise.all([next(e), registered])
    return result
  })

  on('command.run', { command: COMMAND }, async ($, e) => {
    const command = e.args.trim()
    if (!command) return { text: 'Usage: /' + COMMAND + ' <command>', isTextDisplayOnly: true }
    const { exitCode, stdout, stderr } = await execute($, command)
    pending = [...pending, { command, output: stored(exitCode, stdout, stderr) }]
    return { text: plain(exitCode, stdout, stderr), isTextDisplayOnly: true }
  })

  on('session.append', { door: 'command' }, ($, e, next) => {
    const [run] = pending
    if (!run) return next(e)
    const content = e.message.content.map(block => {
      const { text } = block
      if (block.type !== 'text' || typeof text !== 'string') return block
      if (text.startsWith(OUTPUT)) {
        pending = pending.slice(1)
        runs.set(e.uuid, run)
        return { ...block, text: text.replace(LABEL, '$1') }
      }
      return { ...block, text: text.replace(ARGS, '') }
    })
    return next({ ...e, message: { ...e.message, content } })
  })

  on('ui.render', { component: 'PromptHint' }, async ($, e, next) => {
    isShellMode = e.props.isShellMode === true
    if (!isShellMode) isDouble = false
    const tail = running.length
      ? RUNNING + running.map(({ command }) => command).join(', ')
      : undefined
    if (!isDouble) {
      const line = await next(tail ? { ...e, props: { ...e.props, tail } } : e)
      settleHint?.()
      settleHint = undefined
      return line
    }
    const hint = DOUBLE_HINT + (tail ? ' · ' + tail : '')
    const line = await next({ ...e, props: { ...e.props, hint } })
    const { Box, Text } = $.ui.resolve(e)
    return Box({
      children: [
        line,
        Box({
          position: 'absolute',
          top: 0,
          left: 0,
          children: Text({ color: MARK_COLOR, children: DOUBLE_HINT }),
        }),
      ],
    })
  })

  on('ui.key', { component: 'Prompt', key: '!' }, async ($, e, next) => {
    if (!isShellMode || (await $.prompt.read()).cursor !== 0) return next(e)
    isDouble = true
    $.ui.invalidate('ui.render')
    return {}
  })

  on('prompt.edit', { start: 0, end: 0, inputText: /^!/ }, ($, e, next) => {
    if (!isShellMode && !e.inputText.startsWith('!!')) return next(e)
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
    if (!isDouble || (await $.prompt.read()).cursor !== 0) return next(e)
    isDouble = false
    $.ui.invalidate('ui.render')
    return {}
  })

  on('ui.key', { component: 'Prompt', key: 'escape' }, async ($, e, next) => {
    if (isDouble && !(await $.prompt.read()).text) await leaveDouble($)
    return next(e)
  })

  on('ui.key', { component: 'Prompt', key: 'return' }, async ($, e, next) => {
    if (!isShellMode || e.action !== 'chat:submit') return next(e)
    if (isClearing) return {}
    const { text } = await $.prompt.read()
    if (!isDouble && !text.startsWith('!')) return next(e)
    void runBang($, text.replace(DOUBLE_TEXT, '').trim())
    return {}
  })

  on('ui.render', { component: 'CommandOutput', props: { command: COMMAND } }, ($, e, next) => {
    const text = e.props.text.replace(PREFIX, '')
    const run = runs.get(e.requestId)
    return (
      draw($.ui.resolve(e), run?.output ?? text, run?.command ?? e.props.args) ??
      next({ ...e, props: { ...e.props, text } })
    )
  })

  on('ui.render', { plugin: 'shell', component: 'run' }, ($, e, next) => {
    const data = e.props.data as { command?: unknown; output?: unknown } | undefined
    if (typeof data?.command !== 'string' || typeof data.output !== 'string') return next(e)
    return drawRun($.ui.resolve(e), data.command, data.output) ?? next(e)
  })
}
