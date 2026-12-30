import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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
    assert.deepEqual(seen, ['node'])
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
  assert.deepEqual(seen, ['workbuddy'])
  assert.deepEqual(argv, ['C:\\Tools\\workbuddy.exe', '-p', 'legacy task'])
})
