import type {
  EngineInterface,
  TurnStepChunk,
  TurnStepInput,
  TurnStepResult,
  TurnUsage,
} from 'claude-code'

import { OTHER_TOOL, TOOL_LABELS, TOOL_PREFIX } from './names'
import { joinText, toolUseId, waitFor, type Message, type Run } from './pi'

type Step = AsyncGenerator<TurnStepChunk, TurnStepResult>

const REPORT_TOOL = 'SubagentHandback'

function readUsage(model: string, message?: Message): TurnUsage {
  return {
    input_tokens: message?.usage.input ?? 0,
    output_tokens: message?.usage.output ?? 0,
    cache_read_input_tokens: message?.usage.cacheRead ?? 0,
    cache_creation_input_tokens: message?.usage.cacheWrite ?? 0,
    model,
  }
}

async function* endTurn(
  e: TurnStepInput,
  {
    answer,
    block,
    report,
    message,
  }: { answer: string; block: number; report: string; message?: Message }
): Step {
  const { turnId, index, agentId, model } = e
  const usage = readUsage(model, message)
  if (!agentId) {
    yield { kind: 'stop', stopReason: 'end_turn', usage }
    return { turnId, index, answer, toolUses: [], stopReason: 'end_turn', usage }
  }
  const input = { message: report }
  yield { kind: 'tool', index: block, id: toolUseId(`${turnId}_report`), name: REPORT_TOOL }
  yield { kind: 'input', index: block, json: JSON.stringify(input) }
  yield { kind: 'stop', stopReason: 'tool_use', usage }
  const toolUses = [{ name: REPORT_TOOL, input }]
  return { turnId, index, answer, toolUses, stopReason: 'tool_use', usage }
}

export async function* failStep(e: TurnStepInput, reason: string, block = 0, answer = ''): Step {
  const text = `Pi stopped: ${reason}`
  yield { kind: 'text', index: block, text }
  return yield* endTurn(e, { answer: answer + text, block: block + 1, report: text })
}

export async function* answerStep($: EngineInterface, e: TurnStepInput, run: Run): Step {
  const { turnId, index, model } = e
  let block = 0
  let answer = ''
  let last: Message | undefined

  while (true) {
    await waitFor($, run, () => run.events.length > 0 || run.halted !== undefined)
    if (run.halted !== undefined) return yield* failStep(e, run.halted, block, answer)
    const event = run.events.shift()
    if (!event) return yield* failStep(e, run.errors.trim() || 'it ended too early.', block, answer)

    switch (event.type) {
      case 'notice':
        run.notices += event.text
        answer += event.text
        yield { kind: 'text', index: block, text: event.text }
        block += 1
        break
      case 'message_update': {
        const { type, contentIndex, delta } = event.assistantMessageEvent
        if (type !== 'text_delta' || !delta) break
        answer += delta
        yield { kind: 'text', index: block + contentIndex, text: delta }
        break
      }
      case 'message_end': {
        const { message } = event
        if (message.role !== 'assistant') break
        last = message
        run.model = message.model
        if (message.stopReason !== 'toolUse') {
          block += message.content.length
          break
        }
        const usage = readUsage(model, message)
        const toolUses = []
        for (const [offset, call] of message.content.entries()) {
          if (call.type !== 'toolCall') continue
          const isKnown = call.name !== undefined && call.name in TOOL_LABELS
          const name = TOOL_PREFIX + (isKnown ? call.name : OTHER_TOOL)
          const input = isKnown ? { ...call.arguments } : { tool: call.name, ...call.arguments }
          toolUses.push({ name, input })
          yield { kind: 'tool', index: block + offset, id: toolUseId(call.id), name }
          yield { kind: 'input', index: block + offset, json: JSON.stringify(input) }
        }
        yield { kind: 'stop', stopReason: 'tool_use', usage }
        return { turnId, index, answer, toolUses, stopReason: 'tool_use', usage }
      }
      case 'response':
        if (event.success) break
        return yield* failStep(e, event.error ?? 'it refused the message.', block, answer)
      case 'agent_settled':
        if (last?.errorMessage) return yield* failStep(e, last.errorMessage, block, answer)
        return yield* endTurn(e, {
          answer,
          block,
          report: run.notices + joinText(last?.content),
          message: last,
        })
    }
  }
}
