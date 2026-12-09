import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import type { Client } from '../api/types'
import { useApi, useDebounce } from '../hooks/useApi'
import { ClientForm } from '../components/ClientForm'
import { Empty, ErrorMessage, Loading, Modal } from '../components/ui'
import { useToast } from '../components/Toast'
import { usePermissions } from '../auth/AuthContext'
import { PhoneText } from '../components/PhoneText'
import { formatPhone } from '../lib/phone'

// F1 (create, update, delete) and F4 (search by name or tax ID).

export function Clients() {
  const [search, setSearch] = useState('')
  const q = useDebounce(search) // the request goes out 300 ms after the last keystroke
  const { data, loading, error, reload } = useApi(() => api.clients.list(q), [q])

  // null = the window is closed; 'new' = create; a Client object = edit
  const [editing, setEditing] = useState<Client | 'new' | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const toast = useToast()
  const { isAdmin } = usePermissions()
  // Clients saved before the contact rules, whose phone or email must be corrected
  const toFix = isAdmin
    ? (data ?? []).filter((c) => !c.email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.email) || formatPhone(c.phone)?.valid === false)
    : []

  async function remove(c: Client) {
    if (!confirm(`Delete the client "${c.name}"? Its assets, incidents and vulnerabilities will be deleted too.`)) return
    setDeleteError(null)
    try {
      await api.clients.remove(c.id)
      toast('Client deleted')
      reload()
    } catch (err) {
      setDeleteError((err as Error).message)
    }
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Clients</h1>
          <div className="subtitle">The companies whose systems we protect</div>
        </div>
        {isAdmin && <button className="btn btn-primary" onClick={() => setEditing('new')}>+ Add client</button>}
      </div>

      {toFix.length > 0 && (
        <div className="alert alert-error" role="alert">
          Contact details to correct (invalid phone number or email): {toFix.map((c) => c.name).join(', ')}.
          Use Edit to choose the country and fix them.
        </div>
      )}

      <section className="card">
        <div className="toolbar">
          <input className="search" type="search" placeholder={isAdmin ? 'Search by name or tax ID…' : 'Search by name…'}
                 value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search clients" />
        </div>
        <ErrorMessage message={error ?? deleteError} />
        {loading && !data ? <Loading /> : !data?.length ? <Empty>No clients found.</Empty> : (
          <div className="table-wrap">
            <table>
              {/* Contact details are confidential: only admins see them */}
              <thead><tr><th>Name</th>{isAdmin && <><th>Tax ID</th><th>Phone</th><th>Email</th></>}<th /></tr></thead>
              <tbody>
                {data.map((c) => (
                  <tr key={c.id}>
                    <td><Link to={`/clients/${c.id}`}><strong>{c.name}</strong></Link></td>
                    {isAdmin && <>
                      <td className="mono">{c.tax_id ?? '–'}</td>
                      <td><PhoneText phone={c.phone} /></td>
                      <td>{c.email ?? '–'}</td>
                    </>}
                    <td>
                      <div className="actions">
                        {isAdmin && <>
                          <button className="btn btn-sm" onClick={() => setEditing(c)}>Edit</button>
                          <button className="btn btn-sm btn-danger" onClick={() => remove(c)}>Delete</button>
                        </>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing && (
        <Modal title={editing === 'new' ? 'New client' : 'Edit client'} onClose={() => setEditing(null)}>
          <ClientForm
            client={editing === 'new' ? undefined : editing}
            onCancel={() => setEditing(null)}
            onSaved={() => {
              toast(editing === 'new' ? 'Client added' : 'Client updated')
              setEditing(null)
              reload() // reload the list so the change shows up
            }}
          />
        </Modal>
      )}
    </>
  )
}
