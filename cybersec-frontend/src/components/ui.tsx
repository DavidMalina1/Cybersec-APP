// Small components reused on every page.

import { useEffect, type ReactNode } from 'react'
import type { DetectionStatus, IncidentStatus, Severity } from '../api/types'
import { describeDeadline } from '../lib/deadline'
import { useNow } from '../hooks/useApi'
import { formatInstant } from '../utils'

export function Loading() {
  return <div className="loading">Loading…</div>
}

export function ErrorMessage({ message }: { message: string | null }) {
  if (!message) return null
  return <div className="alert alert-error" role="alert">{message}</div>
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}

// Severity colors: the same blue scale as the chart (light to dark).
const SEVERITY_COLOR: Record<Severity, string> = {
  low: 'var(--sev-1)',
  medium: 'var(--sev-2)',
  high: 'var(--sev-3)',
  critical: 'var(--sev-4)',
}

/** The severity badge: a colored dot + the text (color is never the only clue). */
export function SeverityBadge({ value }: { value: Severity | null }) {
  if (!value) return <span className="muted">–</span>
  return (
    <span className="badge badge-neutral">
      <span className="dot" style={{ background: SEVERITY_COLOR[value] }} />
      {value}
    </span>
  )
}

/** The status badge of an incident or a detected vulnerability. */
export function StatusBadge({ value }: { value: IncidentStatus | DetectionStatus | string }) {
  const cls =
    value === 'resolved' || value === 'remediated' ? 'badge-good'
    : value === 'in progress' ? 'badge-warn'
    : 'badge-bad' // open
  const icon = cls === 'badge-good' ? '✓' : cls === 'badge-warn' ? '…' : '!'
  return <span className={`badge ${cls}`}>{icon} {value}</span>
}

/** The CVSS score (0–10), colored by the official thresholds: ≥9 critical, ≥7 high, ≥4 medium. */
export function CvssBadge({ score }: { score: number }) {
  const cls = score >= 9 ? 'badge-bad' : score >= 7 ? 'badge-warn' : 'badge-neutral'
  return <span className={`badge ${cls} mono`}>{score.toFixed(1)}</span>
}

/** A modal window: closes with Escape, a click outside it, or the × button. */
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-header">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">×</button>
        </div>
        {children}
      </div>
    </div>
  )
}

/** One number in a card, with its label and an optional note under it. */
export function Stat({ label, value, note, tone }: { label: string; value: ReactNode; note?: ReactNode; tone?: 'bad' | 'warn' }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value" style={tone && { color: `var(--${tone})` }}>{value}</div>
      {note && <div className="stat-note">{note}</div>}
    </div>
  )
}

/** A form field with a label. */
export function Field({ label, children, full }: { label: string; children: ReactNode; full?: boolean }) {
  return (
    <div className={`field${full ? ' full' : ''}`}>
      <label>{label}</label>
      {children}
    </div>
  )
}

/** An incident's deadline: "overdue by 3 days" (red), "due in 5 h" (orange), "due in 3 days". The exact time on hover. */
export function DeadlineBadge({ dueAt, status }: { dueAt: string; status: string }) {
  const now = useNow()
  const d = describeDeadline(dueAt, status, now)
  if (!d) return <span className="muted">–</span>
  const cls = d.tone === 'bad' ? 'badge-bad' : d.tone === 'warn' ? 'badge-warn' : 'badge-neutral'
  return <span className={`badge ${cls}`} title={`Deadline: ${formatInstant(dueAt)}`}>{d.tone === 'bad' ? '! ' : ''}{d.label}</span>
}
