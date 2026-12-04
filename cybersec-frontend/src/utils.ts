// Display helpers.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * "2026-11-05 13:00:00" → "5 Nov 2026, 13:00".
 * We read the text directly (not with new Date) so the browser's time zone cannot shift the hour.
 */
export function formatDate(value: string | null | undefined, withTime = true): string {
  if (!value) return '–'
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
 * Today's date in the browser's time zone, as <input type="date"> needs it: "2026-11-24".
 * (toISOString() alone gives the UTC date, which is still "yesterday" just after midnight in Romania.)
 */
export function localToday(): string {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 10)
}

/** Turns empty form fields into null, so the backend stores them as "no value". */
export function emptyToNull<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [k, typeof v === 'string' && v.trim() === '' ? null : v]),
  ) as T
}
