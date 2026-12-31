import type { EngineInterface, Register, TurnStepInput } from 'claude-code'

import { AGENT_TYPE, MODEL_NAME, PI_MODEL, STEP_TOOLS, TOOL_NAMES } from './names'
import { halt, joinText, send, start, stop, waitFor, type Block, type Run } from './pi'
import { registerRows, showModel } from './rows'
import { answerStep, failStep } from './step'

const DEFAULT_MODEL = 'router/auto'
const EFFORT = /^(low|medium|high|xhigh|max)$/
const OPTIONS = /^pi:(.*)(?:\n+|$)/
const OPTION_LINE = /^pi:.*$/m
const READ_ONLY = 'read-only'
const PLAN_MODE = 'plan'
const SEND_AGAIN = 'This turn could still write, so it ended. Send the message again.'
const COMMAND = 'pi'
const USAGE = 'Write a task, such as `/pi review the last commit`.'
const REMOVE = '(sleep 1; claude rm "$0") >/dev/null 2>&1 &'
const START_MS = 60_000
const BACKGROUND_ID = /\b[0-9a-f]{8}\b/
const QUEUED = 'queued_command'
const REMINDER_TAG = /<\/?system-reminder[^>]*>/g
const REMINDER = /<system-reminder[^>]*>[\s\S]*?<\/system-reminder[^>]*>/g

const runs = new Map<string, Run>()

function readText(content: Block[] = []) {
  return joinText(content).replace(REMINDER, '').trim()
}

async function readPrompt($: EngineInterface, agentId?: string) {
  const messages = await $.session.messages(agentId ? { as: 'api', agentId } : { as: 'api' })
  if (!Array.isArray(messages)) throw new Error(messages.deny)
  const content = messages
    .slice(messages.findLastIndex(({ role }) => role === 'assistant') + 1)
    .flatMap(message => message.content as Block[])
  return {
    prompts: messages.flatMap(message =>
      message.role === 'user' ? [readText(message.content as Block[])] : []
    ),
    text: readText(content),
    images: content.flatMap(({ type, source }) =>
      type === 'image' && source?.data
        ? [{ type: 'image', data: source.data, mimeType: source.media_type }]
        : []
    ),
  }
}

function parseOptions(text: string) {
  const line = OPTIONS.exec(text.trimStart())?.[1] ?? ''
  const words = line.split(/[\s,]+/).filter(Boolean)
  const unknown = words.find(
    word => !word.includes('/') && !EFFORT.test(word) && word !== READ_ONLY
  )
  return {
    model: words.find(word => word.includes('/')),
    effort: words.find(word => EFFORT.test(word)),
    isReadOnly: words.includes(READ_ONLY),
    problem:
      unknown &&
      `"${unknown}" is not an option. Write \`pi: <provider/id> <effort> read-only\`, then the task on the next line.`,
  }
}

function findConflict(text: string, run: Run) {
  const { isReadOnly, problem } = parseOptions(OPTION_LINE.exec(text)?.[0] ?? '')
  return problem ?? (isReadOnly && !run.isReadOnly ? SEND_AGAIN : undefined)
}

async function isPlanning($: EngineInterface) {
  const state = await $.state.get({ plugin: 'engine', key: 'mode' }).catch(() => undefined)
  return !state?.value || state.value === PLAN_MODE
}

async function startRun($: EngineInterface, e: TurnStepInput) {
  const { prompts, text, images } = await readPrompt($, e.agentId)
  if (!text && images.length === 0)
    throw new Error('Claude Code saves no prompt for Pi in this session')
  const { problem } = parseOptions(text)
  if (problem) throw new Error(problem)
  const message = text.replace(OPTIONS, '')
  if (!message && images.length === 0) throw new Error('Write a task below the `pi:` line.')
  const { effort: firstEffort } = parseOptions(prompts[0] ?? '')
  const isReadOnly =
    prompts.some(prompt => parseOptions(prompt).isReadOnly) || (await isPlanning($))
  const session = await $.session.id()
  const effort = firstEffort ?? (e.agentId ? undefined : e.effort)
  const model = e.model === MODEL_NAME ? DEFAULT_MODEL : e.model
  const command = ['--session', e.agentId ? `${session}-${e.agentId}` : session, '--model', model]
  if (effort && model !== DEFAULT_MODEL) command.push('--effort', String(effort))
  if (isReadOnly) command.push('--read-only')
  return start($, command, { message, images }, isReadOnly)
}

async function dispatch($: EngineInterface, task: string) {
  const { model, problem } = parseOptions(task)
  if (problem) return `Pi did not start. ${problem}`
  const command = ['claude', '--bg', '--agent', AGENT_TYPE]
  if (model) command.push('--model', model)
  if (await isPlanning($)) command.push('--permission-mode', PLAN_MODE)
  const { exitCode, stdout, stderr } = await $.process.run([...command, '--', task], {
    timeoutMs: START_MS,
  })
  const id = BACKGROUND_ID.exec(stdout)?.[0]
  if (exitCode !== 0 || !id) return `Pi did not start. ${(stderr || stdout).trim()}`
  return `Pi works on it in the background session ${id}.`
}

async function removeOwnRow($: EngineInterface, command: string, args: string) {
  const folder = await $.env.get('CLAUDE_JOB_DIR')
  if (!folder || (await $.session.turns()) > 0) return
  const { intent } = JSON.parse(await $.fs.read(`${folder}/state.json`)) as { intent?: string }
  if (intent?.trim() !== `/${command} ${args}`.trim()) return
  await $.process.run(['/bin/sh', '-c', REMOVE, folder.split('/').pop() ?? ''])
}

export const register: Register = (on, options) => {
  registerRows(on, options)

  on('session.start', async ($, e, next) => {
    for (const name of TOOL_NAMES)
      await $.tool.register({
        name,
        title: 'Pi',
        description: 'One step of Pi. Only Pi can call it.',
        isDeferred: true,
        inputSchema: { type: 'object', properties: { tool: { type: 'string' } } },
      })
    await $.command.register({
      name: COMMAND,
      description: 'Start a background session of Pi on a task',
      argumentHint: '<task>',
      immediate: true,
    })
    return next(e)
  })

  on('command.run', { command: COMMAND }, async ($, e) => {
    const text = e.args.trim() ? await dispatch($, e.args) : USAGE
    await removeOwnRow($, e.command, e.args)
    return { text }
  })

  on('ui.render', { component: 'CommandOutput', props: { command: COMMAND } }, ($, e, next) => {
    const text = e.props.text === `pi: ${USAGE}` ? USAGE : e.props.text
    return next({ ...e, props: { ...e.props, text } })
  })

  on('agent.spawn', { subagentType: AGENT_TYPE }, ($, e, next) =>
    next({ ...e, model: parseOptions(e.prompt).model ?? e.model })
  )

  on('tool.offer', { tool: STEP_TOOLS }, async ($, e) => ({
    isOffered: e.agentId ? e.subagentType === AGENT_TYPE : PI_MODEL.test(await $.session.model()),
  }))

  on('tool.check', { tool: STEP_TOOLS }, () => ({ decision: 'allow' }))

  on('tool.call', { tool: STEP_TOOLS }, async ($, e) => {
    const run = runs.get(e.agentId ?? '')
    if (!run) return { deny: 'Only Pi can call this tool.' }
    await waitFor($, run, () => run.results.has(e.tool_use_id)).catch(() => {})
    const result = run.results.get(e.tool_use_id)
    if (!result) return { deny: 'Pi stopped before the end of this step.' }
    return result.isError ? { deny: result.text } : { result: result.text }
  })

  on('prompt.submit', async ($, e, next) => {
    const run = e.turnId ? runs.get('') : undefined
    const conflict = run && findConflict(e.text, run)
    if (run && conflict) await halt($, run, conflict)
    return next(e)
  })

  on('session.append', async ($, e, next) => {
    const run = runs.get(e.agentId ?? '')
    if (run && e.message.name === QUEUED) {
      const message = joinText(e.message.content).replace(REMINDER_TAG, '').trim()
      const conflict = findConflict(message, run)
      if (conflict) await halt($, run, conflict)
      else if (message && !run.halted) await send($, run, { type: 'steer', message })
    }
    return next(e)
  })

  on('state.set', { plugin: 'engine', key: 'mode' }, async ($, e, next) => {
    if (e.value === PLAN_MODE)
      await Promise.all(
        [...runs.values()].filter(run => !run.isReadOnly).map(run => halt($, run, SEND_AGAIN))
      )
    return next(e)
  })

  on('session.compact', async ($, e, next) => {
    if (e.agentId || !PI_MODEL.test(await $.session.model())) return next(e)
    return { skip: 'Pi compacts its own conversation.' }
  })

  on('turn.step', async function* ($, e, next) {
    if (!PI_MODEL.test(e.model)) return yield* next(e)
    const key = e.agentId ?? ''
    try {
      if (e.index === 0) runs.set(key, await startRun($, e))
      const run = runs.get(key)
      if (!run) return yield* failStep(e, 'the pi mod started again. Send the message again.')
      const result = yield* answerStep($, e, run)
      if (!e.agentId && run.model) showModel(run.model)
      return result
    } catch (error) {
      if (next.signal.aborted) throw error
      return yield* failStep(e, String(error))
    }
  })

  on('turn.complete', async ($, e, next) => {
    const key = e.agentId ?? ''
    const run = runs.get(key)
    if (run) {
      runs.delete(key)
      void stop($, run).catch(error => $.ui.log(`pi did not stop: ${error}`, { to: 'debug' }))
    }
    return next(e)
  })
}
