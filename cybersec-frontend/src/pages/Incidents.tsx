import { useState, type FormEvent } from 'react'
import { api } from '../api/client'
import { INCIDENT_STATUSES, SEVERITIES, type Analyst, type Asset } from '../api/types'
import { useApi } from '../hooks/useApi'
import { ExportButton } from '../components/ExportButton'
import { INCIDENT_COLUMNS } from '../lib/exports'
import { IncidentsTable } from '../components/IncidentsTable'
import { ErrorMessage, Field, Loading, Modal } from '../components/ui'
import { useToast } from '../components/Toast'
import { emptyToNull } from '../utils'
import { useAuth, usePermissions } from '../auth/AuthContext'

// F2 (report an incident), F5 (filters) and F6 (change status).

export function Incidents() {
  // The filters live in one object; any change repeats the request
  const [filters, setFilters] = useState({ status: '', analyst_id: '', client_id: '' })
  const incidents = useApi(
    () => api.incidents.list({
      status: filters.status,
      analyst_id: filters.analyst_id === 'none' ? 'none' : filters.analyst_id ? Number(filters.analyst_id) : undefined,
      client_id: filters.client_id ? Number(filters.client_id) : undefined,
    }),
    [filters],
  )
  const analysts = useApi(() => api.analysts.list())
  const clients = useApi(() => api.clients.list())
  const [adding, setAdding] = useState(false)
  const toast = useToast()
  const { isAdmin } = usePermissions()

  const setFilter = (f: keyof typeof filters) => (e: { target: { value: string } }) => setFilters({ ...filters, [f]: e.target.value })

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Security incidents</h1>
          <div className="subtitle">
            {isAdmin ? "Attacks and events reported on our clients' assets" : 'The incidents assigned to you and the unassigned ones'}
          </div>
        </div>
        <button className="btn btn-primary" onClick={() => setAdding(true)}>+ Report incident</button>
      </div>

      <section className="card">
        <div className="toolbar">
          <select value={filters.status} onChange={setFilter('status')} aria-label="Status filter">
            <option value="">All statuses</option>
            {INCIDENT_STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
          {isAdmin && ( // an analyst only sees their own and unassigned incidents anyway
            <select value={filters.analyst_id} onChange={setFilter('analyst_id')} aria-label="Analyst filter">
              <option value="">All analysts</option>
              <option value="none">Unassigned</option>
              {analysts.data?.map((a) => <option key={a.id} value={a.id}>{a.first_name} {a.last_name}</option>)}
            </select>
          )}
          <select value={filters.client_id} onChange={setFilter('client_id')} aria-label="Client filter">
            <option value="">All clients</option>
            {clients.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {incidents.data && <span className="muted">{incidents.data.length} incidents</span>}
          <span style={{ marginLeft: 'auto' }}><ExportButton name="incidents" rows={incidents.data} columns={INCIDENT_COLUMNS} /></span>
        </div>
        <ErrorMessage message={incidents.error} />
        {incidents.loading && !incidents.data ? <Loading /> : incidents.data && (
          <IncidentsTable incidents={incidents.data} onChanged={incidents.reload} />
        )}
      </section>

      {adding && (
        <Modal title="Report an incident" onClose={() => setAdding(false)}>
          <IncidentForm
            analysts={analysts.data ?? []}
            onCancel={() => setAdding(false)}
            onSaved={() => { toast('Incident recorded'); setAdding(false); incidents.reload() }}
          />
        </Modal>
      )}
    </>
  )
}

const TYPES = ['phishing', 'malware', 'ransomware', 'DDoS', 'unauthorized access', 'data leak', 'other']

/** The current time in the format <input type="datetime-local"> needs: 2026-11-24T16:30 */
function now() {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

/** F2: the incident report form. */
function IncidentForm({ analysts, onSaved, onCancel }: {
  analysts: Analyst[]
  onSaved: () => void
  onCancel: () => void
}) {
  const assets = useApi(() => api.assets.list())
  const { me } = useAuth()
  const { isAdmin } = usePermissions()
  // An analyst may assign a new incident only to themselves, or leave it unassigned
  const assignable = isAdmin ? analysts : analysts.filter((a) => a.id === me?.analyst_id)
  const [form, setForm] = useState({
    asset_id: '', analyst_id: '', type: 'phishing', severity: 'medium', occurred_at: now(), description: '',
  })
  const [error, setError] = useState<string | null>(null)
  const set = (f: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [f]: e.target.value })

  // Group the assets by client so the dropdown is easy to scan
  const byClient = new Map<string, Asset[]>()
  assets.data?.forEach((a) => byClient.set(a.client ?? '', [...(byClient.get(a.client ?? '') ?? []), a]))

  // One save at a time: a double click must not record it twice
  const [saving, setSaving] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    setError(null)
    try {
      await api.incidents.create({
        ...emptyToNull(form),
        asset_id: Number(form.asset_id),
        analyst_id: form.analyst_id ? Number(form.analyst_id) : null,
        // The form's time is the user's local time; send the exact moment, with its time zone
        occurred_at: new Date(form.occurred_at).toISOString(),
      })
      onSaved()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  if (assets.loading) return <Loading />

  return (
    <form className="form" onSubmit={submit}>
      <div className="full"><ErrorMessage message={error ?? assets.error} /></div>
      <Field label="Affected asset *" full>
        <select value={form.asset_id} onChange={set('asset_id')} required autoFocus>
          <option value="">Choose the asset…</option>
          {[...byClient].map(([client, list]) => (
            <optgroup key={client} label={client}>
              {list.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.ip_address ?? 'no IP'})</option>)}
            </optgroup>
          ))}
        </select>
      </Field>
      <Field label="Type">
        <select value={form.type} onChange={set('type')}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
      </Field>
      <Field label="Severity">
        <select value={form.severity} onChange={set('severity')}>{SEVERITIES.map((s) => <option key={s}>{s}</option>)}</select>
      </Field>
      <Field label="Date and time">
        <input type="datetime-local" value={form.occurred_at} onChange={set('occurred_at')} required />
      </Field>
      <Field label="Assigned analyst">
        <select value={form.analyst_id} onChange={set('analyst_id')}>
          <option value="">Unassigned</option>
          {assignable.map((a) => <option key={a.id} value={a.id}>{a.first_name} {a.last_name}{isAdmin ? '' : ' (me)'}</option>)}
        </select>
      </Field>
      <Field label="Description" full>
        <textarea rows={3} value={form.description} onChange={set('description')} placeholder="What happened?" maxLength={5000} />
      </Field>
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Record'}</button>
      </div>
    </form>
  )
}
