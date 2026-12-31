// Smoke tests for the browser half: the client module must load through the
// real __ModuleLoader__ contract, register the panel pair (sidebar row + main
// page) with the expected ids/order, and the initial page render must not
// throw. Components are evaluated with a tiny hook-aware fake renderer.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE = readFileSync(join(ROOT, 'client.js'), 'utf8')
const MODULE_ID = 'dsh-agent-conductor'

function makeDocument(styleNodes = []) {
  return {
    visibilityState: 'visible',
    getElementById: () => null,
    createElement: (tag) => ({ tag, textContent: '' }),
    head: { appendChild: (node) => styleNodes.push(node) },
  }
}

function loadClientModule() {
  let loaded = null
  const styleNodes = []
  const previousWindow = globalThis.window
  const previousDocument = globalThis.document
  globalThis.window = { __ModuleLoader__: { load: (options) => { loaded = options } } }
  globalThis.document = makeDocument(styleNodes)
  try {
    // The bundle is a plain script; evaluating it only calls __ModuleLoader__.load.
    new Function(SOURCE)()
  } finally {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    if (previousDocument === undefined) delete globalThis.document
    else globalThis.document = previousDocument
  }
  assert.ok(loaded !== null, 'client.js called __ModuleLoader__.load')
  return { loaded, styleNodes }
}

function makeExports(react) {
  const { loaded } = loadClientModule()
  assert.equal(loaded.id, MODULE_ID)
  return loaded.factory((id) => {
    if (id === 'react') return react
    throw new Error(`unexpected require(${id})`)
  })
}

function makeCtx() {
  const registrations = []
  const dictionaries = []
  const ctx = {
    locale: {
      register(namespace, dictionary) { dictionaries.push({ namespace, dictionary }) },
      bind(namespace) {
        const found = dictionaries.find((entry) => entry.namespace === namespace)
        return (key, vars = {}) => String(found?.dictionary?.zh?.[key] ?? key).replace(/\{(\w+)\}/g, (match, name) => vars[name] === undefined ? match : String(vars[name]))
      },
    },
    uiWorkspace: { startSession() {} },
    effect(callback, label) { callback() },
    slots: {
      inject(name, register) {
        assert.ok(['sidebar.panellist', 'main'].includes(name))
        register()
      },
      register(spec, component) {
        registrations.push({ spec, component })
      },
    },
  }
  return { ctx, registrations, dictionaries }
}

function fakeReact() {
  const createElement = (type, props, ...children) => ({ type, props: props ?? {}, children })
  const noop = () => {}
  return {
    createElement,
    useState: (value) => [typeof value === 'function' ? value() : value, noop],
    useEffect: noop,
    useCallback: (callback) => callback,
  }
}

test('client module exposes the bundle contract', () => {
  const exports = makeExports(fakeReact())
  assert.equal(exports.name, MODULE_ID)
  assert.equal(typeof exports.apply, 'function')
  assert.deepEqual(exports.inject, ['slots', 'locale', 'uiWorkspace'])
})

test('apply registers the panel row above 更多 and its main page', () => {
  const exports = makeExports(fakeReact())
  const { ctx, registrations, dictionaries } = makeCtx()

  exports.apply(ctx)

  const sidebar = registrations.find((entry) => entry.spec.name === 'sidebar.panellist')
  const main = registrations.find((entry) => entry.spec.name === 'main')
  assert.ok(sidebar, 'sidebar.panellist registered')
  assert.equal(sidebar.spec.id, 'conductor')
  assert.equal(sidebar.spec.order, 1000, 'launcher appears before its group rows')
  assert.equal(typeof sidebar.spec.label, 'function')
  assert.equal(sidebar.spec.label(), '指挥官 · 群聊与 Bot')
  assert.equal(sidebar.spec.locale, 'conductorCrew')
  assert.equal(typeof sidebar.component, 'function')

  assert.ok(main, 'main page registered')
  assert.equal(main.spec.key, 'conductor')
  assert.equal(typeof main.component, 'function')

  assert.equal(dictionaries.length, 1)
  assert.equal(dictionaries[0].namespace, 'conductorCrew')
  assert.equal(typeof dictionaries[0].dictionary.zh, 'object')
  assert.equal(typeof dictionaries[0].dictionary.en, 'object')
  const zh = dictionaries[0].dictionary.zh
  const en = dictionaries[0].dictionary.en
  assert.equal(zh['status.terminated'], '中断')
  assert.equal(en['status.terminated'], 'Interrupted')
  assert.equal(zh['status.missing'], '未找到程序')
  assert.equal(en['status.missing'], 'Program not found')
  assert.equal(zh['chips.cancelled'], '返航 {n}')
  assert.equal(zh['chips.timeout'], '失联 {n}')
  assert.equal(zh['nav.bots'], 'Bot')
  assert.equal(en['nav.bots'], 'Bots')
  assert.equal(en['创建群聊'], 'Create group')
  assert.equal(en['CLI 连接'], 'CLI connections')
  assert.equal(en['群内待回答的问题'], 'Questions waiting for an answer')
  assert.equal(en['重试失败投递'], 'Retry failed deliveries')
  assert.equal(en['仅汇总'], 'Summarize only')
  assert.equal(en['审查并提出建议'], 'Review and suggest')
  assert.equal(en['自动审查与返工'], 'Review and revise automatically')
  assert.equal(en['允许 CLI 自动返工'], 'Allow automatic CLI revisions')
  assert.equal(en['接受当前稿'], 'Accept this version')
  assert.equal(en['继续修改'], 'Continue revising')
  assert.equal(en['第 {n}/{max} 次提交'], 'Submission {n}/{max}')
  assert.equal(en['待审查'], 'Awaiting review')
  assert.equal(en['已到上限'], 'Limit reached')
})

test('desktop mode reserves the 274 px Commander column beside the host sidebar', () => {
  const registrations = []
  const styles = new Map()
  const attributes = new Set()
  let fit
  let dispose
  const main = {
    getBoundingClientRect: () => ({ left: 280, right: 1380, width: 1100 }),
    style: { setProperty: (key, value) => styles.set(key, value), removeProperty: key => styles.delete(key) },
    setAttribute: key => attributes.add(key),
    removeAttribute: key => attributes.delete(key),
  }
  const frame = { querySelector: selector => selector === ':scope > [data-rightbar-col]' && { previousElementSibling: main } }
  const overlay = { parentElement: frame, getBoundingClientRect: () => ({ left: 0, right: 1440 }) }
  const seat = { style: {}, closest: selector => selector === '[data-shell-overlay]' && overlay }
  const React = {
    ...fakeReact(),
    useRef: () => ({ current: seat }),
    useSyncExternalStore: (subscribe, snapshot) => snapshot(),
    useLayoutEffect: setup => { fit = setup },
  }
  const { ctx } = makeCtx()
  ctx.get = key => key === 'layout' ? { panelInfo: { getSnapshot: () => ({ activePanelId: 'conductor' }) } } : undefined
  ctx.inject = () => {}
  ctx.slots.inject = (_, register) => register()
  ctx.slots.register = (spec, component) => { registrations.push({ spec, component }) }
  makeExports(React).apply(ctx)
  assert.deepEqual(registrations.filter(item => item.spec.name === 'sidebar.panellist').map(item => item.spec.id), ['conductor'])
  const { component } = registrations.find(item => item.spec.id === 'conductor-dock')
  const node = component({ host: ctx })
  assert.equal(node.props.className, 'dshc-dock-seat')
  assert.equal(node.props.popover, undefined)
  const previousObserver = globalThis.ResizeObserver
  const previousStyle = globalThis.getComputedStyle
  globalThis.ResizeObserver = class { observe() {} disconnect() {} }
  globalThis.getComputedStyle = () => ({ direction: 'ltr' })
  try {
    dispose = fit()
    assert.equal(styles.get('--dshc-conductor-width'), '274px')
    assert.equal(seat.style.insetInlineStart, '280px')
    assert.equal(seat.style.width, '274px')
    assert.ok(attributes.has('data-dshc-main-with-dock'))
    dispose()
    assert.equal(attributes.size, 0)
    assert.equal(styles.size, 0)
  } finally {
    globalThis.ResizeObserver = previousObserver
    globalThis.getComputedStyle = previousStyle
  }
})

test('Commander opens the first group from a workspace and keeps an already open group', async t => {
  const rooms = [{ id: 'newest' }, { id: 'older' }]
  const opened = []
  const stateChanges = []
  let effect
  let current = 'ordinary'
  let navigation = new AbortController()
  const navigationResponse = rooms => new Response(JSON.stringify({
    rooms, directs: [], hiddenSessionIds: [], hiddenWorkspaceIds: [],
  }))
  let response = navigationResponse(rooms)
  const React = {
    ...fakeReact(),
    useState: value => [value, updated => stateChanges.push(updated)],
    useSyncExternalStore: (subscribe, snapshot) => snapshot(),
    useEffect: setup => { effect = setup },
  }
  const { ctx, registrations } = makeCtx()
  ctx.inject = () => {}
  ctx.slots.inject = (_, register) => register()
  ctx.slots.subscribe = () => () => {}
  ctx.slots.entries = () => []
  ctx.get = key => key === 'sessions' ? { list: { getSnapshot: () => ({ current }), subscribe: () => () => {} } }
    : key === 'layout' ? { beginNavigation: () => navigation.signal } : undefined
  ctx.uiWorkspace.openSession = id => opened.push(id)
  t.mock.method(globalThis, 'fetch', async path => {
    assert.equal(path, '/conductor/native/navigation')
    return response
  })
  makeExports(React).apply(ctx)
  const launcher = registrations.find(item => item.spec.name === 'main' && item.spec.key === 'conductor')
  const enter = () => {
    launcher.component(launcher.spec.inject())
    return effect()
  }
  const settled = () => new Promise(resolve => setImmediate(resolve))

  enter()
  await settled()
  assert.deepEqual(opened, ['newest'])

  current = 'older'
  response = navigationResponse(rooms)
  enter()
  await settled()
  assert.deepEqual(opened, ['newest', 'older'])

  current = 'ordinary'
  response = navigationResponse([])
  enter()
  await settled()
  assert.equal(stateChanges.at(-1), 'empty')
  assert.deepEqual(opened, ['newest', 'older'])

  response = navigationResponse(rooms)
  navigation = new AbortController()
  enter()
  navigation.abort()
  await settled()
  assert.deepEqual(opened, ['newest', 'older'])
})

test('Commander welcomes for groups and direct chats append editable drafts', () => {
  const calls = []
  const binding = {}
  const lead = { id: 'one', nickname: '小审', modelName: 'DeepSeek V4 Pro' }
  const worker = { id: 'two', nickname: '核查鱼', modelName: 'OpenCode', kind: 'cli' }
  const room = { id: 'group', title: '稿件审校', leadId: lead.id, members: [lead, worker] }
  const directs = [{ id: 'direct', bot: lead }, { id: 'cli-direct', bot: worker }]
  const React = { ...fakeReact(), useRef: value => ({ current: value }), useSyncExternalStore: () => ({ rooms: [room], directs }) }
  const { ctx, registrations } = makeCtx()
  ctx.inject = () => {}
  ctx.slots.inject = (_, register) => register()
  ctx.get = key => key === 'sessions' ? { binding: () => binding } : key === 'conversation'
    ? { input: { requestDraftInitialization: (...args) => calls.push(args) } } : undefined
  makeExports(React).apply(ctx)
  const hero = registrations.find(item => item.spec.name === 'conversation.hero.options')
  const regular = hero.component(hero.spec.inject('regular'))
  assert.notEqual(regular?.props?.['data-dshc-group-guide'], true)
  const guide = hero.component(hero.spec.inject('group'))
  assert.equal(guide.props['data-dshc-group-guide'], true)
  const nodes = value => Array.isArray(value) ? value.flatMap(nodes)
    : typeof value === 'object' && value !== null ? [value, ...nodes(value.children)] : []
  const button = nodes(guide).find(node => node.type === 'button' && node.children.includes('填入示例'))
  assert.ok(button)
  assert.equal(calls.length, 0)
  button.props.onClick()
  assert.equal(calls.length, 1)
  assert.equal(calls[0][0], binding)
  assert.equal(calls[0][1].whenDraftExists, 'append')
  assert.match(calls[0][1].prompt, /分工/)
  for (const [id, nickname, prompt] of [['direct', '小审', /三个具体步骤/], ['cli-direct', '核查鱼', /先只做分析/]]) {
    const entry = hero.component(hero.spec.inject(id))
    const welcome = entry.type(entry.props)
    assert.equal(welcome.props['data-dshc-direct-guide'], true)
    assert.ok(nodes(welcome).some(node => node.type === 'h2' && node.children.includes(nickname)))
    nodes(welcome).find(node => node.type === 'button' && node.children.includes('填入示例')).props.onClick()
    assert.equal(calls.at(-1)[1].whenDraftExists, 'append')
    assert.match(calls.at(-1)[1].prompt, prompt)
  }
})

test('the initial page render produces the war-room header and fleet', () => {
  // Minimal hook-aware renderer: enough to execute the component tree once and
  // catch render-time crashes (undefined helpers, bad hooks order, etc.).
  let hooks = []
  let cursor = 0
  const React = {
    createElement(type, props, ...children) {
      const merged = { ...(props ?? {}) }
      if (children.length === 1) merged.children = children[0]
      else if (children.length > 1) merged.children = children
      return { type, props: merged }
    },
    useState(initial) {
      const index = cursor++
      if (!(index in hooks)) hooks[index] = typeof initial === 'function' ? initial() : initial
      return [hooks[index], () => {}]
    },
    useRef: value => ({ current: value }),
    useEffect() { cursor++ },
    useCallback(callback) { cursor++; return callback },
    render(node) {
      const walk = (value) => {
        if (value === null || value === undefined || typeof value === 'boolean') return ''
        if (typeof value === 'string' || typeof value === 'number') return String(value)
        if (Array.isArray(value)) return value.map(walk).join('')
        if (typeof value.type === 'function') {
          const parentHooks = hooks
          const parentCursor = cursor
          hooks = []
          cursor = 0
          try {
            return walk(value.type(value.props ?? {}))
          } finally {
            hooks = parentHooks
            cursor = parentCursor
          }
        }
        if (typeof value.type === 'string') return walk(value.props?.children)
        return ''
      }
      return walk(node)
    },
  }

  const exports = makeExports(React)
  const { ctx, registrations } = makeCtx()
  exports.apply(ctx)

  const main = registrations.find((entry) => entry.spec.name === 'main')
  const text = React.render(React.createElement(main.component))
  assert.ok(text.includes('大肥鱼指挥官'), 'page header renders the panel name')
  assert.ok(text.includes('指挥官'), 'localized panel copy is available')
  assert.ok(!text.includes('返航 0'), 'the compact header omits empty counters')
  assert.ok(!text.includes('失联 0'), 'the compact header omits empty timeout counts')
  assert.ok(!text.includes('群聊'), 'legacy host fallback renders only the fleet')
  assert.ok(text.includes('舰队状态'), 'the fleet tab is present')
})


// The renderer retains App state across user actions, while effects are held so
// the tests can supply the exact availability response without real network or
// timers. Nothing is dispatched until the user reviews and sends a DSH draft.
function makeInteractionHarness(availability, testContext, snapshot = null) {
  const network = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = (...args) => { network.push(args); throw new Error('unexpected network call') }
  testContext.after(() => { globalThis.fetch = originalFetch })
  const state = []
  let cursor = 0
  const React = {
    createElement(type, props, ...children) {
      const merged = { ...(props ?? {}) }
      if (children.length === 1) merged.children = children[0]
      else if (children.length > 1) merged.children = children
      return { type, props: merged }
    },
    useState(initial) {
      const index = cursor++
      if (!(index in state)) state[index] = index === 0 ? snapshot : index === 10 ? availability : (typeof initial === 'function' ? initial() : initial)
      return [state[index], (value) => { state[index] = typeof value === 'function' ? value(state[index]) : value }]
    },
    useRef: value => ({ current: value }),
    useEffect() {},
    useCallback(callback) { return callback },
  }
  const { ctx, registrations } = makeCtx()
  const calls = []
  ctx.uiWorkspace.startSession = (...args) => calls.push(args)
  makeExports(React).apply(ctx)
  const main = registrations.find((entry) => entry.spec.name === 'main')
  assert.equal(typeof main.spec.inject, 'function')
  const props = main.spec.inject()
  const expand = (node) => {
    if (Array.isArray(node)) return node.flatMap((child) => expand(child))
    if (node === null || node === undefined || typeof node === 'boolean') return []
    if (typeof node === 'string' || typeof node === 'number') return [String(node)]
    if (typeof node.type === 'function') return expand(node.type(node.props ?? {}))
    return [{ ...node, children: expand(node.props?.children) }]
  }
  const render = () => { cursor = 0; return expand(React.createElement(main.component, props)) }
  const descendants = (tree) => tree.flatMap((item) => typeof item === 'string' ? [] : [item, ...descendants(item.children)])
  const textOf = (node) => typeof node === 'string' ? node : node.children.map(textOf).join('')
  const card = (tree, name) => descendants(tree).find((node) => node.props.className === 'dshc-card' && descendants([node]).some((child) => child.props.className === 'dshc-name' && textOf(child) === name))
  const button = (tree, label) => descendants(tree).find((node) => node.type === 'button' && textOf(node) === label)
  return { calls, network, render, card, button, descendants, textOf }
}

test('available CLI offers dispatch; missing CLI offers connect; opening a dialog does not execute', (t) => {
  const ui = makeInteractionHarness({ codex: { id: 'codex', status: 'available' }, 'claude-code': { id: 'claude-code', status: 'missing' } }, t)
  const tree = ui.render()
  const codex = ui.card(tree, 'Codex')
  const claude = ui.card(tree, 'Claude Code')
  assert.ok(ui.button([codex], '派遣'))
  assert.equal(ui.button([codex], '连接'), undefined)
  assert.ok(ui.button([claude], '连接'))
  assert.equal(ui.button([claude], '派遣'), undefined)
  assert.match(ui.textOf(codex), /登录待确认/)
  assert.match(ui.textOf(codex), /已检测/)
  assert.doesNotMatch(ui.textOf(codex), /随时可以出发|待命/)
  assert.match(ui.textOf(claude), /等待连接/)
  ui.button([claude], '连接').props.onClick()
  assert.deepEqual(ui.calls, [])
  const dialog = ui.descendants(ui.render()).find((node) => node.props.role === 'dialog')
  assert.ok(dialog)
  assert.match(ui.textOf(dialog), /不会自动安装或执行/)
  assert.deepEqual(ui.calls, [])
  assert.deepEqual(ui.network, [])
})

test('connect opens a reviewable draft with append semantics, without running a command', (t) => {
  const ui = makeInteractionHarness({ 'claude-code': { id: 'claude-code', status: 'missing' } }, t)
  const tree = ui.render()
  ui.button([ui.card(tree, 'Claude Code')], '连接').props.onClick()
  ui.button(ui.render(), '打开对话并填写').props.onClick()
  assert.equal(ui.calls.length, 1)
  const [workspace, options] = ui.calls[0]
  assert.equal(workspace, undefined)
  assert.equal(options.whenDraftExists, 'append')
  assert.match(options.prompt, /Claude Code/)
  assert.match(options.prompt, /等待我确认/)
  assert.match(options.prompt, /不要直接安装/)
  assert.deepEqual(ui.network, [])
})

test('dispatch opens an editable example and only creates a draft with the chosen agent and task', (t) => {
  const ui = makeInteractionHarness({ omp: { id: 'omp', status: 'available' } }, t)
  const tree = ui.render()
  const card = ui.card(tree, 'Oh My Pi')
  assert.ok(card)
  ui.button([card], '派遣').props.onClick()
  let dialogTree = ui.render()
  const dialog = ui.descendants(dialogTree).find((node) => node.props.role === 'dialog')
  const textarea = ui.descendants([dialog]).find((node) => node.type === 'textarea')
  const timeout = ui.descendants([dialog]).find((node) => node.type === 'select')
  assert.equal(Number(timeout.props.value), 30)
  assert.deepEqual(ui.descendants([timeout]).filter((node) => node.type === 'option').map((node) => Number(node.props.value)), [30, 60, 120])
  assert.match(textarea.props.value, /README/)
  assert.deepEqual(ui.calls, [])
  textarea.props.onChange({ target: { value: '只读检查项目结构' } })
  timeout.props.onChange({ target: { value: '120' } })
  dialogTree = ui.render()
  ui.button(dialogTree, '打开对话并填写').props.onClick()
  assert.equal(ui.calls.length, 1)
  const [workspace, options] = ui.calls[0]
  assert.equal(workspace, undefined)
  assert.equal(options.whenDraftExists, 'append')
  assert.match(options.prompt, /conductor_dispatch/)
  assert.match(options.prompt, /Oh My Pi/)
  assert.match(options.prompt, /timeoutMinutes: 120/)
  assert.match(options.prompt, /只读检查项目结构/)
  assert.deepEqual(ui.network, [])
})


test('an active CLI cannot be dispatched again from its card', (t) => {
  const snapshot = { active: [{ id: 'crew-001', agentId: 'codex', status: 'running', startedAt: 1, endedAt: null, taskPreview: 'test', outputChars: 0 }], history: [], settings: { historyLimit: 50 } }
  const ui = makeInteractionHarness({ codex: { id: 'codex', status: 'available' } }, t, snapshot)
  const card = ui.card(ui.render(), 'Codex')
  assert.equal(ui.button([card], '派遣'), undefined)
  assert.ok(ui.button([card], '终止'))
  assert.deepEqual(ui.network, [])
})

test('empty task cannot be opened as a dispatch draft', (t) => {
  const ui = makeInteractionHarness({ codex: { id: 'codex', status: 'available' } }, t)
  const tree = ui.render()
  ui.button([ui.card(tree, 'Codex')], '派遣').props.onClick()
  let dialogTree = ui.render()
  const dialog = ui.descendants(dialogTree).find((node) => node.props.role === 'dialog')
  const textarea = ui.descendants([dialog]).find((node) => node.type === 'textarea')
  textarea.props.onChange({ target: { value: '  ' } })
  dialogTree = ui.render()
  assert.equal(ui.button(dialogTree, '打开对话并填写').props.disabled, true)
  assert.deepEqual(ui.calls, [])
  assert.deepEqual(ui.network, [])
})

function crewCell(image) {
  const { left, top, width, height } = image.props.style
  const column = (50 - parseFloat(left)) * 4 / parseFloat(width)
  const row = (50 - parseFloat(top)) * 3 / parseFloat(height)
  return [Math.floor(column), Math.floor(row)]
}

test('Kimi and Qwen use the intended reference portraits', (t) => {
  const ui = makeInteractionHarness({}, t)
  const tree = ui.render()
  const portrait = (name) => ui.descendants([ui.card(tree, name)])
    .find((node) => node.type === 'img' && node.props.className === 'dshc-avatar-atlas')
  assert.deepEqual(crewCell(portrait('Kimi CLI')), [2, 1])
  assert.deepEqual(crewCell(portrait('Qwen Code')), [3, 1])
})

test('OpenCode and Cursor use the requested swapped portraits', (t) => {
  const ui = makeInteractionHarness({}, t)
  const tree = ui.render()
  const portrait = (name) => ui.descendants([ui.card(tree, name)])
    .find((node) => node.type === 'img' && node.props.className === 'dshc-avatar-atlas')
  assert.deepEqual(crewCell(portrait('OpenCode')), [1, 1])
  assert.deepEqual(crewCell(portrait('Cursor CLI')), [3, 0])
})

function commanderFixture(options = {}) {
  const rooms = [{ id: 'one', title: 'Review', members: [], attention: 'delivery' },
    { id: 'two', title: 'Draft', members: [] }]
  const connection = { id: 'saved', name: 'Local', agentId: 'oc', timeoutMinutes: 60 }
  const data = options.data ?? {
    bots: [{ id: 'one', nickname: '小审', modelName: 'Flash', provider: 'provider', model: 'flash' },
      { id: 'two', nickname: 'Writer', kind: 'cli', connectionId: connection.id, modelName: 'OpenCode' }],
    connections: [connection], cliAgents: [{ id: 'cx', name: 'Codex' }, { id: 'oc', name: 'OpenCode' }],
  }
  let slot, state, effects
  const react = {
    ...fakeReact(), useId: () => 'test', useRef(current) { return state[slot++] ??= { current } }, useLayoutEffect() {},
    useSyncExternalStore(_subscribe, snapshot) {
      const value = snapshot()
      return value?.rooms ? { ...value, rooms, cliActivity: options.cliActivity } : value
    },
    useState(initial) {
      const i = slot++
      const owner = state
      if (!(i in owner)) owner[i] = initial
      return [owner[i], change => { owner[i] = typeof change === 'function' ? change(owner[i]) : change }]
    },
    useEffect(fn) { effects.push(fn) },
  }
  const nodes = value => Array.isArray(value) ? value.flatMap(nodes)
    : value && typeof value === 'object' ? [value, ...nodes(value.children)] : []
  const render = (element, values = []) => () => {
    slot = 0
    state = values
    effects = []
    const tree = nodes(element.type(element.props))
    return {
      rows: tree.filter(node => node.props['data-dshc-result'] !== undefined).map(node => node.props.title),
      find: match => tree.find(match),
      all: match => tree.filter(match),
      registered: id => registrations.find(item => (item.spec.id || item.spec.key) === id),
      button: label => tree.find(node => node.type === 'button' && (node.children.includes(label) || node.props['aria-label'] === label)),
      effects,
    }
  }
  const { ctx, registrations } = makeCtx()
  ctx.inject = () => {}
  ctx.slots.inject = (_, register) => register()
  ctx.get = key => key === 'layout' ? { panelInfo: { getSnapshot: () => ({ activePanelId: 'conductor' }) } } : undefined
  makeExports(react).apply(ctx)
  const shell = registrations.find(item => item.spec.id === 'conductor-dock')
  const dock = render({ type: shell.component, props: shell.spec.inject() })().find(node => node.type?.name === 'ConductorDock')
  return { render, dock: render(dock, [data]), connection, data }
}

test('Commander filters pending rooms and starts a CLI Bot from its saved fleet connection', () => {
  const { dock, connection } = commanderFixture()
  dock().button('待处理 1').props.onClick()
  assert.deepEqual(dock().rows, ['Review'])
  dock().button('舰队').props.onClick()
  assert.deepEqual(dock().rows, ['OpenCode', 'Codex'])
  dock().find(node => node.type === 'input').props.onChange({ target: { value: 'local' } })
  assert.deepEqual(dock().rows, ['OpenCode'])
  dock().find(node => node.props.title === 'OpenCode').props.onClick()
  const drawer = dock().find(node => node.type?.name === 'CliConnections')
  assert.equal(drawer.props.focusAgent, connection.agentId)
  drawer.props.createBot(connection)
  assert.equal(dock().find(node => node.type?.name === 'BotForm').props.initialConnection, connection)
})

test('live tasks are grouped by connection in the fleet and by connection plus Bot in the drawer', () => {
  const task = { connectionId: 'saved', botId: 'two', startedAt: Date.now() }
  const cliActivity = [task, task, { ...task, botId: 'other' }, { ...task, connectionId: 'other' }]
  const { dock, render } = commanderFixture({ cliActivity })
  dock().button('舰队').props.onClick()
  const row = () => dock().find(node => node.props.title === 'OpenCode')
  assert.ok(dock().find(node => node.children.includes('正在处理 3 项任务')))
  assert.equal(dock().all(node => node.props['data-running']).length, 1)
  row().props.onClick()
  const drawer = render(dock().find(node => node.type?.name === 'CliConnections'))
  assert.ok(drawer().find(node => node.children.includes('正在处理 2 项任务')))
  assert.ok(drawer().find(node => node.children.includes('正在处理 3 项任务')))
  cliActivity.length = 0
  assert.equal(dock().all(node => node.props['data-running']).length, 0)
  assert.equal(drawer().find(node => node.props.className === 'dshc-cli-activity'), undefined)
})

test('editing keeps the saved model across a failed catalog load and a successful retry', async t => {
  const { dock, render } = commanderFixture()
  dock().button('Bot').props.onClick()
  dock().button('编辑 小审-Flash').props.onClick()
  const form = render(dock().find(node => node.type?.name === 'BotForm'))
  let ready = false
  t.mock.method(globalThis, 'fetch', async path => {
    assert.equal(path, '/conductor/catalog')
    return { ok: ready, status: ready ? 200 : 500, json: async () => ready
      ? { current: { provider: 'other', model: 'default' }, models: [{ provider: 'provider', id: 'flash', name: 'Flash' }] }
      : { message: 'offline' } }
  })
  const load = async () => {
    form().effects[0]()
    await new Promise(resolve => setImmediate(resolve))
  }
  assert.ok(form().find(node => node.props.role === 'status'))
  await load()
  assert.equal(form().button('保存 Bot').props.disabled, true)
  assert.ok(form().find(node => node.props.role === 'alert'))
  ready = true
  form().button('重新加载模型').props.onClick()
  await load()
  const picker = form().find(node => node.type?.name === 'ModelPicker')
  assert.deepEqual(JSON.parse(picker.props.selection), ['provider', 'flash'])
  assert.equal(form().button('保存 Bot').props.disabled, false)
})

test('model and classic avatar choices share one round renderer and respect Bot overrides', async () => {
  const { MODEL_PORTRAITS } = await import('../conductor-portraits.js')
  const { dock, render } = commanderFixture()
  const Avatar = dock().find(node => node.type?.name === 'BotAvatar').type
  const face = bot => Avatar({ bot, size: 26 }).children[0]
  const classics = { gpt: 'codex', claude: 'claude-code', gemini: 'gemini', grok: 'grok',
    kimi: 'kimi', qwen: 'qwen', generic: 'workbuddy' }
  const crops = new Set()
  for (const portrait of MODEL_PORTRAITS) {
    const item = face({ portrait })
    if (classics[portrait]) {
      assert.equal(item.props.crew.id, classics[portrait])
      assert.equal(face({ kind: 'cli', agentId: 'opencode', avatar: portrait }).props.crew.id, classics[portrait])
    } else {
      assert.equal(item.props['data-portrait'], portrait)
      assert.equal(item.props.src, '/conductor/assets/models/chibi.webp')
      assert.deepEqual(face({ avatar: portrait, kind: 'cli', agentId: 'codex' }).props.style, item.props.style)
      crops.add(JSON.stringify(item.props.style))
    }
  }
  assert.equal(crops.size, 9)
  assert.equal(face({ logo: 'unknown' }).props.crew.id, 'workbuddy')
  assert.equal(face({ avatar: 1, portrait: 'deepseek' }).props.crew.id, 'claude-code')
  assert.equal(face({ avatar: 0, portrait: 'deepseek' }).props.crew.id, 'codex')
  assert.equal(face({ avatar: 0, avatarUrl: '/custom' }).props.src, '/custom')
  dock().button('Bot').props.onClick()
  dock().button('编辑 小审-Flash').props.onClick()
  const form = render(dock().find(node => node.type?.name === 'BotForm'))
  form().button('更换头像').props.onClick()
  const chooser = render(form().find(node => node.type?.name === 'AvatarChooser'))
  const gallery = render(chooser().find(node => node.type?.name === 'PortraitChoices'))
  for (const label of ['DeepSeek', 'MiniMax', 'Ark Code', 'Codex', 'Oh My Pi']) {
    assert.ok(gallery().button(label + ' 头像'))
  }
})

function groupDetailsFixture(room, host) {
  const { dock, render } = commanderFixture()
  const calls = []
  const mounted = id => {
    const { spec, component } = dock().registered(id)
    return render({ type: component, props: spec.inject(room.id) }, [{ room }])()
  }
  const details = mounted('conductor-room-details').find(node => node.type?.name === 'RoomDetails')
  const panel = initialPanel => render({ ...details, props: { ...details.props, initialPanel, host: host || details.props.host,
    run: (...args) => calls.push(args) } })()
  return {
    settings: () => panel('settings'), calls,
    work: () => render(panel('work').find(node => node.type?.name === 'RoomWork'))(),
    header: () => mounted('conductor-members'),
  }
}

test('group review defaults to summary and separates automatic revisions from CLI permission', () => {
  const room = { id: 'one', members: [{ id: 'cli', kind: 'cli' }] }
  const { settings, calls } = groupDetailsFixture(room)
  const mode = () => settings().find(node => node.props.name === 'reviewMode')
  const toggle = () => settings().find(node => node.props.role === 'switch' && node.props.name === 'allowCliRework')
  const limit = () => settings().find(node => node.props.name === 'maxAttempts')
  const change = value => mode().props.onChange({ target: { value } })
  assert.deepEqual(mode().children.map(option => option.props.value), ['summary', 'suggest', 'auto'])
  assert.equal(mode().props.value, 'summary')
  assert.equal(limit(), undefined)
  assert.equal(toggle(), undefined)
  change('suggest')
  room.reviewMode = 'suggest'
  assert.equal(mode().props.value, 'suggest')
  assert.equal(limit(), undefined)
  assert.equal(toggle(), undefined)
  change('auto')
  room.reviewMode = 'auto'
  assert.equal(mode().props.value, 'auto')
  assert.equal(toggle().props['aria-checked'], false)
  assert.ok(settings().find(node => node.children.some(text => typeof text === 'string' && text.includes('修改文件'))))
  assert.equal(limit().props.value, 3)
  assert.ok(settings().find(node => node.children.some(text => typeof text === 'string' && text.includes('7 项分工'))))
  assert.deepEqual(limit().children.map(option => option.props.value), [1, 2, 3, 4, 5])
  toggle().props.onClick()
  room.allowCliRework = true
  assert.equal(toggle().props['aria-checked'], true)
  limit().props.onChange({ target: { value: '1' } })
  room.maxAttempts = 1
  assert.equal(limit().props.value, 1)
  assert.equal(toggle().props.disabled, true)
  assert.equal(toggle().props['aria-checked'], false)
  change('summary')
  assert.deepEqual(calls, [
    ['max-attempts', { roomId: 'one', reviewMode: 'suggest' }],
    ['max-attempts', { roomId: 'one', reviewMode: 'auto' }],
    ['max-attempts', { roomId: 'one', allowCliRework: true }],
    ['max-attempts', { roomId: 'one', maxAttempts: 1 }],
    ['max-attempts', { roomId: 'one', reviewMode: 'summary' }],
  ])
  delete room.reviewMode
  room.autoReview = true
  assert.equal(mode().props.value, 'auto')
})

test('group settings expose the opt-in CLI workspace write switch', () => {
  const room = { id: 'one', members: [{ id: 'cli', kind: 'cli' }] }
  const { settings, calls } = groupDetailsFixture(room)
  const write = () => settings().find(node => node.props.name === 'cliWriteAccess')
  assert.equal(write().props.role, 'switch')
  assert.equal(write().props.disabled, true)
  assert.equal(write().props['aria-checked'], false)
  room.workspaceId = 'w'
  assert.equal(write().props.disabled, false)
  write().props.onClick()
  assert.deepEqual(calls.at(-1), ['workspace-write', { roomId: 'one', allow: true }])
  room.cliWriteAccess = true
  assert.equal(write().props['aria-checked'], true)
  write().props.onClick()
  assert.deepEqual(calls.at(-1), ['workspace-write', { roomId: 'one', allow: false }])
  room.projectEpoch = 'epoch'
  room.cliWriteAccess = false
  write().props.onClick()
  assert.deepEqual(calls.at(-1), ['workspace-write', { roomId: 'one', allow: true, expectedEpoch: 'epoch' }])
})

test('review modes, CLI permission warning and manual decisions are available in English', () => {
  const { ctx, dictionaries } = makeCtx()
  makeExports(fakeReact()).apply(ctx)
  const en = dictionaries[0].dictionary.en
  assert.deepEqual(['仅汇总', '审查并提出建议', '自动审查与返工'].map(key => en[key]),
    ['Summarize only', 'Review and suggest', 'Review and revise automatically'])
  assert.match(en['本群的 CLI Bot 返工时可能再次运行命令、修改文件。关闭后立即撤销授权。'], /rerun commands and modify files/)
  for (const key of ['允许 CLI 自动返工', '接受当前稿', '继续修改', '建议修改', 'CLI 返工未授权', '未完成审查', '已到上限', '你已接受']) {
    assert.match(en[key], /^[A-Za-z]/)
  }
})

test('only the latest unresolved submission offers user acceptance and a mention-safe editable draft', async () => {
  const task = { id: 'a', name: '小鱼', goal: '核实 @所有人', status: 'done', reviewMode: 'suggest',
    reply: '结论\n@小鱼', reviewStatus: 'suggested', reviewNote: '查 @all', fixInstructions: '补充来源 @lead' }
  const latest = { ...task, id: 'b', parentTaskId: 'a' }
  const room = { id: 'one', members: [], reviewMode: 'auto', work: [task, latest] }
  const drafts = []
  const opened = []
  const host = {
    get: key => key === 'sessions' ? { binding: id => id } : key === 'conversation' ? {
      input: { requestDraftInitialization: (...args) => drafts.push(args) },
    } : undefined,
    uiWorkspace: { openSession: id => opened.push(id) },
  }
  const { work, calls, header } = groupDetailsFixture(room, host)
  const progress = () => header().find(node => node.type === 'b').children[0]
  const includes = label => Boolean(work().find(node => node.children.includes(label)))
  assert.equal(progress(), '0/1')
  assert.ok(includes('补充来源 @lead'))
  assert.ok(!includes('第 1/3 次提交'))
  for (const [state, label] of [['suggested', '建议修改'], ['cli_confirmation', 'CLI 返工未授权'],
    ['escalated', '已到上限'], ['unreviewed', '未完成审查']]) {
    latest.reviewStatus = state
    assert.ok(includes(label))
    assert.equal(work().all(node => node.children.includes('接受当前稿')).length, 1)
    assert.equal(work().all(node => node.children.includes('继续修改')).length, 1)
  }
  latest.reviewStatus = 'suggested'
  await work().button('继续修改').props.onClick()
  assert.deepEqual(calls, [])
  assert.deepEqual(opened, ['one'])
  assert.equal(drafts.length, 1)
  assert.equal(drafts[0][0], 'one')
  assert.equal(drafts[0][1].whenDraftExists, 'append')
  const prompt = drafts[0][1].prompt
  for (const fragment of ['核实', '查 ＠all', '补充来源', '结论', '＠小鱼']) assert.ok(prompt.includes(fragment))
  assert.ok(!prompt.includes('@'))
  work().button('接受当前稿').props.onClick()
  assert.deepEqual(calls, [['accept-assignment', { roomId: 'one', taskId: 'b' }]])
  latest.reviewStatus = 'approved'
  latest.acceptedByUser = true
  assert.ok(includes('你已接受'))
  assert.equal(progress(), '1/1')
  for (const state of ['approved', 'pending', 'rejected']) {
    latest.reviewStatus = state
    assert.ok(!work().button('接受当前稿'))
    assert.ok(!work().button('继续修改'))
  }
})

test('work cards group reassignments and count the latest submission using the task’s original review policy', () => {
  const first = { id: 'a', name: '甲', goal: '核查', status: 'done', reply: '初稿', reviewNote: '需要来源',
    attempt: 1, maxAttempts: 3, autoReview: true, reviewStatus: 'rejected' }
  const second = { ...first, id: 'b', name: '乙', parentTaskId: 'a', attempt: 2, reply: '节选',
    originalReplyChars: 45000, reviewStatus: 'pending', reviewNote: '' }
  const ordinary = { id: 'c', name: '丙', goal: '整理', status: 'done', reviewStatus: 'pending' }
  const room = { id: 'one', members: [], autoReview: false, work: [first, ordinary, second] }
  const { work, header } = groupDetailsFixture(room)
  const progress = () => header().find(node => node.type === 'b').children[0]
  const includes = label => Boolean(work().find(node => node.children.includes(label)))
  assert.equal(work().all(node => node.props.className === 'dshc-duty-receipt').length, 2)
  assert.equal(progress(), '1/2')
  assert.ok(includes('待审查'))
  assert.ok(includes('第 2/3 次提交'))
  assert.ok(includes('需要来源'))
  assert.ok(includes('上次退回原因'))
  assert.ok(includes('仅显示已保存的部分内容'))
  assert.ok(work().find(node => node.type === 'details' && node.props.className === 'dshc-duty-history'))
  room.autoReview = true
  second.reviewStatus = 'escalated'
  assert.ok(includes('已到上限'))
  assert.equal(progress(), '1/2')
  second.reviewStatus = 'approved'
  second.reviewNote = '引文正确'
  assert.ok(includes('已通过'))
  assert.ok(!includes('上次退回原因'))
  assert.ok(includes('引文正确'))
  assert.equal(progress(), '2/2')
  room.work = [second]
  assert.equal(progress(), '1/1')
  assert.ok(includes('第 2/3 次提交'))
  assert.ok(!work().find(node => node.props.className === 'dshc-duty-history'))
})

test('only the latest attempt affects active work and failed reviews never count as completed', () => {
  const workItem = { autoReview: true, status: 'done', name: '程序员', goal: '修复问题', maxAttempts: 3, reviewStatus: 'rejected' }
  const room = { id: 'one', members: [], work: [
    { ...workItem, id: '1', attempt: 1 },
    { ...workItem, id: '2', parentTaskId: '1', attempt: 2 },
    { ...workItem, id: '3', parentTaskId: '2', attempt: 3, status: 'running', reviewStatus: 'pending' },
  ] }
  const { work, header } = groupDetailsFixture(room)
  const active = () => header().find(node => node.props['data-active'] !== undefined).props['data-active']
  assert.equal(active(), true)
  assert.ok(work().find(node => node.children.includes('之前的提交（2）')))
  room.work.at(-1).status = 'failed'
  assert.equal(active(), false)
  assert.equal(header().find(node => node.type === 'b').children[0], '0/1')
  assert.ok(work().find(node => node.children.includes('未完成')))
})

test('round surfaces opt out of the host superellipse in light and dark modes', () => {
  const css = readFileSync(join(ROOT, 'client.css'), 'utf8')
  for (const rule of css.match(/[^{}]+\{[^{}]*border-radius:\s*50%[^{}]*\}/g)) {
    assert.match(rule, /corner-shape:\s*round/, rule)
  }
})

test('the model picker uses brand icons in the trigger and menu and falls back to initials', () => {
  const { dock, render } = commanderFixture()
  dock().button('Bot').props.onClick()
  dock().button('编辑 小审-Flash').props.onClick()
  const catalog = [{ provider: 'provider', id: 'flash', name: 'Flash', logo: 'deepseek', portrait: 'deepseek' },
    { provider: 'provider', id: 'unknown', name: 'Unknown' }]
  const form = render(dock().find(node => node.type?.name === 'BotForm'), [,, { models: catalog }])
  const picker = render(form().find(node => node.type?.name === 'ModelPicker'))
  const trigger = picker().find(node => node.props.className === 'dshc-model-trigger')
  trigger.props.onClick()
  const menu = picker()
  const icon = render(trigger.children[0])
  const mark = icon().find(node => node.type === 'img')
  assert.equal(mark.props.src, '/conductor/logo/deepseek')
  mark.props.onError()
  assert.deepEqual(icon().find(node => node.props.className === 'dshc-model-icon').children, ['F'])
  assert.ok(!menu.find(node => node.type?.name === 'BotAvatar'))
  for (const model of catalog) {
    const row = menu.find(node => node.props.className === 'dshc-directory-row' && node.props.key === model.id)
    const rendered = render(row.children[0])()
    if (model.logo) assert.equal(rendered.find(node => node.type === 'img').props.src, '/conductor/logo/deepseek')
    else assert.deepEqual(rendered.find(node => node.props.className === 'dshc-model-icon').children, ['U'])
  }
})

test('all CLI portraits are distinct, keep saved indices and reserve the whale for the captain', () => {
  const { dock } = commanderFixture()
  const Avatar = dock().find(node => node.type?.name === 'BotAvatar').type
  const face = bot => Avatar({ bot, size: 26 }).children[0]
  const ids = ['codex', 'claude-code', 'trae', 'opencode', 'gemini', 'cursor', 'kimi', 'qwen',
    'copilot', 'workbuddy', 'grok', 'omp', 'antigravity']
  const portraits = new Set()
  for (const [index, agentId] of ids.entries()) {
    assert.equal(face({ avatar: index }).props.crew.id, agentId)
    const item = face({ kind: 'cli', agentId })
    assert.equal(item.props.crew.id, agentId)
    const crew = item.type(item.props)
    assert.equal(crew.props.role, 'img')
    const [fallback, image] = crew.children
    assert.equal(image.type, 'img', agentId)
    const { src, style, onError } = image.props
    portraits.add(JSON.stringify([src, style]))
    if (agentId === 'antigravity' || agentId === 'omp') {
      assert.equal(src, '/conductor/assets/crew-extra.webp')
      assert.equal(parseFloat(style.left) < -50, agentId === 'omp')
      assert.deepEqual(fallback.children, [agentId === 'omp' ? 'π' : 'A'])
      const currentTarget = { style: {} }
      onError({ currentTarget })
      assert.equal(currentTarget.style.display, 'none')
    } else {
      assert.equal(src, '/conductor/assets/crew-atlas.webp')
      assert.notDeepEqual(crewCell(image), [3, 2])
    }
  }
  assert.equal(portraits.size, ids.length)
  assert.equal(face({ kind: 'cli', agentId: 'omp', avatar: 5 }).props.crew.id, 'cursor')
  assert.equal(face({ kind: 'cli', agentId: 'antigravity', avatarUrl: 'personal.webp' }).props.src, 'personal.webp')
})

test('Antigravity CLI Bot form exposes controlled model/effort overrides and resets them on connection change', () => {
  const { ctx, dictionaries } = makeCtx()
  makeExports(fakeReact()).apply(ctx)
  const english = dictionaries[0].dictionary.en
  assert.equal(english['模型（可选）'], 'Model (optional)')
  assert.equal(english['推理强度（可选）'], 'Reasoning effort (optional)')
  assert.equal(english['跟随默认'], 'Follow default')
  assert.equal(english['跟随连接默认'], 'Follow connection default')
  assert.equal(english['留空跟随连接默认；如 gemini-4-neon'], 'Leave blank to follow the connection default; e.g. gemini-4-neon')
  assert.equal(english['留空使用默认；如 gemini-4-neon、gemini-4-carbon'], 'Leave blank for the default; e.g. gemini-4-neon, gemini-4-carbon')
  const connection = { id: 'agy', name: 'Antigravity 默认', agentId: 'antigravity', timeoutMinutes: 60, model: 'gemini-4-carbon', effort: 'high' }
  const spare = { id: 'agy-spare', name: 'Antigravity 备用', agentId: 'antigravity', timeoutMinutes: 60, model: 'flash-lite', effort: 'low' }
  const data = {
    bots: [{ id: 'ag', nickname: '霓虹鱼', kind: 'cli', connectionId: 'agy', modelName: 'Antigravity CLI', cliModel: 'gemini-4-neon', reasoningEffort: 'xhigh' }],
    connections: [connection, spare], cliAgents: [{ id: 'antigravity', name: 'Antigravity CLI', bin: 'agy' }],
  }
  const { dock, render } = commanderFixture({ data })
  dock().button('Bot').props.onClick()
  dock().button('编辑 霓虹鱼-Antigravity CLI').props.onClick()
  const form = render(dock().find(node => node.type?.name === 'BotForm'))
  const input = name => form().find(node => node.type === 'input' && node.props.name === name)
  const select = name => form().find(node => node.type === 'select' && node.props.name === name)
  const connectionSelect = () => form().find(node => node.type === 'select' && node.props.name === undefined)
  assert.equal(input('cliModel').props.value, 'gemini-4-neon')
  assert.equal(input('cliModel').props.maxLength, 160)
  assert.equal(input('cliModel').props.placeholder, '留空跟随连接默认；如 gemini-4-neon')
  assert.equal(select('reasoningEffort').props.value, 'xhigh')
  for (const level of ['low', 'medium', 'high', 'xhigh', 'max']) {
    assert.ok(form().find(node => node.type === 'option' && node.props.value === level))
  }
  assert.ok(form().find(node => node.type === 'option' && node.props.value === '' && node.children.includes('跟随连接默认')))
  input('cliModel').props.onChange({ target: { value: 'gemini-4-carbon' } })
  assert.equal(input('cliModel').props.value, 'gemini-4-carbon')
  select('reasoningEffort').props.onChange({ target: { value: 'max' } })
  assert.equal(select('reasoningEffort').props.value, 'max')
  connectionSelect().props.onChange({ target: { value: 'agy-spare' } })
  assert.equal(input('cliModel').props.value, '')
  assert.equal(select('reasoningEffort').props.value, '')
  assert.equal(input('cliModel').props.placeholder, '留空跟随连接默认；如 gemini-4-neon')
  connectionSelect().props.onChange({ target: { value: 'agy' } })
  assert.equal(input('cliModel').props.value, '')
  assert.equal(select('reasoningEffort').props.value, '')
})

test('CLI connection editor shows Antigravity model and effort defaults and hides effort for other CLIs', () => {
  const data = {
    bots: [], cliAgents: [{ id: 'antigravity', name: 'Antigravity CLI', bin: 'agy' }, { id: 'codex', name: 'Codex', bin: 'codex' }, { id: 'gemini', name: 'Gemini CLI', bin: 'gemini' }],
    connections: [{ id: 'agy', name: 'Antigravity 默认', agentId: 'antigravity', timeoutMinutes: 60, model: 'gemini-4-carbon', effort: 'high' }],
  }
  const { dock, render } = commanderFixture({ data })
  dock().button('CLI 连接').props.onClick()
  const drawer = render(dock().find(node => node.type?.name === 'CliConnections'))
  assert.ok(!drawer().find(node => node.type?.name === 'Dialog'))
  drawer().button('编辑 CLI 连接').props.onClick()
  const input = name => drawer().find(node => node.type === 'input' && node.props.name === name)
  const select = name => drawer().find(node => node.type === 'select' && node.props.name === name)
  assert.equal(input('model').props.value, 'gemini-4-carbon')
  assert.equal(input('model').props.placeholder, '留空使用默认；如 gemini-4-neon、gemini-4-carbon')
  assert.equal(select('effort').props.defaultValue, 'high')
  for (const level of ['low', 'medium', 'high', 'xhigh', 'max']) {
    assert.ok(drawer().find(node => node.type === 'option' && node.props.value === level))
  }
  assert.ok(drawer().find(node => node.type === 'option' && node.props.value === '' && node.children.includes('跟随默认')))
  assert.ok(drawer().find(node => node.type === 'label' && node.children.includes('推理强度（可选）')))
  drawer().button('取消').props.onClick()
  assert.ok(!drawer().find(node => node.type?.name === 'Dialog'))
  drawer().button('＋ 添加连接').props.onClick()
  assert.ok(drawer().find(node => node.type?.name === 'Dialog'))
  assert.equal(drawer().find(node => node.type === 'select' && node.props.name === undefined).props.value, 'antigravity')
  assert.equal(select('effort').props.defaultValue, '')
  assert.equal(input('model').props.value, '')
  assert.ok(input('model').props.placeholder.includes('gemini-4-neon'))
  drawer().find(node => node.type === 'select' && node.props.name === undefined).props.onChange({ target: { value: 'codex' } })
  assert.equal(select('effort'), undefined)
  assert.equal(input('model').props.placeholder, '留空，使用 Codex 默认配置')
  assert.ok(!drawer().find(node => node.type === 'label' && node.children.includes('推理强度（可选）')))
  drawer().find(node => node.type === 'select' && node.props.name === undefined).props.onChange({ target: { value: 'gemini' } })
  assert.equal(input('model').props.placeholder, '留空使用默认；可填 pro / flash 或 customAliases 别名')
})

test('switching CLI clears the draft executable and model, while editing the same CLI path keeps the model', async t => {
  const data = {
    bots: [], connections: [],
    cliAgents: [{ id: 'codex', name: 'Codex' }, { id: 'gemini', name: 'Gemini' },
      { id: 'antigravity', name: 'Antigravity', modelsDiscovery: true }],
  }
  const requests = []
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    assert.equal(path, '/conductor/native/cli-models')
    requests.push(JSON.parse(init.body))
    return { ok: true, status: 200, json: async () => ({ ok: true, models: [] }) }
  })
  const { dock, render } = commanderFixture({ data })
  dock().button('CLI 连接').props.onClick()
  const drawer = render(dock().find(node => node.type?.name === 'CliConnections'))
  drawer().button('＋ 添加连接').props.onClick()
  const input = name => drawer().find(node => node.type === 'input' && node.props.name === name)
  const changeAgent = value => drawer().find(node => node.type === 'select' && !node.props.name).props.onChange({ target: { value } })
  input('executable').props.onChange({ target: { value: '/bin/codex' } })
  changeAgent('gemini')
  assert.equal(input('executable').props.value, '')
  input('model').props.onChange({ target: { value: 'flash' } })
  input('executable').props.onChange({ target: { value: '/bin/gemini' } })
  assert.equal(input('model').props.value, 'flash')
  changeAgent('codex')
  assert.equal(input('model').props.value, '')
  input('model').props.onChange({ target: { value: 'local-alias' } })
  input('executable').props.onChange({ target: { value: '/bin/codex' } })
  changeAgent('antigravity')
  assert.equal(input('executable').props.value, '')
  assert.equal(input('model').props.value, '')
  drawer().effects[0]()
  await tick()
  assert.deepEqual(requests, [{ agentId: 'antigravity', refresh: false }])
})

const DISCOVERED_MODELS = [
  { id: 'gemini-4-neon', label: 'gemini-4-neon', efforts: ['low', 'medium', 'high', 'xhigh'] },
  { id: 'gemini-4-carbon', label: 'gemini-4-carbon', efforts: ['high'] },
]
const tick = () => new Promise(resolve => setImmediate(resolve))

test('model discovery dictionaries cover selectors, refresh, fallback, and effort reset in English', () => {
  const { ctx, dictionaries } = makeCtx()
  makeExports(fakeReact()).apply(ctx)
  const english = dictionaries[0].dictionary.en
  assert.equal(english['刷新模型'], 'Refresh models')
  assert.equal(english['路径已更改，点击「刷新模型」读取新列表。'], 'Path changed. Click “Refresh models” to load the new list.')
  assert.equal(english['正在刷新模型…'], 'Refreshing models…')
  assert.equal(english['自定义输入…'], 'Custom input…')
  assert.equal(english['沿用连接默认'], 'Use connection default')
  assert.equal(english['默认（CLI 自行决定）'], 'Default (CLI decides)')
  assert.equal(english['未能自动获取模型列表，可手动输入'], 'Could not load models automatically. You can enter one manually.')
  assert.equal(english['{effort}（不兼容）'], '{effort} (unsupported)')
  assert.match(english['{model} 不支持连接默认的 {effort}。派工时将使用模型默认强度。'], /model’s default effort/)
  assert.match(english['{model} 不支持 {effort}。建议选择其他强度或清空。保留此设置仍会发送 {effort}，任务可能失败。'], /sends \{effort\}/)
  assert.equal(english['原思考强度不受新模型支持，已重置为默认'], 'The new model does not support the previous reasoning effort, so it was reset to default.')
})

test('CLI Bot form discovers models, narrows efforts, resets incompatible effort, keeps custom input, and shows refresh errors', async t => {
  const connection = { id: 'agy', name: 'Antigravity 默认', agentId: 'antigravity', timeoutMinutes: 60, model: 'gemini-4-carbon', effort: 'high', executable: '' }
  const data = {
    bots: [{ id: 'ag', nickname: '霓虹鱼', kind: 'cli', connectionId: 'agy', modelName: 'Antigravity CLI', cliModel: 'gemini-4-neon', reasoningEffort: 'xhigh' }],
    connections: [connection],
    cliAgents: [{ id: 'antigravity', name: 'Antigravity CLI', bin: 'agy', modelsDiscovery: true }],
  }
  const requests = []
  let failNext = false
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    assert.equal(path, '/conductor/native/cli-models')
    const body = JSON.parse(init.body)
    requests.push(body)
    if (failNext) return { ok: true, status: 200, json: async () => ({ ok: false, supported: true, error: '未登录 Antigravity CLI，请先在终端登录后刷新模型列表', models: [] }) }
    return { ok: true, status: 200, json: async () => ({ ok: true, supported: true, source: body.refresh ? 'live' : 'cache', fetchedAt: '2026-12-19T08:00:00.000Z', models: DISCOVERED_MODELS }) }
  })
  const { dock, render } = commanderFixture({ data })
  dock().button('Bot').props.onClick()
  dock().button('编辑 霓虹鱼-Antigravity CLI').props.onClick()
  const form = render(dock().find(node => node.type?.name === 'BotForm'))
  const input = name => form().find(node => node.type === 'input' && node.props.name === name)
  const select = name => form().find(node => node.type === 'select' && node.props.name === name)
  const refresh = () => form().find(node => node.type === 'button' && (node.children.includes('刷新模型') || node.children.includes('正在刷新模型…')))
  assert.equal(input('cliModel').props.value, 'gemini-4-neon')
  assert.ok(refresh())
  assert.equal(requests.length, 0)
  await form().effects[1]()
  await tick(); await tick()
  assert.deepEqual(requests[0], { agentId: 'antigravity', refresh: false, connectionId: 'agy' })

  assert.equal(select('cliModel').props.value, 'gemini-4-neon')
  assert.deepEqual(select('cliModel').children.map(option => option.props.value), ['', 'gemini-4-neon', 'gemini-4-carbon', '__custom__'])
  assert.ok(select('cliModel').children.some(option => option.props.value === '' && option.children.includes('沿用连接默认')))
  assert.ok(select('cliModel').children.some(option => option.props.value === '__custom__' && option.children.includes('自定义输入…')))
  assert.equal(select('reasoningEffort').props.value, 'xhigh')
  assert.deepEqual(select('reasoningEffort').children.map(option => option.props.value), ['', 'low', 'medium', 'high', 'xhigh'])
  assert.equal(input('cliModel'), undefined)

  // Switching neon (xhigh) to carbon (only high) drops the incompatible effort and explains why.
  select('cliModel').props.onChange({ target: { value: 'gemini-4-carbon' } })
  assert.equal(select('cliModel').props.value, 'gemini-4-carbon')
  assert.equal(select('reasoningEffort').props.value, '')
  assert.deepEqual(select('reasoningEffort').children.map(option => option.props.value), ['', 'high'])
  assert.ok(form().find(node => node.props.role === 'status' && node.children.includes('原思考强度不受新模型支持，已重置为默认')))

  select('reasoningEffort').props.onChange({ target: { value: 'high' } })
  assert.equal(select('reasoningEffort').props.value, 'high')
  assert.ok(!form().find(node => node.props.role === 'status' && node.children.includes('原思考强度不受新模型支持，已重置为默认')))
  select('cliModel').props.onChange({ target: { value: '__custom__' } })
  assert.equal(select('cliModel').props.value, '__custom__')
  assert.equal(input('cliModel').props.value, 'gemini-4-carbon')
  assert.deepEqual(select('reasoningEffort').children.map(option => option.props.value), ['', 'low', 'medium', 'high', 'xhigh', 'max'])
  assert.equal(select('reasoningEffort').props.value, 'high')
  input('cliModel').props.onChange({ target: { value: '' } })
  assert.equal(select('cliModel').props.value, '__custom__')
  assert.equal(input('cliModel').props.value, '')
  input('cliModel').props.onChange({ target: { value: 'my-team-custom-model' } })
  assert.equal(select('cliModel').props.value, '__custom__')
  assert.equal(input('cliModel').props.value, 'my-team-custom-model')
  assert.equal(select('reasoningEffort').props.value, 'high')
  assert.deepEqual(select('reasoningEffort').children.map(option => option.props.value), ['', 'low', 'medium', 'high', 'xhigh', 'max'])

  // A failed manual refresh never clears the user's custom value or effort.
  failNext = true
  refresh().props.onClick()
  await tick(); await tick()
  assert.deepEqual(requests.at(-1), { agentId: 'antigravity', refresh: true, connectionId: 'agy' })
  assert.equal(select('cliModel').props.value, '__custom__')
  assert.equal(input('cliModel').props.value, 'my-team-custom-model')
  assert.equal(select('reasoningEffort').props.value, 'high')
  assert.match(form().find(node => node.props.role === 'alert').children.join(' '), /未登录 Antigravity CLI.*可继续手动输入/)
})

test('CLI Bot form falls back to manual input when discovery fails and recovers on refresh without losing the saved model', async t => {
  const connection = { id: 'agy', name: 'Antigravity 默认', agentId: 'antigravity', timeoutMinutes: 60, model: '', effort: '', executable: '' }
  const data = {
    bots: [{ id: 'ag', nickname: '霓虹鱼', kind: 'cli', connectionId: 'agy', modelName: 'Antigravity CLI', cliModel: 'gemini-4-neon', reasoningEffort: 'xhigh' }],
    connections: [connection],
    cliAgents: [{ id: 'antigravity', name: 'Antigravity CLI', bin: 'agy', modelsDiscovery: true }],
  }
  const requests = []
  let fail = true
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    assert.equal(path, '/conductor/native/cli-models')
    requests.push(JSON.parse(init.body))
    if (fail) return { ok: true, status: 200, json: async () => ({ ok: false, supported: true, error: '未登录 Antigravity CLI，请先在终端登录后刷新模型列表', models: [] }) }
    return { ok: true, status: 200, json: async () => ({ ok: true, supported: true, source: 'live', fetchedAt: '2026-12-19T08:00:00.000Z', models: DISCOVERED_MODELS }) }
  })
  const { dock, render } = commanderFixture({ data })
  dock().button('Bot').props.onClick()
  dock().button('编辑 霓虹鱼-Antigravity CLI').props.onClick()
  const form = render(dock().find(node => node.type?.name === 'BotForm'))
  const input = name => form().find(node => node.type === 'input' && node.props.name === name)
  const select = name => form().find(node => node.type === 'select' && node.props.name === name)
  await form().effects[1]()
  await tick(); await tick()

  assert.equal(select('cliModel'), undefined)
  assert.equal(input('cliModel').props.value, 'gemini-4-neon')
  assert.equal(select('reasoningEffort').props.value, 'xhigh')
  assert.deepEqual(select('reasoningEffort').children.map(option => option.props.value), ['', 'low', 'medium', 'high', 'xhigh', 'max'])
  assert.match(form().find(node => node.props.role === 'alert').children.join(' '), /未登录 Antigravity CLI.*可继续手动输入/)

  fail = false
  const refresh = form().find(node => node.type === 'button' && node.children.includes('刷新模型'))
  assert.equal(refresh.props.disabled, false)
  refresh.props.onClick()
  await tick(); await tick()
  assert.deepEqual(requests, [{ agentId: 'antigravity', refresh: false, connectionId: 'agy' }, { agentId: 'antigravity', refresh: true, connectionId: 'agy' }])
  assert.equal(select('cliModel').props.value, 'gemini-4-neon')
  assert.equal(select('reasoningEffort').props.value, 'xhigh')
  assert.equal(form().find(node => node.props.role === 'alert'), undefined)
})

test('CLI connection editor auto-loads models for a new Antigravity connection, resets incompatible effort, and refreshes with the typed executable', async t => {
  const data = {
    bots: [], connections: [],
    cliAgents: [{ id: 'antigravity', name: 'Antigravity CLI', bin: 'agy', modelsDiscovery: true }, { id: 'codex', name: 'Codex CLI', bin: 'codex', modelsDiscovery: false }],
  }
  const requests = []
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    assert.equal(path, '/conductor/native/cli-models')
    const body = JSON.parse(init.body)
    requests.push(body)
    return { ok: true, status: 200, json: async () => ({ ok: true, supported: true, source: body.refresh ? 'live' : 'cache', fetchedAt: '2026-12-19T08:00:00.000Z', models: DISCOVERED_MODELS }) }
  })
  const { dock, render } = commanderFixture({ data })
  dock().button('CLI 连接').props.onClick()
  const drawer = render(dock().find(node => node.type?.name === 'CliConnections'))
  drawer().button('＋ 添加连接').props.onClick()
  const input = name => drawer().find(node => node.type === 'input' && node.props.name === name)
  const select = name => drawer().find(node => node.type === 'select' && node.props.name === name)
  const refresh = () => drawer().find(node => node.type === 'button' && (node.children.includes('刷新模型') || node.children.includes('正在刷新模型…')))
  assert.equal(input('model').props.value, '')
  assert.equal(select('model'), undefined)
  assert.ok(refresh())
  assert.equal(requests.length, 0)

  await drawer().effects[0]()
  await tick(); await tick()
  assert.deepEqual(requests[0], { agentId: 'antigravity', refresh: false })

  assert.equal(select('model').props.value, '')
  assert.deepEqual(select('model').children.map(option => option.props.value), ['', 'gemini-4-neon', 'gemini-4-carbon', '__custom__'])
  assert.ok(select('model').children.some(option => option.props.value === '' && option.children.includes('默认（CLI 自行决定）')))
  assert.ok(select('model').children.some(option => option.props.value === '__custom__' && option.children.includes('自定义输入…')))

  select('model').props.onChange({ target: { value: 'gemini-4-neon' } })
  assert.equal(select('model').props.value, 'gemini-4-neon')
  assert.deepEqual(select('effort').children.map(option => option.props.value), ['', 'low', 'medium', 'high', 'xhigh'])
  select('effort').props.onChange({ target: { value: 'xhigh' } })
  assert.equal(select('effort').props.value, 'xhigh')
  select('model').props.onChange({ target: { value: 'gemini-4-carbon' } })
  assert.equal(select('model').props.value, 'gemini-4-carbon')
  assert.equal(select('effort').props.value, '')
  assert.deepEqual(select('effort').children.map(option => option.props.value), ['', 'high'])
  assert.ok(drawer().find(node => node.props.role === 'status' && node.children.includes('原思考强度不受新模型支持，已重置为默认')))

  select('model').props.onChange({ target: { value: '__custom__' } })
  assert.equal(select('model').props.value, '__custom__')
  assert.equal(input('model').props.value, 'gemini-4-carbon')
  assert.deepEqual(select('effort').children.map(option => option.props.value), ['', 'low', 'medium', 'high', 'xhigh', 'max'])
  input('model').props.onChange({ target: { value: '' } })
  assert.equal(select('model').props.value, '__custom__')
  assert.equal(input('model').props.value, '')
  input('model').props.onChange({ target: { value: 'my-new-model' } })
  assert.equal(input('model').props.value, 'my-new-model')
  assert.deepEqual(select('effort').children.map(option => option.props.value), ['', 'low', 'medium', 'high', 'xhigh', 'max'])

  input('executable').props.onChange({ target: { value: 'C:/Tools/agy.exe' } })
  refresh().props.onClick()
  await tick(); await tick()
  assert.deepEqual(requests.at(-1), { agentId: 'antigravity', refresh: true, executable: 'C:/Tools/agy.exe' })
  assert.equal(input('model').props.value, 'my-new-model')
})

test('CLI connection editor resolves saved connections by id, keeps a saved legacy model in custom input mode, and skips discovery for other CLIs', async t => {
  const data = {
    bots: [],
    connections: [{ id: 'agy', name: 'Agy 旧连接', agentId: 'antigravity', timeoutMinutes: 60, model: 'legacy-private-model', effort: 'xhigh', executable: '' }],
    cliAgents: [{ id: 'antigravity', name: 'Antigravity CLI', bin: 'agy', modelsDiscovery: true }, { id: 'codex', name: 'Codex CLI', bin: 'codex', modelsDiscovery: false }],
  }
  const requests = []
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    assert.equal(path, '/conductor/native/cli-models')
    requests.push(JSON.parse(init.body))
    return { ok: true, status: 200, json: async () => ({ ok: true, supported: true, source: 'live', fetchedAt: '2026-12-19T08:00:00.000Z', models: DISCOVERED_MODELS }) }
  })
  const { dock, render } = commanderFixture({ data })
  dock().button('CLI 连接').props.onClick()
  const drawer = render(dock().find(node => node.type?.name === 'CliConnections'))
  const input = name => drawer().find(node => node.type === 'input' && node.props.name === name)
  const select = name => drawer().find(node => node.type === 'select' && node.props.name === name)
  drawer().button('编辑 CLI 连接').props.onClick()
  await drawer().effects[0]()
  await tick(); await tick()
  assert.deepEqual(requests, [{ agentId: 'antigravity', refresh: false, connectionId: 'agy' }])
  assert.equal(select('model').props.value, '__custom__')
  assert.equal(input('model').props.value, 'legacy-private-model')
  assert.equal(select('effort').props.value, 'xhigh')
  assert.deepEqual(select('effort').children.map(option => option.props.value), ['', 'low', 'medium', 'high', 'xhigh', 'max'])

  drawer().button('取消').props.onClick()
  drawer().button('＋ 添加连接').props.onClick()
  assert.ok(drawer().find(node => node.type === 'button' && node.children.includes('刷新模型')))
  drawer().find(node => node.type === 'select' && node.props.value === 'antigravity').props.onChange({ target: { value: 'codex' } })
  assert.ok(!drawer().find(node => node.type === 'button' && (node.children.includes('刷新模型') || node.children.includes('正在刷新模型…'))))
  const before = requests.length
  drawer().effects[0]()
  await tick(); await tick()
  assert.equal(requests.length, before)
  assert.equal(input('model').props.value, '')
})

test('editing a saved executable hides old models and only probes the draft path on explicit refresh', async t => {
  const data = {
    bots: [], connections: [{ id: 'saved', name: 'Agy', agentId: 'antigravity', executable: '/old/agy', model: 'private' }],
    cliAgents: [{ id: 'antigravity', name: 'Antigravity CLI', modelsDiscovery: true }],
  }
  const requests = []
  const pending = []
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    assert.equal(path, '/conductor/native/cli-models')
    requests.push(JSON.parse(init.body))
    const id = await new Promise(resolve => pending.push(resolve))
    return { ok: true, status: 200, json: async () => ({ ok: true, models: [{ id }] }) }
  })
  const { dock, render } = commanderFixture({ data })
  dock().button('CLI 连接').props.onClick()
  const drawer = render(dock().find(node => node.type?.name === 'CliConnections'))
  const input = name => drawer().find(node => node.type === 'input' && node.props.name === name)
  const list = () => drawer().find(node => node.type === 'select' && node.props.name === 'model')
  const refresh = () => drawer().button('刷新模型').props.onClick()
  drawer().button('编辑 CLI 连接').props.onClick()
  let cleanup = drawer().effects[0]()
  const changePath = value => {
    input('executable').props.onChange({ target: { value } })
    assert.equal(list(), undefined, 'a different executable must not keep the previous model list')
    cleanup?.()
    cleanup = drawer().effects[0]()
  }
  assert.deepEqual(requests, [{ agentId: 'antigravity', refresh: false, connectionId: 'saved' }])
  pending[0]('saved-model')
  await tick()
  assert.ok(list())
  changePath('/draft/agy')
  assert.equal(list(), undefined)
  assert.equal(input('model').props.value, 'private')
  assert.equal(requests.length, 1)
  refresh()
  assert.deepEqual(requests[1], { agentId: 'antigravity', refresh: true, executable: '/draft/agy' })
  changePath('C:/Program Files/agy.exe')
  assert.equal(requests.length, 2)
  refresh()
  assert.deepEqual(requests[2], { agentId: 'antigravity', refresh: true, executable: 'C:/Program Files/agy.exe' })
  pending[2]('current')
  await tick()
  pending[1]('late')
  await tick()
  assert.deepEqual(list().children.map(option => option.props.value), ['', 'current', '__custom__'])
  changePath('')
  refresh()
  assert.deepEqual(requests[3], { agentId: 'antigravity', refresh: true })
  pending[3]('from-path')
  await tick()
  changePath('/old/agy')
  assert.deepEqual(requests[4], requests[0])
  pending[4]('saved-model')
  await tick()
  assert.equal(input('model').props.value, 'private')
})

async function antigravityEditor(t, { model, effort, cliModel = '', reasoningEffort = '', models = DISCOVERED_MODELS }) {
  t.mock.method(globalThis, 'fetch', async path => {
    assert.equal(path, '/conductor/native/cli-models')
    return { ok: true, status: 200, json: async () => ({ ok: true, supported: true, models }) }
  })
  const data = {
    bots: [{ id: 'ag', nickname: '霓虹鱼', kind: 'cli', connectionId: 'agy', modelName: 'Antigravity CLI', cliModel, reasoningEffort }],
    connections: [{ id: 'agy', name: 'Agy', agentId: 'antigravity', model, effort }],
    cliAgents: [{ id: 'antigravity', name: 'Antigravity CLI', bin: 'agy', modelsDiscovery: true }],
  }
  const { dock, render } = commanderFixture({ data })
  dock().button('Bot').props.onClick()
  dock().button('编辑 霓虹鱼-Antigravity CLI').props.onClick()
  const element = dock().find(node => node.type?.name === 'BotForm')
  const saved = []
  const form = render({ ...element, props: { ...element.props, run: async (_, fields) => { saved.push(fields) } } })
  await form().effects[1]()
  await tick()
  const select = name => form().find(node => node.type === 'select' && node.props.name === name)
  const note = role => form().find(node => node.props.role === role)?.children.join(' ') || ''
  const save = async () => {
    await form().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} })
    return saved.at(-1)
  }
  return { dock, render, form, select, note, save }
}

test('Bot explains an incompatible inherited effort, leaves overrides empty and restores the connection on model change', async t => {
  const { select, note, save } = await antigravityEditor(t, {
    model: 'gemini-4-neon', effort: 'xhigh', cliModel: 'gemini-4-carbon',
  })
  assert.match(note('status'), /gemini-4-carbon.*xhigh.*模型默认/)
  assert.equal(select('reasoningEffort').children[0].children[0], '模型默认')
  const saved = await save()
  assert.equal(saved.reasoningEffort, '')
  assert.equal(saved.cliModel, 'gemini-4-carbon')
  select('reasoningEffort').props.onChange({ target: { value: 'high' } })
  assert.equal(note('status'), '')
  select('reasoningEffort').props.onChange({ target: { value: '' } })
  assert.match(note('status'), /xhigh/)
  select('cliModel').props.onChange({ target: { value: '' } })
  assert.equal(note('status'), '')
  assert.equal(select('reasoningEffort').children[0].children[0], '跟随连接默认')
  assert.deepEqual(select('reasoningEffort').children.map(option => option.props.value), ['', 'low', 'medium', 'high', 'xhigh'])
})

test('explicit Bot effort for an inherited model survives discovery and save with an actionable warning', async t => {
  const { select, note, save } = await antigravityEditor(t, {
    model: ' GEMINI-4-CARBON ', effort: 'high', reasoningEffort: 'xhigh',
    models: [{ id: 'gemini-4-carbon', efforts: [' HIGH ', 'unknown'] }],
  })
  assert.equal(select('reasoningEffort').props.value, 'xhigh')
  assert.deepEqual(select('reasoningEffort').children.map(option => option.props.value), ['', 'high', 'xhigh'])
  assert.match(note('alert'), /GEMINI-4-CARBON.*xhigh.*仍会发送/)
  assert.equal((await save()).reasoningEffort, 'xhigh')
  select('reasoningEffort').props.onChange({ target: { value: '' } })
  assert.equal(note('alert'), '')
  assert.equal(note('status'), '')
  assert.deepEqual(select('reasoningEffort').children.map(option => option.props.value), ['', 'high'])
})

test('both editors keep saved effort when discovery loads and only warn on known mismatches', async t => {
  const { dock, render, form, select, note } = await antigravityEditor(t, {
    model: 'gemini-4-carbon', effort: 'xhigh', cliModel: 'gemini-4-carbon', reasoningEffort: 'xhigh',
  })
  assert.match(note('alert'), /仍会发送/)
  select('cliModel').props.onChange({ target: { value: '__custom__' } })
  const typeModel = value => form().find(node => node.type === 'input' && node.props.name === 'cliModel').props.onChange({ target: { value } })
  typeModel('private-model')
  assert.equal(note('alert'), '')
  typeModel(' GeminI-4-carbon ')
  assert.match(note('alert'), /xhigh/)
  assert.equal(select('reasoningEffort').props.value, 'xhigh')
  select('reasoningEffort').props.onChange({ target: { value: '' } })
  assert.match(note('status'), /模型默认/)
  form().button('取消').props.onClick()
  dock().button('CLI 连接').props.onClick()
  const drawer = render(dock().find(node => node.type?.name === 'CliConnections'))
  drawer().button('编辑 CLI 连接').props.onClick()
  await drawer().effects[0]()
  await tick()
  const connectionEffort = drawer().find(node => node.type === 'select' && node.props.name === 'effort')
  assert.equal(connectionEffort.props.value, 'xhigh')
  assert.match(drawer().find(node => node.props.role === 'status').children.join(' '), /gemini-4-carbon.*xhigh.*模型默认/)
  connectionEffort.props.onChange({ target: { value: 'high' } })
  assert.ok(!drawer().find(node => node.props.role === 'status'))
})

test('discovery without known effort levels leaves manual overrides and choices alone', async t => {
  const { select, note } = await antigravityEditor(t, {
    model: 'custom', effort: 'xhigh', reasoningEffort: 'max', models: [{ id: 'custom', efforts: [] }],
  })
  assert.equal(note('alert'), '')
  assert.equal(note('status'), '')
  assert.equal(select('reasoningEffort').props.value, 'max')
  assert.equal(select('reasoningEffort').children.length, 6)
})

test('only the search shortcut passes its query as an initial group title', () => {
  const { dock } = commanderFixture()
  const search = () => dock().find(node => node.type === 'input')
  search().props.onChange({ target: { value: 'New project' } })
  const form = () => dock().find(node => node.type?.name === 'CreateRoom')
  search().props.onKeyDown({ key: 'Enter', nativeEvent: {}, preventDefault() {} })
  assert.equal(form().props.initialTitle, 'New project')
  form().props.close()
  dock().button('Bot').props.onClick()
  dock().button('新建群聊或 Bot').props.onClick()
  dock().button('创建群聊').props.onClick()
  assert.equal(form().props.initialTitle, undefined)
  form().props.close()
  dock().button('群聊').props.onClick()
  assert.equal(search().props.value, 'New project')
  dock().button('清除搜索').props.onClick()
  assert.equal(search().props.value, '')
})

test('a linked CLI Bot has separate chat and edit actions and probing never asserts login', async () => {
  const { dock, render } = commanderFixture()
  dock().button('CLI 连接').props.onClick()
  const panel = dock().find(node => node.type?.name === 'CliConnections')
  const calls = []
  const drawer = render({ ...panel, props: { ...panel.props,
    openChat: bot => calls.push(['chat', bot.id]), editBot: bot => calls.push(['edit', bot.id]),
    run: async () => ({ availability: { status: 'available' } }),
  } })
  assert.ok(drawer().find(node => node.children.includes('尚未手动检测程序位置')))
  await drawer().button('检测').props.onClick()
  assert.ok(drawer().find(node => node.children.includes('可执行 · 登录待确认')))
  const actions = drawer().find(node => node.props.className === 'dshc-cli-linked').children.filter(node => node.type === 'button')
  assert.deepEqual(actions.map(node => node.children[0]), ['打开私聊', '编辑'])
  actions.forEach(node => node.props.onClick())
  assert.deepEqual(calls, [['chat', 'two'], ['edit', 'two']])
})

function assistantFixture(t, props = {}, options) {
  const { dock, render } = commanderFixture(options)
  dock().button('新建群聊或 Bot').props.onClick()
  const add = dock().button('添加本机助手')
  assert.ok(add, 'local assistants are first class in the + menu')
  add.props.onClick()
  const picker = dock().find(node => node.type?.name === 'AssistantPicker')
  const calls = []
  const requests = []
  const bot = { id: 'new', connectionId: 'saved2', kind: 'cli', modelName: 'Codex', agentId: 'cx' }
  const run = async (action, data) => { calls.push([action, data]); return { bot } }
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    requests.push([url, options.body && JSON.parse(options.body)])
    return { ok: true, json: async () => url.endsWith('/assistant-setup')
      ? { agents: [{ id: 'cx', status: 'available' }, { id: 'oc', status: 'available' }] }
      : url.endsWith('-preview') ? { status: 'ready', prompt: 'fixed greeting', trialId: 'ticket' } : { status: 'success' } }
  })
  const view = render({ ...picker, props: { ...picker.props, run, ...props } })
  const load = async () => {
    view().effects.forEach(effect => effect())
    await new Promise(resolve => setImmediate(resolve))
  }
  return { view, calls, requests, bot, load, render }
}

test('assistant picker reuses existing Bots, offers other tools and adds without fields or a live call', async t => {
  const { view, calls, requests, load } = assistantFixture(t)
  await load()
  assert.ok(view().button('Writer-OpenCode 的更多操作'))
  assert.ok(view().find(node => node.props.type === 'search'))
  assert.ok(view().find(node => node.type === 'details' && !node.props.open))
  const add = view().button('添加')
  await Promise.all([add.props.onClick(), add.props.onClick()])
  assert.deepEqual(calls, [['assistant-add', { agentId: 'cx' }]])
  assert.ok(view().button('试聊一句'))
  assert.deepEqual(requests, [['/conductor/native/assistant-setup', { lang: 'zh' }]])
})

test('assistant trial requires explicit confirmation of the preview, never forwards a room or draft', async t => {
  const { view, requests, load, render } = assistantFixture(t)
  await load()
  await view().button('添加').props.onClick()
  view().button('试聊一句').props.onClick()
  const trial = render(view().find(node => node.type?.name === 'AssistantTrial'))
  trial().effects.forEach(effect => effect())
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(requests.length, 2)
  assert.ok(trial().find(node => node.children.includes('fixed greeting')))
  const send = trial().button('确认发送')
  await Promise.all([send.props.onClick(), send.props.onClick()])
  assert.deepEqual(requests.slice(1), [
    ['/conductor/native/assistant-trial-preview', { botId: 'new', connectionId: 'saved2', lang: 'zh' }],
    ['/conductor/native/assistant-trial', { botId: 'new', connectionId: 'saved2', trialId: 'ticket', confirmed: true }],
  ])
  assert.ok(trial().find(node => node.children.includes('试聊成功')))
})

test('assistant picker distinguishes a group draft from an immediate membership change', async t => {
  let selected
  const draft = assistantFixture(t, { selectedIds: [], close: bot => { selected = bot } })
  await draft.load()
  await draft.view().button('选入').props.onClick()
  assert.equal(selected.id, 'two')
  assert.deepEqual(draft.calls, [])
  const group = assistantFixture(t, { room: { id: 'abc', title: '群', members: [], projectEpoch: 3 }, selectedIds: [] })
  await group.load()
  await group.view().button('加入本群').props.onClick()
  assert.deepEqual(group.calls, [['members', { roomId: 'abc', expectedEpoch: 3, ids: ['two'] }]])
})

test('local setup searches by binary and requires choosing a concrete program when several are found', async t => {
  const { view, load, calls } = assistantFixture(t, {
    cliAgents: [{ id: 'antigravity', name: 'Antigravity CLI', bin: 'agy' }, { id: 'codex', name: 'Codex' }],
    bots: [], connections: [],
  })
  const candidates = [
    { source: 'path', label: 'PATH', executable: '/usr/bin/agy' },
    { source: 'user', label: 'Local', executable: '/home/me/.local/bin/agy' },
  ]
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({
    agents: [{ id: 'antigravity', status: 'available', candidates, incomplete: true }],
  }) }))
  await load()
  const search = view().find(node => node.props.type === 'search')
  search.props.onChange({ target: { value: 'AGY' } })
  assert.equal(view().all(node => node.props.className === 'dshc-setup-row').length, 1)
  assert.equal(view().button('添加 Antigravity CLI'), undefined)
  assert.ok(view().find(node => node.children.includes('部分位置未能检查，已找到的程序仍可使用。')))
  assert.deepEqual(calls, [])
  const paths = view().find(node => node.props.className === 'dshc-setup-paths')
  await paths.children.at(-1).props.onClick()
  assert.deepEqual(calls, [['assistant-add', { agentId: 'antigravity', executable: candidates[1].executable }]])
})

test('recovery shows the old and new location before changing just one connection', async t => {
  const connection = { id: 'saved', agentId: 'codex', name: 'Studio', executable: '/old/codex', timeoutMinutes: 60 }
  const bot = { id: 'writer', kind: 'cli', agentId: 'codex', connectionId: connection.id, name: 'Writer' }
  const calls = []
  const { view, load } = assistantFixture(t, {
    cliAgents: [{ id: 'codex', name: 'Codex' }], bots: [bot], connections: [connection], showMonitor: true,
    run: async (action, data) => {
      calls.push([action, data])
      return { connection: { ...connection, executable: data.executable } }
    },
  })
  const executable = '/Applications/Codex.app/Contents/Resources/codex'
  t.mock.method(globalThis, 'fetch', async url => ({ ok: true, json: async () => url.endsWith('cli-check')
    ? { availability: { status: 'missing' } }
    : { agents: [{ id: 'codex', status: 'available', candidates: [{ source: 'app', label: 'App', executable }] }] } }))
  await load()
  const choose = () => view().find(node => node.props.className === 'dshc-setup-paths').children.at(-1).props.onClick()
  assert.equal(view().button('试聊一句'), undefined)
  choose()
  assert.ok(view().find(node => node.children.includes(connection.executable)))
  assert.ok(view().find(node => node.children.includes(executable)))
  view().button('取消').props.onClick()
  assert.deepEqual(calls, [])
  choose()
  await view().button('确认更换').props.onClick()
  assert.deepEqual(calls, [['cli-relink', { id: 'saved', agentId: connection.agentId, botId: bot.id,
    executable, expectedExecutable: connection.executable, confirmed: true }]])
  assert.ok(!view().find(node => node.children.includes('已更新程序位置')))
  connection.executable = executable
  assert.ok(view().find(node => node.children.includes('已更新程序位置')))
  connection.executable = '/other/codex'
  assert.ok(!view().find(node => node.children.includes('已更新程序位置')))
})

test('a pending program confirmation is discarded when a Bot moves to another same-named connection', async t => {
  const a = { id: 'a', name: 'Studio', agentId: 'cx', executable: '' }
  const b = { ...a, id: 'b', agentId: 'oc' }
  const writer = { id: 'writer', kind: 'cli', name: 'Writer', connectionId: a.id }
  const reviewer = { id: 'reviewer', kind: 'cli', name: 'Reviewer', connectionId: b.id }
  const { view, load, calls } = assistantFixture(t, {
    bots: [writer, reviewer], connections: [a, b], showMonitor: true, monitorBot: writer,
  })
  await load()
  const choose = value => view().find(node => node.type === 'form').props.onSubmit({
    preventDefault() {}, currentTarget: { elements: { executable: { value } } },
  })
  choose('/mock/codex')
  assert.ok(view().button('确认更换'))
  view().button('Writer 的更多操作').props.onClick()
  view().button('修改昵称和分工').props.onClick()
  writer.connectionId = b.id
  view().find(node => node.type?.name === 'BotForm').props.close()
  assert.equal(view().button('确认更换'), undefined)
  await load()
  assert.ok(view().find(node => node.children.includes('连接已变更，请重新选择')))
  writer.connectionId = a.id
  assert.equal(view().button('确认更换'), undefined)
  choose('/mock/codex')
  a.executable = '/other/codex'
  assert.equal(view().button('确认更换'), undefined)
  assert.deepEqual(calls, [])
})

test('trial history is scoped to the tested Bot, connection and launch settings, never a background ping', async t => {
  const connection = { id: 'saved', agentId: 'oc', name: 'Studio', executable: '', model: 'lite' }
  const bot = { id: 'one', kind: 'cli', agentId: 'oc', connectionId: 'saved', name: 'Writer' }
  const { view, load, render, requests } = assistantFixture(t, { bots: [bot], connections: [connection], showMonitor: true })
  await load()
  assert.ok(view().find(node => node.children.includes('本次未试聊')))
  view().button('试聊一句').props.onClick()
  const trial = render(view().find(node => node.type?.name === 'AssistantTrial'))
  trial().effects.forEach(effect => effect())
  await new Promise(resolve => setImmediate(resolve))
  await trial().button('确认发送').props.onClick()
  trial().button('完成').props.onClick()
  assert.ok(view().find(node => node.children.some(text => typeof text === 'string' && text.startsWith('试聊成功 ·'))))
  connection.model = 'pro'
  assert.ok(view().find(node => node.children.includes('本次未试聊')))
  assert.equal(requests.filter(([path]) => path.endsWith('/assistant-trial')).length, 1)
})

test('assistant entry remains available with saved connections, closing preserves a model draft', () => {
  const { dock, render } = commanderFixture()
  dock().button('新建群聊或 Bot').props.onClick()
  dock().button('创建 Bot').props.onClick()
  const form = render(dock().find(node => node.type?.name === 'BotForm'))
  const input = () => form().find(node => node.props.maxLength === 40)
  input().props.onChange({ target: { value: '草稿' } })
  form().button('添加本机助手').props.onClick()
  form().find(node => node.type?.name === 'AssistantPicker').props.close()
  assert.equal(input().props.value, '草稿')
  assert.ok(form().find(node => node.type === 'details'))
  assert.equal(form().find(node => node.children.includes('Bot 类型')), undefined)
})

test('assistant add aborts on close, including an ignored late server response', async t => {
  let signal, finish
  const closes = []
  const { view, load } = assistantFixture(t, {
    room: { id: 'group', members: [], title: 'Review', projectEpoch: 1 },
    run: (_action, _data, requested) => {
      signal = requested
      return new Promise(resolve => { finish = resolve })
    },
    close: bot => closes.push(bot?.id),
  })
  await load()
  const result = view().button('添加 Codex').props.onClick()
  view().find(node => node.type?.name === 'Dialog').props.close()
  assert.equal(signal?.aborted, true)
  finish({ bot: { id: 'late' } })
  await result
  assert.deepEqual(closes, [undefined])
})

test('setup previews a trusted per-tool request, only opens a DSH draft and never sends or adds', async t => {
  const drafts = []
  const { view, load, calls, requests } = assistantFixture(t, {
    cliAgents: [{ id: 'antigravity', name: 'Antigravity CLI', bin: 'agy' }], bots: [], connections: [],
    host: { uiWorkspace: { startSession: (...args) => drafts.push(args) } },
  })
  await load()
  assert.equal(view().all(node => node.type?.name === 'Dialog').length, 1)
  view().button('帮我接入').props.onClick()
  assert.equal(view().all(node => node.type?.name === 'Dialog').length, 1)
  assert.deepEqual(drafts, [])
  assert.ok(!view().find(node => node.type === 'details').props.open)
  const text = view().find(node => node.type === 'blockquote').children[0]
  assert.match(text, /Antigravity CLI/)
  assert.match(text, /已安装/)
  assert.match(text, /等待我确认/)
  assert.match(text, /不要直接安装/)
  assert.match(text, /凭证/)
  await view().button('在 DSH 中填写').props.onClick()
  assert.deepEqual(drafts, [[undefined, { prompt: text, whenDraftExists: 'append' }]])
  assert.deepEqual(calls, [])
  assert.deepEqual(requests, [['/conductor/native/assistant-setup', { lang: 'zh' }]])
})

test('on return to the picker a recheck offers the same tool in place without adding it', async t => {
  const { view, calls } = assistantFixture(t, {
    cliAgents: [{ id: 'omp', name: 'Oh My Pi' }], bots: [], connections: [],
  })
  const prev = globalThis.window
  const win = globalThis.window = new EventTarget()
  t.after(() => { if (prev === undefined) delete globalThis.window; else globalThis.window = prev })
  let checks = 0
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url, '/conductor/native/assistant-setup')
    const status = ++checks === 1 ? 'missing' : 'available'
    return { ok: true, json: async () => ({ agents: [{ id: 'omp', status }] }) }
  })
  const cleanup = view().effects.map(effect => effect())
  await new Promise(resolve => setImmediate(resolve))
  view().button('帮我接入').props.onClick()
  assert.ok(view().button('复制请求'))
  win.dispatchEvent(new Event('focus'))
  win.dispatchEvent(new Event('focus'))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(checks, 2)
  assert.deepEqual(calls, [])
  assert.equal(view().button('复制请求'), undefined)
  assert.ok(view().find(node => node.children.includes('已找到 Oh My Pi')))
  await view().button('添加').props.onClick()
  assert.deepEqual(calls, [['assistant-add', { agentId: 'omp' }]])
  cleanup.forEach(stop => stop?.())
  win.dispatchEvent(new Event('focus'))
  assert.equal(checks, 2)
})

test('setup supports copying and falls back to manual selection without a DSH draft provider', async t => {
  const { view, load, calls } = assistantFixture(t, {
    cliAgents: [{ id: 'omp', name: 'Oh My Pi' }], host: {}, bots: [], connections: [],
  })
  await load()
  view().button('帮我接入').props.onClick()
  assert.equal(view().button('在 DSH 中填写'), undefined)
  assert.match(view().find(node => node.type === 'blockquote').children[0], /Oh My Pi/)
  await view().button('复制请求').props.onClick()
  assert.ok(view().find(node => node.props.role === 'alert'))
  assert.deepEqual(calls, [])
})

test('assistant location uses only the desktop path bridge and never uploads a file or saves on selection', async t => {
  const { view, load, calls, render } = assistantFixture(t, {
    cliAgents: [{ id: 'opencode', name: 'OpenCode', bin: 'opencode' }], bots: [], connections: [],
  })
  await load()
  const path = view().find(node => node.props.name === 'executable')
  assert.ok(path)
  assert.equal(view().button('选择程序文件'), undefined)
  const file = { name: 'opencode' }
  const original = globalThis.__DSH_HOST_PATHS__
  t.after(() => {
    if (original === undefined) delete globalThis.__DSH_HOST_PATHS__
    else globalThis.__DSH_HOST_PATHS__ = original
  })
  globalThis.__DSH_HOST_PATHS__ = { pathFor: selected => selected === file ? '/Applications/Local Tool/opencode' : '' }
  const picker = render(view().find(node => node.type?.name === 'ProgramChooser'))
  assert.ok(picker().button('选择程序文件'))
  const field = picker().find(node => node.props.type === 'file')
  assert.equal(field.props.name, undefined)
  const currentTarget = { files: [file], value: 'C:\\fakepath\\opencode' }
  field.props.onChange({ currentTarget })
  assert.equal(currentTarget.value, '')
  assert.equal(view().find(node => node.props.name === 'executable').props.value, '/Applications/Local Tool/opencode')
  assert.deepEqual(calls, [])
  field.props.onChange({ currentTarget: { files: [{}], value: '' } })
  assert.equal(view().find(node => node.props.name === 'executable').props.value, '/Applications/Local Tool/opencode')
  assert.ok(picker().find(node => node.props.role === 'alert'))
})

test('assistant reuses the exact connection when creating another role and preserves other settings', async t => {
  const { view, load, calls } = assistantFixture(t)
  await load()
  view().button('Writer-OpenCode 的更多操作').props.onClick()
  view().button('再建一位').props.onClick()
  const form = view().find(node => node.type === 'form')
  await form.props.onSubmit({ preventDefault() {}, currentTarget: { elements: { nickname: { value: ' 小测 ' } } } })
  assert.deepEqual(calls[0].slice(0, 2), ['assistant-add', { agentId: 'oc', connectionId: 'saved', nickname: '小测', another: true }])
})

test('assistant can start the first group with the new bot already selected and no automatic supervisor', async t => {
  const { view, bot, load, calls, render } = assistantFixture(t, { rooms: [] })
  await load()
  await view().button('添加').props.onClick()
  view().button('加入群聊').props.onClick()
  view().button('创建群聊').props.onClick()
  const draft = view().find(node => node.type?.name === 'CreateRoom')
  assert.ok(draft)
  const form = render({ ...draft, props: { ...draft.props, bots: [bot] } })
  assert.deepEqual(form().find(node => node.type?.name === 'BotPicker').props.selected, [bot.id])
  assert.equal(calls.length, 1)
  draft.props.close()
  assert.ok(view().button('打开私聊'))
  assert.equal(calls.length, 1)
})
