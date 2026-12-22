import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { INCIDENT_STATUSES, type Analyst, type Incident, type IncidentStatus } from '../api/types'
import { formatDate } from '../utils'
import { DeadlineBadge, Empty, ErrorMessage, Modal, SeverityBadge } from './ui'
import { IncidentHistory } from './IncidentHistory'
import { useToast } from './ToastContext'
import { usePermissions } from '../auth/AuthContext'
import { useAction } from '../hooks/useAction'

// The incidents table, used on the Incidents and Analysts pages and in "My work" on the dashboard.
// The status is changed right in the table (F6), through a dropdown.
// Admins also assign (or reassign) the analyst there, and can delete an incident.

interface Props {
  incidents: Incident[]
  onChanged: () => void   // the parent reloads the data after a change
  analysts?: Analyst[]    // the team: shows the Analyst column, where an admin assigns the incident
}

export function IncidentsTable({ incidents, onChanged, analysts }: Props) {
  const toast = useToast()
  const { canEditIncident, isAdmin } = usePermissions()
  const { run, busy, error } = useAction()
  const [historyOf, setHistoryOf] = useState<Incident | null>(null) // the incident whose history is open

  const save = (change: () => Promise<unknown>, message: string) =>
    run(async () => {
      await change()
      toast(message)
      onChanged()
    })

  function changeStatus(i: Incident, status: IncidentStatus) {
    // backend → the set_incident_status function
    save(() => api.incidents.setStatus(i.id, status), `Incident #${i.id} is now "${status}"`)
  }

  function assign(i: Incident, analystId: string) {
    const who = analysts?.find((a) => a.id === Number(analystId))
    save(() => api.incidents.update(i.id, { analyst_id: who?.id ?? null }),
      who ? `Incident #${i.id} assigned to ${who.first_name} ${who.last_name}` : `Incident #${i.id} is now unassigned`)
  }

  function remove(i: Incident) {
    if (!confirm(`Delete incident #${i.id}? Its history stays in the activity log.`)) return
    save(() => api.incidents.remove(i.id), `Incident #${i.id} deleted`)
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
              <th>Severity</th><th>Deadline</th>{analysts && <th>Analyst</th>}<th>Status</th><th />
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
                {analysts && (
                  <td>
                    {isAdmin && analysts.length > 0 ? (
                      <select value={i.analyst_id ?? ''} disabled={busy} aria-label={`Analyst of incident ${i.id}`}
                              onChange={(e) => assign(i, e.target.value)}>
                        <option value="">Unassigned</option>
                        {analysts.map((a) => <option key={a.id} value={a.id}>{a.first_name} {a.last_name}</option>)}
                      </select>
                    ) : (i.analyst ?? <span className="muted">unassigned</span>)}
                  </td>
                )}
                <td>
                  <select value={i.status} disabled={busy || !canEditIncident(i)} aria-label={`Status of incident ${i.id}`}
                          title={canEditIncident(i) ? undefined : 'Only the assigned analyst or an admin can change this'}
                          onChange={(e) => changeStatus(i, e.target.value as IncidentStatus)}
                          className={`status-select status-${i.status.replace(' ', '-')}`}>
                    {INCIDENT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </td>
                <td>
                  <div className="actions">
                    <button className="btn btn-sm" onClick={() => setHistoryOf(i)}>History</button>
                    {isAdmin && (
                      <button className="btn btn-sm btn-danger" disabled={busy} onClick={() => remove(i)}>Delete</button>
                    )}
                  </div>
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
