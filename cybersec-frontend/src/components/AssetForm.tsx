import { api } from '../api/client'
import type { Asset } from '../api/types'
import { useApi } from '../hooks/useApi'
import { useFields } from '../hooks/useFields'
import { emptyToNull } from '../utils'
import { Form } from './Form'
import { Field } from './ui'

const TYPES = ['server', 'workstation', 'router', 'firewall', 'website', 'other']

interface Props {
  asset?: Asset        // if present → edit
  clientId?: number    // if given → the client is fixed (the form was opened from the client's page)
  onSaved: (a: Asset) => void
  onCancel: () => void
}

/** Create or edit an IT asset (F1). */
export function AssetForm({ asset, clientId, onSaved, onCancel }: Props) {
  const fixedClient = asset?.client_id ?? clientId
  // The client list is loaded only if the user has to pick the client
  const clients = useApi(fixedClient ? null : () => api.clients.list(), [fixedClient])

  const [form, set] = useFields({
    name: asset?.name ?? '',
    type: asset ? (asset.type ?? '') : 'server',
    ip_address: asset?.ip_address ?? '',
    operating_system: asset?.operating_system ?? '',
    client_id: fixedClient ? String(fixedClient) : '',
  })

  async function submit() {
    // client_id comes from the <select> as text; the backend expects a number
    const data = { ...emptyToNull(form), client_id: Number(form.client_id) }
    onSaved(asset ? await api.assets.update(asset.id, data) : await api.assets.create(data))
  }

  return (
    <Form onSubmit={submit} onCancel={onCancel} loadError={clients.error}>
      <Field label="Name *" full>
        <input value={form.name} onChange={set('name')} required maxLength={100} autoFocus placeholder="Database server" />
      </Field>
      {!fixedClient && (
        <Field label="Client *" full>
          <select value={form.client_id} onChange={set('client_id')} required>
            <option value="">Choose the client…</option>
            {clients.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
      )}
      <Field label="Type">
        <select value={form.type} onChange={set('type')}>
          <option value="">– not set –</option>
          {TYPES.map((t) => <option key={t}>{t}</option>)}
        </select>
      </Field>
      <Field label="IP address">
        <input value={form.ip_address} onChange={set('ip_address')} maxLength={45} placeholder="192.168.1.10" className="mono" />
      </Field>
      <Field label="Operating system" full>
        <input value={form.operating_system} onChange={set('operating_system')} maxLength={50} placeholder="Ubuntu 22.04" />
      </Field>
    </Form>
  )
}
