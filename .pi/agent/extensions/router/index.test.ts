import type {
  ExtensionAPI,
  ModelRoute,
  VirtualModelDefinition,
} from '@earendil-works/pi-coding-agent'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import router from './index.ts'

function setup(room: string | undefined, level = 'standard') {
  let definition: VirtualModelDefinition | undefined
  const pi = {
    exec: () =>
      Promise.resolve({ code: room === undefined ? 1 : 0, stdout: room ?? '', stderr: '' }),
    registerVirtualModel: (model: VirtualModelDefinition) => {
      definition = model
    },
  }
  router(pi as unknown as ExtensionAPI)
  const modelRegistry = {
    find: (provider: string, id: string) => ({ provider, id }),
    findOfType: (_type: string, provider: string, id: string) => ({ provider, id }),
    classify: () =>
      Promise.resolve({
        stopReason: 'stop',
        answers: { level: { type: 'choice', choice: level } },
      }),
  }
  const messages = [{ role: 'user', content: 'Do it' }]
  const route = definition?.route as (request: object, ctx: object) => Promise<ModelRoute>
  return async (request: object) => {
    const { model, thinkingLevel } = await route({ messages, ...request }, { modelRegistry })
    return { model: `${model.provider}/${model.id}`, thinkingLevel }
  }
}

const ALL = 'github-copilot\nanthropic\nopenrouter\n'
const copilot = { model: { provider: 'github-copilot', id: 'gpt-6-luna' }, thinkingLevel: 'low' }

test('uses no paid service when the quota is unknown', async () => {
  assert.equal((await setup(undefined)({ reason: 'user' })).model, 'github-copilot/gpt-6.1-terra')
})

test('stops when no service has quota left', async () => {
  await assert.rejects(setup('')({ reason: 'user' }), /No service has quota left/)
})

test('keeps the model inside a turn and after a failure that is not the quota', async () => {
  const route = setup(ALL, 'hard')
  const failed = { ...copilot, message: { errorMessage: 'overloaded' } }
  assert.equal(
    (await route({ reason: 'continuation', previous: copilot })).model,
    'github-copilot/gpt-6-luna'
  )
  assert.equal((await route({ reason: 'retry', failed })).model, 'github-copilot/gpt-6-luna')
})

test('moves to the next service when the quota of one is used', async () => {
  const route = setup(ALL)
  const state = { service: 'github-copilot', level: 'standard' }
  const failed = { ...copilot, message: { errorMessage: '402: quota exceeded' } }
  assert.equal(
    (await route({ reason: 'retry', failed, state })).model,
    'anthropic/claude-sonnet-5-6'
  )
  assert.equal((await route({ reason: 'user', state })).model, 'anthropic/claude-sonnet-5-6')
})

test('gives a hard task to Claude, and keeps the service of a hard session', async () => {
  const state = { service: 'github-copilot', level: 'hard' }
  assert.equal((await setup(ALL, 'hard')({ reason: 'user' })).model, 'anthropic/claude-sonnet-5-6')
  assert.equal((await setup(ALL)({ reason: 'user', state })).model, 'github-copilot/gpt-6.1-terra')
})

test('never lowers the level of a session', async () => {
  const state = { service: 'github-copilot', level: 'standard' }
  const { model, thinkingLevel } = await setup(ALL, 'small')({ reason: 'user', state })
  assert.deepEqual([model, thinkingLevel], ['github-copilot/gpt-6.1-terra', 'medium'])
})
