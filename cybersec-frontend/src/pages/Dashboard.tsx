import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { useApi } from '../hooks/useApi'
import { ExportButton } from '../components/ExportButton'
import { INCIDENT_COLUMNS, MONTHLY_COLUMNS, RISK_COLUMNS, WORKLOAD_COLUMNS } from '../lib/exports'
import { MonthlyChart } from '../components/MonthlyChart'
import { DeadlineBadge, Empty, ErrorMessage, Loading, SeverityBadge, Stat, StatusBadge } from '../components/ui'
import { IncidentsTable } from '../components/IncidentsTable'
import { useAuth, usePermissions } from '../auth/AuthContext'
import { formatDate } from '../utils'

// The dashboard. Analysts: their own work (counts and deadlines) and the unresolved incidents they may see.
// Admins: the key numbers, the monthly chart (F8), the risk ranking (the procedural part), the team's
// workload and every unresolved incident, the most urgent deadline first.

/** Risk bar color: red from 20 up, orange from 10. */
const riskColor = (score: number) => (score >= 20 ? 'var(--bad)' : score >= 10 ? '#d97706' : 'var(--good)')

export function Dashboard() {
  const { me } = useAuth()
  const { isAdmin } = usePermissions()
  // Independent requests, each with its own loading state. Analysts do not ask for the admin-only reports.
  const monthly = useApi(isAdmin ? api.reports.monthly : null, [isAdmin])
  const risk = useApi(isAdmin ? api.reports.risk : null, [isAdmin])
  const workload = useApi(isAdmin ? api.reports.workload : null, [isAdmin])
  const open = useApi(api.reports.openIncidents) // for an analyst: their own and the unassigned
  const isAnalyst = me?.analyst_id != null
  const myWork = useApi(isAnalyst ? api.reports.myWork : null, [isAnalyst])
  const overdue = open.data?.filter((i) => i.overdue).length ?? 0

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
          <div className="subtitle">{isAdmin ? 'Security status across all clients' : 'Your work and the incidents waiting for an analyst'}</div>
        </div>
      </div>

      {isAnalyst && (
        <section className="card">
          <h2>My work</h2>
          <ErrorMessage message={myWork.error} />
          {myWork.data && (
            <>
              <div className="stats">
                <Stat label="Open" value={myWork.data.counts.open} />
                <Stat label="In progress" value={myWork.data.counts.in_progress} />
                <Stat label="Overdue" value={myWork.data.counts.overdue} tone={myWork.data.counts.overdue ? 'bad' : undefined} />
                <Stat label="Due in 24 h" value={myWork.data.counts.due_soon} tone={myWork.data.counts.due_soon ? 'warn' : undefined} />
                <Stat label="Resolved, last 30 days" value={myWork.data.counts.resolved_30d} />
              </div>
              {!myWork.data.queue.length
                ? <Empty>Nothing waiting for you. Everything assigned to you is resolved.</Empty>
                : <IncidentsTable incidents={myWork.data.queue}
                                  onChanged={() => { myWork.reload(); open.reload(); workload.reload() }} />}
            </>
          )}
        </section>
      )}

      {/* The company-wide figures, risk scores and team workload are for admins only */}
      {isAdmin && (<>
      <div className="stats">
        <Stat label="Monitored clients" value={risk.data?.length ?? '–'} />
        <Stat label="Unresolved incidents" value={open.data?.length ?? '–'}
              note={<>{critical} critical · <span style={overdue ? { color: 'var(--bad)', fontWeight: 600 } : undefined}>{overdue} overdue</span></>} />
        <Stat label="Open vulnerabilities" value={risk.data ? totalVulns : '–'} />
        <Stat label="Highest risk" value={top ? top.risk_score.toFixed(1) : '–'} note={top?.name} />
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
            <ExportButton small name="risk ranking" rows={risk.data} columns={RISK_COLUMNS} />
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
          <h2>Team workload</h2>
          <ExportButton small name="team workload" rows={workload.data} columns={WORKLOAD_COLUMNS} />
        </div>
        <p className="muted" style={{ marginTop: -2, fontSize: '0.85rem' }}>
          Deadlines by severity: critical 4 h · high 24 h · medium 3 days · low 7 days, from when the incident occurred
        </p>
        <ErrorMessage message={workload.error} />
        {workload.loading && !workload.data ? <Loading /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Analyst</th><th className="num">Open</th><th className="num">In progress</th><th className="num">Overdue</th><th className="num">Due in 24 h</th><th className="num">Resolved, 30 days</th></tr></thead>
              <tbody>
                {workload.data?.map((w) => (
                  <tr key={w.analyst_id ?? 'unassigned'}>
                    <td>{w.analyst ?? <span className="muted">Unassigned</span>}</td>
                    <td className="num">{w.open}</td>
                    <td className="num">{w.in_progress}</td>
                    <td className="num">{w.overdue ? <span className="badge badge-bad">{w.overdue}</span> : 0}</td>
                    <td className="num">{w.due_soon ? <span className="badge badge-warn">{w.due_soon}</span> : 0}</td>
                    <td className="num">{w.resolved_30d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      </>)}

      <section className="card">
        <div className="card-title">
          <h2>{isAdmin ? 'Unresolved incidents' : 'Unresolved incidents: yours and unassigned'}</h2>
          <ExportButton small name="unresolved incidents" rows={open.data} columns={INCIDENT_COLUMNS} />
        </div>
        <ErrorMessage message={open.error} />
        {open.loading ? <Loading /> : !open.data?.length ? <Empty>There are no open incidents.</Empty> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Client</th><th>Asset</th><th>Type</th><th>Severity</th><th>Deadline</th><th>Status</th><th>Analyst</th></tr></thead>
              <tbody>
                {open.data.map((i) => (
                  <tr key={i.id}>
                    <td>{formatDate(i.occurred_at)}</td>
                    <td><Link to={`/clients/${i.client_id}`}>{i.client}</Link></td>
                    <td><Link to={`/assets/${i.asset_id}`}>{i.asset}</Link></td>
                    <td>{i.type}</td>
                    <td><SeverityBadge value={i.severity} /></td>
                    <td style={{ whiteSpace: 'nowrap' }}><DeadlineBadge dueAt={i.due_at} status={i.status} /></td>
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
