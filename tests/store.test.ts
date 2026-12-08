import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { dayKey, dayTitle, refsOf, type PageItem } from '../src/db/model';
import { Store } from '../src/db/store';

// Made-up sample notes only.
let clock = 1_000;
let store: Store;

beforeEach(async () => {
  clock = 1_000;
  store = await Store.open({ factory: new IDBFactory(), now: () => clock });
});

const page = (title: string, extra: Partial<PageItem> = {}) =>
  store.create('page', { title, day: null, doc: null, text: '', topics: [], links: [], ...extra });

describe('Store', () => {
  it('creates, reads and lists items by kind', async () => {
    const p = await page('Seed swaps');
    await store.create('topic', { title: 'Gardening', aliases: [], parents: [], doc: null, text: '', links: [] });
    expect((await store.get<'page'>(p.id))?.title).toBe('Seed swaps');
    expect((await store.all('page')).map((x) => x.title)).toEqual(['Seed swaps']);
    expect(await store.all()).toHaveLength(2);
  });

  it('stamps created and updated, and never goes backwards', async () => {
    const p = await page('A');
    expect(p.created).toBe(1_000);
    clock = 500; // clock moved back
    const again = await store.update<'page'>(p.id, { title: 'B' });
    expect(again.updated).toBe(1_001);
  });

  it('finds what mentions an item', async () => {
    const topic = await store.create('topic', { title: 'Plants', aliases: [], parents: [], doc: null, text: '', links: [] });
    const a = await page('Basil notes', { topics: [topic.id] });
    await page('Unrelated');
    const child = await store.create('topic', { title: 'Herbs', aliases: [], parents: [topic.id], doc: null, text: '', links: [] });
    const found = (await store.referencedBy(topic.id)).map((x) => x.id).sort();
    expect(found).toEqual([a.id, child.id].sort());
  });

  it('keeps deletions as markers and hides them', async () => {
    const p = await page('Gone');
    await store.remove(p.id);
    expect(await store.all('page')).toHaveLength(0);
    expect((await store.all('page', true))[0].deleted).toBe(true);
  });

  it('finds the day page', async () => {
    await page('Wednesday', { day: '2026-12-02' });
    expect((await store.dayPage('2026-12-02'))?.title).toBe('Wednesday');
    expect(await store.dayPage('2026-12-03')).toBeUndefined();
  });

  it('queues every change and clears only what was sent', async () => {
    const p = await page('Queued');
    const box = await store.outbox();
    expect(box).toEqual([{ id: p.id, updated: p.updated }]);
    clock = 2_000;
    await store.update<'page'>(p.id, { title: 'Changed while sending' });
    await store.markSent(box);
    expect(await store.outbox()).toEqual([{ id: p.id, updated: 2_000 }]);
  });

  it('takes newer items from other devices and keeps newer local ones', async () => {
    const p = await page('Local');
    const older = { ...p, title: 'Older remote', updated: p.updated - 1 };
    const newer = { ...p, title: 'Newer remote', updated: p.updated + 5 };
    expect(await store.applyRemote([older])).toHaveLength(0);
    expect((await store.get<'page'>(p.id))?.title).toBe('Local');
    await store.applyRemote([newer]);
    expect((await store.get<'page'>(p.id))?.title).toBe('Newer remote');
    expect(await store.outbox()).toHaveLength(1); // remote items aren't queued
  });

  it('tells listeners what changed', async () => {
    const seen: string[] = [];
    store.subscribe((items) => seen.push(...items.map((i) => (i.kind === 'page' ? i.title : ''))));
    await page('Heard');
    expect(seen).toEqual(['Heard']);
  });

  it('keeps settings in meta', async () => {
    await store.setMeta('lastBackup', 42);
    expect(await store.getMeta('lastBackup')).toBe(42);
  });
});

describe('model helpers', () => {
  it('collects refs without repeats or itself', () => {
    const item = { id: 'a', kind: 'page', links: ['b', 'c', 'a'], topics: ['c'] } as unknown as PageItem;
    expect(refsOf(item).sort()).toEqual(['b', 'c']);
  });
  it('formats days in British style', () => {
    expect(dayKey(new Date(2026, 11, 2))).toBe('2026-12-02');
    expect(dayTitle('2026-12-02')).toBe('Wednesday 2 Dec 2026');
  });
});

describe('changes made at the same moment', () => {
  it('keeps both when two changes to one item overlap', async () => {
    const store = await Store.open({ factory: new IDBFactory() });
    const p = await store.create('page', { title: '', day: null, doc: null, text: '', topics: [], links: [] });
    await Promise.all([store.update<'page'>(p.id, { paper: 'squared' }), store.update<'page'>(p.id, { size: 'a5' }), store.update<'page'>(p.id, { title: 'Both' })]);
    const after = await store.get<'page'>(p.id);
    expect([after?.paper, after?.size, after?.title]).toEqual(['squared', 'a5', 'Both']);
  });
});

describe('saving handwriting without reading it back', () => {
  const stroke = (n: number) => ({ id: 'zz-' + n, tool: 'pen' as const, colour: 'navy', width: 2.8, pts: [n, n, 0.5] });

  it('puts a kept copy straight back, still moving forward in time', async () => {
    let kept = await store.create('ink', { id: 'ink:zz', page: 'zz', strokes: [stroke(1)] });
    clock = 500; // clock moved back
    kept = await store.put({ ...kept, strokes: [stroke(1), stroke(2)] });
    kept = await store.put({ ...kept, strokes: [stroke(1), stroke(2), stroke(3)] });
    expect(kept.updated).toBe(1_002);
    const saved = await store.get<'ink'>('ink:zz');
    expect(saved?.strokes.map((s) => s.id)).toEqual(['zz-1', 'zz-2', 'zz-3']);
    expect(saved?.updated).toBe(1_002);
  });

  it('keeps time moving forward after a copy from another device', async () => {
    const kept = await store.create('ink', { id: 'ink:zz', page: 'zz', strokes: [stroke(1)] });
    await store.markSent(await store.outbox());
    await store.applyServer([{ ...kept, strokes: [stroke(9)], updated: 5_000 }]);
    const next = await store.put({ ...kept, strokes: [stroke(9), stroke(2)] });
    expect(next.updated).toBe(5_001);
  });
});
