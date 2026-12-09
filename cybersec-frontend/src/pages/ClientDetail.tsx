import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { useApi } from '../hooks/useApi'
import { AssetForm } from '../components/AssetForm'
import { ClientForm } from '../components/ClientForm'
import { CvssBadge, Empty, ErrorMessage, Loading, Modal, SeverityBadge, StatusBadge } from '../components/ui'
import { useToast } from '../components/Toast'
import type { Severity } from '../api/types'
import { formatDate, formatInstant } from '../utils'
import { useAuth, usePermissions } from '../auth/AuthContext'
import { ExportButton } from '../components/ExportButton'
import { ASSET_COLUMNS, HISTORY_COLUMNS } from '../lib/exports'
import { PhoneText } from '../components/PhoneText'

// A client's page: their details, risk score, assets and history (F7).
// "Print / Save as PDF" prints it as a client security report (the print styles are in index.css).

export function ClientDetail() {
  const id = Number(useParams().id) // ":id" from the address, e.g. /clients/3 → 3
  const navigate = useNavigate()
  const toast = useToast()
  const { isAdmin } = usePermissions()
  const { me } = useAuth()

  const client = useApi(() => api.clients.get(id), [id])
  // The risk score is business-sensitive: only admins ask for it
  const risk = useApi(() => (isAdmin ? api.clients.risk(id) : Promise.resolve(null)), [id, isAdmin])
  const assets = useApi(() => api.clients.assets(id), [id])
  const history = useApi(() => api.clients.history(id), [id])

  const [dialog, setDialog] = useState<'client' | 'asset' | null>(null)
  const [error, setError] = useState<string | null>(null)
  // When the page is printed (button or Ctrl+P), the report heading shows that moment.
  // flushSync draws it before the browser takes the print snapshot.
  const [printedAt, setPrintedAt] = useState<string | null>(null)
  useEffect(() => {
    const stamp = () => flushSync(() => setPrintedAt(new Date().toISOString()))
    window.addEventListener('beforeprint', stamp)
    return () => window.removeEventListener('beforeprint', stamp)
  }, [])

  async function remove() {
    if (!client.data || !confirm(`Delete the client "${client.data.name}" and everything that belongs to it?`)) return
    setError(null)
    try {
      await api.clients.remove(id)
      toast('Client deleted')
      navigate('/clients') // back to the list
    } catch (err) {
      setError((err as Error).message)
    }
  }

  if (client.loading) return <Loading />
  if (client.error || !client.data) return <ErrorMessage message={client.error ?? 'Client not found'} />
  const c = client.data

  return (
    <>
      <div className="print-only report-heading">
        Client security report · {printedAt ? formatInstant(printedAt) : ''} · prepared by {me?.email ?? 'CyberSecurity APP'}
      </div>
      <div className="page-header">
        <div>
          <div className="muted no-print"><Link to="/clients">← Clients</Link></div>
          <h1>{c.name}</h1>
          {isAdmin && ( // contact details are confidential: admins only
            <div className="subtitle">
              Tax ID <span className="mono">{c.tax_id ?? '–'}</span> · <PhoneText phone={c.phone} empty="no phone" /> · {c.email ?? 'no email'}
            </div>
          )}
        </div>
        <div className="actions no-print">
          <button className="btn" onClick={() => window.print()}>Print / Save as PDF</button>
          {isAdmin && <button className="btn" onClick={() => setDialog('client')}>Edit</button>}
          {isAdmin && <button className="btn btn-danger" onClick={remove}>Delete</button>}
        </div>
      </div>
      <ErrorMessage message={error} />

      <div className="stats">
        {isAdmin && <div className="stat">
          <div className="stat-label">Risk score</div>
          <div className="stat-value">{risk.data ? risk.data.risk_score.toFixed(1) : '–'}</div>
          <div className="stat-note">sum of CVSS of the open vulnerabilities</div>
        </div>}
        <div className="stat">
          <div className="stat-label">IT assets</div>
          <div className="stat-value">{assets.data?.length ?? '–'}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Events in history</div>
          <div className="stat-value">{history.data?.length ?? '–'}</div>
        </div>
      </div>

      <section className="card">
        <div className="page-header" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>IT assets</h2>
          <div className="actions no-print">
            <ExportButton small name={`assets ${c.name}`} rows={assets.data} columns={ASSET_COLUMNS} />
            {isAdmin && <button className="btn btn-primary btn-sm" onClick={() => setDialog('asset')}>+ Add asset</button>}
          </div>
        </div>
        <ErrorMessage message={assets.error} />
        {assets.loading ? <Loading /> : !assets.data?.length ? <Empty>This client has no assets yet.</Empty> : (
          <table>
            <thead><tr><th>Name</th><th>Type</th><th>IP address</th><th>Operating system</th></tr></thead>
            <tbody>
              {assets.data.map((a) => (
                <tr key={a.id}>
                  <td><Link to={`/assets/${a.id}`}>{a.name}</Link></td>
                  <td>{a.type ?? '–'}</td>
                  <td className="mono">{a.ip_address ?? '–'}</td>
                  <td>{a.operating_system ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card">
        <div className="card-title">
          <h2>Incident and vulnerability history</h2>
          <ExportButton small name={`history ${c.name}`} rows={history.data} columns={HISTORY_COLUMNS} />
        </div>
        <ErrorMessage message={history.error} />
        {history.loading ? <Loading /> : !history.data?.length ? <Empty>No events.</Empty> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Type</th><th>Asset</th><th>Details</th><th>Severity</th><th>Status</th></tr></thead>
              <tbody>
                {history.data.map((e, i) => (
                  <tr key={i}>
                    <td style={{ whiteSpace: 'nowrap' }}>{formatDate(e.date)}</td>
                    <td>{e.event_type === 'incident' ? 'Incident' : 'Vulnerability'}</td>
                    <td><Link to={`/assets/${e.asset_id}`}>{e.asset}</Link></td>
                    <td>{e.details}</td>
                    <td>
                      {/* For vulnerabilities the severity comes as "CVSS 9.8"; for incidents it is the severity level */}
                      {e.event_type === 'vulnerability'
                        ? <CvssBadge score={Number(e.severity?.replace('CVSS ', ''))} />
                        : <SeverityBadge value={e.severity as Severity | null} />}
                    </td>
                    <td><StatusBadge value={e.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {dialog === 'client' && (
        <Modal title="Edit client" onClose={() => setDialog(null)}>
          <ClientForm client={c} onCancel={() => setDialog(null)}
                      onSaved={() => { toast('Client updated'); setDialog(null); client.reload() }} />
        </Modal>
      )}
      {dialog === 'asset' && (
        <Modal title={`New asset for ${c.name}`} onClose={() => setDialog(null)}>
          <AssetForm clientId={id} onCancel={() => setDialog(null)}
                     onSaved={() => { toast('Asset added'); setDialog(null); assets.reload() }} />
        </Modal>
      )}
    </>
  )
}
