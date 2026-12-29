// Approval metadata is live only. DSH owns the request, its audit events and
// its decision. This module never grants permission or stores an answer.
import { randomUUID } from 'node:crypto'

export const APPROVAL_WAIT_MS = 120 * 60_000

// Split a delivery's wall clock into work and approval time. Concurrent child
// requests pause their supervisor once. Neither budget resets on a new request.
export function deliveryClock(workMs, approvalMs, expire) {
  const remaining = { max: workMs, approval: approvalMs }
  let since = performance.now()
  let mode = 'max'
  let holds = 0
  let stopped = false
  const schedule = () => setTimeout(() => expire(mode), Math.max(0, remaining[mode]))
  let timer = schedule()
  function switchTo(next) {
    if (stopped || mode === next) return
    clearTimeout(timer)
    const now = performance.now()
    remaining[mode] -= now - since
    mode = next
    since = now
    timer = schedule()
  }
  return {
    hold() {
      if (++holds === 1) switchTo('approval')
    },
    release() {
      if (--holds === 0) switchTo('max')
    },
    get held() { return holds > 0 },
    stop() { stopped = true; clearTimeout(timer) },
  }
}

// Observe the actual host waterfall after its policy check. Never synthesize
// prompts from replayed approval/asked events. Other answerers keep ownership.
export function trackApprovals(pending, invalidate) {
  const entries = new Map()
  function forRoom(room) {
    if (!entries.size) return []
    return [...entries.values()].filter(entry => entry.roomId === room.id &&
      entry.projectEpoch === room.projectEpoch && room.members.some(member =>
        member.id === entry.botId && member.sessionId === entry.sessionId))
  }
  async function observe(request, next) {
    const sessionId = request.agent?.id
    const wait = pending.get(sessionId)
    if (!wait?.started || wait.finished || !wait.owner || request.signal?.aborted) return next()
    const { roomId, projectEpoch, botId, botName, signal } = wait.owner
    if (signal.aborted) return next()
    const id = randomUUID()
    const { toolName, callId } = request
    const call = wait.openTools.get(callId)
    // Only show arguments from the matching open tool, never the rest of
    // the worker transcript. Oversize calls require DSH's full native view.
    const args = call && call.name === toolName ? call.args : undefined
    const entry = { id, roomId, projectEpoch, botId, botName, sessionId, toolName, callId, args, askedAt: Date.now() }
    const remove = () => {
      if (!entries.delete(id)) return
      signal.removeEventListener('abort', remove)
      request.signal?.removeEventListener('abort', remove)
      wait.holdApproval(false)
      wait.parent?.holdApproval(false)
      invalidate()
    }
    entries.set(id, entry)
    wait.holdApproval(true)
    wait.parent?.holdApproval(true)
    invalidate()
    signal.addEventListener('abort', remove, { once: true })
    request.signal?.addEventListener('abort', remove, { once: true })
    try { return await next() } finally { remove() }
  }
  return { forRoom, observe }
}
