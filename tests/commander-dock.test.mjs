import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  .replace('function apply(ctx) {', `window.test = {
    readDockPreference, dockLayout, draggedDock, dockTimestamp, claimStarPrompt, ConductorShell
  }; function apply(ctx) {`)

function fixture() {
  const saved = new Map()
  const states = []
  let hook
  const react = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useRef: current => states[hook++] ??= { current },
    useState(value) {
      const key = hook++
      if (!(key in states)) states[key] = typeof value === 'function' ? value() : value
      return [states[key], next => { states[key] = next }]
    },
    useEffect() {}, useLayoutEffect() {}, useSyncExternalStore: (_, read) => read(),
  }
  const window = {
    localStorage: { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) },
    __ModuleLoader__: { load: spec => spec.factory(() => react) },
  }
  new Function('window', source)(window)
  const host = { get: key => key === 'layout' ? { panelInfo: { getSnapshot: () => ({ activePanelId: 'conductor' }) } } : null }
  const splitter = () => {
    hook = 0
    return window.test.ConductorShell({ host }).children.find(node => node?.props?.role === 'separator').props
  }
  return { ...window.test, window, saved, splitter }
}

test('dock clamps the actual width without losing the preferred width on a narrow screen', () => {
  const { dockLayout, draggedDock } = fixture()
  const preference = { width: 370, folded: false }
  const desktop = dockLayout(1100, preference)
  assert.equal(desktop.width, 370)
  assert.equal(dockLayout(625, preference).width, 220)
  assert.equal(dockLayout(580, preference).width, 44)
  const peek = dockLayout(350, preference, true)
  assert.equal(peek.reserved, 44)
  assert.equal(peek.width, 326)
  assert.equal(dockLayout(980, preference).width, 370)
  const start = { preference, ...desktop }
  assert.equal(draggedDock(start, 120, desktop.limit).width, 420)
  assert.equal(draggedDock(start, -215, desktop.limit).width, 200)
  assert.deepEqual(draggedDock(start, -280, desktop.limit), { width: 370, folded: true })
  assert.equal(draggedDock({ ...start, width: 44, folded: true }, 210, desktop.limit).width, 254)
})

test('pointer capture, cancellation, double click and keyboard resizing preserve the last committed choice', t => {
  const { splitter, readDockPreference, saved, window } = fixture()
  let captured
  const original = globalThis.getComputedStyle
  let direction = 'ltr'
  globalThis.getComputedStyle = () => ({ direction })
  t.after(() => {
    if (original) globalThis.getComputedStyle = original
    else delete globalThis.getComputedStyle
  })
  const pointer = { pointerId: 3, button: 0, isPrimary: true, preventDefault() {}, clientX: 600,
    currentTarget: { setPointerCapture: id => { captured = id } } }
  const width = () => splitter()['aria-valuenow']
  const key = key => splitter().onKeyDown({ key, preventDefault() {}, stopPropagation() {} })
  assert.equal(width(), 274)
  splitter().onPointerDown(pointer)
  assert.equal(captured, 3)
  splitter().onPointerMove({ ...pointer, pointerId: 4, clientX: 700 })
  assert.equal(width(), 274)
  splitter().onPointerMove({ ...pointer, clientX: 700 })
  assert.equal(width(), 374)
  assert.equal(saved.size, 0)
  splitter().onLostPointerCapture({ ...pointer, type: 'lostpointercapture' })
  assert.equal(width(), 274)
  splitter().onPointerDown(pointer)
  splitter().onPointerUp({ ...pointer, type: 'pointerup' })
  assert.equal(saved.size, 0)
  splitter().onPointerDown(pointer)
  splitter().onPointerMove({ ...pointer, clientX: 690 })
  splitter().onPointerUp({ ...pointer, clientX: 690, type: 'pointerup' })
  assert.deepEqual(readDockPreference(), { width: 364, folded: false })
  key('Enter')
  assert.equal(width(), 44)
  assert.deepEqual(readDockPreference(), { width: 364, folded: true })
  key('ArrowRight')
  assert.equal(width(), 364)
  direction = 'rtl'
  key('ArrowLeft')
  assert.equal(width(), 372)
  splitter().onDoubleClick()
  assert.equal(width(), 274)
  const id = [...saved.keys()][0]
  for (const value of ['bad', 'null', '{"width":0}', '{"width":999}', '{"width":"300","folded":"false"}']) {
    saved.set(id, value)
    assert.deepEqual(readDockPreference(), { width: 274, folded: false })
  }
  delete window.localStorage
  key('End')
  assert.equal(width(), 420)
  key('Home')
  assert.equal(width(), 274)
})

test('timestamps handle missing data, midnight and year changes', () => {
  const { dockTimestamp } = fixture()
  const now = new Date(2026, 11, 24, 14, 30).getTime()
  assert.equal(dockTimestamp(null, now), '')
  assert.equal(dockTimestamp(now, now), '刚刚')
  assert.equal(dockTimestamp(now - 120000, now), '14:28')
  assert.equal(dockTimestamp(new Date(2026, 11, 23).getTime(), now), '12/23')
  assert.equal(dockTimestamp(new Date(2025, 11, 23).getTime(), now), '2025/12/23')
})

test('the optional star invitation needs a matching new acceptance and is shown once per profile', () => {
  const { claimStarPrompt, saved, window } = fixture()
  const room = { id: 'a', projectEpoch: 'epoch' }
  const result = { room, acceptedTaskId: 'task' }
  assert.equal(claimStarPrompt(null, room, 'task'), false)
  assert.equal(claimStarPrompt({ room }, room, 'task'), false)
  assert.equal(claimStarPrompt(result, room, 'other'), false)
  assert.equal(claimStarPrompt(result, { ...room, projectEpoch: 'new' }, 'task'), false)
  assert.equal(saved.size, 0)
  assert.equal(claimStarPrompt(result, room, 'task'), true)
  assert.equal(claimStarPrompt({ room, acceptedTaskId: 'second' }, room, 'second'), false)
  delete window.localStorage
  assert.equal(claimStarPrompt(result, room, 'task'), false)
})
