// Run with: node scripts/benchmark-refresh.mjs [path to an unpacked plugin]
// Times the three requests from an open group, including handler admission
// (stub owner), JSON encoding and decoding. No network, DOM, or model time.
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { performance } from 'node:perf_hooks'

const root = resolve(process.argv[2] || join(import.meta.dirname, '..'))
const dir = mkdtempSync(join(tmpdir(), 'conductor-benchmark-'))
process.env.DSH_HOME = dir
const owner = { principal: { kind: 'owner' } }
const connection = { admit: () => ({ peer: owner }) }

function database(count, chars) {
  const bots = Array.from({ length: 5 }, (_, i) => ({
    id: 'b' + i, nickname: '成员' + i, kind: 'model', model: 'deepseek-chat', modelName: 'DeepSeek',
  }))
  const rooms = Array.from({ length: 6 }, (_, i) => ({
    id: 'g' + i, title: '讨论组' + i, projectEpoch: 'p', workerCwd: '/tmp/project', leadId: 'b0',
    members: bots.slice(0, 4).map(({ id }) => ({ id })), updatedAt: 100 - i, rounds: [],
  }))
  for (let n = 0; n < count; n++) {
    const tasks = bots.slice(1, 4).map(({ id, nickname }) => ({
      id: n + '-' + id, memberId: id, name: nickname, status: 'done', goal: '核对发布说明与验收条件',
      reply: '第' + n + '次结果' + id + '。' + '已对照本次测试结果。'.repeat(Math.ceil(chars / 10)).slice(0, chars),
    }))
    rooms[n % rooms.length].rounds.push({
      key: 'r' + n, projectEpoch: 'p', text: '请核对本次发布。', coordinatorId: 'b0',
      targets: [{ id: 'b0', name: '主管', deliveryId: 'd' + n, reply: '核对完成。', tasks }],
    })
  }
  return { bots, rooms, projects: {}, directs: bots.map(({ id }) => ({
    id: 'dm' + id, direct: true, leadId: id, members: [{ id }], rounds: [],
  })) }
}

async function measure(handler, repeat) {
  const requests = [['navigation', {}], ['view', { roomId: 'g0', headerOnly: true }], ['questions', { roomId: 'g0' }]]
  const versions = new Map()
  async function cycle() {
    let bytes = 0
    for (const [action, payload] of requests) {
      const request = JSON.stringify({ ...payload, ifRevision: repeat && versions.get(action) || '' })
      const req = { method: 'POST', url: '/conductor/native/' + action, headers: { host: 'localhost' },
        async *[Symbol.asyncIterator]() { yield request } }
      const res = {
        writeHead(status) { if (status !== 200) throw Error('HTTP ' + status) },
        end(body) {
          bytes += Buffer.byteLength(body)
          const data = JSON.parse(body)
          if (!data.ok || (!data.unchanged && !(data.rooms || data.room || data.questions))) throw Error('Invalid reply')
          if (!data.unchanged) versions.set(action, data.revision)
        },
      }
      await handler(req, res, owner)
    }
    return bytes
  }
  for (let i = 0; i < 40; i++) await cycle()
  const samples = []
  let bytes
  for (let i = 0; i < 151; i++) {
    const start = performance.now()
    for (let j = 0; j < 5; j++) bytes = await cycle()
    samples.push((performance.now() - start) / 5)
  }
  samples.sort((a, b) => a - b)
  return { bytes, medianMs: +samples[75].toFixed(4), p95Ms: +samples[143].toFixed(4) }
}

try {
  const { createNativeGroups } = await import(pathToFileURL(join(root, 'conductor-native.js')))
  const { createConductorHandler } = await import(pathToFileURL(join(root, 'index.js')))
  const file = join(dir, 'rooms.json')
  for (const [rounds, chars] of [[15, 300], [300, 3000]]) {
    writeFileSync(file, JSON.stringify(database(rounds, chars)))
    const native = createNativeGroups({ file })
    const handler = createConductorHandler({ connection, native })
    console.log(JSON.stringify({ rounds, chars, full: await measure(handler, false), idle: await measure(handler, true) }))
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
