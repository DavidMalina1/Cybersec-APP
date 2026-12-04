import { NavLink, Outlet } from 'react-router-dom'
import { useAuth, usePermissions } from '../auth/AuthContext'

// The structure shared by every page: the menu on the left + the content area.
// <Outlet /> is where React Router draws the current page.

const MENU = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/clients', label: 'Clients' },
  { to: '/assets', label: 'IT assets' },
  { to: '/incidents', label: 'Incidents' },
  { to: '/analysts', label: 'Analysts' },
  { to: '/vulnerabilities', label: 'CVE catalog' },
  { to: '/activity', label: 'Activity', adminOnly: true },
  { to: '/users', label: 'Users', adminOnly: true },
]

export function Layout() {
  const { session, me, signOut } = useAuth()
  const { isAdmin } = usePermissions()
  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <img src="/favicon.svg" alt="" />
          CyberSecurity APP
        </div>
        <nav>
          {MENU.filter((m) => !m.adminOnly || isAdmin).map((m) => (
            // NavLink automatically adds the "active" class to the current page's link
            <NavLink key={m.to} to={m.to} end={m.end}>{m.label}</NavLink>
          ))}
        </nav>
        <div className="user-box">
          <div className="user-email" title={session?.user.email}>{session?.user.email}</div>
          {me?.role && <div className="user-role">{me.role}</div>}
          <button className="btn btn-sm user-logout" onClick={signOut}>Log out</button>
        </div>
      </aside>
      <main className="content">
        <Outlet />
      </main>
    </div>
  )
}
