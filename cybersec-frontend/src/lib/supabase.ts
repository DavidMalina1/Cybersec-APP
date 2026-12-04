import { createClient } from '@supabase/supabase-js'

// The Supabase client, used ONLY for logging in and out.
// The data itself still comes from our backend (see api/client.ts); the publishable key
// cannot read the tables, because Row Level Security blocks it.

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!url || !key) {
  throw new Error('VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY is missing. Copy .env.example to .env.local.')
}

export const supabase = createClient(url, key)
