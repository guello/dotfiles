import type {
  ExtensionAPI,
  ExtensionContext,
  GrepToolDetails,
} from '@earendil-works/pi-coding-agent'
import { blockReason, HOOKS_DIR, reportAfter, type Payload } from '../../lib/guards.ts'
import {
  askMatches,
  closedPermissions,
  denyReason,
  describeMatches,
  loadPermissions,
  PERMISSIONS_FILE,
  resolvePath,
  secretMatches,
  withoutSecretLines,
  type Permissions,
} from '../../lib/permissions.ts'

interface Replacement {
  old_string: string
  new_string: string
}

function text(value: unknown) {
  return typeof value === 'string' ? value : undefined
}

function replacements(input: Record<string, unknown>): Replacement[] {
  const edits: unknown[] = Array.isArray(input.edits) ? input.edits : [input]
  return edits.flatMap(edit => {
    if (!edit || typeof edit !== 'object') return []
    const record = edit as Record<string, unknown>
    const oldText = text(record.oldText) ?? text(record.old_text) ?? text(record.old_string)
    const newText = text(record.newText) ?? text(record.new_text) ?? text(record.new_string)
    if (oldText === undefined || newText === undefined) return []
    return [{ old_string: oldText, new_string: newText }]
  })
}

export function toPayload(toolName: string, input: object, cwd: string): Payload | undefined {
  const record = input as Record<string, unknown>
  if (toolName === 'bash' || toolName === 'powershell') {
    const command = text(record.command)
    return command === undefined ? undefined : { tool_name: 'Bash', tool_input: { command }, cwd }
  }
  if (toolName === 'ask_user_question') {
    const question = text(record.question)
    if (question === undefined) return undefined
    return { tool_name: 'AskUserQuestion', tool_input: { question }, cwd }
  }
  if (toolName !== 'write' && toolName !== 'edit') return undefined
  const path = text(record.path) ?? text(record.file_path)
  if (!path) return undefined
  const file_path = resolvePath(path, cwd)
  if (toolName === 'write') {
    const content = text(record.content)
    if (content === undefined) return undefined
    return { tool_name: 'Write', tool_input: { file_path, content }, cwd }
  }
  const edits = replacements(record)
  if (edits.length === 0) return undefined
  if (edits.length === 1) return { tool_name: 'Edit', tool_input: { file_path, ...edits[0] }, cwd }
  return { tool_name: 'MultiEdit', tool_input: { file_path, edits }, cwd }
}

async function checkPermissions(
  permissions: Permissions,
  toolName: string,
  input: object,
  ctx: ExtensionContext
) {
  const record = input as Record<string, unknown>
  if (toolName === 'read' || toolName === 'grep') {
    const path = text(record.path) ?? text(record.file_path) ?? '.'
    const reason = denyReason(permissions.deny, resolvePath(path, ctx.cwd))
    return reason ? { block: true, reason } : undefined
  }
  if (toolName !== 'bash' || typeof record.command !== 'string') return undefined
  const matches = [
    ...askMatches(permissions.ask, record.command),
    ...secretMatches(permissions.deny, record.command, ctx.cwd),
  ]
  if (matches.length === 0) return undefined
  if (!ctx.hasUI)
    return {
      block: true,
      reason: `${describeMatches(matches)} is blocked, and no user can approve it in this run. Do not wait. Do the other work and report this command.`,
    }
  const approved = await ctx.ui.confirm(
    `Allow ${matches.map(match => match.command).join(', ')}?`,
    matches
      .map(
        ({ command, pattern, file }) =>
          `${command}\n  matches ${pattern}${file ? ` in ${file}` : ''}`
      )
      .join('\n'),
    { signal: ctx.signal }
  )
  if (approved) return undefined
  return { block: true, reason: `The user did not approve ${describeMatches(matches)}.` }
}

export default function (pi: ExtensionAPI, hooks = HOOKS_DIR, settings = PERMISSIONS_FILE) {
  let permissions = closedPermissions('the permissions are not loaded')

  pi.on('session_start', async (_event, ctx) => {
    permissions = await loadPermissions(settings)
    if (permissions.issues.length === 0) return
    const message = `Pi guards found permission problems: ${permissions.issues.join(', ')}`
    if (ctx.hasUI) ctx.ui.notify(message, 'warning')
    else console.warn(message)
  })

  pi.on('tool_call', async (event, ctx) => {
    const verdict = await checkPermissions(permissions, event.toolName, event.input, ctx)
    if (verdict) return verdict
    const payload = toPayload(event.toolName, event.input, ctx.cwd)
    if (payload?.tool_name === 'AskUserQuestion')
      payload.transcript_path = ctx.sessionManager.getSessionFile()
    const reason = payload && (await blockReason(payload, hooks, ctx.signal))
    return reason ? { block: true, reason } : undefined
  })

  pi.on('tool_result', async (event, ctx) => {
    if (event.isError) return undefined
    if (event.toolName === 'grep') {
      const folder = resolvePath(text(event.input.path) ?? '.', ctx.cwd)
      const filter = (output: string) => withoutSecretLines(permissions.deny, output, folder)
      const details = event.details as GrepToolDetails | undefined
      return {
        content: event.content.map(part =>
          part.type === 'text' ? { ...part, text: filter(part.text) } : part
        ),
        details: details?.truncation
          ? {
              ...details,
              truncation: { ...details.truncation, content: filter(details.truncation.content) },
            }
          : details,
      }
    }
    const payload = toPayload(event.toolName, event.input, ctx.cwd)
    const report = payload && (await reportAfter(payload, hooks, ctx.signal))
    if (!report) return undefined
    return {
      ...(report.failed && { isError: true }),
      content: [...event.content, { type: 'text' as const, text: report.text }],
      structuredContent: event.structuredContent,
    }
  })
}
