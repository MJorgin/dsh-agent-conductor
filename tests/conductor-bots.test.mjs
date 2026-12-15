import assert from 'node:assert/strict'
import test from 'node:test'
import { createBotFactory, getBotCatalog } from '../conductor-bots.js'

function desktop() {
  const created = []
  const selections = new Map()
  const current = { provider: 'a', model: 'base', reasoningEffort: 'high' }
  const controller = {
    modelCatalog: async () => ({
      groups: [
        { id: 'a', models: [{ id: 'base', name: '默认' }] },
        { id: 'b', models: [{ id: 'other', name: '可选' }] },
      ],
      default: current, failures: [],
    }),
    async create(request) {
      created.push(request)
      return { sessionId: request.sessionId }
    },
  }
  const agents = { get: id => ({ model: { select: choice => selections.set(id, choice) } }) }
  const bots = createBotFactory({ getController: () => controller, getAgents: () => agents })
  return { created, selections, current, controller, bots }
}

test('reads the desktop picker catalog from each provider', async () => {
  const { controller, current } = desktop()
  const catalog = await getBotCatalog(controller)
  assert.deepEqual(catalog.current, current)
  assert.deepEqual(catalog.models.map(m => [m.provider, m.id, m.name]), [['a', 'base', '默认'], ['b', 'other', '可选']])
})

test('catalog portraits follow the actual model across aggregators and aliases', async () => {
  const catalog = await getBotCatalog({ modelCatalog: async () => ({
    groups: [
      { id: 'opencode-go', models: [
        { id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro' },
        { id: 'google/gemma-3', name: 'Gemma 3' },
        { id: 'preview-735', name: 'Step 5 Preview Free' },
        { id: 'claude-sonnet-4-6', name: 'Claude Sonnet' },
      ] },
      { id: 'google', models: [{ id: 'gemini-3-flash-preview', name: 'Gemini 3 Flash' }] },
      { id: 'openrouter', models: [{ id: 'openai/gpt-5.4', name: 'GPT-5.4' }] },
    ],
  }) })
  assert.deepEqual(catalog.models.map(model => model.logo), ['deepseek', 'google', 'stepfun', 'anthropic', 'google', 'openai'])
  assert.deepEqual(catalog.models.map(model => model.portrait), ['deepseek', null, 'stepfun', 'claude', 'gemini', 'gpt'])
})

test('creates separate ordinary DSH sessions and selects only the Bot model', async () => {
  const { bots, current, selections, created } = desktop()
  const first = await bots.createBot({ cwd: '/tmp/project', preset: 'ignored' })
  const second = await bots.createBot({ provider: 'b', model: 'other' })
  assert.ok(first.ok && second.ok)
  assert.notEqual(first.sessionId, second.sessionId)
  assert.deepEqual(created[0], { sessionId: first.sessionId, cwd: '/tmp/project' })
  assert.deepEqual(selections.get(first.sessionId), current)
  assert.deepEqual(selections.get(second.sessionId), { provider: 'b', model: 'other' })
  assert.equal(current.model, 'base')
})

test('rejects unavailable or partial model choices before creating a session', async () => {
  const { bots, created } = desktop()
  for (const selection of [{ provider: 'b' }, { model: 'other' }, { provider: 'a', model: 'other' }]) {
    assert.equal((await bots.createBot(selection)).code, 'MODEL_UNAVAILABLE')
  }
  assert.equal(created.length, 0)
})

test('reports service and creation failures', async () => {
  const missing = createBotFactory({ getController: () => undefined, getAgents: () => undefined })
  assert.equal((await missing.createBot()).code, 'NO_AGENTS')
  const { bots, controller } = desktop()
  controller.create = async () => { throw new Error('unavailable') }
  assert.match((await bots.createBot()).message, /unavailable/)
})

test('model picker matches the leaf model, including Ark, MiniMax and Seed, independently of the gateway', async () => {
  const ids = ['ark-code-latest', 'deepseek-v4.1-flash', 'MiniMax-M3', 'doubao-seed-2.0-pro', 'seed-1-6',
    'openai/claude-haiku-5-5', 'step-3.5-flash', 'unknown']
  const result = await getBotCatalog({ modelCatalog: async () => ({
    groups: [{ id: 'huoshan', models: ids.map(id => ({ id })) }],
  }) })
  assert.deepEqual(result.models.map(model => model.logo),
    ['volcengine', 'deepseek', 'minimax', 'doubao', 'seed', 'anthropic', 'stepfun', null])
  assert.deepEqual(result.models.map(model => model.portrait),
    ['ark', 'deepseek', 'minimax', 'doubao', 'doubao', 'claude', 'stepfun', null])
})
