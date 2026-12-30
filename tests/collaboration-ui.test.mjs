import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as routing from '../conductor-recipients.js'

// Render the shipped picker inside the same forms, with no account or CLI.
const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  .replace('function apply(ctx) {', `window.roots = { CreateRoom, RoomDetails, ConductorDock, CollaborationPicker,
      TaskCollaboration, captureCollaborationDraft, setCollaborationPrefix, updateRecipientDraft, GroupQuestionDock }
    t = (key, vars) => interpolate(COPY[window.lang][key] ?? key, vars)
    useNativeData = () => ({ data: window.data })
    navigation = { ...navigation, rooms: [window.room] }
    window.navigationChanged = () => { for (const notify of navigationListeners) notify() }
    function apply(ctx) {`)
const lead = { id: 'lead', name: 'Planner', model: 'shared' }
const writer = { id: 'writer', name: 'Writer', model: 'shared' }
const judge = { id: 'judge', name: 'Reader', model: 'shared' }
const cli = { id: 'cli', name: 'Codex', kind: 'cli' }
const all = [lead, cli, writer, judge]
const burger = { burger: true, potato: false, executorId: writer.id, reviewerId: judge.id, timing: 'auto' }
const nodes = value => Array.isArray(value) ? value.flatMap(nodes)
  : value && typeof value === 'object' ? [value, ...nodes(value.children)] : []
const text = value => typeof value === 'string' ? value : (value?.children || []).map(text).join('')

function fixture(members = all, collaboration, lang = 'zh') {
  let spec, cursor, hooks
  const calls = []
  const room = { id: 'A', title: 'Reports', leadId: lead.id, projectEpoch: 'p1', members, collaboration }
  const data = { bots: all, cliAgents: [], connections: [] }
  const window = { lang, room, data, __ModuleLoader__: { load: module => { spec = module } } }
  new Function('window', 'requestAnimationFrame', 'fetch', source)(window, callback => callback(), (...args) => window.fetch(...args))
  spec.factory(() => ({
    createElement(type, props, ...children) {
      if (['CollaborationPicker', 'CollaborationAvatar'].includes(type?.name)) return type(props)
      return { type, props: props || {}, children }
    },
    useState(initial) {
      const state = hooks, index = cursor++
      if (!(index in state)) state[index] = initial
      return [state[index], next => { state[index] = typeof next === 'function' ? next(state[index]) : next }]
    },
    useRef(current) { return hooks[cursor++] ??= { current } }, useEffect() {},
    useLayoutEffect(fn, deps) {
      const index = cursor++
      const previous = hooks[index]
      if (deps && previous?.deps?.every((value, i) => value === deps[i])) return
      previous?.cleanup?.()
      hooks[index] = { deps, cleanup: fn() }
    },
    useId: () => 'dock',
    useSyncExternalStore: (_, snapshot) => snapshot(),
  }))
  const run = async (action, payload) => { calls.push([action, payload]); return { ok: true } }
  function mount(type, props) {
    const state = []
    const render = () => {
      cursor = 0
      hooks = state
      return nodes(window.roots[type](props))
    }
    const field = name => render().find(item => item.props.name === name)
    const button = label => render().find(item => item.type === 'button' && (item.props['aria-label'] || text(item)) === label)
    return {
      render, field, button,
      unmount() { state.forEach(hook => hook?.cleanup?.()); state.length = 0 },
      component: name => render().find(item => item.type?.name === name),
      avatar: () => render().find(item => item.props.className === 'dshc-collaboration-avatar'),
      submit: () => render().find(item => item.type === 'form').props.onSubmit({ preventDefault() {} }),
      change: (name, value) => field(name).props.onChange({ target: { value } }),
      click: label => {
        const entry = button(label)
        assert.ok(entry && !entry.props.disabled, 'Expected enabled ' + label)
        return entry.props.onClick()
      },
    }
  }
  const create = initialCollaboration => mount('CreateRoom', { ...data, initialCollaboration, spaces: [], run, close() {} })
  const details = (initialPanel = 'settings', props = {}) => mount('RoomDetails', { room, host: {}, initialPanel, run, ...props })
  return { room, calls, create, details, mount, window }
}

test('a guide preselection can add more members, preview the combined avatar and submit one valid group', async () => {
  const { create, calls } = fixture()
  const form = create({ burger: true, potato: true })
  const pick = bot => form.component('BotPicker').props.onPick(bot.id)
  assert.match(form.avatar().props.src, /both\.svg$/)
  pick(lead)
  await form.submit()
  assert.equal(form.button('创建并打开').props.disabled, true)
  assert.match(text(form.render()[0]), /还差 2 位成员/)
  await form.submit()
  assert.deepEqual(calls, [])
  form.click('添加成员')
  pick(cli)
  await form.submit()
  assert.match(text(form.render()[0]), /还差 1 位模型 Bot/)
  form.click('添加成员')
  pick(judge)
  await form.submit()
  assert.equal(form.field('executorId').props.value, cli.id)
  assert.deepEqual(form.field('reviewerId').children.map(option => option.props.value), [judge.id])
  assert.match(text(form.render()[0]), /CLI 跳过小样/)
  assert.equal(form.field('timing'), undefined)
  await form.submit()
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0][1].collaboration, { ...burger, executorId: cli.id, potato: true, timing: 'final' })
})

test('creation can fall back to Potato with only the supervisor or omit all mode data for standard groups', async () => {
  const { create, calls } = fixture()
  for (const standard of [false, true]) {
    const form = create()
    form.component('BotPicker').props.onPick(lead.id)
    await form.submit()
    form.click('汉堡模式')
    form.click('先用土豆姐')
    assert.match(form.avatar().props.src, /potato\.svg$/)
    if (standard) form.click('土豆姐模式')
    await form.submit()
  }
  assert.deepEqual(calls[0][1].collaboration, { burger: false, potato: true })
  assert.equal(Object.hasOwn(calls[1][1], 'collaboration'), false)
})

test('same-model Bots swap roles without a duplicate, CLI cannot review and cancel never changes the saved avatar', async () => {
  const { details, calls, room } = fixture()
  const panel = details()
  panel.click('汉堡模式')
  assert.equal(panel.field('executorId').props.value, writer.id)
  assert.deepEqual(panel.field('reviewerId').children.map(option => option.props.value), [writer.id, judge.id])
  panel.change('reviewerId', writer.id)
  assert.equal(panel.field('executorId').props.value, judge.id)
  panel.change('executorId', writer.id)
  assert.equal(panel.field('reviewerId').props.value, judge.id)
  panel.click('取消')
  assert.ok(panel.component('AvatarStack'))
  assert.equal(panel.avatar(), undefined)
  assert.deepEqual(calls, [])
  panel.click('汉堡模式')
  panel.click('土豆姐模式')
  assert.equal(panel.avatar(), undefined)
  await panel.click('保存协作方式')
  assert.deepEqual(calls, [['collaboration', { collaboration: { ...burger, potato: true }, roomId: room.id, expectedEpoch: 'p1' }]])
  assert.equal(room.collaboration, undefined)
  room.collaboration = calls[0][1].collaboration
  assert.match(panel.avatar().props.src, /both\.svg$/)
  panel.click('汉堡模式')
  panel.click('土豆姐模式')
  await panel.click('保存协作方式')
  assert.deepEqual(calls[1][1].collaboration, { burger: false, potato: false })
})

test('the settings draft survives inviting another Bot and cannot be applied while stale or short of members', async () => {
  const { details, room, calls } = fixture([lead, judge])
  const panel = details()
  panel.click('汉堡模式')
  assert.match(text(panel.render()[0]), /还差 1 位成员负责执行/)
  const save = panel.button('保存协作方式')
  assert.ok(save.props.disabled)
  await save.props.onClick()
  assert.deepEqual(calls, [])
  panel.click('添加成员')
  room.members.push(cli)
  panel.component('InviteMembers').props.close()
  await panel.click('保存协作方式')
  assert.deepEqual(calls[0][1].collaboration, { ...burger, executorId: cli.id, timing: 'final' })
  const stale = details('settings', { stale: true })
  stale.click('土豆姐模式')
  assert.ok(stale.button('保存协作方式').props.disabled)
})

test('saved roles guard removal and changing the supervisor, without replacing member portraits', () => {
  const { details, room } = fixture(all, burger)
  room.leadPlans = { writer: [], judge: [] }
  const settings = details()
  settings.component('BotPicker').props.onPick(judge.id)
  assert.match(text(settings.render()[0]), /调整汉堡分工/)
  assert.equal(settings.button('更换主管'), undefined)
  const panel = details('members')
  assert.equal(panel.render().filter(item => item.type?.name === 'BotAvatar').length, all.length)
  panel.render().find(item => item.type === 'button' && text(item).startsWith(writer.name)).props.onClick()
  assert.ok(panel.button('移出群聊').props.disabled)
})

test('idle folded and expanded navigation distinguish groups by title and saved mode', () => {
  const { room, mount } = fixture(all, undefined, 'en')
  const dock = mount('ConductorDock', { host: {}, folded: true })
  assert.ok(dock.component('AvatarStack'))
  assert.equal(dock.avatar(), undefined)
  for (const [mode, icon, label] of [[burger, 'burger', 'Burger'], [{ potato: true }, 'potato', 'Potato'],
    [{ ...burger, potato: true }, 'both', 'Burger + Potato']]) {
    room.collaboration = mode
    const icons = dock.render().filter(item => item.props.className === 'dshc-collaboration-avatar')
    assert.deepEqual(icons.map(item => item.props.width), [29, 38])
    assert.equal(icons[0].props.src, '/conductor/assets/modes/' + icon + '.svg')
    assert.ok(dock.button('Reports · ' + label))
    assert.equal(icons[1].props.title, 'Reports · ' + label)
  }
})

test('the compact English picker shows missing roles, an invite and an independent Potato alternative', () => {
  const { mount } = fixture()
  const en = fixture([lead], undefined, 'en')
  const changes = []
  const picker = en.mount('CollaborationPicker', { members: [lead], leadId: lead.id, value: { burger: true },
    compact: true, onInvite: () => changes.push('invite'), onChange: value => changes.push(value) })
  assert.match(text(picker.render()[0]), /Add two more members/)
  assert.doesNotMatch(text(picker.render()[0]), /[\u4e00-\u9fff]/)
  picker.click('Add members')
  picker.click('Use Potato for now')
  assert.deepEqual(changes, ['invite', { burger: false, potato: true }])
  const full = mount('CollaborationPicker', { members: [lead, ...Array.from({ length: 7 }, (_, i) => ({ ...cli, id: 'c' + i }))],
    leadId: lead.id, value: burger, onInvite() {} })
  assert.ok(full.button('调整成员'))
})

const ticket = '【本次·汉堡#0234abcd】 '
function composer(collaboration) {
  const fixtureData = fixture(all, collaboration)
  const { room, mount, window } = fixtureData
  const state = { draft: 'abXYZ', attachmentIds: [42], draftRev: 5, phase: 'plain' }
  const session = { current: room.id }
  const writes = []
  const editor = {
    state: { getSnapshot: () => ({ ...state }) },
    actions: {
      captureInsertion: () => ({ start: 2, end: 2, draftRev: state.draftRev }),
      insertText(text, span) {
        assert.equal(span.draftRev, state.draftRev)
        writes.push({ text, ...span })
        state.draft = state.draft.slice(0, span.start) + text + state.draft.slice(span.end)
        state.draftRev++
        return true
      },
    },
  }
  const input = { for: () => editor }
  const host = { get: key => key === 'sessions' ? { scope: id => id, list: { getSnapshot: () => session } } : { input } }
  const props = { host, room, editor, draft: state.draft }
  const panel = mount('TaskCollaboration', props)
  const open = () => {
    props.draft = state.draft
    panel.render().find(item => item.props.className === 'dshc-task-mode').props.onClick()
  }
  return { ...fixtureData, open, panel, props, state, session, editor, input, writes, host, ...window.roots }
}

test('a one-time mode only prepares the draft, keeps its caret, and can be replaced or removed locally', async () => {
  const { open, panel, window, room, state, writes } = composer()
  const calls = []
  const second = '【本次·普通#0234abce】 '
  window.fetch = async (url, options) => {
    calls.push([url, JSON.parse(options.body)])
    return { ok: true, json: async () => ({ prefix: calls.length === 1 ? ticket : second }) }
  }
  open()
  panel.click('汉堡模式')
  await panel.click('仅本次使用')
  assert.deepEqual(calls, [['/conductor/native/collaboration-prepare', {
    roomId: room.id, expectedEpoch: room.projectEpoch, collaboration: burger,
  }]])
  assert.equal(room.collaboration, undefined)
  assert.equal(state.draft, ticket + 'abXYZ')
  assert.deepEqual(writes[1], { text: '', draftRev: 6, start: ticket.length + 2, end: ticket.length + 2 })
  open()
  panel.click('汉堡模式')
  await panel.click('仅本次使用')
  assert.equal(state.draft, second + 'abXYZ')
  assert.deepEqual(calls[1][1].collaboration, { burger: false, potato: false })
  open()
  await panel.click('沿用群默认')
  assert.equal(state.draft, 'abXYZ')
  assert.deepEqual(state.attachmentIds, [42])
  assert.equal(calls.length, 2)
})

test('edits, changes to attachments, submission, navigation and cancellation all stop late mode responses', async () => {
  for (const change of [
    f => { f.state.draftRev++ }, f => { f.state.draft = 'new text' },
    f => { f.state.attachmentIds.push(21) }, f => { f.state.phase = 'sending' },
    f => { f.session.current = 'B' }, f => { f.input.for = () => ({}) }, f => { f.room.projectEpoch = 'p2' },
    f => { f.panel.click('取消') },
  ]) {
    const f = composer()
    const pending = Promise.withResolvers()
    f.window.fetch = () => pending.promise
    f.open()
    f.panel.click('汉堡模式')
    const request = f.panel.click('仅本次使用')
    change(f)
    pending.resolve({ ok: true, json: async () => ({ prefix: ticket }) })
    await request
    assert.deepEqual(f.writes, [])
  }
})

test('semantic drafts retain file and quote offsets, and explicit recipients take priority without disturbing the marker', () => {
  const f = composer()
  const { host, room, state, editor, props, panel, captureCollaborationDraft, setCollaborationPrefix } = f
  const original = { text: '@file «quote»', references: [{ source: 'file', offset: 0, length: 5 }],
    quotes: [{ text: 'quote', offset: 6, length: 7 }], attachmentIds: [42] }
  editor.actions = undefined
  editor.setDraft = doc => {
    editor.draftSnapshot = doc
    state.draft = doc.text
    state.draftRev++
  }
  editor.setDraft(original)
  const prefix = value => setCollaborationPrefix(editor, value, captureCollaborationDraft(host, room, editor))
  prefix(ticket)
  assert.equal(editor.draftSnapshot.references[0].offset, ticket.length)
  assert.equal(editor.draftSnapshot.quotes[0].offset, ticket.length + 6)
  const update = ids => f.updateRecipientDraft(host, room, editor, routing, {
    ids, text: state.draft, rev: state.draftRev, epoch: room.projectEpoch,
  })
  room.members = room.members.map(bot => ({ ...bot, nickname: bot.name }))
  update([writer.id])
  assert.ok(state.draft.startsWith(ticket + '@Writer'))
  assert.deepEqual(routing.draftRecipients(state.draft, room.members, lead.id), [writer.id])
  props.mentioned = true
  f.open()
  assert.ok(panel.button('仅本次使用').props.disabled)
  assert.ok(panel.button('沿用群默认'))
  update([])
  prefix('')
  assert.deepEqual(editor.draftSnapshot, original)
})

test('unsafe edits to commands, quotes and malformed responses never rewrite the composer', () => {
  const { host, room, state, editor, writes, setCollaborationPrefix, captureCollaborationDraft } = composer()
  const update = prefix => setCollaborationPrefix(editor, prefix, captureCollaborationDraft(host, room, editor))
  assert.throws(() => update(ticket + 'extra'), /未能更新/)
  editor.draftSnapshot = { command: 'help' }
  assert.throws(() => update(ticket), /请先完成当前指令/)
  state.draft = ticket
  editor.draftSnapshot = { text: ticket, quotes: [{ offset: 0, length: ticket.length }] }
  assert.throws(() => update(''), /调整引用/)
  assert.deepEqual(writes, [])
})

test('the progress dock uses the active editor for a continuation and never appears in a direct chat', () => {
  const f = composer()
  const props = { host: f.host, sessionId: f.room.id }
  const dock = f.mount('GroupQuestionDock', props)
  assert.equal(dock.component('WorkflowProgress'), undefined)
  f.room.workflow = { id: 'task', mode: burger }
  const progress = dock.component('WorkflowProgress')
  assert.equal(progress.props.room, f.room)
  assert.equal(progress.props.editor, f.editor)
  const prefix = '【本次·继续#abcd0123】 '
  const saved = f.captureCollaborationDraft(f.host, f.room, progress.props.editor)
  f.setCollaborationPrefix(f.editor, prefix, saved)
  assert.equal(f.state.draft, prefix + 'abXYZ')
  props.sessionId = 'other'
  assert.equal(dock.component('WorkflowProgress'), undefined)
})

test('a CLI promotes the remaining model to reviewer even if the old reviewer became a CLI', () => {
  const { mount } = fixture()
  const options = { members: [lead, judge, cli], leadId: lead.id, value: { ...burger, reviewerId: cli.id } }
  const picker = mount('CollaborationPicker', options)
  assert.equal(picker.field('reviewerId').props.value, judge.id)
  assert.equal(picker.field('executorId').props.value, cli.id)
})

test('the applied draft changes both dock sizes, not the saved group or its settings', async () => {
  const f = composer()
  const dock = f.mount('ConductorDock', { host: f.host, folded: true, sessionId: f.room.id })
  const setDraft = draft => {
    f.props.draft = f.state.draft = draft
    f.panel.render()
  }
  const expectAvatar = (icon, label) => {
    const icons = dock.render().filter(n => n.props.className === 'dshc-collaboration-avatar')
    assert.deepEqual(icons.map(n => n.props.width), [29, 38])
    for (const item of icons) {
      assert.equal(item.props.src, '/conductor/assets/modes/' + icon + '.svg')
      assert.equal(item.props.alt, label)
      assert.equal(item.props.title, 'Reports · ' + label)
    }
    assert.ok(dock.button('Reports · ' + label))
  }
  f.window.fetch = async () => ({ ok: true, json: async () => ({ prefix: ticket }) })
  f.open()
  f.panel.click('汉堡模式')
  assert.equal(dock.avatar(), undefined)
  f.panel.click('取消')
  assert.equal(dock.avatar(), undefined)
  f.open()
  f.panel.click('汉堡模式')
  await f.panel.click('仅本次使用')
  setDraft(f.state.draft)
  expectAvatar('burger', '汉堡')
  setDraft('【本次·汉堡+土豆姐#0000abce】 task')
  expectAvatar('both', '汉堡 + 土豆姐')
  f.props.mentioned = true
  f.panel.render()
  assert.equal(dock.avatar(), undefined)
  f.props.mentioned = false
  setDraft('【本次·土豆姐#0000abcf】 task')
  expectAvatar('potato', '土豆姐')
  assert.equal(f.room.collaboration, undefined)
  assert.equal(f.details().avatar(), undefined)
  setDraft('task')
  assert.equal(dock.avatar(), undefined)
  setDraft(ticket + 'again')
  f.panel.unmount()
  assert.equal(dock.avatar(), undefined)
})

test('an active workflow wins over the next draft and releases its avatar on every terminal state', () => {
  const f = composer({ potato: true })
  const props = { host: f.host, folded: false, sessionId: f.room.id }
  const dock = f.mount('ConductorDock', props)
  const check = icon => assert.equal(dock.avatar()?.props.src, icon ? '/conductor/assets/modes/' + icon + '.svg' : undefined)
  f.props.draft = '【本次·普通#12345678】 task'
  f.panel.render()
  check(null)
  f.room.workflow = { state: 'running', mode: { ...burger, potato: true } }
  check('both')
  props.sessionId = 'other'
  f.panel.unmount()
  check('both')
  for (const state of ['passed', 'done', 'verify', 'input', 'revise', 'interrupted']) {
    f.room.workflow.state = state
    check('potato')
  }
  props.sessionId = f.room.id
  check('potato')
  f.props.draft = '【本次·继续#12345678】 more'
  f.panel.render()
  check('both')
  f.room.projectEpoch = 'p2'
  check('potato')
  assert.deepEqual(f.room.collaboration, { potato: true })
})

test('only the matching send keeps its avatar through the gap before navigation receives a workflow', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const f = composer()
  let pendingSubmissions = []
  const sessions = f.host.get('sessions')
  sessions.binding = id => id === f.room.id ? { session: { getSnapshot: () => ({ pendingSubmissions }) } } : null
  const get = f.host.get
  f.host.get = key => key === 'sessions' ? sessions : get(key)
  const dock = f.mount('ConductorDock', { host: f.host, sessionId: f.room.id })
  const setDraft = draft => {
    f.props.draft = f.state.draft = draft
    f.panel.render()
  }
  const send = () => {
    setDraft(ticket + 'test')
    pendingSubmissions = [{ text: f.state.draft }]
    setDraft('')
    pendingSubmissions = []
    assert.match(dock.avatar().props.src, /burger\.svg$/)
  }
  setDraft(ticket + 'test')
  pendingSubmissions = [{ text: 'another message' }]
  setDraft('')
  assert.equal(dock.avatar(), undefined)

  send()
  t.mock.timers.tick(1400)
  assert.match(dock.avatar().props.src, /burger\.svg$/)
  f.room.workflow = { id: 'w1', state: 'running', mode: burger }
  f.window.navigationChanged()
  assert.match(dock.avatar().props.src, /burger\.svg$/)
  f.room.workflow.state = 'passed'
  assert.equal(dock.avatar(), undefined)

  send()
  t.mock.timers.tick(3100)
  assert.equal(dock.avatar(), undefined)
  send()
  setDraft('【本次·土豆姐#dddddddd】 next')
  t.mock.timers.tick(3100)
  assert.match(dock.avatar().props.src, /potato\.svg$/)
})

test('a one-off ordinary round keeps the member portrait past the send timeout until delivery ends', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const f = composer({ ...burger, potato: true })
  const get = f.host.get
  const text = '【本次·普通#abcd1234】 task'
  const session = { getSnapshot: () => ({ pendingSubmissions: [{ text }] }) }
  f.host.get = key => key === 'sessions' ? { binding: () => ({ session }) } : get(key)
  const props = { host: f.host, sessionId: f.room.id }
  const dock = f.mount('ConductorDock', props)
  f.props.draft = text
  f.panel.render()
  assert.equal(dock.avatar(), undefined)
  f.props.draft = ''
  f.panel.render()
  assert.equal(dock.avatar(), undefined)
  f.room.standardOverride = true
  f.window.navigationChanged()
  t.mock.timers.tick(4500)
  props.sessionId = 'other'
  assert.equal(dock.avatar(), undefined)
  delete f.room.standardOverride
  f.window.navigationChanged()
  assert.match(dock.avatar().props.src, /both\.svg$/)
})
