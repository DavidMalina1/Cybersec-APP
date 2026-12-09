// TypeScript types describe the shape of the data that comes from the backend.
// They mirror the columns of the database tables and views.

export const SEVERITIES = ['low', 'medium', 'high', 'critical'] as const
export const INCIDENT_STATUSES = ['open', 'in progress', 'resolved'] as const

export type Severity = (typeof SEVERITIES)[number]
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number]
export type DetectionStatus = 'open' | 'remediated'

export interface Client {
  id: number
  name: string
  // Contact details are confidential: only admins receive them (absent for analysts)
  tax_id?: string | null
  phone?: string | null   // international format, e.g. +40722000111
  email?: string | null
}

export interface Analyst {
  id: number
  last_name: string
  first_name: string
  email: string | null           // for analysts: null except their own (colleagues' data is confidential)
  specialization: string | null
}

export interface Vulnerability {
  id: number
  cve_code: string
  description: string | null
  cvss_score: number
}

export interface Asset {
  id: number
  name: string
  type: string | null
  ip_address: string | null
  operating_system: string | null
  client_id: number
  client?: string // only present in lists that JOIN the client
}

export interface Incident {
  id: number
  occurred_at: string
  type: string | null
  description: string | null
  severity: Severity | null
  status: IncidentStatus
  asset_id: number
  analyst_id: number | null
  asset: string
  ip_address: string | null
  client_id: number
  client: string
  analyst: string | null
  due_at: string     // the deadline set by the severity: critical 4 h, high 24 h, medium 3 days, low 7 days
  overdue: boolean   // past the deadline and not resolved
}

export interface WorkCounts {
  open: number
  in_progress: number
  overdue: number
  due_soon: number      // deadline within the next 24 hours
  resolved_30d: number  // set to resolved in the last 30 days
}

/** GET /api/reports/my-work: the logged-in analyst's own incidents */
export interface MyWork {
  analyst_id: number
  counts: WorkCounts
  queue: Incident[]     // unresolved, the most urgent deadline first
}

/** GET /api/reports/workload: one row per analyst; analyst_id null = unassigned incidents */
export interface WorkloadRow extends WorkCounts {
  analyst_id: number | null
  analyst: string | null
}

/** A vulnerability found on an asset (the link table + the CVE details). */
export interface Detection {
  asset_id: number
  vulnerability_id: number
  detected_on: string
  status: DetectionStatus
  cve_code: string
  description?: string | null
  cvss_score: number
  asset?: string
  client?: string
}

export interface HistoryEvent {
  client_id: number
  client: string
  asset_id: number
  asset: string
  event_type: 'incident' | 'vulnerability'
  date: string
  details: string
  severity: string | null
  status: string
}

export interface MonthlyReport {
  month: string
  total: number
  low: number
  medium: number
  high: number
  critical: number
}

export interface ClientRisk {
  id: number
  name: string
  tax_id: string | null
  asset_count: number
  open_vulnerabilities: number
  risk_score: number
}

export type Role = 'admin' | 'analyst'

/** The logged-in user, from GET /api/me */
export interface Me {
  id: string
  email?: string
  role: Role | null          // null = logged in, but no access granted yet
  analyst_id: number | null  // for analysts: their row in the analysts table
}

export type AuditAction = 'created' | 'updated' | 'status_changed' | 'deleted'

/** One entry of an incident's audit log */
export interface IncidentEvent {
  id: number
  changed_at: string                // ISO date-time (UTC)
  changed_by_email: string | null   // null = changed outside the app (e.g. SQL Editor, sample data)
  action: AuditAction
  old_status: IncidentStatus | null
  new_status: IncidentStatus | null
  /** created/deleted: the whole incident; updated: { field: { old, new } } */
  changes: Record<string, unknown>
}

/** An entry of the activity feed (GET /api/audit) */
export interface AuditEntry extends IncidentEvent {
  incident_id: number
  incident_type: string | null
  client: string | null             // null once the incident is deleted
}

/** A Supabase login and its role (GET /api/users, admins only) */
export interface UserAccount {
  id: string
  email: string | null
  created_at: string | null
  last_sign_in_at: string | null    // null = never logged in
  role: Role | null                 // null = no access
  analyst_id: number | null
  analyst: string | null            // the linked analyst's name
}

/** One entry of the access log (GET /api/users/events) */
export interface RoleEvent {
  id: number
  changed_at: string
  changed_by_email: string | null   // null = changed outside the app (SQL Editor)
  user_id: string
  user_email: string | null
  action: 'granted' | 'changed' | 'revoked'
  old_role: Role | null
  new_role: Role | null
  old_analyst_id: number | null
  new_analyst_id: number | null
}
