// The layer that talks to the backend.
// Every component uses the functions here; none of them calls fetch() directly.
// Benefit: if the backend address or the error format changes, you edit only this file.

import type {
  Analyst, Asset, Client, ClientRisk, Detection, HistoryEvent, Incident,
  AuditEntry, IncidentEvent, IncidentStatus, Me, MonthlyReport, MyWork, Vulnerability, WorkloadRow,
  Role, RoleEvent, UserAccount,
} from './types'
import { supabase } from '../lib/supabase'

/** An error carrying the backend's message (e.g. "A record with this unique value already exists"). */
export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const BASE = '/api' // Vite forwards /api to http://localhost:3000 (see vite.config.ts)

/**
 * The central function: sends the request, checks the response and returns the JSON.
 * <T> is a generic type: the caller says what shape of data it expects.
 */
async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  // The logged-in user's access token proves to the backend who is calling.
  // getSession() returns the saved token and refreshes it first if it has expired.
  const { data: { session } } = await supabase.auth.getSession()
  const headers: Record<string, string> = {}
  if (session) headers.Authorization = `Bearer ${session.access_token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  // The backend no longer accepts the session (expired, revoked): back to the login page
  if (res.status === 401) await supabase.auth.signOut()

  if (res.status === 204) return undefined as T // successful DELETE: no content

  const data = await res.json().catch(() => null)
  if (!res.ok) {
    // The backend sends { error, details? }; we turn them into one readable message.
    let message = data?.error ?? `Error ${res.status}`
    if (Array.isArray(data?.details) && data.details.length) {
      message += ': ' + data.details.map((d: { field: string; message: string }) =>
        d.field ? `${d.field} – ${d.message}` : d.message).join('; ')
    }
    throw new ApiError(res.status, message)
  }
  return data as T
}

/** Builds a query string from the filters that are filled in (skips the empty ones). */
function qs(params: Record<string, string | number | undefined | null>) {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
  return entries.length ? '?' + new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString() : ''
}

// One function per backend endpoint, grouped by resource.
export const api = {
  me: () => request<Me>('GET', '/me'),
  clients: {
    list: (q?: string) => request<Client[]>('GET', '/clients' + qs({ q })),
    get: (id: number) => request<Client>('GET', `/clients/${id}`),
    assets: (id: number) => request<Asset[]>('GET', `/clients/${id}/assets`),
    history: (id: number) => request<HistoryEvent[]>('GET', `/clients/${id}/history`),
    risk: (id: number) => request<{ client_id: number; risk_score: number }>('GET', `/clients/${id}/risk`),
    create: (data: Partial<Client>) => request<Client>('POST', '/clients', data),
    update: (id: number, data: Partial<Client>) => request<Client>('PATCH', `/clients/${id}`, data),
    remove: (id: number) => request<void>('DELETE', `/clients/${id}`),
  },
  assets: {
    list: (filters: { ip?: string; client_id?: number } = {}) => request<Asset[]>('GET', '/assets' + qs(filters)),
    get: (id: number) => request<Asset>('GET', `/assets/${id}`),
    vulnerabilities: (id: number) => request<Detection[]>('GET', `/assets/${id}/vulnerabilities`),
    create: (data: Partial<Asset>) => request<Asset>('POST', '/assets', data),
    update: (id: number, data: Partial<Asset>) => request<Asset>('PATCH', `/assets/${id}`, data),
    remove: (id: number) => request<void>('DELETE', `/assets/${id}`),
  },
  analysts: {
    list: () => request<Analyst[]>('GET', '/analysts'),
    incidents: (id: number) => request<Incident[]>('GET', `/analysts/${id}/incidents`),
    create: (data: Partial<Analyst>) => request<Analyst>('POST', '/analysts', data),
    update: (id: number, data: Partial<Analyst>) => request<Analyst>('PATCH', `/analysts/${id}`, data),
    remove: (id: number) => request<void>('DELETE', `/analysts/${id}`),
  },
  vulnerabilities: {
    list: () => request<Vulnerability[]>('GET', '/vulnerabilities'),
    create: (data: Partial<Vulnerability>) => request<Vulnerability>('POST', '/vulnerabilities', data),
    /** Looks the CVE up in the NVD and adds it to the catalog, or refreshes it */
    importFromNvd: (cve_code: string) =>
      request<Vulnerability & { cvss_version: string; imported: 'added' | 'updated' }>('POST', '/vulnerabilities/import', { cve_code }),
    remove: (id: number) => request<void>('DELETE', `/vulnerabilities/${id}`),
  },
  incidents: {
    // analyst_id 'none': the unassigned incidents
    list: (f: { status?: string; analyst_id?: number | 'none'; client_id?: number } = {}) =>
      request<Incident[]>('GET', '/incidents' + qs(f)),
    create: (data: Record<string, unknown>) => request<Incident>('POST', '/incidents', data),
    setStatus: (id: number, status: IncidentStatus) =>
      request<{ id: number; status: IncidentStatus }>('PATCH', `/incidents/${id}/status`, { status }),
    update: (id: number, data: Record<string, unknown>) => request<Incident>('PATCH', `/incidents/${id}`, data),
    remove: (id: number) => request<void>('DELETE', `/incidents/${id}`),
    history: (id: number) => request<IncidentEvent[]>('GET', `/incidents/${id}/history`),
  },
  audit: {
    list: (f: { limit?: number; user?: string } = {}) => request<AuditEntry[]>('GET', '/audit' + qs(f)),
  },
  users: {
    list: () => request<UserAccount[]>('GET', '/users'),
    events: (limit = 100) => request<RoleEvent[]>('GET', '/users/events' + qs({ limit })),
    setRole: (id: string, role: Role, analyst_id?: number) =>
      request<UserAccount>('PUT', `/users/${id}/role`, role === 'analyst' ? { role, analyst_id } : { role }),
    removeRole: (id: string) => request<void>('DELETE', `/users/${id}/role`),
  },
  detections: {
    create: (data: { asset_id: number; vulnerability_id: number; detected_on?: string }) =>
      request<Detection>('POST', '/detections', data),
    remediate: (assetId: number, vulnerabilityId: number) =>
      request<unknown>('PATCH', `/detections/${assetId}/${vulnerabilityId}/remediate`),
    remove: (assetId: number, vulnerabilityId: number) => request<void>('DELETE', `/detections/${assetId}/${vulnerabilityId}`),
  },
  reports: {
    monthly: () => request<MonthlyReport[]>('GET', '/reports/monthly'),
    risk: () => request<ClientRisk[]>('GET', '/reports/risk'),
    openIncidents: () => request<Incident[]>('GET', '/reports/open-incidents'),
    myWork: () => request<MyWork>('GET', '/reports/my-work'),
    workload: () => request<WorkloadRow[]>('GET', '/reports/workload'),
  },
}
