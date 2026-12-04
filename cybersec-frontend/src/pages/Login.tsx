import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { ErrorMessage, Field } from '../components/ui'

// The login page. Accounts are created by an administrator in Supabase
// (Authentication -> Users -> Add user); there is no public sign-up.

export function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    // On success AuthProvider receives the new session and the app appears by itself.
    if (error) setError(error.message === 'Invalid login credentials' ? 'Wrong email or password' : error.message)
  }

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={submit}>
        <div className="brand login-brand">
          <img src="/favicon.svg" alt="" />
          CyberSecurity APP
        </div>
        <h1>Log in</h1>
        <ErrorMessage message={error} />
        <Field label="Email">
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required autoFocus />
        </Field>
        <Field label="Password">
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </Field>
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
      </form>
    </div>
  )
}
