import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  .replace('function apply(ctx) {', 'window.fleet = CliConnections; window.refresh = refreshNavigation; function apply(ctx) {')
const agents = [{ id: 'codex', name: 'Codex' }, { id: 'oc', name: 'OpenCode' }]
const office = { id: 'work', agentId: 'codex', name: '办公室', executable: '/bin/a', model: 'large', timeoutMinutes: 60 }
const local = { id: 'home', agentId: 'oc', name: '本机', timeoutMinutes: 30 }
const author = { id: 'writer', kind: 'cli', name: '小写', connectionId: office.id }
const reviewer = { id: 'reviewer', kind: 'cli', name: '小审', connectionId: local.id }
const nodes = value => Array.isArray(value) ? value.flatMap(nodes)
  : value && typeof value === 'object' ? [value, ...nodes(value.children)] : []
const label = node => node.children.filter(child => typeof child === 'string').join('')

function fixture(options = {}) {
  let spec, cursor
  const window = { __ModuleLoader__: { load: value => { spec = value } } }
  new Function('window', client)(window)
  const state = []
  spec.factory(() => ({
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useRef: current => ({ current }), useEffect() {},
    useSyncExternalStore: (_, get) => get(),
    useState(initial) {
      const index = cursor++
      if (!(index in state)) state[index] = initial
      return [state[index], value => { state[index] = typeof value === 'function' ? value(state[index]) : value }]
    },
  }))
  const calls = []
  const props = {
    data: { bots: [author, reviewer], connections: [office, local], cliAgents: agents },
    rooms: [{ id: 'team' }], host: {}, notice: '', onModel: () => calls.push('model'),
    openChat: bot => calls.push(['chat', bot]), editBot: bot => calls.push(['edit', bot]),
    createBot: connection => calls.push(['create', connection]),
    run: async (...args) => { calls.push(args); return { availability: { status: 'available' } } },
    ...options,
  }
  const render = () => { cursor = 0; return nodes(window.fleet(props)) }
  const byType = type => render().find(node => (node.type?.name || node.type) === type)
  const button = (name, tree = render()) => tree.find(node => node.type === 'button' && label(node) === name)
  const click = (name, tree) => {
    const node = button(name, tree)
    assert.ok(node && !node.props.disabled, 'missing or disabled button ' + name)
    return node.props.onClick()
  }
  return { props, calls, render, button, click, byType, refresh: window.refresh }
}

test('an interrupted navigation check clears old activity and forces a full refresh', async t => {
  const { refresh, render } = fixture()
  const revisions = []
  const snapshot = { revision: 'r1', rooms: [], directs: [],
    cliActivity: [{ botId: author.id, connectionId: office.id, startedAt: 1000 }] }
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/conductor/native/navigation')
    revisions.push(JSON.parse(options.body).ifRevision)
    if (revisions.length === 2) throw Error('offline')
    return { ok: true, json: async () => snapshot }
  })
  const activity = () => render().filter(node => node.props.className === 'dshc-cli-activity')
  await refresh()
  assert.equal(activity().length, 2)
  await assert.rejects(refresh(), /offline/)
  assert.equal(activity().length, 0)
  assert.ok(render().some(node => label(node) === '上次未能刷新任务状态'))
  await refresh()
  assert.equal(activity().length, 2)
  assert.deepEqual(revisions, ['', 'r1', ''])
  assert.ok(!render().some(node => label(node) === '上次未能刷新任务状态'))
})

test('first-time fleet setup opens the same local picker without exposing connection fields', () => {
  const { props, calls, render, byType, click } = fixture({
    data: { cliAgents: agents, connections: [], bots: [] }, focusAgent: 'oc',
  })
  const details = byType('details')
  assert.ok(details && !details.props.open)
  assert.ok(label(byType('summary')).includes('高级设置'))
  assert.equal(byType('input'), undefined)
  click('添加本机助手')
  const picker = byType('AssistantPicker').props
  assert.equal(picker.focusAgent, 'oc')
  assert.equal(picker.cliAgents, agents)
  assert.equal(picker.host, props.host)
  assert.equal(picker.rooms, props.rooms)
  assert.equal(picker.run, props.run)
  assert.equal(picker.trialBot, undefined)
  assert.deepEqual(calls, [])
  picker.close()
  assert.equal(byType('AssistantPicker'), undefined)
  assert.ok(render().some(node => node.type === 'summary'))
  click('添加本机助手')
  byType('AssistantPicker').props.onModel()
  assert.deepEqual(calls, ['model'])
})

test('existing assistant actions remain outside advanced settings, and trial waits for confirmation', () => {
  const { props, calls, render, byType, click } = fixture({ focusAgent: 'oc' })
  const visible = render().slice(0, render().findIndex(node => node.type === 'details'))
  assert.ok(visible.some(node => label(node) === reviewer.name))
  assert.ok(!visible.some(node => label(node) === author.name))
  click('打开私聊', visible)
  click('编辑', visible)
  click('试聊一句', visible)
  const picker = byType('AssistantPicker').props
  assert.equal(picker.trialBot, reviewer)
  assert.equal(picker.connections, props.data.connections)
  assert.equal(picker.bots, props.data.bots)
  assert.deepEqual(calls, [['chat', reviewer], ['edit', reviewer]])
  picker.close()
  click('添加本机助手')
  assert.equal(byType('AssistantPicker').props.trialBot, undefined)
})

test('advanced connection management retains exact paths, models, timeouts, check and reuse actions', async () => {
  const { byType, click, render, calls } = fixture()
  const advanced = nodes(byType('details'))
  await click('检测', advanced)
  assert.ok(render().some(node => label(node) === '可执行 · 登录待确认'))
  click('创建 CLI Bot', advanced)
  assert.deepEqual(calls, [['cli-check', { id: office.id, agentId: office.agentId, expectedExecutable: office.executable }], ['create', office]])
  click('编辑', advanced)
  const field = name => render().find(node => node.props.name === name).props
  assert.equal(field('executable').value, office.executable)
  assert.equal(field('model').value, office.model)
  assert.equal(field('timeoutMinutes').defaultValue, office.timeoutMinutes)
  click('取消')
  assert.equal(byType('Dialog'), undefined)
  click('＋ 添加连接', nodes(byType('details')))
  assert.equal(field('executable').value, '')
})

test('advanced settings discard a prior probe after a repair and ignore a late response', async () => {
  const delayed = Promise.withResolvers()
  const missing = { availability: { status: 'missing' } }
  const responses = [missing, delayed.promise, { availability: { status: 'available' } }]
  const { click, render, props } = fixture({ focusAgent: office.agentId, run: () => responses.shift() })
  const shown = text => render().some(node => label(node) === text)
  await click('检测')
  assert.ok(shown('未找到可执行文件'))
  props.data.connections = [{ ...office, executable: '/bin/fixed' }]
  assert.ok(shown('尚未手动检测程序位置'))
  assert.ok(!shown('未找到可执行文件'))
  const pending = click('检测')
  props.data.connections = [{ ...office, executable: '' }]
  assert.ok(shown('尚未手动检测程序位置'))
  await click('检测')
  delayed.resolve(missing)
  await pending
  assert.ok(shown('可执行 · 登录待确认'))
  assert.ok(!shown('未找到可执行文件'))
})
