import type { EngineInterface } from 'claude-code'

export type Block = {
  type: string
  text?: string
  id?: string
  name?: string
  arguments?: Record<string, unknown>
  source?: { data?: string; media_type?: string }
}

export type Message = {
  role: string
  content: Block[]
  provider: string
  model: string
  stopReason: string
  errorMessage?: string
  usage: { input: number; output: number; cacheRead: number; cacheWrite: number }
}

export type PiEvent =
  | {
      type: 'message_update'
      assistantMessageEvent: { type: string; contentIndex: number; delta?: string }
    }
  | { type: 'message_end'; message: Message }
  | { type: 'agent_settled' }
  | { type: 'notice'; text: string }
  | { type: 'response'; success: boolean; error?: string }

type Request = {
  id: string
  method: string
  title: string
  message?: string
  notifyType?: string
}

type PiRecord =
  | PiEvent
  | {
      type: 'tool_execution_end'
      toolCallId: string
      result: { content?: Block[] }
      isError: boolean
    }
  | ({ type: 'extension_ui_request' } & Request)

export type Run = {
  token: Awaited<ReturnType<EngineInterface['process']['open']>>['token']
  buffer: string
  errors: string
  events: PiEvent[]
  notices: string
  results: Map<string, { text: string; isError: boolean }>
  isOver: boolean
  isReadOnly: boolean
  halted?: string
  model?: string
  reading?: Promise<void>
}

const SCRIPT = '.agents/skills/claude-pi/scripts/claude_pi.py'
const DIALOGS = new Set(['confirm', 'select', 'input', 'editor'])
const APPROVE = 'Allow'
const REFUSE = 'Deny'

export function toolUseId(id = '') {
  return `toolu_${id.replace(/\W/g, '_').slice(0, 58)}`
}

export function joinText(content: Block[] = []) {
  return content
    .flatMap(block => (block.type === 'text' && block.text ? [block.text] : []))
    .join('\n')
}

async function claudePi($: EngineInterface) {
  return ['python3', `${await $.env.get('HOME')}/${SCRIPT}`]
}

export async function send($: EngineInterface, run: Run, command: object) {
  await $.process.send({ token: run.token, text: `${JSON.stringify(command)}\n` })
}

async function answerDialog($: EngineInterface, run: Run, { id, method, title, message }: Request) {
  if (!DIALOGS.has(method)) return
  const answer = { type: 'extension_ui_response', id }
  if (method !== 'confirm') return send($, run, { ...answer, cancelled: true })
  const question = [title, message].filter(Boolean).join('\n\n')
  const choice = await $.ui
    .ask(question, { header: 'Pi', options: [APPROVE, REFUSE] })
    .catch(() => REFUSE)
  await send($, run, { ...answer, confirmed: choice === APPROVE })
}

async function receive($: EngineInterface, run: Run, line: string) {
  let record: PiRecord
  try {
    record = JSON.parse(line) as PiRecord
  } catch {
    return
  }
  switch (record.type) {
    case 'tool_execution_end':
      run.results.set(toolUseId(record.toolCallId), {
        text: joinText(record.result.content),
        isError: record.isError,
      })
      break
    case 'extension_ui_request':
      if (record.method === 'notify' && record.notifyType === 'error' && record.message)
        run.events.push({ type: 'notice', text: `${record.message}\n\n` })
      await answerDialog($, run, record)
      break
    case 'message_update':
    case 'message_end':
    case 'agent_settled':
    case 'response':
      run.events.push(record)
  }
}

async function readMore($: EngineInterface, run: Run) {
  const piece = await $.process.read({ token: run.token })
  if (!('stream' in piece)) {
    run.isOver = true
    return
  }
  if (!('text' in piece)) return
  if (piece.stream === 'stderr') {
    run.errors += piece.text
    return
  }
  const lines = (run.buffer + piece.text).split('\n')
  run.buffer = lines.pop() ?? ''
  for (const line of lines) await receive($, run, line)
}

export async function waitFor($: EngineInterface, run: Run, isReady: () => boolean) {
  while (!isReady() && !run.isOver) {
    run.reading ??= readMore($, run).finally(() => {
      run.reading = undefined
    })
    await run.reading
  }
}

export async function start(
  $: EngineInterface,
  options: string[],
  prompt: object,
  isReadOnly: boolean
) {
  const { token } = await $.process.open({ argv: [...(await claudePi($)), 'rpc', ...options] })
  const run: Run = {
    token,
    buffer: '',
    errors: '',
    events: [],
    notices: '',
    results: new Map(),
    isOver: false,
    isReadOnly,
  }
  await send($, run, { type: 'prompt', ...prompt })
  return run
}

export async function halt($: EngineInterface, run: Run, reason: string) {
  run.halted ??= reason
  await stop($, run)
}

export async function stop($: EngineInterface, run: Run) {
  if (run.isOver) return
  await send($, run, { type: 'abort' })
  await $.process.end({ token: run.token })
  await waitFor($, run, () => false)
}
