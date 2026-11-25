import { useState, type FormEvent } from 'react'
import { api } from '../api/client'
import type { Client } from '../api/types'
import { emptyToNull } from '../utils'
import { ErrorMessage, Field } from './ui'

// One form for both creating and editing a client (F1).
// If it receives `client`, the fields start filled in and saving sends a PATCH; otherwise a POST.

interface Props {
  client?: Client
  onSaved: (c: Client) => void
  onCancel: () => void
}

export function ClientForm({ client, onSaved, onCancel }: Props) {
  // A "controlled" form: the field values live in React state, not in the DOM
  const [form, setForm] = useState({
    name: client?.name ?? '',
    tax_id: client?.tax_id ?? '',
    phone: client?.phone ?? '',
    email: client?.email ?? '',
  })
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // One function for every field: updates only the field that changed
  const set = (field: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm({ ...form, [field]: e.target.value })

  async function submit(e: FormEvent) {
    e.preventDefault() // stops the page reload, which is a <form>'s default behavior
    setSaving(true)
    setError(null)
    try {
      const data = emptyToNull(form)
      const saved = client ? await api.clients.update(client.id, data) : await api.clients.create(data)
      onSaved(saved)
    } catch (err) {
      setError((err as Error).message) // e.g. duplicate tax ID → the backend's message
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="form" onSubmit={submit}>
      <div className="full"><ErrorMessage message={error} /></div>
      <Field label="Name *" full>
        <input value={form.name} onChange={set('name')} required maxLength={100} autoFocus />
      </Field>
      <Field label="Tax ID">
        <input value={form.tax_id} onChange={set('tax_id')} maxLength={15} placeholder="RO12345678" />
      </Field>
      <Field label="Phone">
        <input value={form.phone} onChange={set('phone')} maxLength={20} />
      </Field>
      <Field label="Email" full>
        <input type="email" value={form.email} onChange={set('email')} maxLength={100} />
      </Field>
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  )
}
