import { Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { Dashboard } from './pages/Dashboard'
import { Clients } from './pages/Clients'
import { ClientDetail } from './pages/ClientDetail'
import { Assets } from './pages/Assets'
import { AssetDetail } from './pages/AssetDetail'
import { Incidents } from './pages/Incidents'
import { Analysts } from './pages/Analysts'
import { Vulnerabilities } from './pages/Vulnerabilities'

// The application's routes: each address in the browser shows one page.
// ":id" is a parameter, read inside the page with useParams().
export function App() {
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
        <Route path="*" element={<h1>Page not found</h1>} />
      </Route>
    </Routes>
  )
}
