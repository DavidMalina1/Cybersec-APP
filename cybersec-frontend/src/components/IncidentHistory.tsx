import { api } from '../api/client'
import { useApi } from '../hooks/useApi'
import { describeEvent, formatInstant } from '../utils'
import { Empty, ErrorMessage, Loading } from './ui'

// The audit log of one incident: who changed what, and when (oldest first).
// Written by a database trigger, so nothing can change an incident without leaving a trace here.

export function IncidentHistory({ incidentId }: { incidentId: number }) {
  const history = useApi(() => api.incidents.history(incidentId), [incidentId])

  if (history.loading) return <Loading />
  if (history.error) return <ErrorMessage message={history.error} />
  if (!history.data?.length) return <Empty>No history recorded.</Empty>

  return (
    <ol className="timeline">
      {history.data.map((e) => (
        <li key={e.id}>
          <div className="timeline-when">{formatInstant(e.changed_at)}</div>
          <div>
            <strong>{describeEvent(e)}</strong>
            <div className="muted">{e.changed_by_email ?? 'outside the app (sample data or SQL)'}</div>
            {e.action === 'updated' && (
              <ul className="timeline-changes">
                {Object.entries(e.changes as Record<string, { old: unknown; new: unknown }>).map(([field, v]) => (
                  <li key={field}>
                    <span className="mono">{field}</span>: {String(v.old ?? '–')} → <strong>{String(v.new ?? '–')}</strong>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </li>
      ))}
    </ol>
  )
}
