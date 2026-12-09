import { useState, type FormEvent } from 'react'
import { api } from '../api/client'
import type { Client } from '../api/types'
import { emptyToNull } from '../utils'
import { ErrorMessage, Field } from './ui'
import { PhoneInput } from './PhoneInput'
import { checkPhone, splitPhone } from '../lib/phone'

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
    email: client?.email ?? '',
  })
  // The phone number: a country from the menu (its dialing code) + the number, checked as it is typed
  const [phone, setPhone] = useState(() => splitPhone(client?.phone))
  const phoneCheck = checkPhone(phone.country, phone.national)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // One function for every field: updates only the field that changed
  const set = (field: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm({ ...form, [field]: e.target.value })

  async function submit(e: FormEvent) {
    e.preventDefault() // stops the page reload, which is a <form>'s default behavior
    if (phoneCheck.error) return // the message is already under the field
    setSaving(true)
    setError(null)
    try {
      const data = { ...emptyToNull(form), phone: phoneCheck.value } // e.g. +40722000111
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
        <PhoneInput country={phone.country} national={phone.national} error={phoneCheck.error}
                    onChange={(country, national) => setPhone({ country, national })} />
      </Field>
      <Field label="Email *" full>
        <input type="email" value={form.email} onChange={set('email')} required maxLength={100}
               placeholder="office@company.ro" />
      </Field>
      <div className="full muted" style={{ fontSize: '0.85rem' }}>
        The email is required and its domain is checked, so a typo such as "gmail.con" is refused.
      </div>
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  )
}
