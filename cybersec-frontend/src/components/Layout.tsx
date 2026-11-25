import { NavLink, Outlet } from 'react-router-dom'

// The structure shared by every page: the menu on the left + the content area.
// <Outlet /> is where React Router draws the current page.

const MENU = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/clients', label: 'Clients' },
  { to: '/assets', label: 'IT assets' },
  { to: '/incidents', label: 'Incidents' },
  { to: '/analysts', label: 'Analysts' },
  { to: '/vulnerabilities', label: 'CVE catalog' },
]

export function Layout() {
  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <img src="/favicon.svg" alt="" />
          CyberSecurity APP
        </div>
        <nav>
          {MENU.map((m) => (
            // NavLink automatically adds the "active" class to the current page's link
            <NavLink key={m.to} to={m.to} end={m.end}>{m.label}</NavLink>
          ))}
        </nav>
      </aside>
      <main className="content">
        <Outlet />
      </main>
    </div>
  )
}
