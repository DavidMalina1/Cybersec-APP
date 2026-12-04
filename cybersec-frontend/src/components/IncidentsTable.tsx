import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { INCIDENT_STATUSES, type Incident, type IncidentStatus } from '../api/types'
import { formatDate } from '../utils'
import { DeadlineBadge, Empty, ErrorMessage, Modal, SeverityBadge } from './ui'
import { IncidentHistory } from './IncidentHistory'
import { useToast } from './Toast'
import { usePermissions } from '../auth/AuthContext'

// The incidents table, used on the Incidents page and on the Analysts page.
// The status is changed right in the table (F6), through a dropdown.

interface Props {
  incidents: Incident[]
  onChanged: () => void   // the parent reloads the data after a change
  hideAnalyst?: boolean
}

export function IncidentsTable({ incidents, onChanged, hideAnalyst }: Props) {
  const toast = useToast()
  const { canEditIncident } = usePermissions()
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState<number | null>(null) // id of the incident being saved
  const [historyOf, setHistoryOf] = useState<Incident | null>(null) // the incident whose history is open

  async function changeStatus(i: Incident, status: IncidentStatus) {
    setSaving(i.id)
    setError(null)
    try {
      await api.incidents.setStatus(i.id, status) // backend → the set_incident_status function
      toast(`Incident #${i.id} is now "${status}"`)
      onChanged()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(null)
    }
  }

  if (!incidents.length) return <Empty>No incidents.</Empty>

  return (
    <>
      <ErrorMessage message={error} />
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th><th>Date</th><th>Client / asset</th><th>Type</th><th>Description</th>
              <th>Severity</th><th>Deadline</th>{!hideAnalyst && <th>Analyst</th>}<th>Status</th><th />
            </tr>
          </thead>
          <tbody>
            {incidents.map((i) => (
              <tr key={i.id}>
                <td className="muted">{i.id}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{formatDate(i.occurred_at)}</td>
                <td>
                  <Link to={`/clients/${i.client_id}`}>{i.client}</Link>
                  <div className="muted" style={{ fontSize: '0.85rem' }}>
                    <Link to={`/assets/${i.asset_id}`}>{i.asset}</Link>
                  </div>
                </td>
                <td>{i.type ?? '–'}</td>
                <td style={{ maxWidth: 280 }}>{i.description ?? '–'}</td>
                <td><SeverityBadge value={i.severity} /></td>
                <td style={{ whiteSpace: 'nowrap' }}><DeadlineBadge dueAt={i.due_at} status={i.status} /></td>
                {!hideAnalyst && <td>{i.analyst ?? <span className="muted">unassigned</span>}</td>}
                <td>
                  <select value={i.status} disabled={saving === i.id || !canEditIncident(i)} aria-label={`Status of incident ${i.id}`}
                          title={canEditIncident(i) ? undefined : 'Only the assigned analyst or an admin can change this'}
                          onChange={(e) => changeStatus(i, e.target.value as IncidentStatus)}
                          className={`status-select status-${i.status.replace(' ', '-')}`}>
                    {INCIDENT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </td>
                <td>
                  <button className="btn btn-sm" onClick={() => setHistoryOf(i)}>History</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {historyOf && (
        <Modal title={`Incident #${historyOf.id}: history`} onClose={() => setHistoryOf(null)}>
          <IncidentHistory incidentId={historyOf.id} />
        </Modal>
      )}
    </>
  )
}
