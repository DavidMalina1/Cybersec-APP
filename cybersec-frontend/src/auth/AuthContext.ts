import { createContext, useContext } from 'react'
import type { Session } from '@supabase/supabase-js'

export interface AuthState {
  /** undefined = still checking the saved session; null = logged out */
  session: Session | null | undefined
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthState>({ session: undefined, signOut: async () => {} })

/** In any component: const { session, signOut } = useAuth() */
export const useAuth = () => useContext(AuthContext)
