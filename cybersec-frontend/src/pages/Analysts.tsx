import { useState } from 'react'
import { api } from '../api/client'
import type { Analyst } from '../api/types'
import { useAction } from '../hooks/useAction'
import { useApi } from '../hooks/useApi'
import { useFields } from '../hooks/useFields'
import { Form } from '../components/Form'
import { IncidentsTable } from '../components/IncidentsTable'
import { EmailInput } from '../components/EmailInput'
import { Empty, ErrorMessage, Field, Loading, Modal } from '../components/ui'
import { useToast } from '../components/ToastContext'
import { emptyToNull, isValidEmail } from '../utils'
import { useAuth, usePermissions } from '../auth/AuthContext'

// F5: the team, and the open incidents assigned to each analyst.
// Admins see everyone's incidents and email addresses, and add or edit analysts.
// An analyst sees colleagues' names only, and their own incidents (need-to-know).

export function Analysts() {
  const analysts = useApi(() => api.analysts.list())
  const { me } = useAuth()
  const { isAdmin } = usePermissions()
  // An analyst starts on their own incidents; an admin picks someone
  const [selected, setSelected] = useState<number | null>(isAdmin ? null : (me?.analyst_id ?? null))
  const [editing, setEditing] = useState<Analyst | 'new' | null>(null)
  const toast = useToast()
  const { run, busy, error } = useAction()

  function remove(a: Analyst) {
    if (!confirm(`Delete the analyst ${a.first_name} ${a.last_name}? (Refused while incidents are still assigned to them: reassign those first.)`)) return
    run(async () => {
      await api.analysts.remove(a.id)
      toast('Analyst deleted')
      if (selected === a.id) setSelected(null)
      analysts.reload()
    })
  }

  const analyst = analysts.data?.find((a) => a.id === selected)
  const missingEmail = isAdmin ? (analysts.data?.filter((a) => !isValidEmail(a.email)) ?? []) : []

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Analysts</h1>
          <div className="subtitle">The team that investigates incidents</div>
        </div>
        {isAdmin && <button className="btn btn-primary" onClick={() => setEditing('new')}>+ Add analyst</button>}
      </div>

      {missingEmail.length > 0 && (
        <div className="alert alert-error" role="alert">
          {missingEmail.length === 1 ? '1 analyst has' : `${missingEmail.length} analysts have`} no valid email
          address: {missingEmail.map((a) => `${a.first_name} ${a.last_name}`).join(', ')}. Use Edit to add one.
        </div>
      )}

      <section className="card">
        <ErrorMessage message={analysts.error ?? error} />
        {analysts.loading ? <Loading /> : (
          <table>
            <thead><tr><th>Name</th><th>Specialization</th>{isAdmin && <th>Email</th>}<th /></tr></thead>
            <tbody>
              {analysts.data?.map((a) => (
                <tr key={a.id} style={a.id === selected ? { background: '#eef4ff' } : undefined}>
                  <td>
                    <strong>{a.first_name} {a.last_name}</strong>
                    {a.id === me?.analyst_id && <span className="muted"> (you)</span>}
                  </td>
                  <td>{a.specialization ?? '–'}</td>
                  {isAdmin && (
                    <td>{isValidEmail(a.email) ? a.email : <span className="badge badge-bad">! {a.email ?? 'missing'}</span>}</td>
                  )}
                  <td>
                    <div className="actions">
                      {(isAdmin || a.id === me?.analyst_id) && (
                        <button className="btn btn-sm" onClick={() => setSelected(a.id)}>
                          {a.id === me?.analyst_id ? 'My incidents' : 'Incidents'}
                        </button>
                      )}
                      {isAdmin && <button className="btn btn-sm" onClick={() => setEditing(a)}>Edit</button>}
                      {isAdmin && <button className="btn btn-sm btn-danger" disabled={busy} onClick={() => remove(a)}>Delete</button>}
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
          <h2>Open incidents assigned to {analyst.id === me?.analyst_id ? 'you' : `${analyst.first_name} ${analyst.last_name}`}</h2>
          {/* the key starts afresh for another analyst, so the previous one's incidents never show under this name */}
          <OpenIncidents key={analyst.id} analystId={analyst.id} />
        </section>
      )}

      {editing && (
        <Modal title={editing === 'new' ? 'New analyst' : `Edit ${editing.first_name} ${editing.last_name}`} onClose={() => setEditing(null)}>
          <AnalystForm analyst={editing === 'new' ? null : editing} onCancel={() => setEditing(null)}
                       onSaved={() => { toast(editing === 'new' ? 'Analyst added' : 'Analyst saved'); setEditing(null); analysts.reload() }} />
        </Modal>
      )}
    </>
  )
}

function OpenIncidents({ analystId }: { analystId: number }) {
  const { data, loading, error, reload } = useApi(() => api.analysts.incidents(analystId), [analystId])
  if (loading && !data) return <Loading />
  if (error) return <ErrorMessage message={error} />
  if (!data?.length) return <Empty>No open incidents. Everything is resolved.</Empty>
  return <IncidentsTable incidents={data} onChanged={reload} />
}

function AnalystForm({ analyst, onSaved, onCancel }: { analyst: Analyst | null; onSaved: () => void; onCancel: () => void }) {
  const [form, set] = useFields({
    last_name: analyst?.last_name ?? '',
    first_name: analyst?.first_name ?? '',
    email: analyst?.email ?? '',
    specialization: analyst ? (analyst.specialization ?? '') : 'SOC',
  })
  const setEmail = (email: string) => set('email')({ target: { value: email } })

  async function submit() {
    const data = { ...emptyToNull(form), email: form.email.trim() }
    if (analyst) await api.analysts.update(analyst.id, data)
    else await api.analysts.create(data)
    onSaved()
  }

  return (
    <Form onSubmit={submit} onCancel={onCancel}>
      <Field label="First name *"><input value={form.first_name} onChange={set('first_name')} required maxLength={50} autoFocus /></Field>
      <Field label="Last name *"><input value={form.last_name} onChange={set('last_name')} required maxLength={50} /></Field>
      <Field label="Email *">
        <EmailInput value={form.email} onChange={setEmail} placeholder="maria.ionescu@cybersec.ro" />
      </Field>
      <Field label="Specialization">
        <select value={form.specialization} onChange={set('specialization')}>
          <option value="">– not set –</option>
          {['SOC', 'Pentest', 'Forensics', 'Cloud', 'Networking'].map((s) => <option key={s}>{s}</option>)}
        </select>
      </Field>
      <div className="full muted" style={{ fontSize: '0.85rem' }}>
        The email is required. Its domain is checked, so a typo such as "gmail.con" is refused.
      </div>
    </Form>
  )
}
