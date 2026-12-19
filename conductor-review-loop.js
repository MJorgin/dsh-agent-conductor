/**
 * Multi-round supervisor review & rework state machine for native group chats.
 *
 * Kept in a dedicated module so conductor-native.js and index.js only need
 * minimal hooks, reducing merge friction with upstream updates.
 */

export const DEFAULT_MAX_ATTEMPTS = 3
export const MAX_ATTEMPTS_LIMIT = 5
export const MAX_EXTENDED_ATTEMPTS = 8
export const MAX_DELEGATE_CALLS = 8
export const MAX_TASKS_PER_ROUND = 20
export const REPLY_PREVIEW_LIMIT = 4800
export const TASK_REPLY_STORAGE_LIMIT = 20_000

const clean = (value, limit = 2000) => String(value ?? '').trim().slice(0, limit)

export function normalizeMaxAttempts(value) {
  const n = Number(value)
  if (!Number.isInteger(n) || n < 1) return DEFAULT_MAX_ATTEMPTS
  return Math.min(n, MAX_ATTEMPTS_LIMIT)
}

export function createTaskRecord({ id, member, goal, acceptanceCriteria = '', parentTask = null, maxAttempts = DEFAULT_MAX_ATTEMPTS, allowExtended = false }) {
  const criteria = clean(acceptanceCriteria, 2000)
  const attempt = parentTask ? (Number(parentTask.attempt) || 1) + 1 : 1
  const rawLimit = Number(maxAttempts ?? parentTask?.maxAttempts)
  const limit = allowExtended && Number.isInteger(rawLimit) && rawLimit >= 1
    ? Math.min(rawLimit, MAX_EXTENDED_ATTEMPTS)
    : normalizeMaxAttempts(parentTask?.maxAttempts ?? maxAttempts)
  return {
    id,
    memberId: member.id,
    name: member.name,
    goal,
    ...(criteria ? { acceptanceCriteria: criteria } : {}),
    ...(parentTask ? { parentTaskId: parentTask.id } : {}),
    attempt,
    maxAttempts: limit,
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

export function formatReviewCard({ task, verdict, reviewNote, nextTask = null, extraApproved = false }) {
  const header = verdict === 'approved'
    ? `**核验通过 · ${task.name}（第 ${task.attempt || 1} 轮）**`
    : verdict === 'escalated'
      ? `**核验未通过 · 已达返工上限（${task.attempt || 1}/${task.maxAttempts || DEFAULT_MAX_ATTEMPTS}） · ${task.name}**`
      : extraApproved
        ? `**用户授权继续返工 · ${nextTask?.name || task.name}（第 ${nextTask?.attempt}/${nextTask?.maxAttempts} 轮）**`
        : `**核验打回 · ${nextTask?.name || task.name}（返工第 ${nextTask?.attempt || ((task.attempt || 1) + 1)}/${task.maxAttempts || DEFAULT_MAX_ATTEMPTS} 轮）**`
  return [header, clean(reviewNote, 2000)].filter(Boolean).join('\n\n')
}
