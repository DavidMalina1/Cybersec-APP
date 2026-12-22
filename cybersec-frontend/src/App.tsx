import { Outlet, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { Dashboard } from './pages/Dashboard'
import { Clients } from './pages/Clients'
import { ClientDetail } from './pages/ClientDetail'
import { Assets } from './pages/Assets'
import { AssetDetail } from './pages/AssetDetail'
import { Incidents } from './pages/Incidents'
import { Analysts } from './pages/Analysts'
import { Vulnerabilities } from './pages/Vulnerabilities'
import { Login } from './pages/Login'
import { NoAccess } from './pages/NoAccess'
import { Activity } from './pages/Activity'
import { Users } from './pages/Users'
import { ErrorMessage, Loading } from './components/ui'
import { useAuth, usePermissions } from './auth/AuthContext'

// The application's routes: each address in the browser shows one page.
// ":id" is a parameter, read inside the page with useParams().
export function App() {
  const { session, me } = useAuth()
  if (session === undefined) return <Loading /> // still reading the saved session
  if (!session) return <Login /> // nobody logged in: every page shows the login form
  if (me === undefined) return <Loading /> // asking the backend for the user's role
  if (!me?.role) return <NoAccess failed={me === null} /> // logged in, but no role granted

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/clients" element={<Clients />} />
        <Route path="/clients/:id" element={<ClientDetail />} />
        <Route path="/assets" element={<Assets />} />
        <Route path="/assets/:id" element={<AssetDetail />} />
        <Route path="/incidents" element={<Incidents />} />
        <Route path="/analysts" element={<Analysts />} />
        <Route path="/vulnerabilities" element={<Vulnerabilities />} />
        <Route element={<AdminOnly />}>
          <Route path="/activity" element={<Activity />} />
          <Route path="/users" element={<Users />} />
        </Route>
        <Route path="*" element={<h1>Page not found</h1>} />
      </Route>
    </Routes>
  )
}

/** Wraps the admin pages (the backend refuses an analyst's requests anyway). */
function AdminOnly() {
  const { isAdmin } = usePermissions()
  return isAdmin ? <Outlet /> : <ErrorMessage message="Only an administrator can see this page." />
}
