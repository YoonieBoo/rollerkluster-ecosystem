import { supabase } from './supabase-client';

/** GET one of this app's API routes as the signed-in user. */
export async function getApi<T = Record<string, unknown>>(path: string): Promise<T> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data } = await supabase.auth.getSession();
  const accessToken = data.session?.access_token;
  if (!accessToken) throw new Error('Please sign in again.');
  const response = await fetch(path, { headers: { Authorization: `Bearer ${accessToken}` } });
  const result = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
  return result;
}

/**
 * POST to one of this app's API routes as the signed-in user. Throws an Error
 * carrying the route's own error message, so callers can show it as-is.
 */
export async function postApi<T = Record<string, unknown>>(path: string, body: unknown): Promise<T> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error: sessionError } = await supabase.auth.getSession();
  const accessToken = data.session?.access_token;
  if (sessionError || !accessToken) {
    throw new Error(sessionError?.message ?? 'Please sign in again.');
  }

  const response = await fetch(path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) {
    throw new Error(result.error || `Request failed (${response.status}).`);
  }
  return result;
}
