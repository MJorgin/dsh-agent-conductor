import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  .replace('function apply(ctx) {', `window.Dialog = Dialog
    t = key => COPY[window.lang][key] ?? key
    function apply(ctx) {`)

function render(title, side, lang = 'zh') {
  let module, closes = 0
  const window = { lang, __ModuleLoader__: { load: spec => { module = spec } } }
  new Function('window', source)(window)
  module.factory(() => ({
    createElement: (type, props, ...children) => ({ type, props, children: children.filter(Boolean) }),
    useRef: () => ({}), useEffect() {},
  }))
  const content = { type: 'section' }
  const dialog = window.Dialog({ title, side, children: content, close: () => { closes++ } })
  const [header, body] = dialog.children
  return { dialog, header, body, content, closes: () => closes }
}

test('group details and CLI drawers keep a labelled close button before the title, outside scrolling content (#37)', () => {
  for (const [title, lang, label] of [['群详情', 'zh', '关闭'], ['CLI connections', 'en', 'Close']]) {
    const { dialog, header, body, content, closes } = render(title, true, lang)
    assert.equal(dialog.props['data-side'], true)
    assert.equal(dialog.props['aria-label'], title)
    const [button, heading] = header.children
    assert.equal(button.type, 'button')
    assert.equal(button.props.type, 'button')
    assert.equal(button.props['aria-label'], label)
    assert.deepEqual(heading.children, [title])
    assert.equal(body.props.className, 'dshc-dialog-body')
    assert.deepEqual(body.children, [content])
    button.props.onClick()
    assert.equal(closes(), 1)
  }
})

test('nested forms keep their original layout and Escape dismisses just the active dialog', () => {
  const drawer = render('CLI 连接', true)
  const form = render('编辑 CLI 连接', false)
  assert.equal(form.dialog.props['data-side'], undefined)
  assert.deepEqual(form.header.children.map(item => item.type), ['h2', 'button'])
  assert.equal(form.body, form.content)
  for (const active of [form, drawer]) {
    const events = []
    active.dialog.props.onCancel({ preventDefault: () => events.push('cancel'), stopPropagation: () => events.push('stop') })
    assert.deepEqual(events, ['cancel', 'stop'])
    assert.equal(active.closes(), 1)
    if (active === form) assert.equal(drawer.closes(), 0)
  }
})

test('scrolling a drawer cannot move its title into the native window controls', () => {
  const css = readFileSync(new URL('../client.css', import.meta.url), 'utf8')
  const rules = selector => css.split('\n').filter(line => line.startsWith(selector + ' {')).join('')
  const drawer = rules('.dshc-dialog[data-side]')
  assert.match(drawer, /--dsh-frame-top-clearance/)
  assert.match(drawer, /overflow:clip/)
  assert.match(rules('.dshc-dialog-body'), /overflow:auto/)
  assert.doesNotMatch(rules('.dshc-dialog[data-side]>.dshc-dialog-head'), /top:calc\(-/)
  const hitArea = rules('.dshc-dialog[data-side]>.dshc-dialog-head .dshc-text-btn')
  assert.match(hitArea, /width:44px/)
  assert.match(hitArea, /height:44px/)
})

test('cancelling a native file panel keeps the enclosing dialog and its draft open', () => {
  for (const title of ['OpenCode', '编辑 CLI 连接', '更换头像']) {
    const form = render(title, false)
    const input = { type: 'file' }
    const event = { target: input, currentTarget: form.dialog, preventDefault() {}, stopPropagation() {} }
    form.dialog.props.onCancel(event)
    assert.equal(form.closes(), 0, title)
    form.dialog.props.onCancel({ ...event, target: form.dialog })
    assert.equal(form.closes(), 1, 'Escape on the dialog itself must still dismiss it')
  }
})
