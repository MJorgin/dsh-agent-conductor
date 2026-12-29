import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  .replace('function apply(ctx) {', `window.reply = {
      RoomReplyCell, roundListeners, roundFeeds,
      navigate: next => { navigation = next },
    }
    t = (key, vars) => interpolate(key, vars)
    function apply(ctx) {`)

// Exercise the actual store subscriptions and snapshot identities. Counting
// notifications and mounted cards is deterministic even on a busy CI worker.
function fixture() {
  let factory, hooks, cursor, effects, stores
  const window = { innerWidth: 800, innerHeight: 600, __ModuleLoader__: { load: spec => { factory = spec.factory } } }
  new Function('window', source)(window)
  const anchor = { getBoundingClientRect: () => ({ right: 40, top: 10 }) }
  const panel = Object.assign(new EventTarget(), {
    style: {}, offsetWidth: 300, offsetHeight: 400,
    showPopover({ source }) { this.trigger = source },
  })
  const react = {
    createElement(type, props, ...children) {
      if (props?.ref) props.ref.current = type === 'button' ? anchor : panel
      return { type, props: props || {}, children }
    },
    useState(initial) {
      const index = cursor++, state = hooks
      if (!(index in state)) state[index] = initial
      return [state[index], value => { state[index] = value }]
    },
    useRef: current => hooks[cursor++] ??= { current },
    useSyncExternalStore(subscribe, read) {
      const value = read()
      stores.push({ value, read, unsubscribe: subscribe(() => {}) })
      return value
    },
    useEffect: effect => effects.push(effect),
  }
  factory(name => name === 'react' ? react : { MarkdownText: 'markdown' })
  const draw = ({ type, props }, state = []) => {
    hooks = state
    cursor = 0
    effects = []
    stores = []
    const tree = type(props)
    const cleanups = [...stores.map(store => store.unsubscribe), ...effects.map(run => run())]
    const find = (name, node) => node?.type?.name === name || node?.type === name
      ? node : node?.children?.map(child => find(name, child)).find(Boolean)
    return { find: name => find(name, tree), stores, dispose: () => cleanups.forEach(stop => stop?.()) }
  }
  const room = { id: 'one', projectEpoch: 'p', members: [{ id: 'bee', name: 'Bee' }] }
  const nav = { rooms: [room], directs: [{ id: 'dm', bot: room.members[0] }] }
  const reply = (marker = 'bee:p', status = 'done', sessionId = 'one') => draw({ type: window.reply.RoomReplyCell,
    props: { sessionId, node: { data: { status, blocks: [{ kind: 'text', text: '[conductor-bot:' + marker + ']: #\n\n**Bee**\n\nReply' }] } } } })
  window.reply.navigate(nav)
  return { ...window.reply, room, nav, reply, draw, panel, anchor }
}

test('only settled deliveries in the current project subscribe to round changes', () => {
  const { reply, roundListeners } = fixture()
  const rows = [reply(), reply('bee:p:d', 'running'), reply('bee:old:d'), reply('bee:p:d', 'done', 'dm')]
  assert.equal(roundListeners.size, 0)
  rows.push(reply('bee:p:d'))
  assert.equal(roundListeners.size, 1)
  rows.forEach(row => row.dispose())
  assert.equal(roundListeners.size, 0)
})

test('the history avatar mounts live progress on demand and releases it on native dismissal', () => {
  const { reply, draw, roundListeners, roundFeeds, panel, anchor } = fixture()
  const avatar = reply().find('ReplyAvatar')
  const state = []
  const closed = draw(avatar, state)
  assert.equal(closed.find('section'), undefined)
  assert.equal(roundListeners.size, 0)
  closed.find('button').props.onClick()
  closed.dispose()
  const round = { targets: [{ id: 'bee', status: 'running' }] }
  roundFeeds.set('one', { epoch: 'p', round })
  const open = draw(avatar, state)
  assert.equal(open.find('MemberProgress').props.round, round)
  assert.equal(open.find('button').props['aria-expanded'], true)
  assert.equal(panel.trigger, anchor)
  assert.equal(roundListeners.size, 1)
  panel.dispatchEvent(Object.assign(new Event('toggle'), { newState: 'closed' }))
  open.dispose()
  assert.equal(draw(avatar, state).find('section'), undefined)
  assert.equal(roundListeners.size, 0)
})

test('messages share a room snapshot across preview changes but notice access and identity changes', () => {
  const { reply, navigate, room, nav } = fixture()
  const { read, value } = reply().stores[0]
  assert.equal(reply().stores[0].value, value)
  navigate({ ...nav, rooms: [{ id: 'other' }, { ...room, updatedAt: 42, preview: 'new' }] })
  assert.equal(read(), value)
  for (const change of [{ attention: 'delivery' }, { title: 'Different' }, { members: [] }, { projectEpoch: 'q' }]) {
    navigate({ ...nav, rooms: [{ ...room, ...change }] })
    assert.notEqual(read(), value)
  }
})
