import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const source = read('client.js').replace('function apply(ctx) {', `
  window.ui = { CommanderGuide, EmptyGroups, createRoomListeners }
  navigation = window.navigation
  t = (key, vars) => interpolate(COPY[window.lang][key] ?? key, vars)
  function apply(ctx) {`)
const key = 'dsh-agent-conductor.guide.v1'
const walk = node => Array.isArray(node) ? node.flatMap(walk)
  : node && typeof node === 'object' ? [node, ...walk(node.children)] : []

function fixture({ lang = 'zh', seen, blocked, reduced, rooms = [], directs = [] } = {}) {
  const storage = new Map(seen ? [[key, 'seen']] : [])
  const opened = []
  let module, i, hooks
  const window = {
    lang, navigation: Object.freeze({ rooms, directs }),
    __ModuleLoader__: { load: spec => { module = spec } },
    matchMedia: query => ({ matches: reduced && query === '(prefers-reduced-motion: reduce)' }),
    localStorage: {
      getItem(k) { if (blocked) throw Error('disabled'); return storage.get(k) },
      setItem(k, v) { if (blocked) throw Error('disabled'); storage.set(k, v) },
    },
  }
  new Function('window', 'fetch', source)(window, () => assert.fail('The local walkthrough must never fetch'))
  module.factory(() => ({
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useRef: () => ({ current: null }), useEffect: effect => effect(),
    useState(initial) {
      const index = i++, state = hooks
      if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial
      return [state[index], next => { state[index] = typeof next === 'function' ? next(state[index]) : next }]
    },
  }))
  function mount({ type, props }) {
    const state = []
    const render = () => { hooks = state; i = 0; return walk(type(props)) }
    const find = name => render().find(n => (n.type?.name || n.type) === name)
    const click = label => {
      const node = render().find(n => n.type === 'button' && (n.props['aria-label'] ? n.props['aria-label'] === label : n.children.includes(label)))
      assert.ok(node, 'Missing button ' + label)
      assert.equal(node.props.type, 'button')
      node.props.onClick({ type: 'click' })
    }
    const text = () => render().flatMap(n => n.children.filter(x => typeof x === 'string')).join(' ')
    const image = () => render().filter(n => n.type === 'img').map(n => n.props.src).join(' ')
    return { render, find, click, text, image }
  }
  window.ui.createRoomListeners.add(value => opened.push(value))
  const page = mount({ type: window.ui.EmptyGroups })
  const guide = () => mount(page.find('CommanderGuide'))
  return { storage, opened, page, guide }
}

test('a first visit stays local, changing a clue changes the recommendation, and a returned draft can be restored', () => {
  const { storage, opened, guide } = fixture()
  const tour = guide()
  const recommendation = () => tour.render().find(n => n.props['data-best']).children[0].children[0]
  assert.match(tour.image(), /captain.svg#move-idle/)
  assert.match(tour.text(), /Lauren Tan.*poteto-mode/)
  tour.click('180 席，有空位')
  assert.equal(recommendation(), 'A')
  assert.match(tour.text(), /90 个空位/)
  assert.match(tour.image(), /potato.svg#move/)
  tour.click('90 席，有候补')
  assert.equal(recommendation(), 'B')
  assert.match(tour.text(), /先问意向/)
  tour.click('试试搭配')
  assert.equal(storage.size, 0)
  assert.match(tour.image(), /captain.svg#move-plan/)
  tour.click('查看示例初稿')
  assert.deepEqual([...storage], [[key, 'seen']])
  assert.match(tour.text(), /90 席已满/)
  assert.match(tour.image(), /captain.svg#move-draft/)
  tour.click('试试退回')
  assert.match(tour.image(), /captain.svg#move-returned/)
  tour.click('2 · 土豆姐模式')
  tour.click('180 席，有空位')
  tour.click('试试搭配')
  tour.click('汉堡模式')
  tour.click('查看示例初稿')
  assert.match(tour.text(), /180 个座位只坐了 90 人/)
  tour.click('回到原练习')
  assert.match(tour.text(), /页脚漏了签到表/)
  assert.match(tour.text(), /90 席已满/)
  tour.click('模拟补齐并复核')
  assert.match(tour.text(), /第二稿/)
  assert.match(tour.image(), /captain.svg#move-done/)
  assert.deepEqual(opened, [])
  tour.click('用这套搭配建群')
  assert.deepEqual(opened, [{ burger: true, potato: true }])
  assert.deepEqual([...storage], [[key, 'seen']])
})

test('all four combinations change the group preview and the practice without copying data into another group', () => {
  for (const [burger, potato, kind] of [[true, true, 'both'], [true, false, 'burger'], [false, true, 'potato'], [false, false, 'plain']]) {
    const draft = Object.freeze({ text: '未发送的草稿', attachmentIds: Object.freeze(['file']) })
    const room = Object.freeze({ id: 'old', draft, collaboration: Object.freeze({ burger: false, potato: true }) })
    const { guide, page, opened } = fixture({ rooms: [room] })
    assert.equal(page.find('CommanderGuide'), undefined)
    page.click('重看引导')
    const tour = guide()
    tour.click('3 · 自由搭配')
    if (!burger) tour.click('汉堡模式')
    if (!potato) tour.click('土豆姐模式')
    assert.equal(tour.find('section').props['data-kind'], kind)
    assert.deepEqual(tour.find('CollaborationAvatar').props.room.collaboration, { burger, potato })
    assert.deepEqual(tour.render().filter(n => n.props.role === 'switch').map(n => n.props['aria-checked']), [burger, potato])
    tour.click('查看示例初稿')
    assert.match(tour.text(), burger ? /独立验收/ : /自检/)
    assert.match(tour.text(), potato ? /B\s+·/ : /建议\s+·/)
    tour.click('模拟复核通过')
    assert.deepEqual(opened, [])
    tour.click('用这套搭配建群')
    assert.deepEqual(opened, [{ burger, potato }])
    assert.equal(room.draft, draft)
    assert.deepEqual(room.collaboration, { burger: false, potato: true })
  }
})

test('the existing seen flag and private chats suppress auto-start, Escape and explicit creation respect the original scope', () => {
  for (const config of [{ seen: true }, { directs: [{ id: 'direct' }] }]) {
    const { page, opened, guide } = fixture(config)
    assert.equal(page.find('CommanderGuide'), undefined)
    page.click('重看引导')
    guide().click('直接建群')
    assert.deepEqual(opened, [undefined])
  }
  const { guide, page, storage, opened } = fixture()
  const root = guide().find('section')
  root.props.onKeyDown({ key: 'Escape', isComposing: true })
  assert.equal(storage.size, 0)
  root.props.onKeyDown({ key: 'Escape', preventDefault() {}, stopPropagation() {} })
  assert.equal(page.find('CommanderGuide'), undefined)
  assert.deepEqual([...storage], [[key, 'seen']])
  assert.deepEqual(opened, [])
})

test('English practice supports reduced motion, blocked storage and local art only', () => {
  const { guide, opened, storage } = fixture({ lang: 'en', blocked: true, reduced: true })
  const tour = guide()
  assert.match(tour.image(), /captain.svg#still-idle/)
  tour.click('Enable motion')
  assert.match(tour.image(), /captain.svg#move-idle/)
  tour.click('Reduce motion')
  tour.click('180 seats, spare')
  assert.match(tour.image(), /potato.svg#still/)
  tour.click('Try a combination')
  tour.click('Burger mode')
  tour.click('See the sample draft')
  assert.doesNotMatch(tour.text(), /\p{Script=Han}/u)
  tour.click('Try returning it')
  tour.click('Add source and review')
  assert.match(tour.text(), /Revised draft/)
  tour.click('Exit practice')
  assert.deepEqual(opened, [])
  assert.equal(storage.size, 0)
  for (const file of ['guide/captain', 'guide/potato', 'guide/coast', ...[0, 1, 2, 3].map(n => 'modes/bite-' + n)]) {
    const svg = read('assets/' + file + '.svg')
    assert.match(svg, /^<svg\b/)
    assert.doesNotMatch(svg, /<script|\bon\w+=|href="(?!#)|url\((?!#)/i)
  }
})
