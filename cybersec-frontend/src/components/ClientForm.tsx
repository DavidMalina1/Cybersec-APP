import { useState } from 'react'
import { api } from '../api/client'
import type { Client } from '../api/types'
import { emptyToNull } from '../utils'
import { useFields } from '../hooks/useFields'
import { Form } from './Form'
import { Field } from './ui'
import { EmailInput } from './EmailInput'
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
  const [form, set] = useFields({
    name: client?.name ?? '',
    tax_id: client?.tax_id ?? '',
    email: client?.email ?? '',
  })
  const setEmail = (email: string) => set('email')({ target: { value: email } })
  // The phone number: a country from the menu (its dialing code) + the number, checked as it is typed
  const [phone, setPhone] = useState(() => splitPhone(client?.phone))
  const phoneCheck = checkPhone(phone.country, phone.national)

  async function submit() {
    if (phoneCheck.error) return // the message is already under the field
    const data = { ...emptyToNull(form), phone: phoneCheck.value } // e.g. +40722000111
    onSaved(client ? await api.clients.update(client.id, data) : await api.clients.create(data))
  }

  return (
    <Form onSubmit={submit} onCancel={onCancel}>
      <Field label="Name *" full>
        <input value={form.name} onChange={set('name')} required maxLength={100} autoFocus />
      </Field>
      <Field label="Tax ID">
        <input value={form.tax_id} onChange={set('tax_id')} maxLength={15} placeholder="RO12345678" />
      </Field>
      <Field label="Email *">
        <EmailInput value={form.email} onChange={setEmail} placeholder="office@company.ro" />
      </Field>
      <Field label="Phone" full>
        <PhoneInput country={phone.country} national={phone.national} error={phoneCheck.error}
                    onChange={(country, national) => setPhone({ country, national })} />
      </Field>
      <div className="full muted" style={{ fontSize: '0.85rem' }}>
        The email is required and its domain is checked, so a typo such as "gmail.con" is refused.
      </div>
    </Form>
  )
}
