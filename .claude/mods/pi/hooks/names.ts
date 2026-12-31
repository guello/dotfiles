export const AGENT_TYPE = 'pi'
export const SYMBOL = 'π'
export const MODEL_NAME = 'Pi'
export const PI_MODEL = /^(Pi$|(router|github-copilot|anthropic|openrouter)\/)/
export const OTHER_TOOL = 'step'
export const TOOL_LABELS: Record<string, string> = {
  bash: 'Bash',
  edit: 'Update',
  find: 'Search',
  grep: 'Search',
  ls: 'List',
  read: 'Read',
  write: 'Write',
}
export const TOOL_NAMES = [...Object.keys(TOOL_LABELS), OTHER_TOOL]
export const TOOL_PREFIX = 'mcp__pi__'
export const STEP_TOOLS = /^mcp__pi__/
