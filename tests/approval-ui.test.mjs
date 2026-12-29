import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  .replace('function apply(ctx) {', 'window.render = ApprovalCard; function apply(ctx) {')

function card({ live = {}, args = '{"text":"<img src=x>"}', legacy = false } = {}) {
  const entry = { id: 'one', roomId: 'group', projectEpoch: 'p', botName: 'Bot', sessionId: 'worker', callId: 'call', toolName: 'demo', args }
  const decisions = [], opened = [], requests = [], cleanups = []
  const pending = { kind: 'approval', answerable: true, sessionId: 'worker', toolName: 'demo', callId: 'call',
    answer: outcome => decisions.push(outcome), displayReason: { en: 'check' }, ...live }
  const snapshot = new Map([['worker', pending]])
  const host = {
    get: name => name === 'uiSession' && !legacy ? { pendingInteractions: { getSnapshot: () => snapshot } } : undefined,
    uiWorkspace: { openSession: id => opened.push(id) }, locale: { resolveText: text => text.en },
  }
  const react = {
    createElement: (type, props, ...children) => ({ type, props, children: children.filter(Boolean) }),
    useState: value => [value, () => {}], useRef: current => ({ current }),
    useSyncExternalStore: (_, read) => read(), useEffect: fn => cleanups.push(fn()),
  }
  const window = { __ModuleLoader__: { load: module => module.factory(() => react) } }
  const current = { approvals: [entry] }
  new Function('window', 'fetch', source)(window, async (url, init) => {
    requests.push([url, JSON.parse(init.body)])
    return { ok: true, json: async () => current }
  })
  const root = window.render({ host, entry })
  const buttons = root.children.find(node => node.type === 'footer').children
  const click = label => buttons.find(button => button.children[0] === label).props.onClick()
  return { root, buttons, click, decisions, requests, opened, current, pending, snapshot, unmount: () => cleanups.forEach(fn => fn()) }
}

test('an approval only answers the matching DSH interaction once, after a fresh owner read', async () => {
  for (const [label, outcome] of [['允许一次', 'allowed-once'], ['拒绝', 'rejected']]) {
    const ui = card()
    assert.equal(ui.root.props['data-question-id'], 'one')
    assert.deepEqual(ui.root.children.find(item => item.type === 'pre').children, ['{"text":"<img src=x>"}'])
    assert.deepEqual(ui.root.children.find(item => item.type === 'p').children, ['check'])
    assert.deepEqual(ui.decisions, [])
    await Promise.all([ui.click(label), ui.click(label)])
    assert.deepEqual(ui.requests, [['/conductor/native/questions', { roomId: 'group', expectedEpoch: 'p' }]])
    assert.deepEqual(ui.decisions, [outcome])
  }
})

test('no inline approval on incomplete details, other calls, withdrawn prompts or older hosts', async () => {
  for (const options of [{ args: '' }, { legacy: true }, ...[
    { kind: 'question' }, { answerable: false }, { sessionId: 'other' }, { callId: 'old' }, { toolName: 'other' },
  ].map(live => ({ live }))]) {
    const ui = card(options)
    assert.equal(ui.buttons.length, 1)
    await ui.click('在 DSH 中查看')
    assert.deepEqual(ui.opened, ['worker'])
    assert.deepEqual(ui.decisions, [])
  }
})

test('switching chats, a superseding request or a decision in another window discards an in-flight click', async () => {
  for (const change of [ui => ui.unmount(), ui => { ui.pending.answerable = false },
    ui => ui.snapshot.set('worker', { ...ui.pending }), ui => { ui.current.approvals = [] },
    ui => { ui.current.approvals = [{ ...ui.current.approvals[0], id: 'two' }] }]) {
    const ui = card()
    const click = ui.click('允许一次')
    change(ui)
    await click
    assert.deepEqual(ui.decisions, [])
  }
})
