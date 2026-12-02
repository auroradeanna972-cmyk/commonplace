// Runs sync when it's worth it: on opening, when back online, back in view, and a
// few seconds after each change. One run at a time; nothing runs while signed out.

import type { Store } from '../db/store';
import { resetSync, syncOnce, type Remote } from './engine';

export type SyncState =
  | { kind: 'signed-out' }
  | { kind: 'idle'; last?: number }
  | { kind: 'syncing' }
  | { kind: 'offline' }
  | { kind: 'error'; message: string };

const AFTER_CHANGE_MS = 4000;

export class SyncRunner {
  private state: SyncState = { kind: 'signed-out' };
  private listeners = new Set<(s: SyncState) => void>();
  private running: Promise<void> | null = null;
  private again = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly store: Store,
    private readonly remote: Remote,
    private readonly isSignedIn: () => Promise<boolean>,
  ) {}

  get current(): SyncState {
    return this.state;
  }

  subscribe(fn: (s: SyncState) => void): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  private set(s: SyncState) {
    this.state = s;
    this.listeners.forEach((fn) => fn(s));
  }

  /** Hook up the automatic triggers. */
  start(): void {
    // Only changes made here (they wait in the outbox), not what sync brought in.
    this.store.subscribe(() => {
      void this.store.outbox().then((box) => box.length && this.soon());
    });
    addEventListener('online', () => void this.run());
    addEventListener('offline', () => this.set({ kind: 'offline' }));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void this.run();
    });
    void this.run();
  }

  /** Sync a few seconds from now, after a burst of typing settles. */
  soon(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.run(), AFTER_CHANGE_MS);
  }

  /** Sync now (or straight after the run in progress). */
  run(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.once().finally(() => {
      this.running = null;
      if (this.again) {
        this.again = false;
        void this.run();
      }
    });
    return this.running;
  }

  private async once(): Promise<void> {
    clearTimeout(this.timer);
    if (!(await this.isSignedIn())) return this.set({ kind: 'signed-out' });
    if (!navigator.onLine) return this.set({ kind: 'offline' });
    this.set({ kind: 'syncing' });
    try {
      await syncOnce(this.store, this.remote);
      this.set({ kind: 'idle', last: Date.now() });
    } catch (e) {
      this.set({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  }

  /** After signing out: forget where sync got to. Notes stay on this device. */
  async signedOut(): Promise<void> {
    await resetSync(this.store);
    this.set({ kind: 'signed-out' });
  }
}
