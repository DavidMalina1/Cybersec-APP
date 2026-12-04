// How an incident's deadline (due_at, set by its severity on the server) is shown.

export type DeadlineTone = 'bad' | 'warn' | 'neutral'

/** A duration in words: "45 min", "5 h", "3 days" */
export function duration(ms: number): string {
  const minutes = Math.round(Math.abs(ms) / 60_000)
  if (minutes < 60) return `${Math.max(minutes, 1)} min`
  const hours = Math.round(minutes / 60)
  if (hours < 48) return `${hours} h`
  return `${Math.round(hours / 24)} days`
}

/**
 * "overdue by 3 days" (red) · "due in 5 h" (orange, less than 24 h left) · "due in 3 days" (neutral).
 * A resolved incident has no deadline any more: null.
 */
export function describeDeadline(dueAt: string, status: string, now: number): { label: string; tone: DeadlineTone } | null {
  if (status === 'resolved') return null
  const left = new Date(dueAt).getTime() - now
  if (left < 0) return { label: `overdue by ${duration(left)}`, tone: 'bad' }
  return { label: `due in ${duration(left)}`, tone: left < 24 * 3600_000 ? 'warn' : 'neutral' }
}
