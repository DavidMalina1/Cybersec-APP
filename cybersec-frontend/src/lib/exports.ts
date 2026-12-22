// The columns of each CSV export, in one place. Dates are local and sortable (csvDateTime).
import type { AuditEntry, Asset, ClientRisk, HistoryEvent, Incident, MonthlyReport, Vulnerability, WorkloadRow } from '../api/types'
import { csvDateTime, type CsvColumn } from './csv'
import { describeEvent } from '../utils'

export const INCIDENT_COLUMNS: CsvColumn<Incident>[] = [
  { header: 'ID', value: (i) => i.id },
  { header: 'Occurred at', value: (i) => csvDateTime(i.occurred_at) },
  { header: 'Client', value: (i) => i.client },
  { header: 'Asset', value: (i) => i.asset },
  { header: 'IP address', value: (i) => i.ip_address },
  { header: 'Type', value: (i) => i.type },
  { header: 'Severity', value: (i) => i.severity },
  { header: 'Status', value: (i) => i.status },
  { header: 'Deadline', value: (i) => csvDateTime(i.due_at) },
  { header: 'Overdue', value: (i) => (i.overdue ? 'yes' : 'no') },
  { header: 'Analyst', value: (i) => i.analyst },
  { header: 'Description', value: (i) => i.description },
]

export const ASSET_COLUMNS: CsvColumn<Asset>[] = [
  { header: 'ID', value: (a) => a.id },
  { header: 'Name', value: (a) => a.name },
  { header: 'Type', value: (a) => a.type },
  { header: 'IP address', value: (a) => a.ip_address },
  { header: 'Operating system', value: (a) => a.operating_system },
  { header: 'Client', value: (a) => a.client },
]

export const VULNERABILITY_COLUMNS: CsvColumn<Vulnerability>[] = [
  { header: 'CVE', value: (v) => v.cve_code },
  { header: 'CVSS', value: (v) => v.cvss_score },
  { header: 'Description', value: (v) => v.description },
  { header: 'NVD link', value: (v) => `https://nvd.nist.gov/vuln/detail/${v.cve_code}` },
]

/** The risk ranking, with each client's position (the list arrives sorted by risk, highest first). */
export const RISK_COLUMNS: CsvColumn<ClientRisk>[] = [
  { header: 'Rank', value: (_c, i) => i + 1 },
  { header: 'Client', value: (c) => c.name },
  { header: 'Tax ID', value: (c) => c.tax_id },
  { header: 'Assets', value: (c) => c.asset_count },
  { header: 'Open vulnerabilities', value: (c) => c.open_vulnerabilities },
  { header: 'Risk score', value: (c) => c.risk_score },
]

export const WORKLOAD_COLUMNS: CsvColumn<WorkloadRow>[] = [
  { header: 'Analyst', value: (w) => w.analyst ?? 'Unassigned' },
  { header: 'Open', value: (w) => w.open },
  { header: 'In progress', value: (w) => w.in_progress },
  { header: 'Overdue', value: (w) => w.overdue },
  { header: 'Due in 24 h', value: (w) => w.due_soon },
  { header: 'Resolved, last 30 days', value: (w) => w.resolved_30d },
]

export const MONTHLY_COLUMNS: CsvColumn<MonthlyReport>[] = [
  { header: 'Month', value: (m) => m.month },
  { header: 'Total', value: (m) => m.total },
  { header: 'Low', value: (m) => m.low },
  { header: 'Medium', value: (m) => m.medium },
  { header: 'High', value: (m) => m.high },
  { header: 'Critical', value: (m) => m.critical },
]

export const HISTORY_COLUMNS: CsvColumn<HistoryEvent>[] = [
  { header: 'Date', value: (e) => csvDateTime(e.date) },
  { header: 'Event', value: (e) => (e.event_type === 'incident' ? 'Incident' : 'Vulnerability') },
  { header: 'Asset', value: (e) => e.asset },
  { header: 'Details', value: (e) => e.details },
  { header: 'Severity', value: (e) => e.severity },
  { header: 'Status', value: (e) => e.status },
]

export const AUDIT_COLUMNS: CsvColumn<AuditEntry>[] = [
  { header: 'When', value: (e) => csvDateTime(e.changed_at) },
  { header: 'Who', value: (e) => e.changed_by_email ?? 'outside the app' },
  { header: 'Incident', value: (e) => e.incident_id },
  { header: 'Incident type', value: (e) => e.incident_type },
  { header: 'Client', value: (e) => e.client },
  { header: 'What', value: (e) => describeEvent(e) },
  { header: 'Changes (JSON)', value: (e) => JSON.stringify(e.changes) },
]
