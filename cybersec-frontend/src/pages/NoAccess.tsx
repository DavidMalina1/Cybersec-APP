import { useAuth } from '../auth/AuthContext'

// Shown to a user who logged in correctly but has no role in the user_roles table yet,
// or when the backend could not be reached to read the role.

export function NoAccess({ failed }: { failed: boolean }) {
  const { session, signOut } = useAuth()
  return (
    <div className="login-page">
      <div className="login-card">
        <div className="brand login-brand">
          <img src="/favicon.svg" alt="" />
          CyberSecurity APP
        </div>
        <h1>{failed ? 'Could not load your account' : 'No access yet'}</h1>
        <p className="muted" style={{ margin: 0 }}>
          {failed
            ? 'The server did not answer. Check that the backend is running, then reload the page.'
            : <>You are logged in as <strong>{session?.user.email}</strong>, but your account has no role.
               Ask an administrator to give you access.</>}
        </p>
        <button className="btn" onClick={signOut}>Log out</button>
      </div>
    </div>
  )
}
