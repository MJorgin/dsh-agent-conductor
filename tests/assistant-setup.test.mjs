import assert from 'node:assert/strict'
import test from 'node:test'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply, createConductorHandler } from '../index.js'
import { discoverCli, resolveCliProgram } from '../conductor-setup.js'

const owner = { principal: { kind: 'owner' } }
const codex = { id: 'codex', name: 'Codex', argv: ['codex'] }
const app = '/Applications/Codex.app/Contents/Resources/codex'
function provider(executables = {}) {
  return {
    calls: [],
    async resolveExecutable(name) {
      this.calls.push(name)
      if (Object.hasOwn(executables, name)) return executables[name]
      throw Error('not found on PATH /private/tool-log')
    },
    spawn() { assert.fail('setup must not start programs') },
  }
}

async function request(host, body, { guest, origin, platform = 'darwin', get } = {}) {
  const server = createConductorHandler({
    connection: { admit: () => ({ peer: owner }) }, native: {}, platform,
    getSubprocess: () => host,
  })
  const req = {
    method: get ? 'GET' : 'POST',
    url: get ? '/conductor/availability?id=codex' : '/conductor/native/assistant-setup',
    headers: { host: 'localhost', origin: origin || 'http://localhost' },
    async *[Symbol.asyncIterator]() { yield JSON.stringify(body) },
  }
  const res = {
    writeHead(status, headers) { this.status = status; this.headers = headers },
    end(data) { this.data = JSON.parse(data) },
  }
  await server(req, res, guest ? { principal: { kind: 'guest' } } : owner)
  return res
}

test('setup is same-origin and owner-only, returns user-selectable sources and no executable paths in availability', async () => {
  const host = provider({ [app]: app, codex: '/private/my cli/codex', '/usr/local/bin/codex': '/private/my cli/codex' })
  const input = { agentId: 'codex' }
  assert.equal((await request(host, input, { guest: true })).status, 403)
  assert.equal((await request(host, input, { origin: 'https://evil.invalid' })).status, 403)
  assert.equal((await request(host, { ...input, executable: '/tmp/arbitrary' })).status, 400)
  assert.equal((await request(host, { agentId: '../x' })).status, 400)
  assert.deepEqual(host.calls, [])
  const result = await request(host, input)
  assert.equal(result.status, 200)
  assert.equal(result.headers['cache-control'], 'no-store')
  const [item] = result.data.agents
  assert.equal(item.status, 'available')
  assert.deepEqual(item.candidates.map(c => [c.source, c.executable]), [['path', '/private/my cli/codex'], ['app', app]])
  assert.doesNotMatch(item.plan.prompt, /private|Applications/)
  const summary = await request(host, null, { get: true })
  assert.equal(summary.data.agents[0].count, 2)
  assert.equal(summary.data.agents[0].authentication, 'unknown')
  assert.doesNotMatch(JSON.stringify(summary.data), /private|Applications/)
})

test('discovery, dispatch and trials use the same fallback when a PATH entry is missing', async () => {
  const host = provider({ [app]: app })
  const { data } = await request(host, { agentId: 'codex' })
  const [entry] = data.agents
  assert.equal(entry.candidates[0].source, 'app')
  assert.equal(entry.candidates[0].executable, app)
  assert.equal((await request(host, null, { get: true })).data.agents[0].source, 'app')
  assert.equal(await resolveCliProgram(codex, host, 'codex', 'darwin'), app)
  host.calls.length = 0
  await assert.rejects(resolveCliProgram(codex, host, '/old/codex', 'darwin'))
  assert.deepEqual(host.calls, ['/old/codex'])
  assert.equal(await resolveCliProgram(codex, host, app, 'darwin'), app)
})

test('one macOS Codex installation has one choice even with a launcher and a separate embedded binary', async () => {
  const root = '/Applications/ChatGPT.app/Contents/Resources/codex-cli'
  const launcher = root + '/bin/codex'
  const binary = root + '/CodexCLI.app/Contents/MacOS/codex'
  const host = provider({ codex: launcher, [launcher]: launcher, [binary]: binary, [app]: app })
  const result = await discoverCli(codex, host, { platform: 'darwin' })
  assert.deepEqual(result.candidates.map(c => c.executable), [launcher, app])
  const fallback = await discoverCli(codex, provider({ [binary]: binary }), { platform: 'darwin' })
  assert.equal(fallback.candidates[0].executable, binary)
})

test('discovery checks bounded known locations and ignores unsupported Windows shims', async () => {
  const bin = '/home/qa/.local/bin/codex'
  const host = provider({ [bin]: bin })
  const result = await discoverCli(codex, host, { platform: 'linux', home: '/home/qa' })
  assert.equal(result.candidates[0].executable, bin)
  assert.equal(result.candidates[0].source, 'user')
  assert.equal(host.calls[0], 'codex')
  assert.ok(host.calls.length < 20)
  assert.ok(host.calls.slice(1).every(x => x.startsWith('/') && !x.includes('Applications/')))
  const win = { platform: 'win32', home: 'C:\\Users\\QA' }
  const exe = 'C:\\Users\\QA\\.local\\bin\\codex.exe'
  const shim = 'C:\\bin\\codex.cmd'
  assert.equal((await discoverCli(codex, provider({ codex: shim }), win)).status, 'unsupported')
  const alt = await discoverCli(codex, provider({ codex: shim, [exe]: exe }), win)
  assert.equal(alt.status, 'available')
  assert.deepEqual(alt.candidates.map(c => c.executable), [exe])
})

test('setup returns fixed bilingual plans for all 13 tools without touching a shell, credentials or a model', async () => {
  const host = provider()
  const missing = (await request(host, { lang: 'zh' })).data.agents
  assert.equal(missing.length, 13)
  for (const { plan, status, name, candidates } of missing) {
    assert.deepEqual(candidates, [])
    assert.equal(status, 'missing')
    assert.match(plan.url, /^https:\/\//)
    assert.ok(plan.prompt.includes(name) && plan.prompt.includes(plan.url))
    for (const key of ['source', 'location', 'permission', 'impact', 'verify', 'steps']) assert.ok(plan[key])
    assert.match(plan.prompt, /确认/)
    assert.doesNotMatch(JSON.stringify(plan), /tool-log|sudo|curl.*\|/)
  }
  const [en] = (await request(host, { lang: 'en', agentId: 'codex' })).data.agents
  assert.match(en.plan.prompt, /confirm/i)
  assert.match(en.plan.command, /@openai\/codex/)
  const [win] = (await request(host, { lang: 'en', agentId: 'codex' }, { platform: 'win32' })).data.agents
  assert.doesNotMatch(win.plan.command, /npm/)
  assert.ok(win.plan.steps.includes('Windows'))
})

test('a host outage or timeout is never treated as evidence of missing software', async () => {
  const host = { resolveExecutable: async () => { throw Error('service unavailable') } }
  const entry = await discoverCli(codex, host)
  assert.equal(entry.status, 'unknown')
  assert.deepEqual(entry.candidates, [])
  const slow = { resolveExecutable: () => new Promise(() => {}) }
  assert.equal((await discoverCli(codex, slow, { timeoutMs: 5 })).status, 'unknown')
  assert.equal((await discoverCli(codex, null)).status, 'unknown')
})

test('a blocked extra location preserves a verified program only on a discovery deadline', async () => {
  const executable = '/bin/codex'
  const slow = { resolveExecutable(name) {
    return name === 'codex' ? executable : new Promise(() => {})
  } }
  const result = await discoverCli(codex, slow, { platform: 'darwin', timeoutMs: 30 })
  assert.equal(result.status, 'available')
  assert.equal(result.incomplete, true)
  assert.deepEqual(result.candidates.map(candidate => candidate.executable), [executable])

  const controller = new AbortController()
  const cancel = { resolveExecutable(name) {
    if (name === 'codex') return executable
    controller.abort()
    return new Promise(() => {})
  } }
  assert.deepEqual(await discoverCli(codex, cancel, { platform: 'darwin', signal: controller.signal }),
    { status: 'unknown', candidates: [] })
})

test('a partial scan is visible in setup without exposing program paths to availability', async () => {
  const executable = '/private/bin/codex'
  const host = { resolveExecutable(name) {
    if (name === 'codex') return executable
    throw Error('subprocess unavailable')
  } }
  const setup = (await request(host, { agentId: 'codex' })).data.agents[0]
  assert.equal(setup.incomplete, true)
  assert.equal(setup.candidates[0].executable, executable)
  const summary = (await request(host, null, { get: true })).data.agents[0]
  assert.equal(summary.status, 'available')
  assert.equal(summary.incomplete, true)
  assert.ok(!JSON.stringify(summary).includes(executable))
})

test('the mounted plugin never starts a CLI until trial confirmation and keeps the selected program when PATH changes', async t => {
  const home = mkdtempSync(join(tmpdir(), 'setup-integration-'))
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = home
  t.after(() => {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
    rmSync(home, { recursive: true, force: true })
  })
  const binary = join(homedir(), '.local/bin', process.platform === 'win32' ? 'codex.exe' : 'codex')
  const executables = { [binary]: binary }
  const service = provider(executables)
  const runs = []
  service.spawn = function ({ argv }) {
    assert.equal(this, service)
    runs.push(argv[0])
    const stdout = new EventEmitter()
    const done = new Promise(resolve => setImmediate(() => {
      stdout.emit('data', '收到')
      resolve({ exitCode: 0 })
    }))
    return { stdout, done }
  }
  let handler, tool
  apply({
    get: key => key === 'subprocess' ? service : undefined,
    tools: { register(value) { if (value.name === 'conductor_dispatch') tool = value } },
    inject(_deps, cb) {
      cb({ connection: { admit: () => ({ peer: owner }) }, effect(fn) { fn() },
        webServer: { register(route) { handler = route.handler; return () => {} } } })
    },
  })
  const post = async (action, body) => {
    const res = {
      writeHead(code) { this.code = code },
      end(json) { this.data = JSON.parse(json) },
    }
    await handler({
      method: 'POST', url: '/conductor/native/' + action, headers: { host: 'localhost' },
      async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)) },
    }, res, owner)
    assert.equal(res.code, 200, JSON.stringify(res.data))
    return res.data
  }
  const [entry] = (await post('assistant-setup', { agentId: 'codex' })).agents
  assert.equal(entry.candidates[0].executable, binary)
  const { connection, bot } = await post('assistant-add', { agentId: 'codex', executable: entry.candidates[0].executable })
  const ids = { botId: bot.id, connectionId: connection.id }
  const { trialId } = await post('assistant-trial-preview', ids)
  assert.deepEqual(runs, [])
  executables.codex = join(home, 'different-codex')
  assert.equal((await post('assistant-trial', { ...ids, trialId, confirmed: true })).status, 'success')
  await tool.execute({ agent: 'codex', task: 'mock' }, {}, { connection, cwd: home })
  assert.deepEqual(runs, [binary, binary])
  delete executables[binary]
  const check = await post('cli-check', { id: connection.id })
  assert.equal(check.availability.status, 'missing')
  assert.ok(!JSON.stringify(check).includes(binary))
  await assert.rejects(tool.execute({ agent: 'codex', task: 'mock' }, {}, { connection, cwd: home }), /检查指定的程序位置/)
  service.calls.length = 0
  executables.opencode = join(home, 'opencode')
  const added = await post('assistant-add', { agentId: 'opencode' })
  assert.ok(added.bot)
  assert.deepEqual(service.calls, ['opencode'])
  assert.equal(runs.length, 2)
})

test('closing setup aborts the pending provider lookup and discards candidates', async () => {
  const res = new EventEmitter()
  res.writeHead = () => assert.fail('client closed')
  let cancelled = false
  const service = {
    resolveExecutable(_, _env, signal) {
      signal.addEventListener('abort', () => { cancelled = true })
      res.destroyed = true
      res.emit('close')
      return new Promise(() => {})
    },
  }
  const handler = createConductorHandler({
    connection: { admit: () => ({ peer: owner }) }, native: {}, getSubprocess: () => service,
  })
  await handler({
    method: 'POST', url: '/conductor/native/assistant-setup', headers: { host: 'localhost' },
    async *[Symbol.asyncIterator]() { yield '{"agentId":"codex"}' },
  }, res, owner)
  assert.equal(cancelled, true)
  assert.equal(res.listenerCount('close'), 0)
})
