import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

// Supplier portal sessions must not reuse the administrator's Eparts OS session.
// This keeps the supplier login screen available even when the admin is signed in
// in the same browser on another Eparts page.
export const supplierSupabase = url && anonKey
  ? createClient(url, anonKey, {
      auth: {
        storageKey: 'eparts-supplier-auth-v1',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null
