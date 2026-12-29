import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

// Exercise the production components without a running DSH or any real account.
const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  .replace('function apply(ctx) {', `window.roots = { CreateRoom, RoomDetails }
    useNativeData = () => ({ data: window.data })
    navigation = { rooms: [], hiddenWorkspaceIds: [] }
    function apply(ctx) {`)
const model = { id: 'lead', kind: 'model', nickname: '小审', modelName: 'Flash' }
const tool = { id: 'cli', kind: 'cli', modelName: 'OpenCode' }
const editor = { id: 'second', kind: 'model', modelName: 'Editor' }
const nodes = value => Array.isArray(value) ? value.flatMap(nodes)
  : value && typeof value === 'object' ? [value, ...nodes(value.children)] : []
const text = item => typeof item === 'string' ? item : (item?.children || []).map(text).join('')

function fixture(bots = [model, tool, editor], members = [model]) {
  let module, hooks, cursor
  const data = { bots, connections: [], cliAgents: [] }
  const window = { data, __ModuleLoader__: { load: spec => { module = spec } } }
  new Function('window', source)(window)
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState(initial) {
      const state = hooks, index = cursor++
      if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial
      return [state[index], value => { state[index] = typeof value === 'function' ? value(state[index]) : value }]
    },
    useRef: current => ({ current }), useEffect() {}, useSyncExternalStore: (_, get) => get(),
  }
  module.factory(() => react)
  const room = { id: 'A', title: '评审', projectEpoch: 'epoch', leadId: model.id, members }
  const calls = []
  const run = async (action, fields) => { calls.push([action, fields]); return { ok: true } }
  function mount({ type, props }) {
    const state = []
    const render = () => {
      cursor = 0
      hooks = state
      return nodes(type(props))
    }
    const component = name => render().find(item => (item.type?.name || item.type) === name)
    const button = label => render().find(item => item.type === 'button' && text(item).includes(label))
    const click = label => {
      const el = button(label)
      assert.ok(el, 'missing button ' + label)
      assert.ok(!el.props.disabled, 'unexpected disabled ' + label)
      return el.props.onClick()
    }
    return { component, button, click, render, submit: () => component('form').props.onSubmit({ preventDefault() {} }) }
  }
  const create = mount({ type: window.roots.CreateRoom, props: { ...data, spaces: [], run, saveBot: run, close() {} } })
  const panel = mount({ type: window.roots.RoomDetails, props: { room, host: { get() {} }, run, busy: false } })
  const invite = () => { panel.click('添加成员'); return mount(panel.component('InviteMembers')) }
  return { room, data, calls, run, create, panel, invite }
}

test('new group keeps the title, selected bots and edited role when the local assistant picker closes', async () => {
  const { create, calls } = fixture()
  create.click('代码评审')
  create.component('input').props.onChange({ target: { value: '我的群' } })
  create.component('BotPicker').props.onPick('lead')
  await create.submit()
  const role = () => create.render().find(item => item.props['aria-label']?.endsWith('的本群分工'))
  role().props.onChange({ target: { value: '自定义职责' } })
  create.click('添加本机助手')
  const picker = create.component('AssistantPicker').props
  assert.deepEqual(picker.selectedIds, ['lead'])
  assert.equal(picker.room, undefined)
  picker.close()
  assert.equal(create.component('input').props.value, '我的群')
  assert.equal(role().props.value, '自定义职责')
  create.click('添加本机助手')
  create.component('AssistantPicker').props.close(tool)
  assert.deepEqual(calls, [])
  await create.submit()
  assert.equal(calls.length, 1)
  assert.equal(calls[0][1].leadId, model.id)
  assert.equal(calls[0][1].roles.lead, '自定义职责')
  assert.deepEqual(calls[0][1].memberIds, [tool.id])
})

test('CLI-only draft explains supervision; offering a model never turns a CLI into the supervisor', async () => {
  const { create, calls } = fixture()
  create.click('添加本机助手')
  create.component('AssistantPicker').props.close(tool)
  assert.ok(create.render().some(item => text(item).includes('模型 Bot 当主管')))
  await create.submit()
  assert.equal(create.button('创建并打开').props.disabled, true)
  create.click('创建模型 Bot')
  assert.ok(create.component('BotForm').props.modelOnly)
  create.component('BotForm').props.close(model)
  await create.submit()
  assert.equal(calls[0][1].leadId, model.id)
  assert.deepEqual(calls[0][1].memberIds, [tool.id])
})

test('the only saved bot is already in the group; create and local actions remain reachable', () => {
  const { panel, invite, data, room, run, calls } = fixture([model])
  const add = invite()
  assert.ok(add.button('创建模型 Bot'))
  add.click('添加本机助手')
  const local = add.component('AssistantPicker').props
  assert.equal(local.room, room)
  assert.equal(local.run, run)
  assert.deepEqual(local.selectedIds, ['lead'])
  local.close()
  assert.ok(add.button('创建模型 Bot'))
  add.click('添加本机助手')
  data.bots.push(tool)
  room.members.push(tool)
  add.component('AssistantPicker').props.close(tool)
  assert.equal(panel.component('InviteMembers'), undefined)
  assert.deepEqual(calls, []) // the picker already saved the membership
})

test('adding a local assistant preserves pending multi-picks and submits the batch for the same epoch', async () => {
  const { invite, calls, room } = fixture()
  const add = invite()
  const pick = () => add.component('BotPicker').props
  pick().onPick(editor.id)
  add.click('添加本机助手')
  const local = add.component('AssistantPicker').props
  assert.deepEqual(local.selectedIds, [model.id, editor.id])
  assert.equal(local.draftRoom, room)
  assert.equal(local.room, undefined)
  local.close(tool)
  assert.deepEqual(pick().selected, [editor.id, tool.id])
  assert.deepEqual(calls, [])
  await add.click('加入本群')
  assert.deepEqual(calls, [['members', { roomId: 'A', expectedEpoch: 'epoch', ids: [editor.id, tool.id] }]])
})

test('model creation preselects the member without automatically changing the roster', async () => {
  const { invite, calls, room } = fixture()
  const add = invite()
  add.click('添加本机助手')
  add.component('AssistantPicker').props.onModel()
  const form = add.component('BotForm')
  assert.equal(form.props.modelOnly, true)
  form.props.close()
  assert.ok(add.component('AssistantPicker'))
  add.component('AssistantPicker').props.close()
  add.click('创建模型 Bot')
  add.component('BotForm').props.close(editor)
  assert.deepEqual(add.component('BotPicker').props.selected, [editor.id])
  assert.deepEqual(calls, [])
  room.members.push(editor) // another window already added the selected member
  assert.deepEqual(add.component('BotPicker').props.selected, [])
  assert.ok(add.button('加入本群').props.disabled)
})

test('full group and last available seat prevent accidental extra invitations', () => {
  const many = [model, ...Array.from({ length: 6 }, (_, i) => ({ id: String(i) }))]
  const { room, panel, invite } = fixture([...many, editor, tool], many)
  const add = invite()
  add.component('BotPicker').props.onPick(editor.id)
  assert.ok(add.button('创建模型 Bot')?.props.disabled || !add.button('创建模型 Bot'))
  assert.ok(add.button('添加本机助手')?.props.disabled || !add.button('添加本机助手'))
  room.members.push(tool)
  assert.ok(add.button('加入本群').props.disabled)
  add.click('取消')
  assert.equal(panel.button('添加成员'), undefined)
  assert.ok(panel.render().some(item => text(item).includes('群成员已满')))
})

test('a CLI-only draft can explicitly choose an existing supervisor at review without going back', async () => {
  const { create, calls } = fixture()
  create.click('添加本机助手')
  create.component('AssistantPicker').props.close(tool)
  await create.submit()
  assert.equal(create.button('创建并打开').props.disabled, true)
  const leads = create.component('BotPicker').props
  assert.deepEqual(leads.bots.map(b => b.id), [model.id, editor.id])
  leads.onPick(editor.id)
  await create.submit()
  assert.equal(calls[0][1].leadId, editor.id)
  assert.deepEqual(calls[0][1].memberIds, [tool.id])
})
