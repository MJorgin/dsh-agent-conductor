import { createHash, randomUUID } from 'node:crypto'
import { buildReworkPrompt, createTaskRecord } from './conductor-review-loop.js'

// Roots define the original order and denominator. A retry (like a rework)
// replaces a leaf, never the assignment itself or a sibling's receipt.
export function latestTasks(target) {
  const tasks = target?.tasks || []
  const successor = new Map()
  const ids = new Set(tasks.map(task => task.id))
  for (let i = tasks.length - 1; i >= 0; i--) {
    const task = tasks[i]
    if (task.parentTaskId) successor.set(task.parentTaskId, successor.get(task.id) || task)
  }
  return tasks.filter(task => !task.parentTaskId || !ids.has(task.parentTaskId))
    .map(task => successor.get(task.id) || task)
}

const missing = task => task.status === 'failed' || task.status === 'interrupted'
const timedOut = task => /超时|没有新进展|timed?\s*out/i.test(task.error)
const needsCheck = task => task.status === 'interrupted' || task.needsCheck

export function assignmentFlags(task) {
  return {
    ...(missing(task) && { timedOut: timedOut(task), hasPartial: Boolean(task.reply),
      approvalTimedOut: /^等待审批超时/.test(task.error) }),
    ...(needsCheck(task) && { needsCheck: true }),
    ...(task.skipped && { skipped: true }),
    ...(task.manualRetry && { manualRetry: true, retryIndex: task.retryIndex, supplemented: task.status === 'done' }),
  }
}

export function assignmentAttention(target, taskReviewStatus, botOf) {
  const tasks = latestTasks(target)
  const failed = task => missing(task) && !task.skipped
  const pending = task => task.status === 'done' && task.autoReview && !task.acceptedByUser &&
    ['escalated', 'suggested', 'cli_confirmation', 'unreviewed'].includes(taskReviewStatus(task))
  const task = tasks.find(item => failed(item) && timedOut(item)) || tasks.find(failed) ||
    tasks.find(item => pending(item) && item.reviewStatus === 'escalated') || tasks.find(pending)
  if (task) return { attention: 'assignment', attentionId: task.id,
    attentionName: botOf(task.memberId)?.nickname || task.name, ...assignmentFlags(task),
    ...(task.status === 'done' && { reviewStatus: taskReviewStatus(task) }) }
}

// A failed rework must repeat its actual correction request, not quietly
// turn it back into the initial assignment or forward failed partial output.
export function repeatPrompt(tasks, task, isCli) {
  if (!task.parentTaskId) return
  const byId = new Map(tasks.map(item => [item.id, item]))
  let parent = byId.get(task.parentTaskId)
  while (parent?.manualRetry) parent = byId.get(parent.parentTaskId)
  if (!parent?.parentTaskId) return
  const rejected = byId.get(parent.parentTaskId)
  if (!rejected?.fixInstructions) throw Error('原返工要求已不可用，请重新派工')
  return buildReworkPrompt({ parentTask: rejected, acceptanceCriteria: task.acceptanceCriteria,
    reviewNote: rejected.reviewNote, fixInstructions: rejected.fixInstructions, isCli,
    reassigned: rejected.memberId !== task.memberId })
}

const changed = '分工状态已变更，请刷新后重新确认'
const fingerprint = fields => createHash('sha256').update(JSON.stringify(fields)).digest('hex')

// The card can carry a receipt id, never authority to run a worker. Only
// the owner's command starts a new job. A persisted "manualRetry" flag alone
// cannot authorize replay after restart or enable automatic CLI rework.
export function assignmentRecovery({ botOf, connectionOf, cliAgent, delivering, isBusy, assertWorkspaceCurrent, save, run }) {
  const jobs = new Map()
  const latest = room => room.rounds.findLast(round => round.projectEpoch === room.projectEpoch)

  function binding(room, id, create = false) {
    const member = room.members.find(item => item.id === id)
    const bot = botOf(id)
    if (!member || !bot) return
    if (create) member.assignmentKey ??= randomUUID()
    const cli = bot.kind === 'cli' && connectionOf(bot.connectionId)
    if (bot.kind === 'cli' && (!cli || !cliAgent(cli.agentId))) return
    return fingerprint([room.workerCwd, room.workspaceId, member.assignmentKey, bot.id, bot.kind, bot.provider,
      bot.model, bot.cliModel, bot.reasoningEffort, bot.connectionId, cli?.agentId, cli?.executable, cli?.model,
      cli?.effort, cli?.timeoutMinutes])
  }

  function blocked(room, task) {
    if (needsCheck(task)) return '上次执行结果不明，请先核对工作区和外部进程'
    if (!task.binding) return '旧分工没有保存执行配置，请核对后重新派工'
    if (task.binding !== binding(room, task.memberId)) return '群成员、模型或 CLI 连接已变更，请重新派工'
    if (busy(room, { memberId: task.memberId }) || isBusy(room, task.memberId)) return '该成员正在工作，请稍后重试'
  }

  function current(room, round) {
    if (!round?.coordinatorId || round !== latest(room) || round.targets.length !== 1) return
    const target = round.targets[0]
    if (target.id === round.coordinatorId && !delivering.has(target)) return target
  }

  function options(room, round, target, task) {
    if (!missing(task)) return
    const retryBlocked = blocked(room, task)
    return { recoveryId: fingerprint([room.id, round.projectEpoch, round.key, target.deliveryId, task.id,
      task.status, task.endedAt, task.binding, task.skipped, retryBlocked]), ...(retryBlocked && { retryBlocked }) }
  }

  function actions(room, round) {
    const target = current(room, round)
    if (!target?.tasks?.length) return
    const leaves = new Set(latestTasks(target))
    return task => leaves.has(task) ? options(room, round, target, task) : undefined
  }

  function busy(room, { memberId, round } = {}) {
    for (const [task, job] of jobs) {
      if (job.room === room && (!round || round === job.round) && (!memberId || memberId === task.memberId) &&
          (task.status === 'queued' || task.status === 'running')) return true
    }
    return false
  }

  function check(task) {
    if (!task.manualRetry) return
    const job = jobs.get(task)
    if (!job || current(job.room, job.round) !== job.target || !latestTasks(job.target).includes(task) ||
        task.binding !== binding(job.room, task.memberId)) throw Error(changed)
    assertWorkspaceCurrent(job.room)
  }

  function command(room, data, skip) {
    const round = latest(room)
    const target = current(room, round)
    const task = latestTasks(target).find(item => item.id === data.taskId)
    if (!task || !missing(task) || !data.expectedEpoch || data.expectedEpoch !== room.projectEpoch ||
        round.key !== data.roundKey || !data.recoveryId) throw Error(changed)
    const { recoveryId, retryBlocked } = options(room, round, target, task)
    if (recoveryId !== data.recoveryId) throw Error(changed)
    if (skip) {
      if (task.skipped) throw Error(changed)
      task.skipped = true
      try { save() } catch (error) { delete task.skipped; throw error }
      return
    }
    if (retryBlocked) throw Error(retryBlocked)
    assertWorkspaceCurrent(room)
    const retry = createTaskRecord({ id: randomUUID(), member: { id: task.memberId, name: task.name },
      goal: task.goal, acceptanceCriteria: task.acceptanceCriteria, parentTask: task })
    // Manual retries do not consume or expand the automatic review budget.
    Object.assign(retry, { manualRetry: true, retryIndex: (task.retryIndex || 0) + 1,
      attempt: task.attempt || 1, binding: task.binding })
    // Reserve and persist the successor before any await, including host
    // message lookup. A second click can no longer resolve the old leaf.
    target.tasks.push(retry)
    try { save() } catch (error) { target.tasks.pop(); throw error }
    jobs.set(retry, { room, round, target })
    void run(room, round, target, retry).catch(error => {
      if (retry.status === 'queued' || retry.status === 'running') {
        retry.status = 'failed'
        retry.error = String(error.message || error).slice(0, 300)
        retry.endedAt = Date.now()
        save()
      }
    }).finally(() => jobs.delete(retry))
    return retry.id
  }

  return { actions, command, check, busy, binding }
}
