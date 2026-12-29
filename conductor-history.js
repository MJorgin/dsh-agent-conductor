const CONTEXT_LIMIT = 12_000

// The caller supplies earlier rounds from this project only. Without a
// cursor, send the last 12 rounds. A returning member already knows the
// prompt at its cursor and its own replies, but may have missed other Bots.
export function contextTail(rounds, cursor = -1, memberId) {
  const start = cursor < 0 ? Math.max(0, rounds.length - 12) : cursor
  const lines = []
  let length = 0
  function prepend(line) {
    length += line.length + (lines.length ? 1 : 0)
    lines.push(line)
  }

  // Count the separators too. Stop once earlier lines cannot affect the
  // same UTF-16 suffix that join('\n').slice(-12000) would have returned.
  for (let i = rounds.length - 1; i >= start && length < CONTEXT_LIMIT; i--) {
    const round = rounds[i]
    for (let j = round.targets.length - 1; j >= 0 && length < CONTEXT_LIMIT; j--) {
      const target = round.targets[j]
      if (target.reply && (cursor < 0 || target.id !== memberId)) prepend(target.name + '：' + target.reply)
    }
    if (i !== cursor && length < CONTEXT_LIMIT) prepend('用户：' + round.text)
  }
  return lines.reverse().join('\n').slice(-CONTEXT_LIMIT)
}
