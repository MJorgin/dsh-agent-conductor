// Read-only projections shared by the compact chat header and the details drawer.
// Never include the full work log, archived text or review bodies in the header.
import { DEFAULT_MAX_ATTEMPTS, reviewModeOf } from './conductor-review-loop.js'

// Render only chat text, never the injected context, references, task prompt,
// error details or a failed CLI's partial output.
export function previewLine(value, limit = 110) {
  const line = String(value ?? '').slice(0, 1024)
    .replace(/\[conductor-bot:[^\]\n]+\]: #\s*/g, '')
    .replace(/@\[([^\]\n]+)\]\(dsh-session:[a-z0-9_-]+\)/gi, '@$1')
    .replace(/〔[a-z0-9-]{1,40}〕/gi, '')
    .replace(/^\s*#{1,6} +/gm, '').replace(/\*\*/g, '')
    .replace(/\s+/g, ' ').trim()
  return line ? Array.from(line).slice(0, limit).join('') : undefined
}

// The coordinator is frozen when the message enters the group. The current
// lead, a matching reply body or another round's work are not substitutes.
function coordinatorTarget(round) {
  if (round?.coordinatorId && round.targets.length === 1 && round.targets[0].id === round.coordinatorId) {
    return round.targets[0]
  }
}

export function settledTasks(target) {
  return target?.tasks?.length && target.tasks.every(task => ['done', 'failed', 'interrupted'].includes(task.status))
}

export function deliveryTarget(round) {
  const target = coordinatorTarget(round)
  if (target?.deliveryId && target.reply?.trim() && !target.error && settledTasks(target)) return target
}

function linkedReviews(reviews) {
  return reviews.filter(draft => draft.roundKey).map(draft => {
    const pending = draft.paragraphs.find(p => p.notes.some(n =>
      n.revision === p.revision && n.replacement && !n.accepted && !n.undone))
    return { id: draft.id, roundKey: draft.roundKey, deliveryId: draft.deliveryId, title: draft.title, version: draft.version,
      confirmedVersion: draft.confirmedVersion, pendingId: pending?.id, changedId: draft.changedId }
  })
}

export function workDetails(tasks, taskReviewStatus) {
  return tasks.map(task => {
    const { id, memberId, name, goal, acceptanceCriteria, parentTaskId, attempt, maxAttempts, status,
      reviewNote, fixInstructions, acceptedByUser, reply, originalReplyChars, error, startedAt, endedAt } = task
    return { id, memberId, name, goal, acceptanceCriteria, parentTaskId, attempt: attempt || 1, maxAttempts: maxAttempts || DEFAULT_MAX_ATTEMPTS,
      autoReview: task.autoReview === true, reviewMode: reviewModeOf(task), status, reviewStatus: taskReviewStatus(task),
      reviewNote, fixInstructions, acceptedByUser, reply, originalReplyChars, error, startedAt, endedAt }
  })
}

export function roomFeed(rounds, reviews, delivering, taskReviewStatus) {
  function roundTasks(target) {
    const tasks = target?.tasks || []
    const superseded = new Set(tasks.map(task => task.parentTaskId).filter(Boolean))
    return tasks.filter(task => !superseded.has(task.id)).map(task => ({
      id: task.id, memberId: task.memberId, name: task.name, goal: previewLine(task.goal, 100),
      status: task.status, attempt: task.attempt || 1, reviewMode: reviewModeOf(task),
      reviewStatus: taskReviewStatus(task), acceptedByUser: task.acceptedByUser,
      summary: task.status === 'done' && !task.error ? previewLine(task.reply, 100) : undefined,
    }))
  }

  function roundProgress(round) {
    if (!round) return
    const targets = round.targets.map(target => {
      const status = delivering.has(target) ? 'running' : target.error ? 'failed' : target.reply ? 'done' : 'interrupted'
      return { id: target.id, name: target.name, status,
        summary: status === 'done' ? previewLine(target.reply, 100) : undefined }
    })
    return { key: round.key, coordinatorId: round.coordinatorId, targets,
      tasks: roundTasks(coordinatorTarget(round)), deliveryId: deliveryTarget(round)?.deliveryId }
  }

  function recentDeliveries() {
    const rows = []
    for (let i = rounds.length - 1; i >= 0 && rows.length < 8; i--) {
      const round = rounds[i]
      const target = deliveryTarget(round)
      if (target) rows.push({ key: round.key, coordinatorId: round.coordinatorId,
        deliveryId: target.deliveryId, ...(target.confirmed && { confirmed: true }), tasks: round === rounds.at(-1) ? latestRound.tasks : roundTasks(target) })
    }
    return rows
  }

  const latestRound = roundProgress(rounds.at(-1))
  return { latestRound, recentDeliveries: recentDeliveries(), linkedReviews: linkedReviews(reviews) }
}
