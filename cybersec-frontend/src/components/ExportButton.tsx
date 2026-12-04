import { downloadCsv, type CsvColumn } from '../lib/csv'

/** "Export CSV": saves the rows the page is showing. Disabled while there is nothing to export. */
export function ExportButton<T>({ name, rows, columns, small }: {
  name: string
  rows: readonly T[] | null | undefined
  columns: readonly CsvColumn<T>[]
  small?: boolean
}) {
  return (
    <button className={`btn no-print${small ? ' btn-sm' : ''}`} disabled={!rows?.length}
            onClick={() => rows && downloadCsv(name, rows, columns)}>
      Export CSV
    </button>
  )
}
