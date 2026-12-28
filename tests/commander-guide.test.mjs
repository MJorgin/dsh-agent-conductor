import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createNativeGroups } from '../conductor-native.js'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  .replace('function apply(ctx) {', `window.roots = { EmptyGroups, CommanderGuide, CreateRoom, createRoomListeners }
    t = (key, vars) => interpolate(COPY[window.lang][key] ?? key, vars)
    function apply(ctx) {`)
const nodes = value => Array.isArray(value) ? value.flatMap(nodes)
  : value && typeof value === 'object' ? [value, ...nodes(value.children)] : []

function fixture(lang = 'zh') {
  const storage = new Map()
  let module, cursor, state
  const window = { lang, __ModuleLoader__: { load: spec => { module = spec } },
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) } }
  new Function('window', 'fetch', source)(window, () => assert.fail('A practice group must not use the network'))
  module.factory(id => {
    assert.equal(id, 'react')
    return {
      createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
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
  return { ...window.roots, storage, mount }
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
    memberIds: ['cli'], roles: { model: '统筹分工并汇总结论', cli: '核对引文' }, legacyId: undefined }]])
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
