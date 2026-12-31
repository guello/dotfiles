import type { Message } from '@earendil-works/pi-ai'
import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { readProviders, splitModel, type Provider } from './config.ts'

const CLAUDE_PI = join(homedir(), '.agents/skills/claude-pi/scripts/claude_pi.py')
const CLAUDE = 'anthropic'
const ROOM_AGE = 10 * 60_000
const ROOM_TIMEOUT = 15_000
const PROMPT_LIMIT = 16_000
const OUT_OF_QUOTA = /quota|credit|billing|rate.?limit|too many requests|\b(402|429)\b/i

const LEVELS = {
  small:
    'A lookup, a short answer, a summary, an extraction, a rename, or a mechanical edit with one clear result',
  standard:
    'An ordinary feature, fix, test, or explanation that needs some reading and a few decisions',
  hard: 'A design choice, a review, a root-cause search, a change across many files, or a task where a mistake is costly',
}
const ORDER = ['small', 'standard', 'hard'] as const

type Level = keyof typeof LEVELS

const MODELS = { small: 'low', standard: 'default', hard: 'high' } as const

interface State {
  service: string
  level: Level
}

function lastPrompt(messages: readonly Message[]) {
  const content = messages.findLast(message => message.role === 'user')?.content ?? ''
  if (typeof content === 'string') return content
  return content.flatMap(part => (part.type === 'text' ? [part.text] : [])).join('\n')
}

function lastReply(ctx: ExtensionContext) {
  return ctx.sessionManager
    .getBranch()
    .flatMap(entry =>
      entry.type === 'message' && entry.message.role === 'assistant' ? [entry.message] : []
    )
    .at(-1)
}

async function hasLogin(id: string, ctx: ExtensionContext) {
  try {
    return (await ctx.modelRegistry.getProviderAuth(id)) !== undefined
  } catch {
    return false
  }
}

function warn(message: string, ctx: ExtensionContext) {
  if (ctx.hasUI) ctx.ui.notify(message, 'error')
  else console.warn(`router: ${message}`)
}

async function rate(
  prompt: string,
  services: Provider[],
  ctx: ExtensionContext,
  signal?: AbortSignal
) {
  for (const { id, classifier } of services) {
    const model = classifier && ctx.modelRegistry.findOfType('classifier', id, classifier)
    if (!model) continue
    const result = await ctx.modelRegistry.classify(
      model,
      {
        state: { prompt: prompt.slice(0, PROMPT_LIMIT) },
        questions: {
          level: {
            type: 'choice',
            instructions: 'How demanding is the work that `prompt` asks for?',
            criteria: LEVELS,
          },
        },
      },
      { signal }
    )
    const answer = result.stopReason === 'stop' ? result.answers.level : undefined
    const level = ORDER.find(name => answer?.type === 'choice' && answer.choice === name)
    if (level) return level
  }
  return 'standard'
}

export default function (pi: ExtensionAPI) {
  const full = new Set<string>()
  let room: { services: string[]; time: number } | undefined

  const servicesWithRoom = async (providers: Provider[], signal?: AbortSignal) => {
    if (!room || Date.now() - room.time > ROOM_AGE) {
      const { code, stdout } = await pi.exec('python3', [CLAUDE_PI, 'room'], {
        signal,
        timeout: ROOM_TIMEOUT,
      })
      const included = providers.filter(({ limit }) => 'percent' in limit).map(({ id }) => id)
      room = { services: code === 0 ? stdout.split('\n') : included, time: Date.now() }
      full.clear()
    }
    const { services } = room
    return providers.filter(({ id }) => services.includes(id))
  }

  const register = (id: string, name: string, isReview: boolean) =>
    pi.registerVirtualModel<State>({
      provider: 'router',
      id,
      name,
      contextWindow: 1_000_000,
      maxTokens: 128_000,
      async route({ reason, previous, failed, state, messages, signal }, ctx) {
        const last = failed ?? previous
        const reply = failed?.message ?? lastReply(ctx)
        const isFull = reply !== undefined && OUT_OF_QUOTA.test(reply.errorMessage ?? '')
        if (last && reason !== 'user' && !(failed && isFull))
          return { model: last.model, thinkingLevel: last.thinkingLevel ?? 'medium' }
        const known = await servicesWithRoom(readProviders(), signal)
        if (isFull) full.add(reply.provider)
        const services = known.filter(
          service => !full.has(service.id) && !(isReview && service.id === CLAUDE)
        )
        if (!services.length)
          throw new Error(
            `No service has quota left for router/${id}. Use Claude Code, or name a model with /model.`
          )
        let level: Level = isReview ? 'hard' : (state?.level ?? 'small')
        if (level !== 'hard' && !(failed && isFull)) {
          const rated = await rate(lastPrompt(messages), services, ctx, signal)
          if (ORDER.indexOf(rated) > ORDER.indexOf(level)) level = rated
        }
        const isRaised = level !== state?.level
        const preferred = isRaised && level === 'hard' ? CLAUDE : state?.service
        const first = services.find(item => item.id === preferred) ?? services[0]
        const loggedOut: string[] = []
        let service: Provider | undefined
        for (const item of [first, ...services.filter(other => other !== first)]) {
          if (await hasLogin(item.id, ctx)) {
            service = item
            break
          }
          signal?.throwIfAborted()
          loggedOut.push(item.id)
        }
        const logins = loggedOut.map(item => `pi auth login ${item}`).join(' && ')
        if (!service) throw new Error(`${loggedOut.join(', ')} login failed. Run: ${logins}`)
        const chosen = splitModel(service.models[MODELS[level]] ?? service.models.default)
        const model = ctx.modelRegistry.find(service.id, chosen.id)
        if (!model)
          throw new Error(
            `The model ${service.id}/${chosen.id} of router/${id} is not in the catalog.`
          )
        if (isFull) warn(`${reply.provider} has no quota left, using ${service.id}.`, ctx)
        if (loggedOut.length)
          warn(`${loggedOut.join(', ')} login failed, using ${service.id}. Run: ${logins}`, ctx)
        const isSame = state?.service === service.id && !isRaised
        return {
          model,
          thinkingLevel: chosen.thinkingLevel,
          state: isSame ? state : { service: service.id, level },
        }
      },
    })

  register('auto', 'Auto', false)
  register('review', 'Review', true)
}
