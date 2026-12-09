import { useState, type FormEvent } from 'react'
import { api } from '../api/client'
import type { Analyst, Role, RoleEvent, UserAccount } from '../api/types'
import { useApi } from '../hooks/useApi'
import { useAuth, usePermissions } from '../auth/AuthContext'
import { Empty, ErrorMessage, Field, Loading, Modal } from '../components/ui'
import { useToast } from '../components/Toast'
import { formatInstant } from '../utils'

// Admins only: who may use the app. Logins are created in Supabase (Authentication -> Users);
// here they get a role, have it changed or lose it. Every change is written to the access log.

export function Users() {
  const { isAdmin } = usePermissions()
  const { me } = useAuth()
  const users = useApi(() => (isAdmin ? api.users.list() : Promise.resolve(null)), [isAdmin])
  const analysts = useApi(() => (isAdmin ? api.analysts.list() : Promise.resolve(null)), [isAdmin])
  const events = useApi(() => (isAdmin ? api.users.events(50) : Promise.resolve(null)), [isAdmin])
  const [editing, setEditing] = useState<UserAccount | null>(null)
  const [error, setError] = useState<string | null>(null)
  const toast = useToast()

  if (!isAdmin) return <ErrorMessage message="Only an administrator can manage users." />

  const reload = () => { users.reload(); events.reload() }

  async function removeAccess(u: UserAccount) {
    if (!confirm(`Remove all access for ${u.email}? They will still be able to log in, but will see nothing.`)) return
    try {
      setError(null)
      await api.users.removeRole(u.id)
      toast('Access removed')
      reload()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Users</h1>
          <div className="subtitle">
            Who may use the app. New logins are created in Supabase (Authentication → Users) and appear here with no access.
          </div>
        </div>
      </div>

      <section className="card">
        <ErrorMessage message={users.error ?? error} />
        {users.loading && !users.data ? <Loading /> : !users.data?.length ? <Empty>No logins yet.</Empty> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Email</th><th>Role</th><th>Analyst</th><th>Last login</th><th /></tr></thead>
              <tbody>
                {users.data.map((u) => {
                  const self = u.id === me?.id
                  return (
                    <tr key={u.id}>
                      <td><strong>{u.email ?? '–'}</strong>{self && <span className="muted"> (you)</span>}</td>
                      <td><RoleBadge role={u.role} /></td>
                      <td>{u.analyst ?? '–'}</td>
                      <td>{u.last_sign_in_at ? formatInstant(u.last_sign_in_at) : <span className="muted">never</span>}</td>
                      <td>
                        {self ? <span className="muted" style={{ fontSize: '0.85rem' }}>cannot change your own role</span> : (
                          <div className="actions">
                            <button className="btn btn-sm" onClick={() => setEditing(u)}>{u.role ? 'Change role' : 'Give access'}</button>
                            {u.role && <button className="btn btn-sm btn-danger" onClick={() => removeAccess(u)}>Remove access</button>}
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <h2>Access log</h2>
        <ErrorMessage message={events.error} />
        {events.loading && !events.data ? <Loading /> : !events.data?.length ? <Empty>No changes yet.</Empty> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>When</th><th>Who</th><th>User</th><th>What</th></tr></thead>
              <tbody>
                {events.data.map((e) => (
                  <tr key={e.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{formatInstant(e.changed_at)}</td>
                    <td>{e.changed_by_email ?? <span className="muted">outside the app</span>}</td>
                    <td>{e.user_email ?? <span className="muted">deleted login</span>}</td>
                    <td>{describeRoleEvent(e, analysts.data ?? [])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing && (
        <Modal title={`Role for ${editing.email}`} onClose={() => setEditing(null)}>
          <RoleForm user={editing} users={users.data ?? []} analysts={analysts.data ?? []}
                    onCancel={() => setEditing(null)}
                    onSaved={() => { toast('Role saved'); setEditing(null); reload() }} />
        </Modal>
      )}
    </>
  )
}

function RoleBadge({ role }: { role: Role | null }) {
  if (role === 'admin') return <span className="badge badge-warn">admin</span>
  if (role === 'analyst') return <span className="badge badge-good">analyst</span>
  return <span className="badge badge-neutral">no access</span>
}

const analystName = (analysts: Analyst[], id: number | null) => {
  const a = analysts.find((x) => x.id === id)
  return a ? `${a.first_name} ${a.last_name}` : `analyst #${id}`
}
const roleLabel = (analysts: Analyst[], role: Role | null, analystId: number | null) =>
  role === 'analyst' ? `analyst (${analystName(analysts, analystId)})` : role ?? 'no access'

function describeRoleEvent(e: RoleEvent, analysts: Analyst[]): string {
  switch (e.action) {
    case 'granted': return `Gave access: ${roleLabel(analysts, e.new_role, e.new_analyst_id)}`
    case 'revoked': return `Removed access (was ${roleLabel(analysts, e.old_role, e.old_analyst_id)})`
    default:
      return `${roleLabel(analysts, e.old_role, e.old_analyst_id)} → ${roleLabel(analysts, e.new_role, e.new_analyst_id)}`
  }
}

function RoleForm({ user, users, analysts, onSaved, onCancel }: {
  user: UserAccount; users: UserAccount[]; analysts: Analyst[]; onSaved: () => void; onCancel: () => void
}) {
  // An analyst can be linked to only one login: offer the free ones (and this user's own)
  const taken = new Set(users.filter((u) => u.id !== user.id && u.analyst_id != null).map((u) => u.analyst_id))
  const free = analysts.filter((a) => !taken.has(a.id))
  const [role, setRole] = useState<Role>(user.role ?? 'analyst')
  const [analystId, setAnalystId] = useState<number | ''>(user.analyst_id ?? '')
  const [error, setError] = useState<string | null>(null)

  // One save at a time: a double click must not record it twice
  const [saving, setSaving] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    try {
      await api.users.setRole(user.id, role, role === 'analyst' ? Number(analystId) : undefined)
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
      <Field label="Role *" full>
        <select value={role} onChange={(e) => setRole(e.target.value as Role)} autoFocus>
          <option value="analyst">Analyst: their own and unassigned incidents; no client contacts or reports</option>
          <option value="admin">Admin: everything, including users</option>
        </select>
      </Field>
      {role === 'analyst' && (
        <Field label="Which analyst is this login? *" full>
          <select value={analystId} onChange={(e) => setAnalystId(e.target.value ? Number(e.target.value) : '')} required>
            <option value="">Choose…</option>
            {free.map((a) => <option key={a.id} value={a.id}>{a.first_name} {a.last_name}</option>)}
          </select>
        </Field>
      )}
      {role === 'analyst' && !free.length && (
        <div className="full muted">Every analyst is already linked to a login. Add an analyst first.</div>
      )}
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  )
}
