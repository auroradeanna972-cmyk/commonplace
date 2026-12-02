// Sync: pull what other devices sent, then push what's waiting here. The server
// stamps every change with its own clock, so the change that reaches it last wins,
// item by item. Works offline: changes wait in the outbox until the next run.

import type { Item } from '../db/model';
import type { Store } from '../db/store';

export interface RemoteRow {
  id: string;
  data: Item;
  updated_at: string; // server time, ISO
}

export interface Remote {
  /** Rows changed at or after `since` (or all), oldest first, `limit` from `offset`. */
  pull(since: string | null, offset: number, limit: number): Promise<RemoteRow[]>;
  /** Save items; the server stamps them. */
  push(items: Item[]): Promise<void>;
}

const CURSOR_KEY = 'syncCursor';
const LAST_KEY = 'lastSynced';
const PAGE = 500;
const PUSH_CHUNK = 200;
/** Pull a little before the last cursor, in case a slow save was stamped just before it. */
const OVERLAP_MS = 10_000;

export interface SyncResult {
  pulled: number;
  pushed: number;
}

/** Items as they go up: refs are worked out again on every device. */
export function forServer(item: Item): Item {
  const { refs: _refs, ...rest } = item;
  return { ...rest, refs: [] } as Item;
}

export async function syncOnce(store: Store, remote: Remote, now: () => number = Date.now): Promise<SyncResult> {
  // 1. Pull
  const cursor = await store.getMeta<string>(CURSOR_KEY);
  const since = cursor ? new Date(Date.parse(cursor) - OVERLAP_MS).toISOString() : null;
  let offset = 0;
  let pulled = 0;
  let newest = cursor ?? null;
  for (;;) {
    const rows = await remote.pull(since, offset, PAGE);
    if (rows.length) {
      pulled += (await store.applyServer(rows.map((r) => r.data))).length;
      const last = rows[rows.length - 1].updated_at;
      if (!newest || last > newest) newest = last;
    }
    if (rows.length < PAGE) break;
    offset += PAGE;
  }
  if (newest) await store.setMeta(CURSOR_KEY, newest);

  // 2. Push
  const entries = await store.outbox();
  let pushed = 0;
  for (let i = 0; i < entries.length; i += PUSH_CHUNK) {
    const chunk = entries.slice(i, i + PUSH_CHUNK);
    const items = (await Promise.all(chunk.map((e) => store.get(e.id)))).filter((x): x is Item => !!x);
    if (items.length) await remote.push(items.map(forServer));
    await store.markSent(chunk);
    pushed += items.length;
  }
  await store.setMeta(LAST_KEY, now());
  return { pulled, pushed };
}

export function lastSynced(store: Store): Promise<number | undefined> {
  return store.getMeta<number>(LAST_KEY);
}

/** Forget where sync got to (after signing out), so the next account starts clean. */
export async function resetSync(store: Store): Promise<void> {
  await store.setMeta(CURSOR_KEY, undefined);
  await store.setMeta(LAST_KEY, undefined);
}
