// The local store: everything is saved on the device first (IndexedDB), and every
// change is queued in an outbox for sync to send later.

import { newId } from '../lib/id';
import { refsOf, type Draft, type Item, type ItemOf, type Kind } from './model';

const VERSION = 1;

export interface OutboxEntry {
  id: string;
  updated: number;
}

export type Listener = (changed: Item[]) => void;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });
}

/** JSON with keys sorted, so the same content compares equal whatever order the server kept. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_k, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

/** Same item content, leaving out refs (worked out on each device). */
function sameContent(a: Item, b: Item): boolean {
  return canonical({ ...a, refs: [] }) === canonical({ ...b, refs: [] });
}

export class Store {
  private listeners = new Set<Listener>();
  /** Each saved item’s `updated`, so a save needn’t read a big item (a page of handwriting) back first. */
  private stamps = new Map<string, number>();
  /** Saves run one after another, so a change never works from an out-of-date copy. */
  private queue: Promise<unknown> = Promise.resolve();

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private constructor(
    private readonly db: IDBDatabase,
    private readonly now: () => number,
  ) {}

  static async open(opts: { name?: string; factory?: IDBFactory; now?: () => number } = {}): Promise<Store> {
    const factory = opts.factory ?? indexedDB;
    const open = factory.open(opts.name ?? 'commonplace', VERSION);
    open.onupgradeneeded = () => {
      const db = open.result;
      const items = db.createObjectStore('items', { keyPath: 'id' });
      items.createIndex('kind', 'kind');
      items.createIndex('refs', 'refs', { multiEntry: true });
      items.createIndex('day', 'day');
      db.createObjectStore('outbox', { keyPath: 'id' });
      db.createObjectStore('meta');
    };
    const db = await req(open);
    return new Store(db, opts.now ?? Date.now);
  }

  close(): void {
    this.db.close();
  }

  /** Called with the items that changed, after every save. */
  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(items: Item[]): void {
    if (items.length) this.listeners.forEach((fn) => fn(items));
  }

  async get<K extends Kind = Kind>(id: string): Promise<ItemOf<K> | undefined> {
    const tx = this.db.transaction('items');
    return (await req(tx.objectStore('items').get(id))) as ItemOf<K> | undefined;
  }

  /** Every item of a kind (or all), leaving out deleted ones unless asked. */
  async all<K extends Kind>(kind?: K, withDeleted = false): Promise<ItemOf<K>[]> {
    const store = this.db.transaction('items').objectStore('items');
    const rows = (await req(kind ? store.index('kind').getAll(kind) : store.getAll())) as ItemOf<K>[];
    return withDeleted ? rows : rows.filter((r) => !r.deleted);
  }

  /** Items that point at this id: "Mentioned in". */
  async referencedBy(id: string): Promise<Item[]> {
    const store = this.db.transaction('items').objectStore('items');
    const rows = (await req(store.index('refs').getAll(id))) as Item[];
    return rows.filter((r) => !r.deleted && r.id !== id);
  }

  async dayPage(day: string): Promise<ItemOf<'page'> | undefined> {
    const store = this.db.transaction('items').objectStore('items');
    const rows = (await req(store.index('day').getAll(day))) as ItemOf<'page'>[];
    return rows.filter((r) => !r.deleted).sort((a, b) => a.created - b.created)[0];
  }

  /** Create a new item. */
  async create<K extends Kind>(kind: K, draft: Draft<K>): Promise<ItemOf<K>> {
    const t = this.now();
    const item = {
      ...draft,
      id: draft.id ?? newId(),
      source: draft.source ?? 'app',
      kind,
      created: t,
      updated: t,
      deleted: false,
      refs: [],
    } as unknown as ItemOf<K>;
    return this.put(item);
  }

  /** Save an item: stamps `updated`, works out its refs and queues it for sync. */
  put<T extends Item>(item: T): Promise<T> {
    return this.serial(() => this.putNow(item));
  }

  private async putNow<T extends Item>(item: T): Promise<T> {
    const before = this.stamps.get(item.id) ?? (await this.get(item.id))?.updated ?? 0;
    // Never step backwards in time, even if the clock was changed.
    const t = Math.max(this.now(), before + 1);
    const saved = { ...item, updated: t } as T;
    saved.refs = refsOf(saved);
    const tx = this.db.transaction(['items', 'outbox'], 'readwrite');
    tx.objectStore('items').put(saved);
    tx.objectStore('outbox').put({ id: saved.id, updated: saved.updated } satisfies OutboxEntry);
    await done(tx);
    this.stamps.set(saved.id, saved.updated);
    this.emit([saved]);
    return saved;
  }

  /** Change some fields of an item. */
  update<K extends Kind>(id: string, change: Partial<Omit<ItemOf<K>, 'id' | 'kind' | 'created'>>): Promise<ItemOf<K>> {
    return this.serial(async () => {
      const prev = await this.get<K>(id);
      if (!prev) throw new Error(`No item ${id}`);
      return this.putNow({ ...prev, ...change } as ItemOf<K>);
    });
  }

  /** Delete: kept as a marker so the deletion reaches other devices. */
  remove(id: string): Promise<void> {
    return this.serial(async () => {
      const prev = await this.get(id);
      if (prev && !prev.deleted) await this.putNow({ ...prev, deleted: true });
    });
  }

  // ---- for sync ----

  async outbox(): Promise<OutboxEntry[]> {
    return req(this.db.transaction('outbox').objectStore('outbox').getAll()) as Promise<OutboxEntry[]>;
  }

  /** Take entries off the outbox once sent, unless the item changed again meanwhile. */
  async markSent(entries: OutboxEntry[]): Promise<void> {
    const tx = this.db.transaction('outbox', 'readwrite');
    const box = tx.objectStore('outbox');
    for (const e of entries) {
      const cur = (await req(box.get(e.id))) as OutboxEntry | undefined;
      if (cur && cur.updated === e.updated) box.delete(e.id);
    }
    await done(tx);
  }

  /**
   * Bring in items from another device. The newer `updated` wins; an item with
   * unsent local changes that are newer is kept. Nothing goes in the outbox.
   */
  async applyRemote(items: Item[]): Promise<Item[]> {
    const changed: Item[] = [];
    const tx = this.db.transaction('items', 'readwrite');
    const store = tx.objectStore('items');
    for (const incoming of items) {
      const local = (await req(store.get(incoming.id))) as Item | undefined;
      if (local && local.updated >= incoming.updated) continue;
      const saved = { ...incoming, refs: refsOf(incoming) };
      store.put(saved);
      changed.push(saved);
    }
    await done(tx);
    changed.forEach((i) => this.stamps.set(i.id, i.updated));
    this.emit(changed);
    return changed;
  }

  /**
   * Take in items from the sync server, whose copy is the latest (it stamps every
   * change with its own clock). Items with changes still waiting to go up are left
   * alone: they reach the server next, so they become the latest.
   */
  async applyServer(items: Item[]): Promise<Item[]> {
    const changed: Item[] = [];
    const tx = this.db.transaction(['items', 'outbox'], 'readwrite');
    const store = tx.objectStore('items');
    const box = tx.objectStore('outbox');
    for (const incoming of items) {
      if (await req(box.get(incoming.id))) continue;
      const local = (await req(store.get(incoming.id))) as Item | undefined;
      if (local && sameContent(local, incoming)) continue;
      const saved = { ...incoming, refs: refsOf(incoming) };
      store.put(saved);
      changed.push(saved);
    }
    await done(tx);
    changed.forEach((i) => this.stamps.set(i.id, i.updated));
    this.emit(changed);
    return changed;
  }

  async getMeta<T>(key: string): Promise<T | undefined> {
    return req(this.db.transaction('meta').objectStore('meta').get(key)) as Promise<T | undefined>;
  }

  async setMeta(key: string, value: unknown): Promise<void> {
    const tx = this.db.transaction('meta', 'readwrite');
    tx.objectStore('meta').put(value, key);
    await done(tx);
  }
}
