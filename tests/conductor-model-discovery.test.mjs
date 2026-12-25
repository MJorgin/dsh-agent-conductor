import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const TEST_HOME = mkdtempSync(join(tmpdir(), 'conductor-model-discovery-'))
process.env.DSH_HOME = TEST_HOME
after(() => rmSync(TEST_HOME, { recursive: true, force: true }))

const { parseAgyModelsOutput, probeCliModels, apply } = await import(pathToFileURL(join(ROOT, 'index.js')).href)
const { createNativeGroups } = await import(pathToFileURL(join(ROOT, 'conductor-native.js')).href)

const AGY = {
  id: 'antigravity', name: 'Antigravity CLI', argv: ['agy', '-p', '{task}'], modelsArgv: ['agy', 'models'],
  install: '安装 Antigravity CLI',
}
let executableCounter = 0
const uniqueExecutable = label => join(TEST_HOME, `${label}-${++executableCounter}.exe`)

function makeStream() {
  const stream = new EventEmitter()
  stream.setEncoding = () => {}
  return stream
}

function fakeHost(responses = [{ stdout: '' }], { resolve } = {}) {
  const calls = []
  const children = []
  let index = 0
  return {
    calls,
    children,
    async resolveExecutable(command) {
      if (resolve) return resolve(command)
      return command
    },
    spawn(options) {
      calls.push(options)
      const response = responses[Math.min(index++, responses.length - 1)] || {}
      const child = new EventEmitter()
      child.stdout = makeStream()
      child.stderr = makeStream()
      child.stdin = { end() {} }
      child.terminateCount = 0
      child.terminate = () => { child.terminateCount += 1 }
      child.done = new Promise((resolveDone, rejectDone) => {
        setImmediate(() => {
          if (response.hang) return
          if (response.stdout !== undefined) child.stdout.emit('data', response.stdout)
          if (response.stderr !== undefined) child.stderr.emit('data', response.stderr)
          if (response.spawnError) rejectDone(response.spawnError)
          else resolveDone(response.outcome ?? { exitCode: response.exitCode ?? 0 })
        })
      })
      children.push(child)
      return child
    },
  }
}

const SAMPLE_OUTPUT = [
  '\u001b[1;36mAvailable models\u001b[0m',
  '# gemini-4-note-low',
  '| Model | Description |',
  '| ----- | ----------- |',
  '| \u001b[32mgemini-4-neon-high\u001b[0m | flagship |',
  '| gemini-4-neon-low | fast |',
  '| gemini-4-neon-medium | balanced |',
  '- gemini-4-neon-xhigh — deep reasoning',
  '* gemini-4-carbon-high (default)',
  '  gemini-4-carbon-low : quick',
  'gemini-4-pro',
  'gpt4',
  'Error: unavailable model gpt-9-does-not-exist',
].join('\n')

// Exact successful `agy models` stdout observed on 2026-12-19 (agy 1.5.32,
// ~9.13s): a progress preamble followed by two-space-delimited slug/description
// rows. Keep this verbatim so parser changes stay calibrated against the real CLI.
const REAL_SAMPLE_OUTPUT = `Fetching available models...
gemini-4-neon-high    Gemini Neon (High)
gemini-4-neon-xhigh    Gemini Neon (XHigh)
gemini-4-neon-medium    Gemini Neon (Medium)
gemini-4-neon-low    Gemini Neon (Low)
gemini-4-carbon-medium    Gemini Carbon (Medium)
gemini-4-carbon-high    Gemini Carbon (High)
gemini-4-carbon-low    Gemini Carbon (Low)
gemini-helium-high    Gemini Helium (High)
gemini-helium-xhigh    Gemini Helium (XHigh)
gemini-helium-medium    Gemini Helium (Medium)
gemini-helium-low    Gemini Helium (Low)
gemini-4-hydrogen-high    Gemini Hydrogen (High)
gemini-4-hydrogen-xhigh    Gemini Hydrogen (XHigh)
gemini-4-hydrogen-medium    Gemini Hydrogen (Medium)
gemini-4-hydrogen-low    Gemini Hydrogen (Low)
gemini-pro-orchestrator-neon    Orchestrator (Neon)
gemini-pro-orchestrator    Orchestrator (Carbon)
claude-opus-5-5-low    Claude Opus 5.5 (Low)
claude-opus-5-5-medium    Claude Opus 5.5 (Medium)
claude-opus-5-5-high    Claude Opus 5.5 (High)
claude-sonnet-5-5-low    Claude Sonnet 5.5 (Low)
claude-sonnet-5-5-medium    Claude Sonnet 5.5 (Medium)
claude-sonnet-5-5-high    Claude Sonnet 5.5 (High)
`

test('parseAgyModelsOutput stays calibrated against real successful agy models output', () => {
  const parsed = parseAgyModelsOutput(REAL_SAMPLE_OUTPUT)
  assert.deepEqual(parsed, [
    { id: 'gemini-4-neon', label: 'gemini-4-neon', efforts: ['low', 'medium', 'high', 'xhigh'] },
    { id: 'gemini-4-carbon', label: 'gemini-4-carbon', efforts: ['low', 'medium', 'high'] },
    { id: 'gemini-helium', label: 'gemini-helium', efforts: ['low', 'medium', 'high', 'xhigh'] },
    { id: 'gemini-4-hydrogen', label: 'gemini-4-hydrogen', efforts: ['low', 'medium', 'high', 'xhigh'] },
    { id: 'gemini-pro-orchestrator-neon', label: 'gemini-pro-orchestrator-neon', efforts: [] },
    { id: 'gemini-pro-orchestrator', label: 'gemini-pro-orchestrator', efforts: [] },
    { id: 'claude-opus-5-5', label: 'claude-opus-5-5', efforts: ['low', 'medium', 'high'] },
    { id: 'claude-sonnet-5-5', label: 'claude-sonnet-5-5', efforts: ['low', 'medium', 'high'] },
  ])
  // 23 output rows fold into 8 selectable models / 21 effort variants. The
  // progress line is discarded, and non-effort suffixes such as "-neon" stay
  // part of the orchestrator's distinct model id.
  assert.equal(parsed.length, 8)
  assert.equal(parsed.reduce((total, model) => total + model.efforts.length, 0), 21)
  assert.equal(parsed.some(model => /Fetching|available/i.test(model.id)), false)
  assert.equal(parsed.find(model => model.id === 'gemini-pro-orchestrator-neon').efforts.length, 0)
})

test('parseAgyModelsOutput merges effort suffixes, strips ANSI, skips headers/comments/errors, and keeps plain model ids', () => {
  assert.deepEqual(parseAgyModelsOutput(SAMPLE_OUTPUT), [
    { id: 'gemini-4-neon', label: 'gemini-4-neon', efforts: ['low', 'medium', 'high', 'xhigh'] },
    { id: 'gemini-4-carbon', label: 'gemini-4-carbon', efforts: ['low', 'high'] },
    { id: 'gemini-4-pro', label: 'gemini-4-pro', efforts: [] },
    { id: 'gpt4', label: 'gpt4', efforts: [] },
  ])
  // Canonical order is independent of input order and duplicates collapse.
  assert.deepEqual(parseAgyModelsOutput('gemini-x-max\ngemini-x-low\ngemini-x-high\ngemini-x-low\ngemini-x-xhigh\ngemini-x-medium\n'), [
    { id: 'gemini-x', label: 'gemini-x', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] },
  ])
})

test('parseAgyModelsOutput returns [] for empty output and pure error or header text', () => {
  for (const text of [
    '', '   \n\t\n', '\u001b[31mError: Please sign in to view available models.\u001b[0m',
    'Error: model gemini-4-neon-high is not enabled for this account\n# gemini-4-carbon-low\n// gemini-4-neon-high',
    'MODEL   EFFORTS\n-------  -------\n| Model | Description |\n| --- | --- |',
  ]) {
    assert.deepEqual(parseAgyModelsOutput(text), [], JSON.stringify(text))
  }
  assert.deepEqual(parseAgyModelsOutput(undefined), [])
})

test('probeCliModels caches successful live results, returns isolated copies, and refresh skips the cache', async () => {
  const executable = uniqueExecutable('cache')
  const host = fakeHost([
    { stdout: 'gemini-4-neon-high\ngemini-4-neon-low\n' },
    { stdout: 'gemini-4-carbon-high\n' },
  ])
  const first = await probeCliModels(AGY, { executable, subprocess: host })
  assert.equal(first.ok, true)
  assert.equal(first.supported, true)
  assert.equal(first.source, 'live')
  assert.equal(Number.isNaN(Date.parse(first.fetchedAt)), false)
  assert.deepEqual(first.models, [{ id: 'gemini-4-neon', label: 'gemini-4-neon', efforts: ['low', 'high'] }])
  assert.equal(host.calls.length, 1)
  assert.deepEqual(host.calls[0].argv, [executable, 'models'])
  assert.equal(host.calls[0].shell, undefined)
  assert.equal(host.calls[0].graceMs <= 2000, true)

  first.models[0].efforts.push('max')
  first.models.push({ id: 'poisoned', label: 'poisoned', efforts: [] })
  const cached = await probeCliModels(AGY, { executable, subprocess: host })
  assert.equal(cached.ok, true)
  assert.equal(cached.source, 'cache')
  assert.equal(cached.fetchedAt, first.fetchedAt)
  assert.deepEqual(cached.models, [{ id: 'gemini-4-neon', label: 'gemini-4-neon', efforts: ['low', 'high'] }])
  assert.equal(host.calls.length, 1)

  const refreshed = await probeCliModels(AGY, { executable, subprocess: host, refresh: true })
  assert.equal(refreshed.ok, true)
  assert.equal(refreshed.source, 'live')
  assert.deepEqual(refreshed.models, [{ id: 'gemini-4-carbon', label: 'gemini-4-carbon', efforts: ['high'] }])
  assert.equal(host.calls.length, 2)
})

for (const [label, older, newer] of [
  ['successful', { stdout: 'gemini-4-carbon-xhigh' }, { stdout: 'gemini-4-carbon-low' }],
  ['failed', { exitCode: 1 }, { exitCode: 2 }],
]) {
  test(`a late ${label} probe cannot overwrite a newer refresh in the cache`, async () => {
    const executable = uniqueExecutable('out-of-order')
    const gate = Promise.withResolvers()
    const slow = fakeHost([older], { resolve: () => gate.promise })
    const fast = fakeHost([newer])
    const options = { executable, failureTtlMs: 60_000 }
    const pending = probeCliModels(AGY, { ...options, subprocess: slow })
    const refreshed = await probeCliModels(AGY, { ...options, subprocess: fast, refresh: true })
    gate.resolve(executable)
    const original = await pending
    assert.notDeepEqual(original, refreshed)
    const cached = await probeCliModels(AGY, { ...options, subprocess: fast })
    assert.deepEqual(cached, { ...refreshed, source: 'cache' })
    assert.equal(fast.calls.length, 1)
  })
}

test('probeCliModels expires cache entries after the TTL', async () => {
  const executable = uniqueExecutable('ttl')
  const host = fakeHost([{ stdout: 'gemini-4-neon-low\n' }, { stdout: 'gemini-4-neon-high\n' }])
  const first = await probeCliModels(AGY, { executable, subprocess: host, ttlMs: 1 })
  assert.equal(first.source, 'live')
  await new Promise(resolve => setTimeout(resolve, 15))
  const second = await probeCliModels(AGY, { executable, subprocess: host, ttlMs: 1 })
  assert.equal(second.source, 'live')
  assert.deepEqual(second.models[0].efforts, ['high'])
  assert.equal(host.calls.length, 2)
})

test('probeCliModels uses calibrated defaults: 30s timeout and 30min cache TTL', async () => {
  const executable = uniqueExecutable('defaults')
  const host = fakeHost([
    { stdout: 'gemini-4-neon-low\n' },
    { stdout: 'gemini-4-neon-high\n' },
  ])
  const realSetTimeout = globalThis.setTimeout
  const realDateNow = Date.now
  const scheduledDelays = []
  let now = 1_700_000_000_000
  try {
    // Observe the default wait passed by probeCliModels without actually waiting
    // 30s: keep real timers alive-but-idle; the immediate child wins the race
    // and probeCliModels clears the timer in its `finally`.
    globalThis.setTimeout = (callback, delay, ...args) => {
      scheduledDelays.push(delay)
      return realSetTimeout(callback, 60_000, ...args)
    }
    Date.now = () => now

    const first = await probeCliModels(AGY, { executable, subprocess: host })
    assert.equal(first.ok, true)
    assert.equal(first.source, 'live')
    assert.deepEqual(scheduledDelays, [30_000])
    assert.equal(host.calls.length, 1)

    // Just before the 30 minute boundary the successful result is still served
    // from cache without spawning the CLI again.
    now += 30 * 60_000 - 1
    const cached = await probeCliModels(AGY, { executable, subprocess: host })
    assert.equal(cached.ok, true)
    assert.equal(cached.source, 'cache')
    assert.equal(cached.fetchedAt, first.fetchedAt)
    assert.equal(host.calls.length, 1)

    // At the boundary the entry expires and the next non-refresh call is live.
    now += 1
    const renewed = await probeCliModels(AGY, { executable, subprocess: host })
    assert.equal(renewed.ok, true)
    assert.equal(renewed.source, 'live')
    assert.deepEqual(renewed.models, [{ id: 'gemini-4-neon', label: 'gemini-4-neon', efforts: ['high'] }])
    assert.equal(host.calls.length, 2)
    assert.deepEqual(scheduledDelays, [30_000, 30_000])
  } finally {
    globalThis.setTimeout = realSetTimeout
    Date.now = realDateNow
  }
})

test('a failed refresh returns a structured error without replacing a valid cached result', async () => {
  const executable = uniqueExecutable('keep-cache')
  const good = fakeHost([{ stdout: 'gemini-4-neon-xhigh\n' }])
  const first = await probeCliModels(AGY, { executable, subprocess: good })
  assert.equal(first.ok, true)

  const bad = fakeHost([{ stderr: 'Error: Please sign in to view available models. token=sk-live-secret-12345', exitCode: 1 }])
  const failed = await probeCliModels(AGY, { executable, subprocess: bad, refresh: true })
  assert.equal(failed.ok, false)
  assert.equal(failed.supported, true)
  assert.deepEqual(failed.models, [])
  assert.match(failed.error, /未登录 Antigravity CLI/)
  assert.doesNotMatch(failed.error, /sk-live-secret|token=/i)
  assert.equal(bad.calls.length, 1)

  const cached = await probeCliModels(AGY, { executable, subprocess: bad })
  assert.equal(cached.ok, true)
  assert.equal(cached.source, 'cache')
  assert.equal(cached.fetchedAt, first.fetchedAt)
  assert.deepEqual(cached.models, [{ id: 'gemini-4-neon', label: 'gemini-4-neon', efforts: ['xhigh'] }])
  assert.equal(bad.calls.length, 1)
})

test('probeCliModels returns structured failures for unsupported, non-zero, timeout, missing executable, .cmd shim, and spawn errors', async () => {
  const executable = uniqueExecutable('failures')
  const host = fakeHost()
  assert.deepEqual(await probeCliModels({ ...AGY, modelsArgv: undefined }, { executable, subprocess: host }), { ok: true, supported: false, models: [] })
  assert.equal(host.calls.length, 0)
  assert.deepEqual(await probeCliModels(null, {}), { ok: false, supported: false, error: '未知的 CLI 类型', models: [] })

  // Non-zero exit: generic exit-code diagnostic, never raw stderr that might carry credentials.
  const nonZero = fakeHost([{ stderr: 'internal failure token=abc-secret-999', exitCode: 3 }])
  const nz = await probeCliModels(AGY, { executable, subprocess: nonZero })
  assert.equal(nz.ok, false)
  assert.equal(nz.supported, true)
  assert.deepEqual(nz.models, [])
  assert.match(nz.error, /退出码 3/)
  assert.doesNotMatch(nz.error, /abc-secret|token=/)

  // A timed-out child is terminated and the caller receives a bounded failure.
  const hung = fakeHost([{ hang: true }])
  const began = Date.now()
  const timedOut = await probeCliModels(AGY, { executable, subprocess: hung, timeoutMs: 25 })
  assert.equal(timedOut.ok, false)
  assert.equal(timedOut.supported, true)
  assert.match(timedOut.error, /超时（25 毫秒）/)
  assert.equal(hung.children[0].terminateCount >= 1, true)
  assert.equal(Date.now() - began < 1500, true)

  const missing = fakeHost([], { resolve() { throw new Error('ENOENT') } })
  const noBinary = await probeCliModels(AGY, { executable, subprocess: missing })
  assert.equal(noBinary.ok, false)
  assert.equal(noBinary.supported, true)
  assert.match(noBinary.error, /未找到 Antigravity CLI 可执行文件/)
  assert.equal(missing.calls.length, 0)

  const shim = fakeHost([], { resolve: async () => 'C:\\Users\\test\\AppData\\Roaming\\npm\\agy.cmd' })
  const cmd = await probeCliModels(AGY, { executable: 'agy', subprocess: shim, platform: 'win32' })
  assert.equal(cmd.ok, false)
  assert.equal(cmd.supported, true)
  assert.match(cmd.error, /\.cmd\/\.bat shim/)
  assert.equal(shim.calls.length, 0)

  const failingSpawn = fakeHost([{ spawnError: new Error('spawn failed ENOENT') }])
  const broken = await probeCliModels(AGY, { executable, subprocess: failingSpawn })
  assert.equal(broken.ok, false)
  assert.equal(broken.supported, true)
  assert.equal(Array.isArray(broken.models), true)

  const noService = await probeCliModels(AGY, { executable, subprocess: null })
  assert.equal(noService.ok, false)
  assert.equal(noService.supported, true)
  assert.match(noService.error, /子进程服务/)

  const empty = fakeHost([{ stdout: 'Error: no models are available for this account' }])
  const emptyResult = await probeCliModels(AGY, { executable: uniqueExecutable('empty'), subprocess: empty })
  assert.equal(emptyResult.ok, false)
  assert.equal(emptyResult.supported, true)
  assert.match(emptyResult.error, /未.*解析到模型/)
})

test('probeCliModels bounds captured output while still parsing models from a very large stream', async () => {
  const executable = uniqueExecutable('large')
  const host = fakeHost([{ stdout: 'gemini-4-neon-high\n' + 'x'.repeat(2_000_000), stderr: 'e'.repeat(500_000) }])
  const result = await probeCliModels(AGY, { executable, subprocess: host })
  assert.equal(result.ok, true)
  assert.deepEqual(result.models, [{ id: 'gemini-4-neon', label: 'gemini-4-neon', efforts: ['high'] }])
})

const DISCOVERY_AGENTS = [
  { id: 'antigravity', name: 'Antigravity CLI', modelsDiscovery: true },
  { id: 'codex', name: 'Codex CLI', modelsDiscovery: false },
  { id: 'gemini', name: 'Gemini CLI', modelsDiscovery: false },
  { id: 'claude-code', name: 'Claude Code', modelsDiscovery: false },
]

function makeNative(t, { probeModels } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'conductor-native-discovery-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return createNativeGroups({
    file: join(dir, 'groups.json'),
    controller: {},
    cli: {
      agents: DISCOVERY_AGENTS, timeouts: [30, 60, 120],
      check: async () => ({ status: 'available' }), run: async () => '',
      ...(probeModels ? { probeModels } : {}),
    },
    catalog: async () => ({ models: [] }),
  })
}

test('native cli-models resolves saved connections first, accepts unsaved agent/executable, and returns structured errors', async t => {
  const seen = []
  const result = { ok: true, supported: true, source: 'live', fetchedAt: new Date().toISOString(),
    models: [{ id: 'gemini-4-neon', label: 'gemini-4-neon', efforts: ['low', 'high'] }] }
  const native = makeNative(t, { probeModels: async options => { seen.push(options); return result } })

  const { connection } = await native.command('cli-save', {
    agentId: 'antigravity', name: 'Agy 自定义', model: 'my-custom-model-not-probed', effort: 'high',
  })
  assert.equal(connection.model, 'my-custom-model-not-probed')
  assert.equal(connection.effort, 'high')

  // A saved connection ignores conflicting caller-supplied agent/executable fields.
  const byConnection = await native.command('cli-models', {
    connectionId: connection.id, agentId: 'codex', executable: 'relative\\evil.exe', refresh: true,
  })
  assert.equal(byConnection, result)
  assert.deepEqual(seen.at(-1), { agentId: 'antigravity', executable: '', refresh: true })

  const absolute = join(TEST_HOME, 'custom-agy.exe')
  const byAgent = await native.command('cli-models', { agentId: 'antigravity', executable: absolute, refresh: 'true' })
  assert.equal(byAgent.ok, true)
  assert.deepEqual(seen.at(-1), { agentId: 'antigravity', executable: absolute, refresh: false })

  const before = seen.length
  assert.deepEqual(await native.command('cli-models', { agentId: 'unknown-cli' }), {
    ok: false, supported: false, error: '未知的 CLI 类型', models: [],
  })
  assert.deepEqual(await native.command('cli-models', { agentId: 'antigravity', executable: 'relative/agy' }), {
    ok: false, supported: true, error: '可执行文件必须使用绝对路径', models: [],
  })
  assert.deepEqual(await native.command('cli-models', { connectionId: 'missing-connection' }), {
    ok: false, supported: false, error: 'CLI 连接不存在', models: [],
  })
  assert.equal(seen.length, before)

  const listed = await native.command('list')
  assert.deepEqual(listed.cliAgents.map(agent => [agent.id, agent.modelsDiscovery]), [
    ['antigravity', true], ['codex', false], ['gemini', false], ['claude-code', false],
  ])
})

test('native cli-models reports unsupported capability and converts probe exceptions to a structured failure', async t => {
  const unsupported = makeNative(t)
  assert.deepEqual(await unsupported.command('cli-models', { agentId: 'antigravity' }), { ok: true, supported: false, models: [] })

  const throwing = makeNative(t, { probeModels: async () => { throw new Error('secret sk-throw-token') } })
  const failed = await throwing.command('cli-models', { agentId: 'antigravity' })
  assert.equal(failed.ok, false)
  assert.equal(failed.supported, true)
  assert.deepEqual(failed.models, [])
  assert.doesNotMatch(failed.error, /sk-throw-token|secret/)
})

const HOST_HEADER = '127.0.0.1:56109'
const OWNER_PEER = { principal: { kind: 'owner' } }

function makeReq({ method = 'GET', url = '/', headers = {}, body = null } = {}) {
  return {
    method, url, headers,
    async *[Symbol.asyncIterator]() {
      if (body !== null) yield Buffer.from(body)
    },
  }
}
function makeRes() {
  const res = {
    statusCode: null, headers: null, body: null,
    writeHead(status, headers) { res.statusCode = status; res.headers = headers },
    end(body) { res.body = body },
  }
  return res
}
async function hit(handler, options) {
  const res = makeRes()
  await handler(makeReq(options), res, options.peer ?? OWNER_PEER)
  let json = null
  if (typeof res.body === 'string' && res.body !== '') {
    try { json = JSON.parse(res.body) } catch { json = null }
  }
  return { status: res.statusCode, json }
}

test('POST /conductor/native/cli-models works through apply auth and serves metadata, cache, refresh, and connection paths', async () => {
  let route
  let admission = { peer: OWNER_PEER }
  const connection = { admit: () => admission }
  const host = fakeHost([
    { stdout: SAMPLE_OUTPUT },
    { stdout: 'gemini-4-carbon-high\n' },
    { stdout: 'gemini-4-neon-xhigh\n' },
  ], { resolve: async command => command === 'agy' ? join(TEST_HOME, 'resolved-agy.exe') : command })
  const fakeCtx = {
    tools: { register() {} },
    get: key => key === 'subprocess' ? host : undefined,
    inject(deps, callback) {
      assert.deepEqual(deps, ['webServer', 'connection', 'connection.authentication'])
      callback({
        connection,
        effect(effect) { effect() },
        webServer: { register(value) { route = value; return () => {} } },
      })
    },
  }
  apply(fakeCtx)
  assert.equal(route.path, '/conductor')
  assert.equal(route.auth, 'required')
  const POST = body => JSON.stringify(body)
  const call = (body, extra = {}) => hit(route.handler, {
    method: 'POST', url: '/conductor/native/cli-models', headers: { host: HOST_HEADER }, body: POST(body), ...extra,
  })

  // Host admission failures and non-owner callers are rejected before any probe.
  admission = { rejection: 401 }
  assert.equal((await call({ agentId: 'antigravity' })).status, 401)
  admission = { peer: { principal: { kind: 'guest' } } }
  assert.equal((await call({ agentId: 'antigravity' })).status, 403)
  admission = { peer: OWNER_PEER }
  assert.equal((await call({ agentId: 'antigravity' }, { peer: { principal: { kind: 'guest' } } })).status, 403)
  assert.equal((await call({ agentId: 'antigravity' }, { headers: { host: HOST_HEADER, origin: 'http://evil.example' } })).status, 403)
  assert.equal(host.calls.length, 0)

  // Metadata advertised to the client is derived from the AGY modelsArgv configuration.
  const listed = await hit(route.handler, { url: '/conductor/native/list', headers: { host: HOST_HEADER } })
  assert.equal(listed.status, 200)
  assert.deepEqual(listed.json.cliAgents.filter(agent => agent.modelsDiscovery === true).map(agent => agent.id), ['antigravity'])
  assert.equal(listed.json.cliAgents.length >= 10, true)
  assert.equal(listed.json.cliAgents.every(agent => agent.modelsDiscovery === (agent.id === 'antigravity')), true)
  for (const id of ['codex', 'gemini', 'claude-code']) assert.equal(listed.json.cliAgents.find(agent => agent.id === id)?.modelsDiscovery, false)

  const saved = await hit(route.handler, {
    method: 'POST', url: '/conductor/native/cli-save', headers: { host: HOST_HEADER },
    body: POST({ agentId: 'antigravity', name: '本机 Antigravity', model: 'offline-custom-model', effort: 'xhigh' }),
  })
  assert.equal(saved.status, 200)
  assert.equal(saved.json.ok, true)
  assert.equal(saved.json.connection.model, 'offline-custom-model')
  const connectionId = saved.json.connection.id

  const live = await call({ connectionId })
  assert.equal(live.status, 200)
  assert.equal(live.json.ok, true)
  assert.equal(live.json.supported, true)
  assert.equal(live.json.source, 'live')
  assert.deepEqual(live.json.models.map(model => [model.id, model.efforts]), [
    ['gemini-4-neon', ['low', 'medium', 'high', 'xhigh']],
    ['gemini-4-carbon', ['low', 'high']],
    ['gemini-4-pro', []],
    ['gpt4', []],
  ])
  assert.equal(host.calls.length, 1)
  assert.equal(host.calls[0].argv[0], join(TEST_HOME, 'resolved-agy.exe'))
  assert.deepEqual(host.calls[0].argv.slice(1), ['models'])

  const cached = await call({ connectionId })
  assert.equal(cached.json.source, 'cache')
  assert.equal(cached.json.fetchedAt, live.json.fetchedAt)
  assert.equal(host.calls.length, 1)

  const refreshed = await call({ connectionId, refresh: true })
  assert.equal(refreshed.json.source, 'live')
  assert.deepEqual(refreshed.json.models, [{ id: 'gemini-4-carbon', label: 'gemini-4-carbon', efforts: ['high'] }])
  assert.equal(host.calls.length, 2)

  const unsavedExe = join(TEST_HOME, 'unsaved-agy.exe')
  const unsaved = await call({ agentId: 'antigravity', executable: unsavedExe, refresh: true })
  assert.equal(unsaved.json.ok, true)
  assert.equal(unsaved.json.source, 'live')
  assert.deepEqual(host.calls.at(-1).argv, [unsavedExe, 'models'])
  assert.equal(host.calls.length, 3)

  const unknown = await call({ agentId: 'unknown-cli' })
  assert.equal(unknown.status, 200)
  assert.deepEqual(unknown.json, { ok: false, supported: false, error: '未知的 CLI 类型', models: [] })
  assert.equal(host.calls.length, 3)
})
