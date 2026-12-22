import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { useApi, useDebounce } from '../hooks/useApi'
import { ExportButton } from '../components/ExportButton'
import { ASSET_COLUMNS } from '../lib/exports'
import { AssetForm } from '../components/AssetForm'
import { Empty, ErrorMessage, Loading, Modal } from '../components/ui'
import { useToast } from '../components/ToastContext'
import { usePermissions } from '../auth/AuthContext'

// The list of every IT asset, with search by IP address (F4).

export function Assets() {
  const [ip, setIp] = useState('')
  const searchedIp = useDebounce(ip.trim())
  const { data, loading, error, reload } = useApi(() => api.assets.list({ ip: searchedIp }), [searchedIp])
  const [adding, setAdding] = useState(false)
  const toast = useToast()
  const { isAdmin } = usePermissions()

  return (
    <>
      <div className="page-header">
        <div>
          <h1>IT assets</h1>
          <div className="subtitle">Our clients' servers, workstations, routers and websites</div>
        </div>
        {isAdmin && <button className="btn btn-primary" onClick={() => setAdding(true)}>+ Add asset</button>}
      </div>

      <section className="card">
        <div className="toolbar">
          <input className="search mono" type="search" placeholder="Search by IP, e.g. 192.168.1"
                 value={ip} onChange={(e) => setIp(e.target.value)} aria-label="Search by IP" />
          {searchedIp && data && <span className="muted">{data.length} results</span>}
          <span style={{ marginLeft: 'auto' }}><ExportButton name={searchedIp ? `assets ${searchedIp}` : 'assets'} rows={data} columns={ASSET_COLUMNS} /></span>
        </div>
        <ErrorMessage message={error} />
        {loading && !data ? <Loading /> : !data?.length ? <Empty>No assets found.</Empty> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>IP address</th><th>Name</th><th>Type</th><th>Operating system</th><th>Client</th></tr></thead>
              <tbody>
                {data.map((a) => (
                  <tr key={a.id}>
                    <td className="mono">{a.ip_address ?? '–'}</td>
                    <td><Link to={`/assets/${a.id}`}><strong>{a.name}</strong></Link></td>
                    <td>{a.type ?? '–'}</td>
                    <td>{a.operating_system ?? '–'}</td>
                    <td><Link to={`/clients/${a.client_id}`}>{a.client}</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {adding && (
        <Modal title="New asset" onClose={() => setAdding(false)}>
          <AssetForm onCancel={() => setAdding(false)}
                     onSaved={() => { toast('Asset added'); setAdding(false); reload() }} />
        </Modal>
      )}
    </>
  )
}
