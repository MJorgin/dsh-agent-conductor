import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { discoverCli, installPlan, resolveCliLaunch } from '../conductor-setup.js'
import { PassThrough } from 'node:stream'
import { createAssistantTrial } from '../conductor-trial.js'
import * as conductor from '../index.js'

const workbuddyAgent = conductor.AGENTS?.find((a) => a.id === 'workbuddy')

test('workbuddy uses official codebuddy CLI and install hint on non-Windows', async () => {
  assert.ok(workbuddyAgent, 'AGENTS should be exported and include workbuddy')
  assert.deepEqual(workbuddyAgent.argv, ['codebuddy', '-p', '{task}'])
  assert.match(workbuddyAgent.install, /@tencent-ai\/codebuddy-code/)

  const seen = []
  const subprocess = {
    async resolveExecutable(bin) {
      seen.push(bin)
      if (bin === 'codebuddy') return '/usr/local/bin/codebuddy'
      throw new Error('not found')
    },
  }
  const argv = await conductor.resolveArgv0(
    subprocess,
    workbuddyAgent,
    ['codebuddy', '-p', 'hello'],
    'linux',
  )
  assert.deepEqual(seen, ['codebuddy'])
  assert.deepEqual(argv, ['/usr/local/bin/codebuddy', '-p', 'hello'])
})

test('workbuddy on Windows launches @tencent-ai/codebuddy-code/bin/codebuddy via node when found', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-codebuddy-'))
  try {
    const appData = join(root, 'AppData')
    const script = join(appData, 'npm', 'node_modules', '@tencent-ai', 'codebuddy-code', 'bin', 'codebuddy')
    mkdirSync(join(appData, 'npm', 'node_modules', '@tencent-ai', 'codebuddy-code', 'bin'), { recursive: true })
    writeFileSync(script, '#!/usr/bin/env node\n')

    const seen = []
    const subprocess = {
      async resolveExecutable(bin) {
        seen.push(bin)
        if (bin === 'node') return 'C:\\Program Files\\nodejs\\node.exe'
        throw new Error('not found')
      },
    }
    const argv = await conductor.resolveArgv0(
      subprocess,
      workbuddyAgent,
      ['codebuddy', '-p', 'review diff'],
      'win32',
      { APPDATA: appData, PATH: '' },
    )
    assert.equal(seen[0], 'codebuddy')
    assert.equal(seen.at(-1), 'node')
    assert.ok(!seen.includes('workbuddy'))
    assert.deepEqual(argv, ['C:\\Program Files\\nodejs\\node.exe', script, '-p', 'review diff'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('workbuddy on Windows falls back to legacy workbuddy when official script is absent', async () => {
  const seen = []
  const subprocess = {
    async resolveExecutable(bin) {
      seen.push(bin)
      if (bin === 'workbuddy') return 'C:\\Tools\\workbuddy.exe'
      throw new Error('not found')
    },
  }
  const argv = await conductor.resolveArgv0(
    subprocess,
    workbuddyAgent,
    ['codebuddy', '-p', 'legacy task'],
    'win32',
    { APPDATA: '', ProgramFiles: '', ProgramW6432: '', PATH: '' },
    () => false,
  )
  assert.equal(seen[0], 'codebuddy')
  assert.equal(seen.at(-1), 'workbuddy')
  assert.ok(!seen.includes('node'))
  assert.deepEqual(argv, ['C:\\Tools\\workbuddy.exe', '-p', 'legacy task'])
})

const nodeExe = 'C:\\Program Files\\nodejs\\node.exe'
const npmRoot = 'C:\\Users\\Test User\\AppData\\Roaming\\npm'
const packageEntry = npmRoot + '\\node_modules\\@tencent-ai\\codebuddy-code\\bin\\codebuddy'
const win = { platform: 'win32', home: 'C:\\Users\\Test User', env: { PATH: '"' + npmRoot + '"' }, checkScript: file => file === packageEntry }
function windowsHost(files) {
  return {
    seen: [],
    async resolveExecutable(command) {
      this.seen.push(command)
      if (Object.hasOwn(files, command)) return files[command]
      throw Object.assign(new Error('missing program'), { code: 'ENOENT' })
    },
  }
}

test('setup advertises the same official package, login steps and executable across platforms', () => {
  for (const lang of ['zh', 'en']) for (const os of ['linux', 'darwin', 'win32']) {
    const plan = installPlan(workbuddyAgent, os, lang)
    assert.match(plan.command, /@tencent-ai\/codebuddy-code/)
    assert.match(plan.steps, /\/login/)
    assert.match(plan.verify, /codebuddy/)
    assert.match(plan.prompt, /@tencent-ai\/codebuddy-code/)
  }
})

test('Windows setup pins the script, revalidates it on every run and never saves the interpreter', async () => {
  const shim = npmRoot + '\\codebuddy.cmd'
  const host = windowsHost({ codebuddy: shim, node: nodeExe, [shim]: shim })
  const scan = await discoverCli(workbuddyAgent, host, win)
  assert.equal(scan.status, 'available')
  assert.deepEqual(scan.candidates.map(c => c.executable), [packageEntry])
  for (const selected of ['codebuddy', shim, packageEntry]) {
    assert.deepEqual(await resolveCliLaunch(workbuddyAgent, host, selected, 'win32', win), [nodeExe, packageEntry])
    assert.deepEqual(await conductor.resolveArgv0(host, workbuddyAgent, [selected, '-p', 'literal & | task'], 'win32', win.env, win.checkScript),
      [nodeExe, packageEntry, '-p', 'literal & | task'])
  }
  const other = windowsHost({ codebuddy: 'C:\\Another\\codebuddy.exe', node: nodeExe })
  await assert.rejects(conductor.resolveArgv0(other, workbuddyAgent, [packageEntry, '-p', 'task'], 'win32', win.env, () => false),
    { code: 'CLI_PATH_MISSING' })
  assert.deepEqual(other.seen, [])
})

test('Windows supports native and explicit installations without substituting another executable', async () => {
  const native = 'C:\\Official\\codebuddy.exe'
  const custom = 'D:\\My CLI\\custom.exe'
  const host = windowsHost({ codebuddy: native, [custom]: custom, node: nodeExe })
  assert.deepEqual(await resolveCliLaunch(workbuddyAgent, host, 'codebuddy', 'win32', win), [native])
  assert.deepEqual(await resolveCliLaunch(workbuddyAgent, host, custom, 'win32', win), [custom])
  assert.deepEqual(host.seen, ['codebuddy', custom])
  const legacy = windowsHost({ workbuddy: '/opt/bin/workbuddy' })
  assert.deepEqual(await resolveCliLaunch(workbuddyAgent, legacy, 'codebuddy', 'linux'), ['/opt/bin/workbuddy'])
})

test('Node alone, a shim without a package, and a script without native Node do not count as installed', async () => {
  const empty = { ...win, checkScript: () => false }
  const shim = npmRoot + '\\codebuddy.cmd'
  assert.equal((await discoverCli(workbuddyAgent, windowsHost({ node: nodeExe }), empty)).status, 'missing')
  assert.equal((await discoverCli(workbuddyAgent, windowsHost({ node: nodeExe, codebuddy: shim }), empty)).status, 'unsupported')
  for (const files of [{}, { node: 'C:\\shim\\node.cmd' }, { node: 'node.exe' }]) {
    const host = windowsHost(files)
    assert.notEqual((await discoverCli(workbuddyAgent, host, win)).status, 'available')
    await assert.rejects(conductor.resolveArgv0(host, workbuddyAgent, ['codebuddy', '-p', 'test'], 'win32', win.env, win.checkScript))
  }
})

test('a cancelled or failed search cannot silently substitute the legacy program', async () => {
  const abort = new AbortController()
  const host = windowsHost({ node: nodeExe, workbuddy: 'C:\\Legacy\\workbuddy.exe' })
  const result = await discoverCli(workbuddyAgent, host, {
    ...win, signal: abort.signal, checkScript() { abort.abort(); return true },
  })
  assert.deepEqual(result, { status: 'unknown', candidates: [] })
  assert.ok(!host.seen.includes('node') && !host.seen.includes('workbuddy'))
  const unavailable = { resolveExecutable() { throw Error('provider unavailable') } }
  assert.equal((await discoverCli(workbuddyAgent, unavailable, win)).status, 'unknown')
})

test('confirmed trial uses the same Windows script as dispatch and refuses a stale shim', async () => {
  const bot = { kind: 'cli', connectionId: 'saved' }
  const connection = { agentId: 'workbuddy', executable: packageEntry }
  const ids = { botId: 'worker', connectionId: 'saved' }
  const host = windowsHost({ node: nodeExe })
  const launched = []
  host.resolveLaunch = (_id, cmd, signal) => resolveCliLaunch(workbuddyAgent, host, cmd, 'win32', { ...win, signal })
  host.spawn = ({ argv }) => {
    launched.push(argv)
    const stdout = new PassThrough()
    return { stdout, stdin: { end() { stdout.end('收到') } }, done: Promise.resolve({ exitCode: 0 }) }
  }
  const trial = createAssistantTrial({
    platform: 'win32', botOf: () => bot, connectionOf: () => connection, cliAgent: () => workbuddyAgent,
    cli: { getSubprocess: () => host, trialArgv: (conn, task) => [conn.executable, '-p', task] },
    resolveEffectiveCliConnection: async c => c,
  })
  const ticket = trial.preview(ids)
  assert.equal(launched.length, 0)
  const send = p => trial.send({ ...ids, trialId: p.trialId, confirmed: true })
  assert.equal((await send(ticket)).status, 'success')
  assert.deepEqual(launched, [[nodeExe, packageEntry, '-p', ticket.prompt]])
  connection.executable = 'C:\\Missing\\codebuddy.cmd'
  assert.equal((await send(trial.preview(ids))).status, 'missing')
  assert.equal(launched.length, 1)
})

test('dynamic preview uses a native Windows executable instead of handing a shim to the host', async () => {
  const source = readFileSync(new URL('../conductor-dynamic.js', import.meta.url), 'utf8')
  let tool
  const harness = { defineTool: t => t, registerTool: (_ctx, t) => { tool = t } }
  const host = windowsHost({ codebuddy: 'C:\\root\\codebuddy.cmd', 'codebuddy.exe': 'D:\\native\\codebuddy.exe' })
  const proc = { platform: 'win32', env: {}, cwd: () => 'C:\\project' }
  new Function('harness', 'process', source)(harness, proc).apply({ get: () => host })
  const plan = await tool.execute({ agent: 'workbuddy', dryRun: true, task: 'review' }, {})
  assert.match(plan, /codebuddy\.exe/)
  assert.doesNotMatch(plan, /codebuddy\.cmd/)
})
