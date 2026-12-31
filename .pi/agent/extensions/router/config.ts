import { getAgentDir } from '@earendil-works/pi-coding-agent'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Check, Errors } from 'typebox/value'
import schema from '../../router.schema.json' with { type: 'json' }

type Effort = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'

export interface Provider {
  id: string
  limit: { percent: number } | { usd: number }
  classifier?: string
  models: { default: string; low?: string; high?: string }
}

function parse(text: string) {
  const config: unknown = JSON.parse(text)
  if (Check(schema, config)) return config as { providers: Provider[] }
  const [error] = Errors(schema, config)
  throw new Error(`${error?.instancePath || '/'} ${error?.message}`)
}

export function readProviders() {
  const path = join(getAgentDir(), 'router.json')
  try {
    return parse(readFileSync(path, 'utf8')).providers
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new Error(`The router cannot use ${path}: ${reason}`, { cause: error })
  }
}

export function splitModel(model: string) {
  const end = model.lastIndexOf(':')
  return { id: model.slice(0, end), thinkingLevel: model.slice(end + 1) as Effort }
}
