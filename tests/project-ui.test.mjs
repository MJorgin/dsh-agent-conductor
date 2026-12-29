import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

// Exercise the same client bundle as DSH. Expose a few component roots only in
// this test so we can change the active session without mounting a full host.
const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  .replace('function apply(ctx) {', `window.roots = { RoomHeader, RoomDetails, RoomReplyCell }
    navigation = window.navigation
    t = (key, vars) => interpolate(COPY[window.lang][key] ?? key, vars)
    function apply(ctx) {`)
const bot = { id: 'bee', modelName: 'Bee' }
const spaces = [{ workspaceId: 'a', title: 'Alpha', path: '/old/path' }, { workspaceId: 'b', title: 'Beta', path: '/beta' }]
const host = { get: key => key === 'workspaces' && { list: { getSnapshot: () => ({ items: spaces }) } } }
const nodes = value => Array.isArray(value) ? value.flatMap(nodes)
  : value && typeof value === 'object' ? [value, ...nodes(value.children)] : []
const text = node => typeof node === 'string' ? node : (node?.children || []).map(text).join(' ')

function fixture(overrides = {}, lang = 'zh') {
  const room = { id: 'group', workspaceId: 'a', workerCwd: '/alpha', members: [bot],
    projectEpoch: 'first', reviewMode: 'auto', ...overrides }
  let module, cursor, state
  const navigation = { rooms: [room], hiddenWorkspaceIds: [], directs: [{ id: 'direct', bot }] }
  const window = { lang, navigation, __ModuleLoader__: { load: spec => { module = spec } } }
  new Function('window', source)(window)
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState(initial) {
      const index = cursor++
      if (!(index in state)) state[index] = initial
      return [state[index], value => { state[index] = value }]
    },
    useRef: current => ({ current }), useEffect() {}, useCallback: fn => fn,
    useSyncExternalStore: (_, read) => read(),
  }
  module.factory(id => id === 'react' ? react : { MarkdownText: 'markdown' })
  const calls = []
  const run = async (action, payload) => {
    calls.push([action, payload])
    if (action === 'project-preview') return { workerCwd: payload.workspaceId === 'b' ? '/real/beta' : room.resolvedCwd }
    return { ok: true }
  }
  function mount(component, props, states = []) {
    return () => {
      cursor = 0
      state = states
      const root = component(props)
      const tree = nodes(root)
      return {
        root, text: text(root), find: predicate => tree.find(predicate),
        button: label => tree.find(node => node.type === 'button' && text(node).includes(label)),
        field: name => tree.find(node => node.props.name === name),
      }
    }
  }
  const { RoomHeader, RoomDetails, RoomReplyCell } = window.roots
  const details = initialPanel => mount(RoomDetails, { room, host, run, initialPanel })
  const header = (sessionId = room.id) => mount(RoomHeader, { host, sessionId }, [{ room }])()
  const reply = (body, sessionId = room.id) => mount(RoomReplyCell, { sessionId, host, original: 'original',
    node: { data: { blocks: [{ kind: 'text', text: body }] } } })()
  return { room, calls, header, details, reply, mount }
}

test('group header shows the linked project and its actual worker directory only in groups', () => {
  const { header } = fixture()
  assert.match(header().button('Alpha').props.title, /\/alpha/)
  assert.doesNotMatch(header('direct').text, /Alpha/)
  assert.equal(header('ordinary').root, null)
  assert.match(fixture({ workspaceId: '', workerCwd: '/group' }, 'en').header().button('Group folder').props.title, /\/group/)
})

test('waiting tasks keep their round counts, individual status and receipts until resumed or failed', () => {
  const tasks = [
    { id: 'a', memberId: 'first', status: 'done' },
    { id: 'b', memberId: 'second', status: 'running', waiting: 'question' },
    { id: 'c', memberId: 'third', status: 'running', waiting: 'approval' },
  ]
  const members = tasks.map(task => ({ id: task.memberId, name: task.memberId }))
  const { header, details, mount } = fixture({ members, work: tasks, latestRound: { targets: [], tasks } })
  const render = node => mount(node.type, node.props)()
  const work = () => render(details('work')().find(node => node.type?.name === 'RoomWork'))
  const progress = id => {
    const avatar = render(header().find(node => node.type?.name === 'ReplyAvatar' && node.props.bot.id === id))
    const task = tasks.find(item => item.memberId === id)
    const dot = avatar.find(node => node.props['aria-haspopup'] === 'dialog')
    assert.equal(dot.props['data-progress'], task.status === 'running' && task.waiting || task.status)
    return render(avatar.find(node => node.type?.name === 'MemberProgress')).text
  }
  assert.match(header().text, /待审批 · 本轮交回 1\/3/)
  assert.match(progress('second'), /待回答/)
  assert.match(progress('third'), /待审批/)
  for (const section of ['dshc-duty-board', 'dshc-duty-receipts']) {
    const content = text(work().find(node => node.props.className === section))
    assert.match(content, /待审批/)
    assert.match(content, /待回答/)
  }
  delete tasks[2].waiting
  assert.match(progress('third'), /执行中/)
  assert.match(header().text, /待回答 · 本轮交回 1\/3/)
  tasks[1].status = 'failed'
  assert.match(progress('second'), /未完成/)
  assert.doesNotMatch(header().text + work().text, /待审批|待回答/)
  assert.match(header().text, /本轮交回 1\/3/)
})

test('a direct mention or a supervisor waiting after all results arrive stays visible in English', () => {
  const target = { id: bot.id, status: 'running', waiting: 'question' }
  const latestRound = { targets: [target], tasks: [] }
  const { header } = fixture({ latestRound }, 'en')
  assert.match(header().text, /Needs an answer/)
  latestRound.targets.push({ id: 'other', status: 'done' })
  assert.match(header().text, /Needs an answer · Replies 1\/2/)
  latestRound.tasks.push({ id: 'task', memberId: 'other', status: 'done' })
  target.waiting = 'approval'
  assert.match(header().text, /Needs approval · Results 1\/1/)
})

test('project switch is explicit, cancellable and scoped to the displayed project', async () => {
  const { details, calls, mount } = fixture()
  const node = details('settings')().find(node => node.type?.name === 'ProjectLink')
  const project = mount(node.type, node.props)
  assert.match(project().text, /\/alpha/)
  project().field('workspaceId').props.onChange({ target: { value: 'b' } })
  await project().button('保存关联').props.onClick()
  assert.match(project().text, /当前项目 Alpha \/alpha.*目标项目 Beta \/real\/beta/)
  assert.match(project().text, /CLI/)
  assert.ok(!calls.some(([action]) => action === 'project'))
  project().button('取消').props.onClick()
  assert.ok(!project().button('确认切换'))
  project().field('workspaceId').props.onChange({ target: { value: 'b' } })
  await project().button('保存关联').props.onClick()
  await project().button('确认切换').props.onClick()
  assert.deepEqual(calls.at(-2), ['project-preview', { roomId: 'group', workspaceId: 'b', expectedEpoch: 'first' }])
  assert.deepEqual(calls.at(-1), ['project', { roomId: 'group', workspaceId: 'b', expectedCwd: '/real/beta', expectedEpoch: 'first' }])
})

test('CLI authorization and delivery retries are bound to the project and failures the user sees', async () => {
  const { details, calls } = fixture({ deliveries: [
    { id: 'one', error: 'failed', attentionId: 'x' }, { id: 'two', delivered: true },
    { id: 'three', error: 'timeout', attentionId: 'y' },
  ] })
  await details('settings')().field('allowCliRework').props.onClick()
  await details('deliveries')().button('重试失败投递').props.onClick()
  assert.deepEqual(calls, [
    ['max-attempts', { roomId: 'group', expectedEpoch: 'first', allowCliRework: true }],
    ['retry', { roomId: 'group', expectedEpoch: 'first', expectedDeliveryIds: ['x', 'y'] }],
  ])
})

test('an old error stays readable without offering a retry after the latest round succeeds', () => {
  const body = '[conductor-bot:bee]: #\n\n**Bee**\n\n投递失败：timeout\n\npartial output'
  const { room, header, reply } = fixture({ failed: true, attention: 'delivery' })
  assert.ok(header().button('待重试'))
  assert.ok(reply(body).button('查看最新一轮投递'))
  room.failed = false
  for (const attention of [undefined, 'preference']) {
    room.attention = attention
    assert.ok(!header().button('待重试'))
    assert.match(reply(body).text, /timeout[\s\S]*partial output/)
    assert.ok(!reply(body).button('查看最新一轮投递'))
  }
})

test('new and legacy image failures explain the model choice in groups, direct chats and assignments', () => {
  const legacy = '绑定的模型不支持图片输入'
  const current = legacy + '。请在 Bot 资料的「模型与连接」中选择支持图片的模型，或改发纯文字。'
  const prefix = '[conductor-bot:bee]: #\n\n**Bee**\n\n'
  for (const reason of [legacy, current]) {
    for (const lang of ['zh', 'en']) {
      const { reply, details, mount } = fixture({ deliveries: [{ id: 'bee', name: 'Bee', error: reason }] }, lang)
      const panel = details('deliveries')()
      const edit = panel.find(node => node.type?.name === 'BotProfileButton')
      assert.equal(edit.props.bot.id, 'bee')
      assert.ok(mount(edit.type, edit.props)().button(lang === 'zh' ? '编辑 Bot' : 'Edit Bot'))
      for (const node of [panel, reply(prefix + '投递失败：' + reason),
        reply(prefix + '投递失败：' + reason, 'direct'), reply(prefix + '未完成：' + reason)]) {
        assert.match(node.text, lang === 'zh' ? /模型与连接.*支持图片的模型.*纯文字/ : /Model and connection.*accepts images.*text only/)
        if (lang === 'en') assert.doesNotMatch(node.text, /[\u4e00-\u9fff]/)
      }
    }
  }
  const { reply, details } = fixture({ deliveries: [{ id: 'bee', error: 'timeout' }] })
  assert.ok(!details('deliveries')().find(node => node.type?.name === 'BotProfileButton'))
  assert.ok(reply(prefix + '未完成：其他任务').find(node => node.type === 'markdown'))
  const english = fixture({}, 'en').reply(prefix + '投递失败：' + current + '\n\nPartial reply')
  assert.match(english.text, /accepts images.*text only\.\n\nPartial reply/)
})

test('history remains visible after a switch but has no review, retry or delegation actions', () => {
  const { reply, details } = fixture({ projectChangedAt: Date.now(), projectChangedFrom: 'b', projectChangedReason: 'switch', attention: 'delivery' })
  assert.match(details('work')().text, /旧记录/)
  const prefix = '[conductor-bot:bee]: #\n\n**Bee**\n\n'
  const failure = reply(prefix + '投递失败：timeout')
  assert.match(failure.text, /timeout/)
  assert.ok(!failure.button('查看最新一轮投递'))
  assert.ok(!reply(prefix + 'Part 1\n\nPart 2').button('审校此稿'))
  assert.ok(!reply('**分工 · Bee**\n\nTask').button('查看分工'))
  const current = prefix.replace('bee]', 'bee:first]')
  assert.ok(reply(current + '投递失败：timeout').button('查看最新一轮投递'))
  assert.ok(reply(current + 'Draft 1\n\nDraft 2').button('审校此稿'))
  assert.ok(!reply(current.replace('first', 'prior') + '投递失败：timeout').button('查看最新一轮投递'))
  assert.ok(reply(current.replace('**Bee**', '**分工 · Bee**') + 'Task').button('查看分工'))
  assert.equal(reply(prefix, 'ordinary').root.type, 'original')
})

test('the same directory is a no-op, while a changed directory on the same workspace requires confirmation', async () => {
  const { details, room, calls, mount } = fixture({ resolvedCwd: '/alpha' }, 'en')
  const node = details('settings')().find(node => node.type?.name === 'ProjectLink')
  const project = mount(node.type, node.props)
  assert.ok(project().button('Save link').props.disabled)
  await project().button('Save link').props.onClick()
  assert.equal(calls.length, 0)
  room.resolvedCwd = '/new/alpha'
  await project().button('Save link').props.onClick()
  assert.match(project().text, /Current project Alpha \/alpha.*New project Alpha \/new\/alpha/)
  assert.match(project().text, /CLI revisions/)
  assert.ok(project().button('Switch project'))
})

test('assignments from before upgrade remain readable with no request, approval or retry buttons', () => {
  const { details, mount } = fixture({ projectChangedAt: Date.now(), projectChangedReason: 'upgrade',
    archivedWork: [{ id: 'old', status: 'done', name: 'Former Bot', goal: 'Earlier work', reply: 'Earlier result',
      reviewMode: 'suggest', reviewStatus: 'suggested' }] }, 'en')
  const work = details('work')()
  assert.match(work.text, /after upgrade/)
  const panel = work.find(node => node.type?.name === 'RoomWork')
  const history = mount(panel.type, panel.props)().find(node => node.props.className === 'dshc-duty-history')
  assert.match(text(history), /Previous assignments \(1\).*Earlier work/)
  assert.ok(nodes(history).some(node => node.props.text === 'Earlier result'))
  assert.ok(!nodes(history).some(node => node.type === 'button'))
})

test('project and expired retry errors are translated for English group replies', () => {
  const { reply } = fixture({}, 'en')
  for (const message of ['项目关联已变更，请刷新后重试', '项目目录已变更，请重新确认',
    '这条消息属于之前的项目，不能在当前项目重试', '这条消息的投递记录已过期，请重新发送']) {
    const error = reply('**Bee**\n\n投递失败：' + message)
    assert.doesNotMatch(error.text, /[\u4e00-\u9fff]/)
  }
  assert.match(reply('群聊：这条消息属于之前的项目，不能在当前项目重试').text, /previous project/)
  assert.match(reply('群聊：这条消息的投递记录已过期，请重新发送').text, /expired/)
})

test('draft history keeps comments and replies readable without editing archived paragraphs', () => {
  const { details, mount } = fixture({ projectChangedAt: Date.now() }, 'en')
  const panel = details('review')().find(node => node.type?.name === 'RoomReview')
  const draft = { id: 'd', title: 'Draft A', paragraphs: [{ id: 'p', text: 'Source', notes: [
    { id: 'n', text: 'Old note', replacement: 'New phrasing', replies: [{ id: 'r', text: 'Old reply' }] },
  ] }] }
  const rendered = mount(panel.type, panel.props, [{ room: { reviews: [], archivedReviews: [draft] } }])()
  const history = rendered.find(node => node.type === 'details')
  assert.match(text(history), /Archived drafts.*Draft A.*Source.*Old note.*New phrasing.*Old reply/)
  assert.ok(!nodes(history).some(node => ['button', 'input', 'form'].includes(node.type)))
})
