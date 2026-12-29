import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setImmediate } from 'node:timers/promises'
import { test } from 'node:test'

// Drive the packaged components with separate navigation and active-room
// snapshots. The header publishes the real feed consumed by the message cells.
const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  .replace('function apply(ctx) {', `window.roots = { RoomHeader, RoomReplyCell }
    navigation.rooms = [window.room]
    navigation.directs = [{ id: 'dm', bot: window.room.members[0] }]
    roomDrawers.set(window.room.id, request => window.opened.push(request))
    useNativeData = () => ({ data: { room: window.details } })
    t = (key, vars) => interpolate(COPY.zh[key] ?? key, vars)
    function apply(ctx) {`)
const body = 'First paragraph\n\nOriginal second'
const message = (marker = 'lead:p:d1') => '[conductor-bot:' + marker + ']: #\n\n**Lead**\n\n' + body
const nodes = node => node && typeof node === 'object' ? [node, ...node.children.flatMap(nodes)] : []
const text = node => typeof node === 'string' ? node : (node?.children || []).map(text).join('')

function fixture() {
  const room = { id: 'room', leadId: 'lead', title: 'Test', projectEpoch: 'p',
    members: ['lead', 'editor', 'tester'].map(id => ({ id, name: id })) }
  const tasks = [
    { id: 'a', memberId: 'editor', goal: 'Edit', status: 'done', summary: 'Ready', reviewMode: 'suggest', reviewStatus: 'suggested' },
    { id: 'b', memberId: 'tester', goal: 'Check', status: 'failed' },
  ]
  const delivery = { key: 'r1', coordinatorId: 'lead', deliveryId: 'd1', tasks }
  const details = { ...room, workerCwd: '/tmp/group', work: tasks, linkedReviews: [], recentDeliveries: [delivery],
    latestRound: { ...delivery, targets: [{ id: 'lead', status: 'done', summary: 'Summary' }] } }
  const host = { get: () => undefined }
  const requests = [], opened = [], clipboard = []
  const fetch = async (url, options) => {
    const action = url.split('/').at(-1)
    const pending = action === 'review-content' ? Promise.withResolvers() : undefined
    requests.push({ action, data: JSON.parse(options.body), pending, signal: options.signal })
    return { ok: true, json: async () => pending ? pending.promise : { ok: true } }
  }
  let module, state, cursor
  const window = { room, details, opened, __ModuleLoader__: { load: spec => { module = spec } } }
  new Function('window', 'fetch', 'navigator', source)(window, fetch, { clipboard: { writeText: async value => clipboard.push(value) } })
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useSyncExternalStore: (_, read) => read(),
    useState(initial) {
      const i = cursor++, current = state
      if (!(i in current)) current[i] = initial
      return [current[i], value => { current[i] = typeof value === 'function' ? value(current[i]) : value }]
    },
    useRef: initial => state[cursor++] ??= { current: initial },
    useEffect(effect, deps) {
      const i = cursor++
      if (state[i] && deps?.every((value, index) => Object.is(state[i].deps[index], value))) return
      state[i]?.cleanup?.()
      state[i] = { deps, cleanup: effect() }
    },
  }
  module.factory(id => id === 'react' ? react : { MarkdownText: 'markdown' })
  const mount = (component, props, hooks = []) => {
    cursor = 0
    state = hooks
    const root = component(props)
    const tree = nodes(root)
    return {
      root, text: text(root), find: predicate => tree.find(predicate),
      child: name => tree.find(node => node.type?.name === name),
      button: label => tree.find(node => node.type === 'button' && text(node) === label),
      card: tree.find(node => node.type?.name === 'DeliveryCard'),
    }
  }
  const { RoomHeader, RoomReplyCell } = window.roots
  const header = () => mount(RoomHeader, { host, sessionId: room.id })
  const reply = (value = message(), status = 'done', sessionId = room.id) => mount(RoomReplyCell, {
    host, sessionId, original: 'original', node: { data: { status, blocks: [{ kind: 'text', text: value }] } },
  })
  const render = (node, hooks) => mount(node.type, node.props, hooks)
  const avatar = id => render(header().find(node => node.type?.name === 'ReplyAvatar' && node.props.bot.id === id))
  return { room, details, requests, opened, clipboard, header, reply, render, avatar }
}

test('multi-mention progress ignores previous assignments and distinguishes replies from failed deliveries', () => {
  const { details, header, avatar, render, opened } = fixture()
  details.latestRound = { key: 'r2', targets: [{ id: 'editor', status: 'done', summary: 'This reply' },
    { id: 'tester', status: 'running' }], tasks: [] }
  assert.match(header().text, /本轮已回 1\/2/)
  assert.doesNotMatch(header().text, /本轮交回/)
  const progress = id => render(avatar(id).child('MemberProgress')).text
  assert.match(progress('editor'), /本次点名.*已回复.*This reply/)
  assert.doesNotMatch(progress('editor'), /Edit|Ready/)
  assert.match(progress('lead'), /本轮未参与/)
  assert.equal(avatar('tester').find(node => node.props['aria-haspopup'] === 'dialog').props['data-progress'], 'running')
  details.latestRound.targets[1].status = 'failed'
  assert.match(progress('tester'), /回复失败/)
  avatar('tester').button('查看本轮投递').props.onClick()
  assert.equal(opened.at(-1).panel, 'deliveries')
  assert.equal(opened.at(-1).sourceEpoch, 'p')
})

test('delegated progress carries the task status and links to the chosen member’s receipt', () => {
  const { header, avatar, render, opened } = fixture()
  assert.match(header().text, /本轮交回 1\/2/)
  assert.match(render(avatar('lead').child('MemberProgress')).text, /主管汇总.*Summary/)
  const editor = avatar('editor')
  assert.match(render(editor.child('MemberProgress')).text, /本轮分工.*建议修改.*Edit.*Ready/)
  editor.button('查看分工').props.onClick()
  assert.equal(opened.at(-1).panel, 'work')
  assert.equal(opened.at(-1).draftSource.taskId, 'a')
})

test('only a matching, settled coordinator block renders a card; identical ordinary replies remain reviewable', async () => {
  const { room, header, reply, render, requests } = fixture()
  room.leadId = 'tester' // current supervisor is not the supervisor of r1
  header()
  const card = render(reply().card)
  assert.equal(card.find(node => node.type === 'markdown').props.text, body)
  assert.match(card.text, /本轮回执 1\/2/)
  assert.match(card.text, /本轮有未完成的分工/)
  await card.button('确认此版').props.onClick()
  assert.deepEqual(requests.map(item => [item.action, item.data]), [['review-confirm', {
    roomId: 'room', expectedEpoch: 'p', roundKey: 'r1', deliveryId: 'd1', version: 1,
  }]])
  for (const other of [reply(message('editor:p:d1')), reply(message(), 'running'), reply(message(), 'done', 'dm')]) {
    assert.ok(!other.card)
  }
  const ordinary = reply(message('lead:p'))
  assert.ok(!ordinary.card)
  assert.ok(ordinary.button('审校此稿'))
  const archived = reply(message('lead:previous:d1'))
  assert.ok(!archived.card)
  assert.match(archived.text, /历史记录.*只读/)
  assert.ok(!archived.button('审校此稿'))
  room.projectEpoch = 'next'
  assert.ok(!reply(message('lead:next:d1')).card)
})

test('a late manuscript response cannot replace the selected version or enable confirmation while loading', async () => {
  const { details, header, reply, render, requests, clipboard } = fixture()
  const review = { id: 'draft', roundKey: 'r1', deliveryId: 'd1', version: 2, changedId: 'second' }
  details.linkedReviews = [{ id: 'other', roundKey: 'r2', deliveryId: 'd2', version: 4 }, review]
  const hooks = []
  const draw = () => render(reply().card, hooks)
  header()
  assert.ok(draw().button('确认此版').props.disabled)
  assert.deepEqual(requests[0].data, { roomId: 'room', expectedEpoch: 'p', reviewId: 'draft', version: 2 })
  review.version = 3
  header()
  assert.ok(draw().button('确认此版').props.disabled)
  assert.equal(requests[0].signal.aborted, true)
  const complete = async (request, content) => {
    request.pending.resolve({ ...request.data, paragraphs: [{ id: 'first', text: 'First paragraph' },
      { id: 'second', text: content, undo: { text: 'Original second', noteId: 'note', revision: 2 } }] })
    await setImmediate()
  }
  await complete(requests[1], 'Current')
  await complete(requests[0], 'Stale')
  assert.equal(draw().find(node => node.type === 'markdown').props.text, 'First paragraph\n\nCurrent')
  assert.ok(draw().button('撤回这次修改'))
  await draw().button('确认此版').props.onClick()
  assert.equal(requests.at(-1).action, 'review-confirm')
  assert.deepEqual(requests.at(-1).data, { roomId: 'room', expectedEpoch: 'p', reviewId: 'draft', version: 3 })
  review.confirmedVersion = 3
  header()
  await draw().button('复制文案').props.onClick()
  assert.deepEqual(clipboard, ['First paragraph\n\nCurrent'])
})

test('older deliveries retain the linked review action and never open a duplicate draft', () => {
  const { details, header, reply, opened } = fixture()
  assert.ok(!reply().button('审校此稿'))
  details.recentDeliveries = []
  details.linkedReviews = [{ id: 'draft', roundKey: 'r1', deliveryId: 'd1', version: 2 }]
  header()
  assert.ok(!reply().card)
  assert.ok(!reply().button('审校此稿'))
  reply().button('查看审校稿 · v2').props.onClick()
  assert.equal(opened.at(-1).draftSource.roundKey, 'r1')
  assert.ok(!reply(message('lead:old:d1')).button('查看审校稿 · v2'))
})
