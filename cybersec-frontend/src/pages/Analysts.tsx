import { useState, type FormEvent } from 'react'
import { api } from '../api/client'
import { useApi } from '../hooks/useApi'
import { IncidentsTable } from '../components/IncidentsTable'
import { Empty, ErrorMessage, Field, Loading, Modal } from '../components/ui'
import { useToast } from '../components/Toast'
import { emptyToNull } from '../utils'
import { usePermissions } from '../auth/AuthContext'

// F5: an analyst picks their name and sees the open incidents assigned to them.

export function Analysts() {
  const analysts = useApi(() => api.analysts.list())
  const [selected, setSelected] = useState<number | null>(null)
  // The request starts only once an analyst is selected
  const incidents = useApi(() => (selected ? api.analysts.incidents(selected) : Promise.resolve(null)), [selected])
  const [adding, setAdding] = useState(false)
  const toast = useToast()
  const { isAdmin } = usePermissions()

  const analyst = analysts.data?.find((a) => a.id === selected)

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Analysts</h1>
          <div className="subtitle">The team that investigates incidents</div>
        </div>
        {isAdmin && <button className="btn btn-primary" onClick={() => setAdding(true)}>+ Add analyst</button>}
      </div>

      <section className="card">
        <ErrorMessage message={analysts.error} />
        {analysts.loading ? <Loading /> : (
          <table>
            <thead><tr><th>Name</th><th>Specialization</th><th>Email</th><th /></tr></thead>
            <tbody>
              {analysts.data?.map((a) => (
                <tr key={a.id} style={a.id === selected ? { background: '#eef4ff' } : undefined}>
                  <td><strong>{a.first_name} {a.last_name}</strong></td>
                  <td>{a.specialization ?? '–'}</td>
                  <td>{a.email ?? '–'}</td>
                  <td>
                    <div className="actions">
                      <button className="btn btn-sm" onClick={() => setSelected(a.id)}>My incidents</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {analyst && (
        <section className="card">
          <h2>Open incidents assigned to {analyst.first_name} {analyst.last_name}</h2>
          <ErrorMessage message={incidents.error} />
          {incidents.loading && !incidents.data ? <Loading /> : !incidents.data?.length
            ? <Empty>No open incidents. Everything is resolved.</Empty>
            : <IncidentsTable incidents={incidents.data} onChanged={incidents.reload} hideAnalyst />}
        </section>
      )}

      {adding && (
        <Modal title="New analyst" onClose={() => setAdding(false)}>
          <AnalystForm onCancel={() => setAdding(false)}
                       onSaved={() => { toast('Analyst added'); setAdding(false); analysts.reload() }} />
        </Modal>
      )}
    </>
  )
}

function AnalystForm({ onSaved, onCancel }: { onSaved: () => void; onCancel: () => void }) {
  const [form, setForm] = useState({ last_name: '', first_name: '', email: '', specialization: 'SOC' })
  const [error, setError] = useState<string | null>(null)
  const set = (f: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [f]: e.target.value })

  async function submit(e: FormEvent) {
    e.preventDefault()
    try {
      await api.analysts.create(emptyToNull(form))
      onSaved()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <form className="form" onSubmit={submit}>
      <div className="full"><ErrorMessage message={error} /></div>
      <Field label="First name *"><input value={form.first_name} onChange={set('first_name')} required maxLength={50} autoFocus /></Field>
      <Field label="Last name *"><input value={form.last_name} onChange={set('last_name')} required maxLength={50} /></Field>
      <Field label="Email"><input type="email" value={form.email} onChange={set('email')} maxLength={100} /></Field>
      <Field label="Specialization">
        <select value={form.specialization} onChange={set('specialization')}>
          {['SOC', 'Pentest', 'Forensics', 'Cloud', 'Networking'].map((s) => <option key={s}>{s}</option>)}
        </select>
      </Field>
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn-primary">Save</button>
      </div>
    </form>
  )
}
