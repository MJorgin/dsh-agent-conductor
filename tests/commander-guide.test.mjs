import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createNativeGroups } from '../conductor-native.js'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  .replace('function apply(ctx) {', `window.roots = { EmptyGroups, CommanderGuide, CreateRoom, createRoomListeners, GroupHero }
    t = (key, vars) => interpolate(COPY[window.lang][key] ?? key, vars)
    function apply(ctx) {`)
const nodes = value => Array.isArray(value) ? value.flatMap(nodes)
  : value && typeof value === 'object' ? [value, ...nodes(value.children)] : []

function fixture(lang = 'zh') {
  const storage = new Map()
  let module, cursor, state
  const window = { lang, __ModuleLoader__: { load: spec => { module = spec } },
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) } }
  new Function('window', 'fetch', 'requestAnimationFrame', source)(window, () => assert.fail('A practice group must not use the network'), fn => fn())
  module.factory(id => {
    assert.equal(id, 'react')
    return {
      createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
      useSyncExternalStore: () => window.navigation,
      useState(initial) {
        const i = cursor++
        const hooks = state
        if (!(i in hooks)) hooks[i] = typeof initial === 'function' ? initial() : initial
        return [hooks[i], value => { hooks[i] = typeof value === 'function' ? value(hooks[i]) : value }]
      },
    }
  })
  function mount({ type, props }) {
    const hooks = []
    const render = () => {
      state = hooks
      cursor = 0
      return nodes(type(props))
    }
    const find = name => render().find(node => (node.type?.name || node.type) === name)
    const button = label => render().find(node => node.type === 'button' && node.children.includes(label))
    const submit = () => find('form').props.onSubmit({ preventDefault() {} })
    return { find, render, button, submit, click: label => button(label).props.onClick() }
  }
  return { ...window.roots, storage, mount, setNavigation: value => { window.navigation = value } }
}

test('practice is local, skippable and replayable, and never triggers the invitation or actual group creation', () => {
  const { EmptyGroups, mount, storage, createRoomListeners } = fixture()
  let opens = 0
  createRoomListeners.add(() => { opens++ })
  const empty = () => mount({ type: EmptyGroups })
  const page = empty()
  mount(page.find('CommanderGuide')).click('跳过引导')
  assert.ok(!empty().find('CommanderGuide'))
  page.click('重看引导')
  const guide = mount(page.find('CommanderGuide'))
  guide.click('试试示例任务')
  assert.equal(guide.render().filter(node => node.type === 'article').length, 3)
  guide.click('查看主管汇总')
  guide.click('确认示例结果')
  assert.ok(!guide.find('a'))
  assert.equal(opens, 0)
  assert.deepEqual([...storage.values()], ['seen'])
  guide.click('创建群聊')
  assert.equal(opens, 1)
  assert.ok(!page.find('CommanderGuide'))
})

test('English guide allows immediate creation and English templates leave the roster and hand-edited title intact', () => {
  const { EmptyGroups, CreateRoom, mount, createRoomListeners } = fixture('en')
  let opened = false
  createRoomListeners.add(() => { opened = true })
  mount(mount({ type: EmptyGroups }).find('CommanderGuide')).click('Create a group')
  assert.ok(opened)
  const form = mount({ type: CreateRoom, props: { bots: [{ id: 'a' }], spaces: [], initialTitle: 'My team' } })
  form.click('Code review')
  assert.deepEqual(form.find('BotPicker').props.selected, [])
  assert.equal(form.find('input').props.value, 'My team')
  form.find('input').props.onChange({ target: { value: 'A new name' } })
  form.click('Research')
  assert.equal(form.find('input').props.value, 'A new name')
})

test('templates only propose group roles, keep explicit edits and require a model supervisor', async () => {
  const { CreateRoom, mount } = fixture()
  const bots = [{ id: 'cli', nickname: 'CLI', kind: 'cli' }, { id: 'model', nickname: 'A', kind: 'model' }]
  const calls = []
  const form = mount({ type: CreateRoom, props: { bots, spaces: [], run: (...args) => calls.push(args), close() {} } })
  form.click('文稿审校')
  form.find('BotPicker').props.onPick('cli')
  await form.submit()
  assert.ok(form.button('创建并打开').props.disabled)
  await form.submit()
  form.click('上一步')
  form.find('BotPicker').props.onPick('model')
  await form.submit()
  const role = () => form.render().find(node => node.props['aria-label'] === 'CLI 的本群分工')
  assert.equal(role().props.value, '核对数据和出处')
  role().props.onChange({ target: { value: '核对引文' } })
  form.click('上一步')
  form.click('代码评审')
  await form.submit()
  assert.equal(role().props.value, '检查改动与兼容性')
  form.click('上一步')
  form.click('文稿审校')
  await form.submit()
  assert.deepEqual(calls, [])
  await form.submit()
  assert.deepEqual(calls, [['create', { title: '文稿审校', workspaceId: '', leadId: 'model',
    memberIds: ['cli'], roles: { model: '统筹分工并汇总结论', cli: '核对引文' }, legacyId: undefined,
    template: '文稿审校', templateLeadRole: '统筹分工并汇总结论', templateMemberIds: ['model'] }]])
})

test('new group role overrides persist only for selected members, preserving default roles and CLI consent', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-template-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const options = {
    file: join(dir, 'groups.json'),
    controller: () => ({
      async create({ sessionId }) { return { sessionId } },
      async rename() {},
      async resolveAgent() { return { agent: { model: { select() {} } } } },
    }),
    catalog: async () => ({ models: [{ id: 'm', provider: 'p', name: 'Model' }] }),
  }
  const native = createNativeGroups(options)
  const make = async nickname => (await native.command('bot', { model: 'm', provider: 'p', nickname, role: '默认' })).bot.id
  const leadId = await make('主管')
  const memberId = await make('编辑')
  const outsider = await make('其他')
  const payload = { title: '编辑组', leadId, memberIds: [memberId] }
  const { room } = await native.command('create', { ...payload,
    roles: { [leadId]: ' 汇总 ', [memberId]: '改'.repeat(210), [outsider]: '不要加入' } })
  assert.equal(room.allowCliRework, false)
  assert.equal(room.reviewMode, 'summary')
  const reloaded = createNativeGroups(options)
  const saved = await reloaded.command('roster', { roomId: room.id })
  assert.deepEqual(saved.members.map(bot => bot.role), ['汇总', '改'.repeat(200)])
  const next = await reloaded.command('create', payload)
  assert.deepEqual(next.room.members.map(bot => bot.role), ['默认', '默认'])
})

test('handoff previews and commits the same room roles, preserves edits and freezes queued work', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-handoff-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const agents = new Map(), prompts = []
  const options = { file: join(dir, 'groups.json'),
    controller: () => ({
      async create({ sessionId }) {
        agents.set(sessionId, { session: { header: { cwd: dir }, snapshotEvents: () => [] },
          model: { select() {} }, inject(context) { prompts.push(context.content[0].text) }, followup(message) {
            const emit = (type, data) => native.event(sessionId, { type, data })
            emit('user/message', message)
            emit('assistant/message', { message: { content: [{ type: 'text', text: 'ok' }] } })
            emit('turn/end', { reason: { kind: 'completed' } })
          } })
        return { sessionId }
      },
      async rename() {},
      async resolveAgent(id) { return { agent: agents.get(id) } },
    }),
    catalog: async () => ({ models: [{ id: 'm', provider: 'p', name: 'Model' }] }),
  }
  let native = createNativeGroups(options)
  const make = async nickname => (await native.command('bot', { model: 'm', provider: 'p', nickname, role: '默认' })).bot.id
  const a = await make('甲'), b = await make('乙'), c = await make('丙')
  const template = { title: '自定名称', template: '资料研究', leadId: a, memberIds: [b, c],
    roles: { [a]: '统筹与汇总', [b]: '考证', [c]: '手写' }, templateMemberIds: [a, b], templateLeadRole: '统筹与汇总' }
  const room = (await native.command('create', template)).room
  const roomId = room.id
  native = createNativeGroups(options)
  const command = (action, data) => native.command(action, { roomId, ...data })
  const plans = async () => (await command('view')).room.leadPlans
  const roles = async () => (await command('roster')).members.map(bot => bot.role)
  const message = id => ({ id, role: 'user', source: { kind: 'user', rpcId: id }, content: [{ type: 'text', text: id }] })
  const send = async input => {
    let result = ''
    for await (const chunk of native.stream({ sessionId: roomId, messages: [input] }, () => assert.fail())) {
      if (chunk.type === 'text-delta') result += chunk.text
    }
    return result
  }
  assert.equal((await native.command('navigation')).rooms[0].template, '资料研究')
  const before = readFileSync(options.file, 'utf8')
  const preview = await plans()
  assert.deepEqual(preview[b].map(r => [r.before, r.after]), [['统筹与汇总', '考证'], ['考证', '统筹与汇总']])
  assert.deepEqual(preview[c].map(r => [r.source, r.after]), [['profile', '默认'], ['custom', '手写']])
  assert.equal(readFileSync(options.file, 'utf8'), before)
  const admitted = message('early')
  native.event(roomId, { type: 'agent/inbox/spliced', data: { inserted: [admitted] } })
  await command('lead', { id: b, expectedPlan: preview[b] })
  assert.deepEqual(await roles(), ['考证', '统筹与汇总', '手写'])
  assert.match(await send(admitted), /甲-Model/)
  assert.match(prompts[0], /本群分工：统筹与汇总/)
  assert.match(await send(message('late')), /乙-Model/)
  const saved = JSON.parse(readFileSync(options.file, 'utf8')).rooms[0].rounds
  assert.deepEqual(saved.map(r => r.coordinatorId), [a, b])
  const stale = (await plans())[a]
  await command('member', { id: a, role: '考证' }) // Same spelling, but now explicitly saved by the user.
  await assert.rejects(command('lead', { id: a, expectedPlan: stale }), /主管或分工已变化/)
  const updated = (await plans())[a]
  assert.equal(updated[1].source, 'custom')
  await command('lead', { id: a, expectedPlan: updated })
  assert.deepEqual(await roles(), ['考证', '默认', '手写'])
  assert.deepEqual(JSON.parse(readFileSync(options.file, 'utf8')).rooms[0].rounds, saved)
  const other = (await native.command('create', { title: '旧群', leadId: a, memberIds: [b], roles: template.roles })).room
  await native.command('lead', { roomId: other.id, id: b })
  assert.deepEqual((await native.command('roster', { roomId: other.id })).members.map(bot => bot.role), ['统筹与汇总', '考证'])
})

test('guide previews the active template at a retained caret and never replaces references or selected text', () => {
  const { GroupHero, mount, setNavigation } = fixture()
  const original = '@[目录](dsh-session:private)尾文'
  const state = { draft: original, draftRev: 1, attachmentIds: ['picture'], phase: 'plain' }
  const calls = []
  const editor = {
    state: { getSnapshot: () => state },
    draftSnapshot: { text: original, references: [{ offset: 0, length: original.length - 2, label: '目录', source: 'reference' }] },
    actions: {
      captureInsertion() { return { start: 0, end: 1, draftRev: 1 } },
      insertText(text, span) { calls.push({ text, span }); return true },
    },
  }
  const host = { get: key => key === 'sessions' ? { scope: () => ({}) } : { input: {
    for: () => editor, requestDraftInitialization() { assert.fail('Should preserve semantic document') },
  } } }
  const room = { id: 'a', title: '手改群名', leadId: 'bot', members: [{ id: 'bot' }] }
  setNavigation({ rooms: [room], directs: [] })
  const page = mount({ type: GroupHero, props: { host, sessionId: room.id } })
  for (const [template, expected] of [['代码评审', '兼容性和测试覆盖'], ['文稿审校', '数据和出处'], ['资料研究', '证据与反例'], ['发布检查', '回归测试记录']]) {
    room.template = template
    page.click('填入示例')
    const content = page.render().flatMap(node => node.children).filter(v => typeof v === 'string').join(' ')
    assert.ok(content.includes(expected) && content.includes('@目录') && content.includes('尾文'))
    assert.ok(!content.includes('dsh-session:private'))
    page.click('取消')
  }
  assert.deepEqual(calls, [])
  page.click('填入示例')
  state.draftRev++
  page.click('插入示例')
  assert.deepEqual(calls, [])
  state.draftRev--
  page.click('填入示例')
  page.click('插入示例')
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].span, { start: 1, end: 1, draftRev: 1 })
  assert.match(calls[0].text, /^\n请核对发布说明.*\n$/)
  assert.deepEqual(state.attachmentIds, ['picture'])
  assert.equal(state.draft, original)
})
