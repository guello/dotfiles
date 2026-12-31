import type {
  ExtensionAPI,
  ModelRoute,
  VirtualModelDefinition,
} from '@earendil-works/pi-coding-agent'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, beforeEach, test } from 'node:test'
import router from './index.ts'

const folder = mkdtempSync(join(tmpdir(), 'router-'))
process.env.PI_CODING_AGENT_DIR = folder

function writeConfig(usd: number | string = 100) {
  const providers = [
    {
      id: 'github-copilot',
      limit: { percent: 90 },
      classifier: 'judge',
      models: { default: 'copilot:medium', low: 'copilot-low:low', high: 'copilot-high:high' },
    },
    { id: 'anthropic', limit: { usd }, models: { default: 'claude:medium' } },
    { id: 'openrouter', limit: { usd: 20 }, models: { default: 'lab/open:free:medium' } },
  ]
  writeFileSync(join(folder, 'router.json'), JSON.stringify({ providers }))
}

beforeEach(() => {
  writeConfig()
  warnings.length = 0
  loggedOut.clear()
  branch = []
})
after(() => rmSync(folder, { recursive: true }))

const warnings: string[] = []
const loggedOut = new Set<string>()
let branch: object[] = []

function setup(room: string | undefined, level = 'standard', id = 'auto') {
  let definition: VirtualModelDefinition | undefined
  const pi = {
    exec: () =>
      Promise.resolve({ code: room === undefined ? 1 : 0, stdout: room ?? '', stderr: '' }),
    registerVirtualModel: (model: VirtualModelDefinition) => {
      if (model.id === id) definition = model
    },
  }
  router(pi as unknown as ExtensionAPI)
  const modelRegistry = {
    find: (provider: string, model: string) => ({ provider, id: model }),
    findOfType: (_type: string, provider: string, model: string) => ({ provider, id: model }),
    getProviderAuth: (provider: string) =>
      loggedOut.has(provider) ? Promise.reject(new Error('401')) : Promise.resolve({ auth: {} }),
    classify: () =>
      Promise.resolve({
        stopReason: 'stop',
        answers: { level: { type: 'choice', choice: level } },
      }),
  }
  const ctx = {
    modelRegistry,
    hasUI: true,
    ui: { notify: (message: string) => warnings.push(message) },
    sessionManager: { getBranch: () => branch },
  }
  const messages = [{ role: 'user', content: 'Do it' }]
  const route = definition?.route as (request: object, ctx: object) => Promise<ModelRoute>
  return async (request: object) => {
    const { model, thinkingLevel } = await route({ messages, ...request }, ctx)
    return { model: `${model.provider}/${model.id}`, thinkingLevel }
  }
}

const ALL = 'github-copilot\nanthropic\nopenrouter\n'
const copilot = { model: { provider: 'github-copilot', id: 'copilot-low' }, thinkingLevel: 'low' }

test('uses no paid service when the quota is unknown', async () => {
  assert.equal((await setup(undefined)({ reason: 'user' })).model, 'github-copilot/copilot')
})

test('stops when no service has quota left', async () => {
  await assert.rejects(setup('')({ reason: 'user' }), /No service has quota left/)
})

test('keeps the model inside a turn and after a failure that is not the quota', async () => {
  const route = setup(ALL, 'hard')
  const failed = { ...copilot, message: { errorMessage: 'overloaded' } }
  assert.equal(
    (await route({ reason: 'continuation', previous: copilot })).model,
    'github-copilot/copilot-low'
  )
  assert.equal((await route({ reason: 'retry', failed })).model, 'github-copilot/copilot-low')
})

test('moves to the next service when the quota of one is used', async () => {
  const route = setup(ALL)
  const state = { service: 'github-copilot', level: 'standard' }
  const message = { provider: 'github-copilot', errorMessage: '429: too many requests' }
  const failed = { ...copilot, message }
  assert.equal((await route({ reason: 'retry', failed, state })).model, 'anthropic/claude')
  assert.equal((await route({ reason: 'user', state })).model, 'anthropic/claude')
})

test('leaves a service after a quota error that Pi does not retry', async () => {
  const state = { service: 'github-copilot', level: 'standard' }
  const message = {
    role: 'assistant',
    provider: 'github-copilot',
    errorMessage: '402: quota exceeded',
  }
  branch = [{ type: 'message', message }]
  assert.equal((await setup(ALL)({ reason: 'user', state })).model, 'anthropic/claude')
  assert.deepEqual(warnings, ['github-copilot has no quota left, using anthropic.'])
})

test('moves to a service with a login and says so, until the login works again', async () => {
  const route = setup(ALL)
  loggedOut.add('github-copilot')
  assert.equal((await route({ reason: 'user' })).model, 'anthropic/claude')
  assert.deepEqual(warnings, [
    'github-copilot login failed, using anthropic. Run: pi auth login github-copilot',
  ])
  loggedOut.clear()
  assert.equal((await route({ reason: 'user' })).model, 'github-copilot/copilot')
  for (const name of ALL.trim().split('\n')) loggedOut.add(name)
  await assert.rejects(
    route({ reason: 'user' }),
    /login failed\. Run: pi auth login github-copilot/
  )
})

test('gives a hard task to Claude, and keeps the service of a hard session', async () => {
  const state = { service: 'github-copilot', level: 'hard' }
  assert.equal((await setup(ALL, 'hard')({ reason: 'user' })).model, 'anthropic/claude')
  assert.equal((await setup(ALL)({ reason: 'user', state })).model, 'github-copilot/copilot-high')
})

test('never lowers the level of a session', async () => {
  const state = { service: 'github-copilot', level: 'standard' }
  const { model, thinkingLevel } = await setup(ALL, 'small')({ reason: 'user', state })
  assert.deepEqual([model, thinkingLevel], ['github-copilot/copilot', 'medium'])
})

test('never gives a review to Claude', async () => {
  const review = (room: string) => setup(room, 'small', 'review')({ reason: 'user' })
  assert.deepEqual(await review(ALL), {
    model: 'github-copilot/copilot-high',
    thinkingLevel: 'high',
  })
  assert.equal((await review('anthropic\nopenrouter\n')).model, 'openrouter/lab/open:free')
  await assert.rejects(review('anthropic\n'), /No service has quota left for router\/review/)
})

test('stops when a limit in the config is not valid', async () => {
  writeConfig('100')
  await assert.rejects(setup(ALL)({ reason: 'user' }), /router\.json: \/providers\/1\/limit\/usd/)
})
