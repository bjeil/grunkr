import { emailToDisplayIdentifier, identifierToEmail, isCloudEnabled, supabase } from './supabase';

export const LOCAL_USER_ID = 'local';

export async function login(identifier: string, password: string): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Sky-synk er ikke konfigurert i dette bygget.' };
  const trimmed = identifier.trim();
  if (!trimmed || !password) return { ok: false, error: 'Fyll inn både e-post/brukernavn og passord.' };
  const { error } = await supabase.auth.signInWithPassword({
    email: identifierToEmail(trimmed),
    password
  });
  if (error) {
    return { ok: false, error: 'Feil innloggingsdetaljer.' };
  }
  return { ok: true };
}

export async function logout(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function getSessionUserId(): Promise<string | null> {
  if (!isCloudEnabled || !supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user?.id ?? null;
}

export async function getDisplayName(): Promise<string> {
  if (!isCloudEnabled || !supabase) return 'Lokal modus';
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) return 'Lokal modus';
  const meta = user.user_metadata as Record<string, unknown> | undefined;
  const name = meta?.display_name ?? meta?.name;
  if (typeof name === 'string' && name.trim()) return name.trim();
  return emailToDisplayIdentifier(user.email);
}

export function onAuthChange(callback: (userId: string | null) => void): () => void {
  if (!isCloudEnabled || !supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'INITIAL_SESSION') return;
    callback(session?.user?.id ?? null);
  });
  return () => data.subscription.unsubscribe();
}
