import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Supabase-klient koblet til skjemaet `grunkr` i sandbox-databasen.
 * Publishable-nøkkelen er offentlig BY DESIGN — sikkerheten ligger i
 * Row Level Security (RLS) som kun slipper inn innloggede brukere med egne rader.
 */
const DEFAULT_SUPABASE_URL = 'https://afhwprvvkmsdqhlhppkj.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_FSiz0YPwRVRQdqhQkfrsMw_ET6lO6u1';

const isLocalOnly =
  import.meta.env.MODE === 'test' ||
  (import.meta.env.VITE_LOCAL_ONLY as string | undefined)?.trim() === 'true';

const SUPABASE_URL =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || DEFAULT_SUPABASE_URL;
const SUPABASE_ANON_KEY =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || DEFAULT_SUPABASE_ANON_KEY;

export const isCloudEnabled: boolean = !isLocalOnly && Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const supabase: SupabaseClient<any, 'grunkr', 'grunkr'> | null = isCloudEnabled
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      db: {
        schema: 'grunkr'
      },
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        storage: typeof window !== 'undefined' ? window.localStorage : undefined
      }
    })
  : null;

/**
 * Aksepterer både full e-post (f.eks. bjorn_og_kristin@grunkr.app)
 * og kort brukernavn (f.eks. bjorn_og_kristin -> bjorn_og_kristin@grunkr.app).
 */
export function identifierToEmail(identifier: string): string {
  const trimmed = identifier.trim().toLowerCase();
  return trimmed.includes('@') ? trimmed : `${trimmed}@grunkr.app`;
}

export function emailToDisplayIdentifier(email: string | undefined): string {
  if (!email) return '';
  const suffix = '@grunkr.app';
  return email.toLowerCase().endsWith(suffix) ? email.slice(0, -suffix.length) : email;
}
