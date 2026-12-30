import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export const isCloudEnabled: boolean = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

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
 * Aksepterer både full e-post (slik at eksisterende Supabase Auth-brukere kan brukes)
 * og kort brukernavn (mappet til <brukernavn>@grunkr.app).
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
