import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { test } from 'node:test'
import { createNativeGroups } from '../conductor-native.js'

function fixture(t, options = {}) {
  const root = mkdtempSync(join(tmpdir(), 'conductor-navigation-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const file = join(root, 'rooms.json')
  const bots = [{ id: 'lead', nickname: '主管', modelName: 'Model' },
    ...['alice', 'bob'].map(id => ({ id, nickname: id, modelName: 'Test', kind: 'cli', connectionId: id }))]
  const archived = { key: 'archived', projectEpoch: 'old', text: 'old input',
    targets: [{ id: 'lead', error: 'old failure' }, { id: 'bob', reply: 'old output' }] }
  const room = { id: 'g', title: 'Group', projectEpoch: 'current', updatedAt: 123,
    leadId: 'lead', members: bots.map(({ id }) => ({ id })), workerCwd: root,
    rounds: [archived, ...(options.rounds || [])], suggestions: options.suggestions }
  writeFileSync(file, JSON.stringify({ rooms: [room], bots, projects: {},
    cliConnections: ['alice', 'bob'].map(id => ({ id, agentId: 'fake' })),
    directs: [{ id: 'private', direct: true, leadId: 'lead', members: [{ id: 'lead' }],
      rounds: [{ text: 'private input', targets: [{ id: 'lead', reply: 'private reply' }] }] }] }))
  const prompts = []
  const open = () => createNativeGroups({ file, controller: () => ({ prompt: input => prompts.push(input) }),
    cli: { agents: [{ id: 'fake' }], run: options.run } })
  const api = open()
  const row = async (client = api) => (await client.command('navigation')).rooms[0]
  const send = async (...inputs) => {
    const messages = inputs.map(([id, text]) => ({ id, role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] }))
    let output = ''
    for await (const part of api.stream({ sessionId: 'g', messages, signal: AbortSignal.timeout(3000) })) {
      if (part.type === 'text-delta') output += part.text
    }
    return output
  }
  return { api, open, row, send, prompts }
}

test('navigation previews follow completion order, survive reload and clear at a project boundary', async t => {
  const slow = Promise.withResolvers()
  const { api, open, row, send } = fixture(t, {
    run: ({ connection }) => connection.id === 'alice' ? slow.promise : '## **First**\n reply',
  })
  assert.equal((await row()).preview, undefined)
  assert.equal((await row()).attention, undefined)
  const response = send(['new', '@alice @bob Read the report'])
  await setImmediate()
  const first = await row()
  assert.equal(first.preview, 'bob：First reply')
  assert.ok(first.updatedAt > 123)
  slow.resolve('[conductor-bot:alice]: #\n\n**Later** reply' + '🐋'.repeat(110))
  assert.match(await response, /Later/)
  const latest = await row(open())
  assert.equal(latest.preview, 'alice：Later reply' + '🐋'.repeat(93))
  assert.ok(latest.updatedAt >= first.updatedAt)
  await api.command('project', { roomId: 'g', workspaceId: '' })
  assert.equal((await row()).preview, undefined)
  assert.doesNotMatch(JSON.stringify(await api.command('navigation')), /old input|old output|private input|private reply|Later/)
})

test('only the latest round offers a retry, but a queued retry can still update the preview', async t => {
  const failure = { key: 'failed', projectEpoch: 'current', text: '@alice Review',
    targets: [{ id: 'alice', name: 'alice-Test', error: 'timed out (private error)', partial: 'partial output' },
      { id: 'lead', reply: 'visible answer', tasks: [{ id: 'job', goal: 'secret assignment' }] }] }
  let runs = 0
  const { api, open, row, send, prompts } = fixture(t, {
    rounds: [failure],
    run: ({ connection }) => {
      if (connection.id === 'bob') return 'new answer'
      runs++
      return 'retried'
    },
    suggestions: [{ id: 'previous', projectEpoch: 'old', botId: 'bob', rule: 'old rule' },
      { id: 'idea', projectEpoch: 'current', botId: 'alice', rule: 'new rule' }] })
  const failed = await row()
  assert.equal(failed.preview, '主管：visible answer')
  assert.equal(failed.attention, 'delivery')
  assert.equal(failed.attentionName, 'alice')
  assert.equal(failed.timedOut, true)
  assert.equal(failed.hasPartial, true)
  assert.ok(failed.attentionId)
  assert.equal(failed.attentionId, (await row()).attentionId)
  assert.equal(failed.attentionId, (await api.command('view', { roomId: 'g' })).room.deliveries[0].attentionId)
  assert.doesNotMatch(JSON.stringify(failed), /private error|partial output|secret assignment|old rule|new rule/)
  assert.equal(runs, 0)
  await api.command('retry', { roomId: 'g' })
  assert.equal(prompts[0].content[0].text, '重试失败投递 failed')
  assert.match(await send(['later', '@bob Follow up']), /new answer/)
  const latest = await row(open())
  assert.equal(latest.preview, 'bob：new answer')
  assert.equal(latest.attention, 'preference')
  assert.equal(latest.attentionId, 'idea')
  assert.equal(latest.hasPartial, undefined)
  assert.match(await send(['failed', failure.text], ['retry', prompts[0].content[0].text]), /retried/)
  assert.equal(runs, 1)
  const suggestion = await row()
  assert.equal(suggestion.preview, 'alice：retried')
  assert.equal(suggestion.attention, 'preference')
  assert.equal(suggestion.attentionId, 'idea')
  assert.equal(suggestion.attentionName, 'alice')
})

test('a pending round or a failure for a removed member never revives an earlier failure', async t => {
  const previous = { key: 'previous', projectEpoch: 'current', targets: [{ id: 'alice', error: 'timeout' }] }
  for (const target of [{ id: 'bob' }, { id: 'removed', error: 'no longer a member' }]) {
    const { api, row } = fixture(t, { rounds: [previous, { key: 'now', projectEpoch: 'current', targets: [target] }] })
    assert.equal((await row()).attention, undefined)
    assert.equal((await api.command('view', { roomId: 'g' })).room.failed, false)
  }
})

test('removing the last failed recipient preserves the receipt without a pending room or retry', async t => {
  const { row, send, api } = fixture(t, { run() { throw Error('timed out') } })
  await send(['first', '@alice Check'])
  const pending = room => {
    const { ConductorDock } = clientFixture(room)
    const tree = ConductorDock({ host: { get() {} }, browse: { pendingOnly: true } })
    const nodes = value => Array.isArray(value) ? value.flatMap(nodes) : value?.children ? [value, ...nodes(value.children)] : []
    return nodes(tree).some(node => node.props?.title === room.title)
  }
  assert.equal(pending(await row()), true)
  await api.command('remove', { roomId: 'g', id: 'alice' })
  const removed = await row()
  assert.equal(removed.attention, undefined)
  assert.equal(pending(removed), false)
  assert.equal(removed.monitor.failed, 0)
  const { room } = await api.command('view', { roomId: 'g' })
  assert.equal(room.failed, false)
  assert.equal(room.monitor.failed, 0)
  assert.equal(room.monitor.rows[0].status, 'failed')
  assert.equal(room.monitor.rows[0].timedOut, true)
  assert.equal(room.monitor.rows[0].historical, true)
  assert.equal(room.monitor.rows[0].attentionId, undefined)
  await assert.rejects(api.command('retry', { roomId: 'g' }), /没有待重试/)
})

test('an open drawer cannot retry a newer failure for the same Bot', async t => {
  const { api, row, send, prompts } = fixture(t, { run: () => { throw Error('timeout') } })
  await send(['first', '@alice First'])
  const first = await row()
  await send(['second', '@alice Second'])
  const second = await row()
  assert.notEqual(first.attentionId, second.attentionId)
  const retry = id => api.command('retry', { roomId: 'g', expectedDeliveryIds: [id] })
  await assert.rejects(retry(first.attentionId), /投递状态已变更/)
  assert.equal(prompts.length, 0)
  await retry(second.attentionId)
  assert.equal(prompts[0].content[0].text, '重试失败投递 second')
})

test('a pending delivery shows only the user-facing text and no host mention IDs', async t => {
  const { row } = fixture(t, { rounds: [{ key: 'pending', projectEpoch: 'current',
    text: '@alice-Test〔alice〕   参考 @[文稿](dsh-session:aGVsbG8)\n\n核查', targets: [{ id: 'alice' }] }] })
  assert.equal((await row()).preview, '@alice-Test 参考 @文稿 核查')
})

function clientFixture(room, directs = []) {
  const react = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useId: () => 'dock', useState: value => [value, () => {}], useRef: current => ({ current }),
    useEffect() {}, useLayoutEffect() {}, useSyncExternalStore: (_, read) => read(),
  }
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
    .replace('function apply(ctx) {', `window.test = { ConductorDock, focusRoomAttention, revealAttention, roomDrawers, questionLists }
      t = key => key
      navigation.rooms = [window.room]
      navigation.directs = window.directs
      useNativeData = () => ({ data: { bots: window.directs.map(item => item.bot) } })
      function apply(ctx) {`)
  const window = { room, directs, __ModuleLoader__: { load: module => module.factory(() => react) } }
  new Function('window', source)(window)
  return window.test
}

test('the pending filter includes only private chats that have an active approval', () => {
  const room = { id: 'g', title: 'Group', members: [], attention: 'approval' }
  const bots = [{ id: 'a', nickname: 'Alice' }, { id: 'b', nickname: 'Bob' }]
  const directs = bots.map(bot => ({ id: 'dm-' + bot.id, bot, hasApproval: bot.id === 'a' }))
  const { ConductorDock } = clientFixture(room, directs)
  const nodes = value => Array.isArray(value) ? value.flatMap(nodes) : value?.children ? [value, ...nodes(value.children)] : []
  const labels = () => nodes(ConductorDock({ host: { get() {} }, browse: { pendingOnly: true } }))
    .filter(node => node.props?.['data-reason'] === 'approval').map(node => node.props['aria-label'])
  assert.deepEqual(labels(), ['Group · 查看审批', 'Alice · 查看审批'])
  directs[0].hasApproval = false
  assert.deepEqual(labels(), ['Group · 查看审批'])
})

test('a committed DSH openSession aborts its own navigation signal but still reveals the pending card', async () => {
  const row = { id: 'g', title: 'Group', members: [], projectEpoch: 'current', attentionId: 'item', attention: 'delivery' }
  const { ConductorDock, roomDrawers, revealAttention } = clientFixture(row)
  const opened = []
  const navigation = new AbortController()
  const host = {
    get: name => name === 'layout' ? { beginNavigation: () => navigation.signal } : undefined,
    uiWorkspace: { openSession(id) { opened.push(id); navigation.abort() } },
  }
  const root = ConductorDock({ host, onNavigate: () => opened.push('navigated') })
  const nodes = value => Array.isArray(value) ? value.flatMap(nodes) : value?.children ? [value, ...nodes(value.children)] : []
  await nodes(root).find(item => item.props?.['data-reason'] === 'delivery').props.onClick()
  roomDrawers.set('g', request => opened.push(request.panel))
  revealAttention('g')
  assert.deepEqual(opened, ['g', 'navigated', 'deliveries'])
})

test('pending jumps wait for the requested session and only reveal a card once', () => {
  const row = { id: 'g', projectEpoch: 'current', attentionId: 'item', attention: 'delivery' }
  const { focusRoomAttention, revealAttention, roomDrawers, questionLists } = clientFixture(row)
  const opened = []
  focusRoomAttention(row)
  roomDrawers.set('other', action => opened.push(action))
  roomDrawers.set('g', action => opened.push(action))
  revealAttention('other')
  assert.deepEqual(opened, [])
  revealAttention('g')
  revealAttention('g')
  assert.deepEqual(opened, [{ panel: 'deliveries', sourceEpoch: 'current', attentionId: 'item' }])
  row.attention = 'preference'
  focusRoomAttention(row)
  assert.equal(opened[1].panel, 'settings')
  row.attention = 'question'
  focusRoomAttention(row)
  const focused = []
  const card = id => ({ dataset: { questionId: id }, focus: () => focused.push(id), scrollIntoView() {} })
  questionLists.set('g', { children: [card('other'), card('item')] })
  revealAttention('g')
  revealAttention('g')
  assert.deepEqual(focused, ['item'])
  row.attention = 'approval'
  row.attentionId = 'other'
  focusRoomAttention(row)
  assert.deepEqual(focused, ['item', 'other'])
  assert.equal(opened.length, 2)
})

test('a pending jump cannot reveal the wrong project or a superseding item', () => {
  const row = { id: 'g', projectEpoch: 'current', attentionId: 'item', attention: 'delivery' }
  const { focusRoomAttention, revealAttention, roomDrawers } = clientFixture(row)
  focusRoomAttention(row)
  row.projectEpoch = 'changed'
  roomDrawers.set('g', () => assert.fail('stale jump opened a drawer'))
  revealAttention('g')
  focusRoomAttention({ ...row, attentionId: 'expired' })
})

test('actionable assignments and review suggestions route to the exact task and paragraph', () => {
  const row = { id: 'g', projectEpoch: 'p', attentionId: 'task', attention: 'assignment' }
  const { focusRoomAttention, roomDrawers } = clientFixture(row)
  const opened = []
  roomDrawers.set('g', request => opened.push(request))
  focusRoomAttention(row)
  assert.equal(opened[0].panel, 'work')
  assert.equal(opened[0].draftSource.taskId, 'task')
  const source = { roundKey: 'old', deliveryId: 'd', reviewId: 'draft', paragraphId: 'two', noteId: 'n' }
  Object.assign(row, source, { attention: 'review', attentionId: 'draft' })
  focusRoomAttention(row)
  assert.deepEqual(opened[1], { panel: 'review', attentionId: 'draft', sourceEpoch: 'p', draftSource: source })
})
