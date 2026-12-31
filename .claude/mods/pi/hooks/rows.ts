import type { Register } from 'claude-code'

import {
  AGENT_TYPE,
  MODEL_NAME,
  PI_MODEL,
  STEP_TOOLS,
  SYMBOL,
  TOOL_LABELS,
  TOOL_PREFIX,
} from './names'

type Input = Record<string, unknown>

const PLUGIN = 'pi'

let picked = MODEL_NAME

export function showModel(model: string) {
  picked = model
}

function describeInput({ command, pattern, path, query, url, ...rest }: Input) {
  const target = command ?? pattern ?? path ?? query ?? url ?? Object.values(rest)[0]
  return typeof target === 'string' ? target : JSON.stringify(target ?? '')
}

export const registerRows: Register = on => {
  on('ui.render', { component: 'ToolUse', props: { tool: STEP_TOOLS } }, ($, e, next) => {
    const { input, isRunning, isErrored, isExpanded } = e.props
    const { tool = e.props.tool.slice(TOOL_PREFIX.length), ...args } = input as Input
    if (isExpanded) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    const color = isErrored ? 'error' : isRunning ? 'inactive' : 'success'
    return Box({
      children: [
        Text({ color, children: '⏺ ' }),
        Text({ bold: true, children: TOOL_LABELS[String(tool)] ?? String(tool) }),
        Text({ wrap: 'truncate-end', children: `(${describeInput(args)})` }),
      ],
    })
  })

  on('ui.render', { component: 'AgentRow', props: { type: AGENT_TYPE } }, ($, e, next) =>
    next({ ...e, props: { ...e.props, label: `${SYMBOL} ${e.props.label}` } })
  )

  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
    if (!PI_MODEL.test(await $.session.model())) return next(e)
    return next({ ...e, props: { ...e.props, modes: [SYMBOL, ...e.props.modes] } })
  })

  on('session.model', async ($, e, next) => {
    const result = await next(e)
    if (next.origin.plugin === PLUGIN || !PI_MODEL.test(result.value ?? '')) return result
    return { value: picked }
  })
}
