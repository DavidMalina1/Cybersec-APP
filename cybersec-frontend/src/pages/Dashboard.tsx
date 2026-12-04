import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { useApi } from '../hooks/useApi'
import { ExportButton } from '../components/ExportButton'
import { INCIDENT_COLUMNS, MONTHLY_COLUMNS, riskColumns } from '../lib/exports'
import { MonthlyChart } from '../components/MonthlyChart'
import { Empty, ErrorMessage, Loading, SeverityBadge, StatusBadge } from '../components/ui'
import { formatDate } from '../utils'

// The administrator's dashboard: the key numbers, the monthly chart (F8),
// the risk ranking (the procedural part) and the incidents that are still unresolved.

/** Risk bar color: red from 20 up, orange from 10. */
const riskColor = (score: number) => (score >= 20 ? 'var(--bad)' : score >= 10 ? '#d97706' : 'var(--good)')

export function Dashboard() {
  // Three independent requests; each one has its own loading state
  const monthly = useApi(() => api.reports.monthly())
  const risk = useApi(() => api.reports.risk())
  const open = useApi(() => api.reports.openIncidents())

  // The numbers in the cards are computed from the data we already have
  const totalVulns = risk.data?.reduce((s, c) => s + c.open_vulnerabilities, 0) ?? 0
  const critical = open.data?.filter((i) => i.severity === 'critical').length ?? 0
  const maxRisk = Math.max(10, ...(risk.data?.map((c) => c.risk_score) ?? [0]))
  const top = risk.data?.[0]

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Dashboard</h1>
          <div className="subtitle">Security status across all clients</div>
        </div>
      </div>

      <div className="stats">
        <div className="stat">
          <div className="stat-label">Monitored clients</div>
          <div className="stat-value">{risk.data?.length ?? '–'}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Unresolved incidents</div>
          <div className="stat-value">{open.data?.length ?? '–'}</div>
          <div className="stat-note">{critical} critical</div>
        </div>
        <div className="stat">
          <div className="stat-label">Open vulnerabilities</div>
          <div className="stat-value">{risk.data ? totalVulns : '–'}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Highest risk</div>
          <div className="stat-value">{top ? top.risk_score.toFixed(1) : '–'}</div>
          <div className="stat-note">{top?.name}</div>
        </div>
      </div>

      <div className="grid-2">
        <section className="card">
          <div className="card-title">
            <h2>Incidents per month, by severity</h2>
            <ExportButton small name="incidents per month" rows={monthly.data} columns={MONTHLY_COLUMNS} />
          </div>
          <ErrorMessage message={monthly.error} />
          {monthly.loading ? <Loading /> : monthly.data && <MonthlyChart data={monthly.data} />}
        </section>

        <section className="card">
          <div className="card-title">
            <h2>Risk ranking</h2>
            <ExportButton small name="risk ranking" rows={risk.data} columns={riskColumns(risk.data ?? [])} />
          </div>
          <p className="muted" style={{ marginTop: -6, fontSize: '0.85rem' }}>
            Sum of the CVSS scores of open vulnerabilities (the <span className="mono">client_risk_score</span> function)
          </p>
          <ErrorMessage message={risk.error} />
          {risk.loading ? <Loading /> : (
            <table>
              <thead><tr><th>Client</th><th className="num">Vulns</th><th>Risk score</th></tr></thead>
              <tbody>
                {risk.data?.map((c) => (
                  <tr key={c.id}>
                    <td><Link to={`/clients/${c.id}`}>{c.name}</Link></td>
                    <td className="num">{c.open_vulnerabilities}</td>
                    <td style={{ width: '45%' }}>
                      <div className="risk-bar">
                        <div className="risk-track">
                          <div className="risk-fill" style={{ width: `${(c.risk_score / maxRisk) * 100}%`, background: riskColor(c.risk_score) }} />
                        </div>
                        <strong className="mono">{c.risk_score.toFixed(1)}</strong>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <section className="card" style={{ marginTop: 20 }}>
        <div className="card-title">
          <h2>Unresolved incidents</h2>
          <ExportButton small name="unresolved incidents" rows={open.data} columns={INCIDENT_COLUMNS} />
        </div>
        <ErrorMessage message={open.error} />
        {open.loading ? <Loading /> : !open.data?.length ? <Empty>There are no open incidents.</Empty> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Client</th><th>Asset</th><th>Type</th><th>Severity</th><th>Status</th><th>Analyst</th></tr></thead>
              <tbody>
                {open.data.map((i) => (
                  <tr key={i.id}>
                    <td>{formatDate(i.occurred_at)}</td>
                    <td><Link to={`/clients/${i.client_id}`}>{i.client}</Link></td>
                    <td><Link to={`/assets/${i.asset_id}`}>{i.asset}</Link></td>
                    <td>{i.type}</td>
                    <td><SeverityBadge value={i.severity} /></td>
                    <td><StatusBadge value={i.status} /></td>
                    <td>{i.analyst ?? <span className="muted">unassigned</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}
