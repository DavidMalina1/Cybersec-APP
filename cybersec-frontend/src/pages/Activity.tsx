import { useState } from 'react'
import { api } from '../api/client'
import { useApi, useDebounce } from '../hooks/useApi'
import { ExportButton } from '../components/ExportButton'
import { AUDIT_COLUMNS } from '../lib/exports'
import { usePermissions } from '../auth/AuthContext'
import { IncidentHistory } from '../components/IncidentHistory'
import { Empty, ErrorMessage, Loading, Modal } from '../components/ui'
import { describeEvent, formatInstant } from '../utils'

// Admins only: the audit log across all incidents, newest first.

export function Activity() {
  const { isAdmin } = usePermissions()
  const [user, setUser] = useState('')
  const userFilter = useDebounce(user.trim())
  const log = useApi(() => (isAdmin ? api.audit.list({ limit: 200, user: userFilter }) : Promise.resolve(null)), [userFilter, isAdmin])
  const [open, setOpen] = useState<number | null>(null) // incident whose full history is shown

  if (!isAdmin) return <ErrorMessage message="Only an administrator can see the activity log." />

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Activity</h1>
          <div className="subtitle">Every change to an incident: who, what and when (the last 200)</div>
        </div>
      </div>

      <section className="card">
        <div className="toolbar">
          <input className="search" type="search" placeholder="Filter by user email…" value={user}
                 onChange={(e) => setUser(e.target.value)} aria-label="Filter by user email" />
          <span style={{ marginLeft: 'auto' }}><ExportButton name="activity" rows={log.data} columns={AUDIT_COLUMNS} /></span>
        </div>
        <ErrorMessage message={log.error} />
        {log.loading && !log.data ? <Loading /> : !log.data?.length ? <Empty>No activity.</Empty> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>When</th><th>Who</th><th>Incident</th><th>What</th><th /></tr></thead>
              <tbody>
                {log.data.map((e) => (
                  <tr key={e.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{formatInstant(e.changed_at)}</td>
                    <td>{e.changed_by_email ?? <span className="muted">outside the app</span>}</td>
                    <td>
                      #{e.incident_id} {e.incident_type}
                      <div className="muted" style={{ fontSize: '0.85rem' }}>{e.client ?? 'deleted'}</div>
                    </td>
                    <td>{describeEvent(e)}</td>
                    <td><div className="actions"><button className="btn btn-sm" onClick={() => setOpen(e.incident_id)}>History</button></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {open !== null && (
        <Modal title={`Incident #${open}: history`} onClose={() => setOpen(null)}>
          <IncidentHistory incidentId={open} />
        </Modal>
      )}
    </>
  )
}
