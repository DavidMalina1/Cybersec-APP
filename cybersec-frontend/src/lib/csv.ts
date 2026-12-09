// CSV export, built in the browser from the data a page already shows.
//
// Safe against CSV ("formula") injection: a cell that starts with = + - @ or a tab / carriage return
// would run as a formula when the file is opened in Excel or LibreOffice (e.g. an incident description
// "=HYPERLINK(...)"). Such text cells get a leading apostrophe, as OWASP recommends; numbers are left alone.

export interface CsvColumn<T> {
  header: string
  value: (row: T) => string | number | boolean | null | undefined
}

// (also after leading spaces or line breaks, which spreadsheets skip: " =HYPERLINK(...)")
const FORMULA_START = /^\s*[=+\-@]|^[\t\r\n]/

/** One cell: text that could be a formula is defused, then the cell is quoted when it has to be. */
export function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return ''
  let text = String(value)
  if (typeof value === 'string' && FORMULA_START.test(text)) text = "'" + text
  return /[",\r\n;]/.test(text) || text !== text.trim() ? `"${text.replace(/"/g, '""')}"` : text
}

/** The whole file: a header row, then one line per row (RFC 4180, CRLF line endings). */
export function toCsv<T>(rows: readonly T[], columns: readonly CsvColumn<T>[]): string {
  const lines = [columns.map((c) => csvCell(c.header)).join(',')]
  for (const row of rows) lines.push(columns.map((c) => csvCell(c.value(row))).join(','))
  return lines.join('\r\n') + '\r\n'
}

/** "incidents" → "incidents-2026-12-04.csv" (today, local date) */
export function csvFilename(name: string, today = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  const slug = name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return `${slug || 'export'}-${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}.csv`
}

/** An exact moment as a local, sortable date-time: "2026-07-04T06:15:00.000Z" → "2026-07-04 09:15" in Romania. */
export function csvDateTime(iso: string | null | undefined): string {
  if (!iso) return ''
  if (!/T/.test(iso)) return iso // a plain date ("2026-07-04") stays as it is
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Builds the file and has the browser save it. The BOM makes Excel read the text as UTF-8 (ă, î, ș, ț). */
export function downloadCsv<T>(name: string, rows: readonly T[], columns: readonly CsvColumn<T>[]) {
  const blob = new Blob(['﻿' + toCsv(rows, columns)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = csvFilename(name)
  link.click()
  URL.revokeObjectURL(url)
}
