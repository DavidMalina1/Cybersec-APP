import { createContext, useContext } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { Me } from '../api/types'

export interface AuthState {
  /** undefined = still checking the saved session; null = logged out */
  session: Session | null | undefined
  /** The user's role, from GET /api/me. undefined = still loading; null = could not be loaded */
  me: Me | null | undefined
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthState>({ session: undefined, me: undefined, signOut: async () => {} })

/** In any component: const { session, me, signOut } = useAuth() */
export const useAuth = () => useContext(AuthContext)

/**
 * What the current user may do. The backend checks the same rules;
 * here we only hide the buttons that would be refused anyway.
 */
export function usePermissions() {
  const { me } = useAuth()
  const isAdmin = me?.role === 'admin'
  return {
    isAdmin,
    /** Admins: every incident. Analysts: only the ones assigned to them. */
    canEditIncident: (incident: { analyst_id: number | null }) =>
      isAdmin || (me?.analyst_id != null && incident.analyst_id === me.analyst_id),
  }
}
