// The Supabase side of sync: sign-in and the commonplace_items table.
// Uses the publishable key only; your rows are protected by row level security.

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Item } from '../db/model';
import type { Remote, RemoteRow } from './engine';

const URL = 'https://xhxcktmoujnrskagvwwl.supabase.co';
const KEY = 'sb_publishable_SA9qXsNEGx-Z7jFbJnXd7g__aS8vz0d';
const TABLE = 'commonplace_items';

let client: SupabaseClient | undefined;

export function supabase(): SupabaseClient {
  client ??= createClient(URL, KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'commonplace-auth' },
  });
  return client;
}

export async function signedInEmail(): Promise<string | null> {
  const { data } = await supabase().auth.getSession();
  return data.session?.user.email ?? null;
}

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(plain(error.message));
}

export async function signOut(): Promise<void> {
  await supabase().auth.signOut();
}

function plain(message: string): string {
  if (/invalid login/i.test(message)) return "That email and password don't match an account.";
  if (/fetch|network/i.test(message)) return "Couldn't reach the sync server. Check the connection and try again.";
  return message;
}

export const supabaseRemote: Remote = {
  async pull(since, offset, limit) {
    let q = supabase().from(TABLE).select('id, data, updated_at').order('updated_at').order('id').range(offset, offset + limit - 1);
    if (since) q = q.gte('updated_at', since);
    const { data, error } = await q;
    if (error) throw new Error(plain(error.message));
    return (data ?? []) as RemoteRow[];
  },
  async push(items: Item[]) {
    const rows = items.map((i) => ({ id: i.id, kind: i.kind, data: i, deleted: i.deleted, client_updated: i.updated }));
    const { error } = await supabase().from(TABLE).upsert(rows, { onConflict: 'user_id,id' });
    if (error) throw new Error(plain(error.message));
  },
};
