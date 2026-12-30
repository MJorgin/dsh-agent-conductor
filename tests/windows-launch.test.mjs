// Exercise real Windows path resolution and process spawning without a vendor
// login, network requests, or a shell. The fixture mirrors the npm bin layout.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { discoverCli, resolveCliLaunch } from '../conductor-setup.js'
import { AGENTS, resolveArgv0 } from '../index.js'

test('real Windows process receives one literal task through a discovered or saved npm entry',
  { skip: process.platform !== 'win32' }, async t => {
    const root = mkdtempSync(join(tmpdir(), '指挥官 npm '))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const script = join(root, 'node_modules', '@tencent-ai', 'codebuddy-code', 'bin', 'codebuddy')
    const shim = join(root, 'codebuddy.cmd')
    mkdirSync(dirname(script), { recursive: true })
    writeFileSync(script, 'console.log(JSON.stringify(process.argv.slice(2)))')
    writeFileSync(shim, '@exit /b 9\r\n')
    const agent = AGENTS.find(item => item.id === 'workbuddy')
    const host = {
      async resolveExecutable(name) {
        if (name === 'node') return process.execPath
        if (name === 'codebuddy' || name === shim) return shim
        throw Object.assign(Error('not found'), { code: 'ENOENT' })
      },
    }
    const env = { PATH: root }
    const task = '中文任务 & review "%PATH%" (plain text)'
    const found = await discoverCli(agent, host, { env })
    assert.equal(found.candidates[0].executable, script)
    const saved = await resolveCliLaunch(agent, host, found.candidates[0].executable, 'win32', { env })
    const argv = await resolveArgv0(host, agent, ['codebuddy', '-p', task], 'win32', env)
    assert.deepEqual(argv, [...saved, '-p', task])
    const result = execFileSync(argv[0], argv.slice(1), { encoding: 'utf8', shell: false })
    assert.deepEqual(JSON.parse(result), ['-p', task])
  })
