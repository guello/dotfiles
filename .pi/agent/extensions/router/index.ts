import type { Message } from '@earendil-works/pi-ai'
import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import { homedir } from 'node:os'
import { join } from 'node:path'

const CLAUDE_PI = join(homedir(), '.agents/skills/claude-pi/scripts/claude_pi.py')
const COPILOT = 'github-copilot'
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
type Route = readonly [id: string, thinkingLevel: 'low' | 'medium' | 'high']

const ROUTES: Record<string, Record<Level, Route>> = {
  [COPILOT]: {
    small: ['gpt-6-luna', 'low'],
    standard: ['gpt-6.1-terra', 'medium'],
    hard: ['gpt-6.1-terra', 'high'],
  },
  [CLAUDE]: {
    small: ['claude-haiku-5-5', 'low'],
    standard: ['claude-sonnet-5-6', 'medium'],
    hard: ['claude-sonnet-5-6', 'high'],
  },
  openrouter: {
    small: ['openai/gpt-6-luna', 'low'],
    standard: ['openai/gpt-6.1-terra', 'medium'],
    hard: ['openai/gpt-6.1-terra', 'high'],
  },
}

const CLASSIFIERS: Record<string, string> = {
  [COPILOT]: 'gpt-6-luna-decisions',
  openrouter: 'openai/gpt-6-luna-decisions',
}

interface State {
  service: string
  level: Level
}

function lastPrompt(messages: readonly Message[]) {
  const content = messages.findLast(message => message.role === 'user')?.content ?? ''
  if (typeof content === 'string') return content
  return content.flatMap(part => (part.type === 'text' ? [part.text] : [])).join('\n')
}

async function rate(
  prompt: string,
  services: string[],
  ctx: ExtensionContext,
  signal?: AbortSignal
) {
  for (const service of services) {
    const id = CLASSIFIERS[service]
    const model = id && ctx.modelRegistry.findOfType('classifier', service, id)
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

  const servicesWithRoom = async (signal?: AbortSignal) => {
    if (!room || Date.now() - room.time > ROOM_AGE) {
      const { code, stdout } = await pi.exec('python3', [CLAUDE_PI, 'room'], {
        signal,
        timeout: ROOM_TIMEOUT,
      })
      const services = code === 0 ? stdout.split('\n').filter(name => name in ROUTES) : [COPILOT]
      room = { services, time: Date.now() }
      full.clear()
    }
    return room.services
  }

  pi.registerVirtualModel<State>({
    provider: 'router',
    id: 'auto',
    name: 'Auto',
    contextWindow: 1_000_000,
    maxTokens: 128_000,
    async route({ reason, previous, failed, state, messages, signal }, ctx) {
      const last = failed ?? previous
      const isFull = failed && OUT_OF_QUOTA.test(failed.message.errorMessage ?? '')
      if (last && reason !== 'user' && !isFull)
        return { model: last.model, thinkingLevel: last.thinkingLevel ?? 'medium' }
      const known = await servicesWithRoom(signal)
      if (isFull) full.add(failed.model.provider)
      const services = known.filter(name => !full.has(name))
      if (!services.length)
        throw new Error(
          'No service has quota left for router/auto. Use Claude Code, or name a model with /model.'
        )
      let level: Level = state?.level ?? 'small'
      if (level !== 'hard' && !isFull) {
        const rated = await rate(lastPrompt(messages), services, ctx, signal)
        if (ORDER.indexOf(rated) > ORDER.indexOf(level)) level = rated
      }
      const isRaised = level !== state?.level
      const preferred = isRaised && level === 'hard' ? CLAUDE : state?.service
      const service = services.find(name => name === preferred) ?? services[0]
      const [id, thinkingLevel] = ROUTES[service][level]
      const model = ctx.modelRegistry.find(service, id)
      if (!model)
        throw new Error(`The model ${service}/${id} of router/auto is not in the catalog.`)
      const isSame = state?.service === service && !isRaised
      return { model, thinkingLevel, state: isSame ? state : { service, level } }
    },
  })
}
