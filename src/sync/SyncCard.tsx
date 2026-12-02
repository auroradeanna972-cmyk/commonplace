// Sync in Settings: sign in once per device, then it runs by itself.

import { createContext } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import { shortDate } from '../db/model';
import type { SyncRunner, SyncState } from './runner';
import { signedInEmail, signIn, signOut } from './supabase';

export const SyncContext = createContext<SyncRunner | null>(null);

export function useSyncState(): SyncState | undefined {
  const runner = useContext(SyncContext);
  const [state, setState] = useState<SyncState>();
  useEffect(() => runner?.subscribe(setState), [runner]);
  return state;
}

function when(ms: number): string {
  const d = new Date(ms);
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? `today at ${time}` : `${shortDate(ms)} at ${time}`;
}

function describe(s: SyncState | undefined): string {
  if (!s) return '–';
  switch (s.kind) {
    case 'signed-out':
      return 'Not signed in';
    case 'syncing':
      return 'Syncing…';
    case 'offline':
      return 'Offline: changes will go when you are back online';
    case 'error':
      return `Didn't finish: ${s.message}`;
    case 'idle':
      return s.last ? `Up to date, ${when(s.last)}` : 'Up to date';
  }
}

export function SyncCard() {
  const runner = useContext(SyncContext);
  const state = useSyncState();
  const [email, setEmail] = useState<string | null>();
  const [form, setForm] = useState({ email: '', password: '' });
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => void signedInEmail().then(setEmail), [state?.kind]);

  if (!runner) return null;

  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    try {
      await signIn(form.email, form.password);
      setForm({ email: '', password: '' });
      setEmail(await signedInEmail());
      await runner.run();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section class="card">
      <h2>Sync</h2>
      {email ? (
        <>
          <dl class="facts">
            <dt>Signed in as</dt>
            <dd class="wrap">{email}</dd>
            <dt>Status</dt>
            <dd class="wrap">
              <span role="status">{describe(state)}</span>
            </dd>
          </dl>
          <p class="caption note">Notes sync between your devices by themselves: when the app opens, a few seconds after you write, and when you come back online.</p>
          <div class="button-row">
            <button class="btn btn-primary" disabled={state?.kind === 'syncing'} onClick={() => void runner.run()}>
              Sync now
            </button>
            <button
              class="btn"
              onClick={async () => {
                await signOut();
                await runner.signedOut();
                setEmail(null);
              }}
            >
              Sign out
            </button>
          </div>
        </>
      ) : (
        <>
          <p class="caption note">
            Sign in to keep your notes the same on every device. Your notes stay on this device too, and only you can read the synced copy.
          </p>
          <form class="sign-in" onSubmit={submit}>
            <label>
              <span class="label">Email</span>
              <input class="field" type="email" autocomplete="username" required value={form.email} onInput={(e) => setForm({ ...form, email: (e.target as HTMLInputElement).value })} />
            </label>
            <label>
              <span class="label">Password</span>
              <input class="field" type="password" autocomplete="current-password" required value={form.password} onInput={(e) => setForm({ ...form, password: (e.target as HTMLInputElement).value })} />
            </label>
            <div class="button-row">
              <button class="btn btn-primary" type="submit" disabled={busy}>
                {busy ? 'Signing in…' : 'Sign in'}
              </button>
            </div>
          </form>
          {msg && (
            <p class="caption note" role="status">
              {msg}
            </p>
          )}
        </>
      )}
    </section>
  );
}
