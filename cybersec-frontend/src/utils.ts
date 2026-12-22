// Display helpers.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * Shows a date or a moment:
 *  - an exact moment with a time zone ("2026-11-05T11:00:00.000Z", how incident times arrive)
 *    is shown in the browser's time zone: "5 Nov 2026, 13:00" in Romania;
 *  - a plain date ("2026-11-05", e.g. a detection date) is shown as it is, never shifted.
 */
export function formatDate(value: string | null | undefined, withTime = true): string {
  if (!value) return '–'
  if (/T.*(Z|[+-]\d{2}:?\d{2})$/.test(value)) {
    value = localDateTime(new Date(value))
  }
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/)
  if (!m) return value
  const [, year, month, day, hour, min] = m
  const date = `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`
  return withTime && hour && !(hour === '00' && min === '00') ? `${date}, ${hour}:${min}` : date
}

/** "2026-07" → "Jul 2026" (for the chart axis). */
export function formatMonth(value: string): string {
  const [year, month] = value.split('-')
  return `${MONTHS[Number(month) - 1]} ${year}`
}

/**
 * A moment in the browser's time zone, as <input type="datetime-local"> needs it: "2026-11-24T16:30".
 * (toISOString() alone gives the UTC time, which is still "yesterday" just after midnight in Romania.)
 */
export function localDateTime(d = new Date()): string {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

/** Its date only, as <input type="date"> needs it: "2026-11-24". */
export const localDate = (d = new Date()) => localDateTime(d).slice(0, 10)

/** The same rule as the backend's format check (the backend also checks that the domain exists). */
export const isValidEmail = (email: string | null | undefined) => !!email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)

/** Turns empty form fields into null, so the backend stores them as "no value". */
export function emptyToNull<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [k, typeof v === 'string' && v.trim() === '' ? null : v]),
  ) as T
}

/**
 * An exact moment (ISO, UTC) in the browser's time zone: "2026-12-04T10:15:00Z" → "4 Dec 2026, 12:15".
 * Used for the audit log, which stores real timestamps (TIMESTAMPTZ).
 */
export function formatInstant(iso: string): string {
  const local = localDateTime(new Date(iso))
  return `${formatDate(local, false)}, ${local.slice(11)}`
}

const FIELD_LABELS: Record<string, string> = {
  occurred_at: 'date', type: 'type', description: 'description', severity: 'severity',
  status: 'status', asset_id: 'asset', analyst_id: 'analyst',
}

/** A one-line, human description of an audit entry. */
export function describeEvent(e: { action: string; old_status: string | null; new_status: string | null; changes: Record<string, unknown> }): string {
  switch (e.action) {
    case 'created': return 'Reported the incident'
    case 'deleted': return 'Deleted the incident'
    case 'status_changed': return `Status: ${e.old_status} → ${e.new_status}`
    default: {
      const fields = Object.keys(e.changes).map((k) => FIELD_LABELS[k] ?? k)
      return `Changed ${fields.join(', ')}`
    }
  }
}
