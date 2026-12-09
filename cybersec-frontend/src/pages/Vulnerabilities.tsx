import { useState, type FormEvent } from 'react'
import { api } from '../api/client'
import type { Vulnerability } from '../api/types'
import { useApi } from '../hooks/useApi'
import { ExportButton } from '../components/ExportButton'
import { VULNERABILITY_COLUMNS } from '../lib/exports'
import { CvssBadge, ErrorMessage, Field, Loading, Modal } from '../components/ui'
import { useToast } from '../components/Toast'
import { emptyToNull } from '../utils'
import { usePermissions } from '../auth/AuthContext'

// The catalog of known vulnerabilities (CVEs). Scan results are picked from here.

export function Vulnerabilities() {
  const { data, loading, error, reload } = useApi(() => api.vulnerabilities.list())
  const [adding, setAdding] = useState(false)
  const [importing, setImporting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const toast = useToast()
  const { isAdmin } = usePermissions()

  async function remove(v: Vulnerability) {
    if (!confirm(`Delete ${v.cve_code} from the catalog?`)) return
    setDeleteError(null)
    try {
      await api.vulnerabilities.remove(v.id)
      toast(`${v.cve_code} deleted`)
      reload()
    } catch (err) {
      // 409: the CVE is still recorded on an asset, so the database refuses the delete
      setDeleteError((err as Error).message)
    }
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1>CVE catalog</h1>
          <div className="subtitle">Known public vulnerabilities and their CVSS score (0–10)</div>
        </div>
        {isAdmin && (
          <div className="actions">
            <ExportButton name="cve catalog" rows={data} columns={VULNERABILITY_COLUMNS} />
            <button className="btn" onClick={() => setAdding(true)}>+ Add by hand</button>
            <button className="btn btn-primary" onClick={() => setImporting(true)}>Import from NVD</button>
          </div>
        )}
        {!isAdmin && <ExportButton name="cve catalog" rows={data} columns={VULNERABILITY_COLUMNS} />}
      </div>

      <section className="card">
        <ErrorMessage message={error ?? deleteError} />
        {loading ? <Loading /> : (
          <table>
            <thead><tr><th>CVE code</th><th>Description</th><th>CVSS</th><th /></tr></thead>
            <tbody>
              {data?.map((v) => (
                <tr key={v.id}>
                  <td className="mono" style={{ whiteSpace: 'nowrap' }}>
                    <a href={`https://nvd.nist.gov/vuln/detail/${v.cve_code}`} target="_blank" rel="noreferrer">{v.cve_code}</a>
                  </td>
                  <td>{v.description ?? '–'}</td>
                  <td><CvssBadge score={v.cvss_score} /></td>
                  <td><div className="actions">{isAdmin && <button className="btn btn-sm btn-danger" onClick={() => remove(v)}>Delete</button>}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {importing && (
        <Modal title="Import a CVE from the NVD" onClose={() => setImporting(false)}>
          <ImportForm onCancel={() => setImporting(false)}
                      onSaved={(message) => { toast(message); setImporting(false); reload() }} />
        </Modal>
      )}

      {adding && (
        <Modal title="New CVE" onClose={() => setAdding(false)}>
          <CveForm onCancel={() => setAdding(false)}
                   onSaved={() => { toast('CVE added'); setAdding(false); reload() }} />
        </Modal>
      )}
    </>
  )
}

function CveForm({ onSaved, onCancel }: { onSaved: () => void; onCancel: () => void }) {
  const [form, setForm] = useState({ cve_code: '', description: '', cvss_score: '' })
  const [error, setError] = useState<string | null>(null)
  const set = (f: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [f]: e.target.value })

  // One save at a time: a double click must not record it twice
  const [saving, setSaving] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    try {
      await api.vulnerabilities.create({ ...emptyToNull(form), cvss_score: Number(form.cvss_score) })
      onSaved()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="form" onSubmit={submit}>
      <div className="full"><ErrorMessage message={error} /></div>
      <Field label="CVE code *">
        <input value={form.cve_code} onChange={set('cve_code')} required maxLength={20} placeholder="CVE-2024-12345" className="mono" autoFocus />
      </Field>
      <Field label="CVSS score (0–10) *">
        <input type="number" step="0.1" min="0" max="10" value={form.cvss_score} onChange={set('cvss_score')} required />
      </Field>
      <Field label="Description" full>
        <input value={form.description} onChange={set('description')} maxLength={200} placeholder="What the vulnerability allows" />
      </Field>
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  )
}

// Looks the CVE up in the National Vulnerability Database: the score and description are filled in for you.
function ImportForm({ onSaved, onCancel }: { onSaved: (message: string) => void; onCancel: () => void }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const v = await api.vulnerabilities.importFromNvd(code)
      onSaved(`${v.cve_code} ${v.imported === 'added' ? 'added' : 'updated'}: CVSS ${v.cvss_score} (v${v.cvss_version})`)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <form className="form" onSubmit={submit}>
      <div className="full"><ErrorMessage message={error} /></div>
      <Field label="CVE code *" full>
        <input value={code} onChange={(e) => setCode(e.target.value)} required maxLength={20}
               pattern="[Cc][Vv][Ee]-\d{4}-\d{4,}" title="For example CVE-2021-44228"
               placeholder="CVE-2021-44228" className="mono" autoFocus />
      </Field>
      <div className="full muted" style={{ fontSize: '0.85rem' }}>
        The CVSS score (v3.1 when NVD has one) and the description are taken from the NVD.
        A CVE already in the catalog is updated.
      </div>
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Looking it up…' : 'Import'}</button>
      </div>
    </form>
  )
}
