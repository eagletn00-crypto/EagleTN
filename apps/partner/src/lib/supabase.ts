import { createEagleSupabaseClient } from '@eagle/database';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const supabase = createEagleSupabaseClient(supabaseUrl, supabaseAnonKey, {
  storageKey: 'eagle-partner-auth',
});
