/**
 * Multi-round supervisor review & rework state machine for native group chats.
 *
 * Kept in a dedicated module so conductor-native.js and index.js only need
 * minimal hooks, reducing merge friction with upstream updates.
 */

export const DEFAULT_MAX_ATTEMPTS = 3
export const MAX_ATTEMPTS_LIMIT = 5
export const MAX_DELEGATE_CALLS = 4
export const MAX_TASKS_PER_ROUND = 7
export const REPLY_PREVIEW_LIMIT = 4800
export const TASK_REPLY_STORAGE_LIMIT = 20_000

const clean = (value, limit = 2000) => String(value ?? '').trim().slice(0, limit)

export function normalizeMaxAttempts(value) {
  const n = Number(value)
  if (!Number.isInteger(n) || n < 1) return DEFAULT_MAX_ATTEMPTS
  return Math.min(n, MAX_ATTEMPTS_LIMIT)
}

// A missing setting is the pre-review default. The earlier boolean flag only
// enabled model review and is never sufficient to authorize a CLI rerun.
export function reviewModeOf(value) {
  if (value.reviewMode === undefined) return value.autoReview === true ? 'auto' : 'summary'
  return ['auto', 'suggest'].includes(value.reviewMode) ? value.reviewMode : 'summary'
}

export function reviewSettings(room, changes = {}) {
  if (changes.reviewMode !== undefined && !['summary', 'suggest', 'auto'].includes(changes.reviewMode)) {
    throw Error('未知审查模式')
  }
  if (changes.allowCliRework !== undefined && typeof changes.allowCliRework !== 'boolean') {
    throw Error('请明确选择是否允许 CLI 自动返工')
  }
  const reviewMode = changes.reviewMode ?? (typeof changes.autoReview === 'boolean'
    ? reviewModeOf(changes) : reviewModeOf(room))
  const maxAttempts = normalizeMaxAttempts(changes.maxAttempts ?? room.maxAttempts)
  const allowCliRework = reviewMode === 'auto' && maxAttempts > 1 &&
    (changes.allowCliRework ?? (reviewModeOf(room) === 'auto' && room.allowCliRework === true))
  return { reviewMode, maxAttempts, allowCliRework }
}

// Keep the history window bounded without cutting through earlier attempts
// of any assignment whose latest submission is still visible.
export function recentWork(rounds) {
  const visible = []
  const parents = new Set()
  for (let i = rounds.length - 1; i >= 0; i--) {
    const targets = rounds[i].targets
    for (let j = targets.length - 1; j >= 0; j--) {
      const tasks = targets[j].tasks
      if (!tasks) continue
      for (let k = tasks.length - 1; k >= 0; k--) {
        const task = tasks[k]
        const isParent = parents.delete(task.id)
        if (visible.length >= 24 && !isParent) continue
        visible.push(task)
        if (task.parentTaskId) parents.add(task.parentTaskId)
        if (visible.length >= 24 && !parents.size) return visible.reverse()
      }
    }
  }
  return visible.reverse()
}

export function createTaskRecord({ id, member, goal, acceptanceCriteria = '', parentTask = null, maxAttempts, reviewMode = 'summary' }) {
  const criteria = clean(acceptanceCriteria, 2000)
  const attempt = parentTask ? (Number(parentTask.attempt) || 1) + 1 : 1
  return {
    id,
    memberId: member.id,
    name: member.name,
    goal,
    ...(criteria ? { acceptanceCriteria: criteria } : {}),
    ...(parentTask ? { parentTaskId: parentTask.id } : {}),
    attempt,
    maxAttempts: normalizeMaxAttempts(parentTask?.maxAttempts ?? maxAttempts),
    reviewMode: parentTask?.reviewMode ?? reviewMode,
    autoReview: parentTask?.autoReview ?? (reviewMode !== 'summary'),
    status: 'queued',
    reviewStatus: 'pending',
  }
}

/**
 * Build structured rework instructions.
 * Stateless CLI Bots and reassigned model Bots receive a bounded excerpt of the
 * previous output; same-member model Bots keep their own session history and
 * only need the acceptance criteria and supervisor feedback to avoid duplicating tokens.
 */
export function buildReworkPrompt({ parentTask, acceptanceCriteria = '', reviewNote = '', fixInstructions = '', isCli = false, reassigned = false }) {
  const criteria = clean(acceptanceCriteria || parentTask?.acceptanceCriteria, 2000)
  const note = clean(reviewNote, 2000)
  const fix = clean(fixInstructions, 4000)
  const attempt = (Number(parentTask?.attempt) || 1) + 1
  const maxAttempts = Number(parentTask?.maxAttempts) || DEFAULT_MAX_ATTEMPTS
  const parts = [
    `【返工任务 · 第 ${attempt}/${Math.max(attempt, maxAttempts)} 轮】`,
    '原任务目标：\n' + clean(parentTask?.goal, 4000),
    criteria && '验收标准：\n' + criteria,
    (isCli || reassigned) && parentTask?.reply && '上一轮提交摘要：\n' + String(parentTask.reply).slice(0, 4000),
    note && '主管核验未通过原因：\n' + note,
    fix && '具体修改要求：\n' + fix,
    '请针对上述核验意见完成修改，并在回复中明确说明改动点与验证结果。',
  ]
  return parts.filter(Boolean).join('\n\n')
}

export function serializeTaskResult(task) {
  const reply = task.reply
  const storedChars = typeof reply === 'string' ? reply.length : 0
  const originalChars = Number.isInteger(task.originalReplyChars) ? Math.max(task.originalReplyChars, storedChars) : storedChars
  const previewTruncated = storedChars > REPLY_PREVIEW_LIMIT
  const storageTruncated = originalChars > storedChars
  return {
    id: task.id,
    name: task.name,
    goal: task.goal,
    status: task.status,
    attempt: task.attempt || 1,
    maxAttempts: task.maxAttempts || DEFAULT_MAX_ATTEMPTS,
    reviewStatus: task.reviewStatus || 'pending',
    ...(task.parentTaskId ? { parentTaskId: task.parentTaskId } : {}),
    ...(task.acceptanceCriteria ? { acceptanceCriteria: task.acceptanceCriteria } : {}),
    ...(task.reviewNote ? { reviewNote: task.reviewNote } : {}),
    ...(task.fixInstructions ? { fixInstructions: task.fixInstructions } : {}),
    reply: previewTruncated
      ? reply.slice(0, REPLY_PREVIEW_LIMIT) + '…（已截断，可用 conductor_read_assignment 分页读取已保存的输出）'
      : reply,
    ...((previewTruncated || storageTruncated) ? {
      truncated: true,
      totalReplyChars: storedChars,
      ...(storageTruncated ? { originalReplyChars: originalChars, storageTruncated: true } : {}),
    } : {}),
    error: task.error,
  }
}

export function readTaskOutput(task, { offset = 0, limit = REPLY_PREVIEW_LIMIT } = {}) {
  const full = typeof task?.reply === 'string' ? task.reply : ''
  const originalChars = Number.isInteger(task?.originalReplyChars) ? Math.max(task.originalReplyChars, full.length) : full.length
  const storageTruncated = originalChars > full.length
  const start = Math.max(0, Math.min(full.length, Number.isFinite(Number(offset)) ? Math.floor(Number(offset)) : 0))
  const size = Math.max(1, Math.min(TASK_REPLY_STORAGE_LIMIT, Number.isFinite(Number(limit)) ? Math.floor(Number(limit)) : REPLY_PREVIEW_LIMIT))
  const chunk = full.slice(start, start + size)
  return {
    taskId: task.id,
    name: task.name,
    status: task.status,
    reviewStatus: task.reviewStatus || 'pending',
    offset: start,
    limit: size,
    total: full.length,
    ...(storageTruncated ? { originalTotal: originalChars, storageTruncated: true } : {}),
    hasMore: start + chunk.length < full.length,
    content: chunk,
  }
}

export function formatReviewCard({ task, verdict, reviewNote, nextTask = null, budgetReached = false }) {
  if (verdict === 'suggested' || verdict === 'cli_confirmation') {
    const title = verdict === 'suggested' ? '建议修改' : 'CLI 自动返工未授权'
    return ['**' + title + ' · ' + task.name + '**', clean(reviewNote, 2000), task.fixInstructions,
      '已保留当前稿。可在「分工」中接受或继续修改。'].filter(Boolean).join('\n\n')
  }
  const header = verdict === 'approved'
    ? `**核验通过 · ${task.name}（第 ${task.attempt || 1} 轮）**`
    : verdict === 'escalated'
      ? `**核验未通过 · ${budgetReached ? '本条消息的分工次数已用完' : '已达返工上限'}（${task.attempt || 1}/${task.maxAttempts || DEFAULT_MAX_ATTEMPTS}） · ${task.name}**`
      : `**核验打回 · ${nextTask.name}（第 ${nextTask.attempt}/${nextTask.maxAttempts} 次提交）**`
  return [header, clean(reviewNote, 2000)].filter(Boolean).join('\n\n')
}
