import { useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { api } from '../api/client'
import type { Me } from '../api/types'
import { AuthContext } from './AuthContext'

// Keeps track of who is logged in and what role they have, for the whole app.
// Supabase stores the session in localStorage and refreshes the token by itself.

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [me, setMe] = useState<Me | null | undefined>(undefined)
  const userId = session?.user.id

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    // Called on login, logout and every automatic token refresh
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  // Ask the backend for the role once per logged-in user (not on every token refresh)
  useEffect(() => {
    if (!userId) return
    let ignore = false
    api.me()
      .then((m) => { if (!ignore) setMe(m) })
      .catch(() => { if (!ignore) setMe(null) })
    return () => { ignore = true; setMe(undefined) }
  }, [userId])

  // Ask again when the user comes back to the tab: an admin may have changed their role meanwhile
  // (e.g. removed their access), and the menu and buttons must follow without a reload.
  useEffect(() => {
    if (!userId) return
    const refresh = () => {
      if (document.visibilityState === 'visible') api.me().then(setMe).catch(() => {})
    }
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [userId])

  const signOut = async () => {
    await supabase.auth.signOut()
  }

  return <AuthContext.Provider value={{ session, me, signOut }}>{children}</AuthContext.Provider>
}
