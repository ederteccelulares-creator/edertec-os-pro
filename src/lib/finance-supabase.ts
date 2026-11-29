import { createClient } from '@supabase/supabase-js'

// Chave publicável do projeto exclusivo Edertec Finance.
const financeUrl = 'https://rcltgpdzywfpadsdnxzy.supabase.co'
const financePublishableKey = 'sb_publishable_LwthzegekCCKoIKTEvFsFA_GYjPuVGz'

export const supabase = createClient(financeUrl, financePublishableKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: 'edertec-finance-auth',
  },
})
