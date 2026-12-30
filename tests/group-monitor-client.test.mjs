import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  .replace('function apply(ctx) {', 'window.roots = { GroupMonitor, monitorCaption, roomMonitorRows, useNativeData }; function apply(ctx) {')
function harness() {
  let spec, cursor = 0
  const window = { __ModuleLoader__: { load(value) { spec = value } } }
  new Function('window', source)(window)
  const state = [], effects = [], jumps = []
  spec.factory(() => ({
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState(initial) {
      const i = cursor++
      if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial
      return [state[i], value => { state[i] = typeof value === 'function' ? value(state[i]) : value }]
    },
    useRef(current) { return state[cursor++] ??= { current } },
    useEffect(fn) { effects.push(fn) },
  }))
  const nodes = tree => Array.isArray(tree) ? tree.flatMap(nodes) : tree?.children ? [tree,...nodes(tree.children)] : []
  const render = (room, extra = {}) => {
    cursor = 0
    const root = window.roots.GroupMonitor({ room, jump: row => jumps.push(row), ...extra })
    const find = predicate => nodes(root).find(predicate)
    return { root, find, button: name => find(node => node.type === 'button' && node.children.includes(name)) }
  }
  return { ...window.roots, render, effects, jumps, reset: () => { cursor = 0 } }
}
const text = node => Array.isArray(node) ? node.map(text).join('') : node?.children ? text(node.children) : typeof node === 'string' ? node : ''
function group() {
  const now = Date.now()
  const members = ['组长','小雨','小文','小林','小夏'].map((nickname,i) => ({ nickname, id: String(i) }))
  const rows = [
    { memberId: '0', phase: 'delegating', status: 'running', startedAt: now-71000 },
    { memberId: '1', taskId: 'check', phase: 'working', status: 'running', startedAt: now-70000, lastOutputAt: now-2000, outputBytes: 2048 },
    { memberId: '2', taskId: 'copy', status: 'running', waiting: 'approval', attentionId: 'x' },
    { memberId: '3', taskId: 'test', status: 'failed', timedOut: true, hasPartial: true },
  ].map(r => ({ roundKey: 'a', ...r }))
  const tasks = rows.slice(1).map(row => ({ ...row, id: row.taskId, goal: '目标-' + row.taskId }))
  return { id: 'one', projectEpoch: 'e', members, leadId: '0', work: tasks,
    monitor: { running: 2, waiting: 1, failed: 1, done: 0, total: 4, rows },
    latestRound: { coordinatorId: '0', key: 'a', targets: [{ id: '0' }], tasks } }
}

test('monitor prioritizes exact waiting requests, separates idle and tracks a selected live task', () => {
  const { render, jumps, monitorCaption } = harness()
  const room = group()
  assert.match(monitorCaption(room.monitor), /待处理/)
  const view = render(room)
  assert.match(text(view.root), /小夏/)
  assert.ok(view.button('查看审批'))
  view.button('查看审批').props.onClick()
  assert.equal(jumps[0].attentionId, 'x')
  view.find(node => node.props['data-monitor-task'] === 'check').props.onClick()
  assert.match(text(render(room).root), /2 KB/)
  assert.match(text(render(room).root), /目标-check/)
  render(room).button('查看分工').props.onClick()
  assert.equal(jumps[1].taskId, 'check')
  room.monitor.rows[1].status = 'done'
  room.monitor.rows[1].endedAt = Date.now()
  assert.match(text(render(room).root), /目标-check/)
})

test('actionable questions and approvals come first in every order unless a user selected another row', () => {
  function* permutations(rows) {
    if (!rows.length) yield []
    for (const row of rows) {
      for (const rest of permutations(rows.filter(item => item !== row))) yield [row, ...rest]
    }
  }
  for (const [waiting, action] of [['question', '查看提问'], ['approval', '查看审批']]) {
    const room = group()
    room.monitor.rows[2].waiting = waiting
    let count = 0
    for (const order of permutations(room.monitor.rows)) {
      const { render, jumps, monitorCaption } = harness()
      room.monitor.rows = order
      assert.equal(monitorCaption(room.monitor), '2 项待处理')
      const initial = render(room)
      initial.button(action).props.onClick()
      assert.equal(jumps.at(-1).attentionId, 'x')
      initial.find(node => node.props['data-monitor-task'] === 'test').props.onClick()
      room.monitor.rows = order.toReversed()
      render(room).button('查看并处理').props.onClick()
      assert.equal(jumps.at(-1).taskId, 'test')
      const stale = render(room, { stale: true, reload() {} })
      assert.ok(stale.button('重新连接'))
      assert.equal(stale.button(action), undefined)
      assert.equal(stale.button('查看并处理'), undefined)
      count++
    }
    assert.equal(count, 24)
  }
})

test('a failed mention for a former member is still visible among finished rows', () => {
  const { render, monitorCaption } = harness()
  const room = group()
  room.monitor = { failed: 0, waiting: 0, total: 0, done: 0, rows: [
    { memberId: 'former', roundKey: 'a', status: 'failed', timedOut: true, historical: true },
  ] }
  room.latestRound.targets = [{ id: 'former', name: '已离群的助手' }]
  assert.doesNotMatch(monitorCaption(room.monitor), /待处理/)
  const view = render(room)
  assert.match(text(view.root), /已结束.*已离群的助手.*已超时/)
  assert.doesNotMatch(text(view.root), /需要你处理|待处理/)
  assert.equal(view.button('查看失败投递'), undefined)
})

test('failed tasks expose recovery, while old rounds cannot act on a newer assignment', () => {
  const { render, jumps } = harness()
  const room = group()
  render(room).find(node => node.props['data-monitor-task'] === 'test').props.onClick()
  const view = render(room)
  assert.match(text(view.root), /超时/)
  view.button('查看并处理').props.onClick()
  assert.equal(jumps[0].taskId, 'test')
  room.monitor.rows = [{ ...room.monitor.rows[3], roundKey: 'old' }]
  assert.doesNotMatch(text(render(room).root), /目标-test/)
  assert.equal(render(room).button('查看并处理'), undefined)
})

test('a missing receipt prompts verification before resending and never offers blind replay', () => {
  const { render } = harness()
  const room = group()
  room.monitor = { total: 1, failed: 1, done: 0, rows: [
    { memberId: '0', roundKey: room.latestRound.key, status: 'interrupted', needsCheck: true },
  ] }
  const view = render(room)
  assert.match(text(view.root), /请先核对工作区和外部任务/)
  assert.equal(view.button('查看失败投递'), undefined)
})

test('a disconnected monitor does not claim live activity or allow stale approvals', () => {
  const { render } = harness()
  const view = render(group(), { stale: true, reload() {} })
  assert.ok(view.button('重新连接'))
  assert.equal(view.button('查看审批'), undefined)
  assert.doesNotMatch(text(view.root), /正在执行/)
})

test('an empty room and a direct mention can both use the monitor without assignments', () => {
  const { render } = harness()
  const room = group()
  delete room.monitor
  delete room.latestRound
  assert.match(text(render(room).root), /暂无任务/)
  room.monitor = { done: 1, total: 1, rows: [{ status: 'done', memberId: '0', roundKey: 'new' }] }
  room.latestRound = { key: 'new', targets: [{ id: '0', status: 'done', summary: '核对完毕' }], tasks: [] }
  assert.match(text(render(room).root), /核对完毕/)
})
