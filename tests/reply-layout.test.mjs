import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

// CSS is injected by the plugin. Inspect the actual rules, including later
// declarations for the same selector (the previous width caps were separate).
const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const css = source.split('style.textContent = `')[1].split('`')[0]
function rule(selector) {
  return css.split('\n')
    .filter(line => line.startsWith(selector + ' {'))
    .map(line => line.slice(line.indexOf('{') + 1, line.lastIndexOf('}')))
    .join(';').replaceAll(/\s+/g, '')
}

test('group replies use the DSH column, with fixed top-aligned avatars and compact short text (#28)', () => {
  assert.match(rule('.dshc-group-replies'), /grid-template-columns:minmax\(0,1fr\)/)
  const reply = rule('.dshc-group-reply')
  assert.match(reply, /grid-template-columns:32pxminmax\(0,1fr\)/)
  assert.match(reply, /align-items:start/)
  assert.match(rule('.dshc-group-reply-name'), /overflow-wrap:anywhere/)
  const bubble = rule('.dshc-group-bubble')
  assert.match(bubble, /justify-self:start/)
  assert.match(bubble, /max-width:100%/)
  assert.match(bubble, /overflow-wrap:anywhere/)
  for (const suffix of ['replies', 'reply', 'bubble', 'progress']) {
    assert.doesNotMatch(rule('.dshc-group-' + suffix), /(?:^|;)(?:max-)?width:\d+px/)
  }
})

test('wide Markdown scrolls within the reply, preserving native code wrapping and media sizing', () => {
  assert.match(rule('.dshc-group-bubble .md-table-wide'), /overflow-x:auto/)
  assert.match(rule('.dshc-group-bubble .md-table-wide>table'), /(?:^|;)width:auto/)
  const pre = rule('.dshc-group-bubble pre')
  assert.match(pre, /overflow-x:auto/)
  assert.doesNotMatch(pre, /white-space:/)
  assert.match(rule('.dshc-group-bubble img'), /max-width:100%/)
})
