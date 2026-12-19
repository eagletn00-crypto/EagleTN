import { createClient, SupabaseClient, SupabaseClientOptions } from '@supabase/supabase-js';
import type { Database } from '@eagle/types';

interface ViteEnvLike {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
}

interface ImportMetaWithEnv {
  env?: ViteEnvLike;
}

const metaEnv = (import.meta as unknown as ImportMetaWithEnv).env;

const supabaseUrl = metaEnv?.VITE_SUPABASE_URL || '';
const supabaseAnonKey = metaEnv?.VITE_SUPABASE_ANON_KEY || '';

export interface EagleSupabaseOptions {
  storageKey?: string;
}

export function createEagleSupabaseClient(
  url: string,
  anonKey: string,
  options: EagleSupabaseOptions = {}
): SupabaseClient<Database> {
  const clientOptions: SupabaseClientOptions<'public'> = {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      ...(options.storageKey ? { storageKey: options.storageKey } : {}),
    },
  };
  return createClient<Database>(url, anonKey, clientOptions);
}

export const createEagleClient = (
  url: string = supabaseUrl,
  anonKey: string = supabaseAnonKey,
  options: EagleSupabaseOptions = {}
): SupabaseClient<Database> => createEagleSupabaseClient(url, anonKey, options);

export const supabase = createEagleClient(supabaseUrl, supabaseAnonKey);
export * from './crashGuard';
