import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import type { Asset, Vulnerability } from '../api/types'
import { useAction } from '../hooks/useAction'
import { useApi } from '../hooks/useApi'
import { Form } from '../components/Form'
import { AssetForm } from '../components/AssetForm'
import { CvssBadge, Empty, ErrorMessage, Field, Loading, Modal, StatusBadge } from '../components/ui'
import { useToast } from '../components/ToastContext'
import { formatDate, localDate } from '../utils'
import { usePermissions } from '../auth/AuthContext'

// An asset's page: the vulnerabilities found by scans (F3) and their remediation (F6).

export function AssetDetail() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const toast = useToast()
  const { isAdmin } = usePermissions()

  const asset = useApi(() => api.assets.get(id), [id])
  const vulns = useApi(() => api.assets.vulnerabilities(id), [id])
  const catalog = useApi(() => api.vulnerabilities.list())

  const [dialog, setDialog] = useState<'asset' | 'scan' | null>(null)
  const { run, busy, error } = useAction()

  function remediate(vulnerabilityId: number, cve: string) {
    run(async () => {
      await api.detections.remediate(id, vulnerabilityId) // calls the mark_remediated function in the database
      toast(`${cve} marked as remediated`)
      vulns.reload()
    })
  }

  // A scan result recorded by mistake (admins only; remediated is the normal way out)
  function removeDetection(vulnerabilityId: number, cve: string) {
    if (!confirm(`Delete the scan result ${cve} on this asset?`)) return
    run(async () => {
      await api.detections.remove(id, vulnerabilityId)
      toast(`${cve} removed from this asset`)
      vulns.reload()
    })
  }

  function remove(a: Asset) {
    if (!confirm(`Delete the asset "${a.name}"? Its scan results and incidents are deleted with it.`)) return
    run(async () => {
      await api.assets.remove(id)
      toast('Asset deleted')
      navigate(`/clients/${a.client_id}`)
    })
  }

  if (asset.loading) return <Loading />
  if (asset.error || !asset.data) return <ErrorMessage message={asset.error ?? 'Asset not found'} />
  const a = asset.data

  // The CVEs not yet found on this asset (the composite primary key does not allow duplicates)
  const alreadyFound = new Set(vulns.data?.map((v) => v.vulnerability_id))
  const available = catalog.data?.filter((v) => !alreadyFound.has(v.id)) ?? []
  const open = vulns.data?.filter((v) => v.status === 'open') ?? []

  return (
    <>
      <div className="page-header">
        <div>
          <div className="muted"><Link to="/assets">← IT assets</Link></div>
          <h1>{a.name}</h1>
          <div className="subtitle">
            {a.type ?? 'asset'} · <span className="mono">{a.ip_address ?? 'no IP'}</span> · {a.operating_system ?? 'unknown OS'} ·{' '}
            <Link to={`/clients/${a.client_id}`}>view client</Link>
          </div>
        </div>
        {isAdmin && (
          <div className="actions">
            <button className="btn" onClick={() => setDialog('asset')}>Edit</button>
            <button className="btn btn-danger" disabled={busy} onClick={() => remove(a)}>Delete</button>
          </div>
        )}
      </div>
      <ErrorMessage message={error} />

      <section className="card">
        <div className="page-header" style={{ marginBottom: 8 }}>
          <div>
            <h2 style={{ margin: 0 }}>Vulnerabilities found by scans</h2>
            <div className="muted" style={{ fontSize: '0.85rem' }}>
              {open.length} open{isAdmin && <>, risk added: {open.reduce((s, v) => s + v.cvss_score, 0).toFixed(1)}</>}
            </div>
          </div>
          <button className="btn btn-primary btn-sm" onClick={() => setDialog('scan')}>+ Record scan result</button>
        </div>
        <ErrorMessage message={vulns.error} />
        {vulns.loading && !vulns.data ? <Loading /> : !vulns.data?.length ? <Empty>No vulnerabilities found on this asset.</Empty> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>CVE</th><th>Description</th><th>CVSS</th><th>Detected</th><th>Status</th><th /></tr></thead>
              <tbody>
                {vulns.data.map((v) => (
                  <tr key={v.vulnerability_id}>
                    <td className="mono">{v.cve_code}</td>
                    <td>{v.description}</td>
                    <td><CvssBadge score={v.cvss_score} /></td>
                    <td>{formatDate(v.detected_on, false)}</td>
                    <td><StatusBadge value={v.status} /></td>
                    <td>
                      <div className="actions">
                        {v.status === 'open' && (
                          <button className="btn btn-sm" disabled={busy} onClick={() => remediate(v.vulnerability_id, v.cve_code)}>Mark remediated</button>
                        )}
                        {isAdmin && (
                          <button className="btn btn-sm btn-danger" disabled={busy} onClick={() => removeDetection(v.vulnerability_id, v.cve_code)}>Delete</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {dialog === 'asset' && (
        <Modal title="Edit asset" onClose={() => setDialog(null)}>
          <AssetForm asset={a} onCancel={() => setDialog(null)}
                     onSaved={() => { toast('Asset updated'); setDialog(null); asset.reload() }} />
        </Modal>
      )}
      {dialog === 'scan' && (
        <Modal title="Scan result" onClose={() => setDialog(null)}>
          <ScanForm assetId={id} options={available} isAdmin={isAdmin}
                    onCancel={() => setDialog(null)}
                    onSaved={() => { toast('Vulnerability recorded'); setDialog(null); vulns.reload() }} />
        </Modal>
      )}
    </>
  )
}

/** F3: pick the CVE found by the scan from the catalog, and the detection date. */
function ScanForm({ assetId, options, onSaved, onCancel, isAdmin }: {
  isAdmin: boolean
  assetId: number
  options: Vulnerability[]
  onSaved: () => void
  onCancel: () => void
}) {
  const today = localDate()
  const [vulnerabilityId, setVulnerabilityId] = useState('')
  const [date, setDate] = useState(today)

  async function submit() {
    await api.detections.create({ asset_id: assetId, vulnerability_id: Number(vulnerabilityId), detected_on: date })
    onSaved()
  }

  if (!options.length) return <Empty>Every CVE in the catalog is already recorded on this asset.{isAdmin ? ' Add new CVEs in the CVE catalog.' : ' Ask an admin to add the new CVE to the catalog.'}</Empty>

  return (
    <Form onSubmit={submit} onCancel={onCancel} submitLabel="Record">
      <Field label="Vulnerability (CVE) *" full>
        <select value={vulnerabilityId} onChange={(e) => setVulnerabilityId(e.target.value)} required autoFocus>
          <option value="">Choose from the catalog…</option>
          {options.map((v) => (
            <option key={v.id} value={v.id}>{v.cve_code}{v.description ? ` – ${v.description}` : ''} (CVSS {v.cvss_score.toFixed(1)})</option>
          ))}
        </select>
      </Field>
      <Field label="Detection date">
        <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} required />
      </Field>
    </Form>
  )
}
