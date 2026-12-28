import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

test('DSH can resolve the packaged Commander icon without loading the plugin', () => {
  const manifest = new URL(import.meta.resolve('dsh-agent-conductor/package.json'))
  const { icon, files } = JSON.parse(readFileSync(manifest, 'utf8'))
  assert.equal(icon, './assets/icon-180.png')
  assert.ok(files.includes('assets') || files.includes(icon.slice(2)))
  const url = new URL(icon, manifest)
  assert.equal(import.meta.resolve('dsh-agent-conductor/icon'), url.href)
  const png = readFileSync(url)
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.ok(png.length <= 256 * 1024, 'DSH limits plugin icons to 256 KiB')
})
