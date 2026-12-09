import { describe, expect, it } from 'vitest'
import { csvCell, csvDateTime, csvFilename, toCsv } from './csv'

describe('csvCell', () => {
  it('leaves plain values alone and empties null / undefined', () => {
    expect(csvCell('Firma Alfa SRL')).toBe('Firma Alfa SRL')
    expect(csvCell(9.8)).toBe('9.8')
    expect(csvCell(null)).toBe('')
    expect(csvCell(undefined)).toBe('')
  })

  it('quotes commas, quotes, semicolons, line breaks and edge spaces', () => {
    expect(csvCell('a, b')).toBe('"a, b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell('a;b')).toBe('"a;b"')
    expect(csvCell('line 1\nline 2')).toBe('"line 1\nline 2"')
    expect(csvCell(' padded ')).toBe('" padded "')
  })

  it('defuses text that a spreadsheet would run as a formula', () => {
    expect(csvCell('=HYPERLINK("http://evil.example","click")')).toBe('"\'=HYPERLINK(""http://evil.example"",""click"")"')
    expect(csvCell('+1+cmd|calc')).toBe("'+1+cmd|calc")
    expect(csvCell('-2+3')).toBe("'-2+3")
    expect(csvCell('@SUM(A1:A9)')).toBe("'@SUM(A1:A9)")
    expect(csvCell('\t=1')).toBe("'\t=1")
    // also behind leading spaces or a line break, which spreadsheets skip
    expect(csvCell(' =HYPERLINK("x")')).toBe('"\' =HYPERLINK(""x"")"')
    expect(csvCell('\n=1')).toBe('"\'\n=1"')
  })

  it('does not touch real numbers, even negative ones', () => {
    expect(csvCell(-5)).toBe('-5')
  })
})

describe('toCsv', () => {
  it('writes a header and one CRLF line per row', () => {
    const rows = [{ name: 'Alfa', score: 14.7 }, { name: 'Beta, Inc', score: 0 }]
    const csv = toCsv(rows, [{ header: 'Client', value: (r) => r.name }, { header: 'Risk', value: (r) => r.score }])
    expect(csv).toBe('Client,Risk\r\nAlfa,14.7\r\n"Beta, Inc",0\r\n')
  })
})

describe('csvFilename and csvDateTime', () => {
  it('names the file after the export and the day', () => {
    expect(csvFilename('Client history: Firma Alfa SRL', new Date(2026, 11, 4))).toBe('client-history-firma-alfa-srl-2026-12-04.csv')
    expect(csvFilename('Incidente în România', new Date(2026, 0, 9))).toBe('incidente-in-romania-2026-01-09.csv')
  })

  it('writes moments in local time and leaves plain dates alone', () => {
    const d = new Date(2026, 6, 4, 9, 15) // local time, whatever the machine's zone
    expect(csvDateTime(d.toISOString())).toBe('2026-07-04 09:15')
    expect(csvDateTime('2026-07-04')).toBe('2026-07-04')
    expect(csvDateTime(null)).toBe('')
  })
})
