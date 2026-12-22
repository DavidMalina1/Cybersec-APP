import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts'
import type { MonthlyReport } from '../api/types'
import { formatMonth } from '../utils'

// F8: incidents per month, split by severity.
// Stacked bars: each bar = the month's total, each segment = one severity (parts of a whole).

const SERIES = [
  { key: 'low', label: 'Low', color: 'var(--sev-1)' },
  { key: 'medium', label: 'Medium', color: 'var(--sev-2)' },
  { key: 'high', label: 'High', color: 'var(--sev-3)' },
  { key: 'critical', label: 'Critical', color: 'var(--sev-4)' },
] as const

function MonthTooltip({ active, payload, label }: TooltipContentProps) {
  if (!active || !payload?.length) return null
  const row = payload[0].payload as MonthlyReport
  return (
    <div className="card" style={{ padding: '10px 12px', margin: 0, fontSize: '0.85rem' }}>
      <strong>{formatMonth(String(label))}: {row.total} incidents</strong>
      {[...SERIES].reverse().map((s) => (
        <div key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3 }}>
          <i style={{ width: 10, height: 10, borderRadius: 2, background: s.color, display: 'inline-block' }} />
          {s.label}: {row[s.key]}
        </div>
      ))}
    </div>
  )
}

export function MonthlyChart({ data }: { data: MonthlyReport[] }) {
  const [asTable, setAsTable] = useState(false)

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="legend">
          {SERIES.map((s) => <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>)}
        </div>
        <button className="btn btn-sm" onClick={() => setAsTable(!asTable)}>{asTable ? 'Show chart' : 'Show table'}</button>
      </div>

      {asTable ? (
        <table>
          <thead>
            <tr><th>Month</th>{SERIES.map((s) => <th key={s.key} className="num">{s.label}</th>)}<th className="num">Total</th></tr>
          </thead>
          <tbody>
            {data.map((r) => (
              <tr key={r.month}>
                <td>{formatMonth(r.month)}</td>
                {SERIES.map((s) => <td key={s.key} className="num">{r[s.key]}</td>)}
                <td className="num"><strong>{r.total}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        // ResponsiveContainer makes the chart as wide as the card it sits in
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#eceef2" />
            <XAxis dataKey="month" tickFormatter={formatMonth} tick={{ fill: '#5b606b', fontSize: 12 }} axisLine={{ stroke: '#d5d8de' }} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fill: '#5b606b', fontSize: 12 }} axisLine={false} tickLine={false} />
            <Tooltip content={MonthTooltip} cursor={{ fill: 'rgba(37,99,235,0.06)' }} />
            {SERIES.map((s, i) => (
              // the same stackId = segments sit on top of each other; the white outline separates them
              <Bar key={s.key} dataKey={s.key} name={s.label} stackId="s" fill={s.color}
                   stroke="#fff" strokeWidth={2} maxBarSize={44}
                   radius={i === SERIES.length - 1 ? [4, 4, 0, 0] : 0} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  )
}
