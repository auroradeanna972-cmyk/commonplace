import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Item } from '../src/db/model';
import { Store } from '../src/db/store';
import { syncOnce, type Remote, type RemoteRow } from '../src/sync/engine';

/** A pretend server: one table, stamped with its own clock. */
class FakeRemote implements Remote {
  rows = new Map<string, RemoteRow>();
  clock = Date.parse('2026-12-02T10:00:00Z');
  offline = false;
  async pull(since: string | null, offset: number, limit: number) {
    if (this.offline) throw new Error('offline');
    return [...this.rows.values()]
      .filter((r) => !since || r.updated_at >= since)
      .sort((a, b) => a.updated_at.localeCompare(b.updated_at) || a.id.localeCompare(b.id))
      .slice(offset, offset + limit);
  }
  async push(items: Item[]) {
    if (this.offline) throw new Error('offline');
    for (const data of items) {
      this.clock += 1000;
      this.rows.set(data.id, { id: data.id, data, updated_at: new Date(this.clock).toISOString() });
    }
  }
}

let server: FakeRemote;
let surface: Store;
let phone: Store;

beforeEach(async () => {
  server = new FakeRemote();
  surface = await Store.open({ factory: new IDBFactory() });
  phone = await Store.open({ factory: new IDBFactory() });
});

const newPage = (s: Store, title: string) => s.create('page', { title, day: null, doc: null, text: '', topics: [], links: [] });

describe('sync between two devices', () => {
  it('sends notes up and brings them down on the other device', async () => {
    const p = await newPage(surface, 'Written on the Surface');
    expect(await syncOnce(surface, server)).toEqual({ pulled: 0, pushed: 1 });
    expect(await surface.outbox()).toEqual([]);
    await syncOnce(phone, server);
    expect((await phone.get<'page'>(p.id))?.title).toBe('Written on the Surface');
    expect(await phone.outbox()).toEqual([]); // nothing to send back
  });

  it('works out links again on arrival, for Mentioned in', async () => {
    const topic = await surface.create('topic', { title: 'Plants', aliases: [], parents: [], doc: null, text: '', links: [] });
    await surface.create('page', { title: 'Basil', day: null, doc: null, text: '', topics: [topic.id], links: [] });
    await syncOnce(surface, server);
    await syncOnce(phone, server);
    expect((await phone.referencedBy(topic.id)).map((i) => i.kind)).toEqual(['page']);
  });

  it('keeps the change that reaches the server last', async () => {
    const p = await newPage(surface, 'First');
    await syncOnce(surface, server);
    await syncOnce(phone, server);
    await phone.update<'page'>(p.id, { title: 'Changed on the phone' });
    await surface.update<'page'>(p.id, { title: 'Changed on the Surface' });
    await syncOnce(phone, server); // phone's change arrives first
    await syncOnce(surface, server); // the Surface's arrives last, and its own edit isn't overwritten by the pull
    await syncOnce(phone, server);
    expect((await surface.get<'page'>(p.id))?.title).toBe('Changed on the Surface');
    expect((await phone.get<'page'>(p.id))?.title).toBe('Changed on the Surface');
  });

  it('passes deletions on', async () => {
    const p = await newPage(surface, 'Short-lived');
    await syncOnce(surface, server);
    await syncOnce(phone, server);
    await phone.remove(p.id);
    await syncOnce(phone, server);
    await syncOnce(surface, server);
    expect(await surface.all('page')).toEqual([]);
  });

  it('keeps changes waiting while offline and sends them later', async () => {
    await newPage(surface, 'Offline note');
    server.offline = true;
    await expect(syncOnce(surface, server)).rejects.toThrow('offline');
    expect(await surface.outbox()).toHaveLength(1);
    server.offline = false;
    await syncOnce(surface, server);
    expect(await surface.outbox()).toEqual([]);
    expect(server.rows.size).toBe(1);
  });

  it('pulls in pages of rows', async () => {
    for (let i = 0; i < 520; i++) await newPage(surface, `Note ${i}`);
    await syncOnce(surface, server);
    const r = await syncOnce(phone, server);
    expect(r.pulled).toBe(520);
    expect(await phone.all('page')).toHaveLength(520);
  });
});
