import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import type { NotebookItem, PageItem } from '../src/db/model';
import { Store } from '../src/db/store';
import { notebooksFor, orderAtEnd, orderBetween, orderForMove, pageCount, pageLabel, pagesIn, paperOf, SHEET, sizeOf } from '../src/notebooks/notebooks';

let n = 0;
const page = (over: Partial<PageItem>): PageItem => ({
  id: `p${++n}`,
  kind: 'page',
  created: n,
  updated: n,
  deleted: false,
  source: 'app',
  refs: [],
  title: '',
  day: null,
  doc: null,
  text: '',
  topics: [],
  links: [],
  ...over,
});

const book: NotebookItem = { id: 'nb', kind: 'notebook', created: 0, updated: 0, deleted: false, source: 'app', refs: [], title: 'Garden', cover: 'sage', paper: 'squared', size: 'a5' };

describe('page order', () => {
  it('lists a notebook’s pages in order, leaving out others and deleted ones', () => {
    const pages = [page({ notebook: 'nb', order: 2, title: 'b' }), page({ notebook: 'nb', order: 1, title: 'a' }), page({ notebook: 'other', order: 0 }), page({ notebook: 'nb', order: 0, deleted: true }), page({})];
    expect(pagesIn(pages, 'nb').map((p) => p.title)).toEqual(['a', 'b']);
  });

  it('places between neighbours', () => {
    expect(orderBetween()).toBe(1);
    expect(orderBetween(3)).toBe(4);
    expect(orderBetween(undefined, 3)).toBe(2);
    expect(orderBetween(1, 2)).toBe(1.5);
  });

  it('adds at the end', () => {
    expect(orderAtEnd([])).toBe(1);
    expect(orderAtEnd([page({ order: 1 }), page({ order: 5 })])).toBe(6);
  });

  it('moves a page earlier or later', () => {
    const pages = [page({ order: 1, title: 'a' }), page({ order: 2, title: 'b' }), page({ order: 3, title: 'c' })];
    const move = (from: number, to: number) => {
      const moved = pages.map((p, i) => (i === from ? { ...p, order: orderForMove(pages, from, to) } : p));
      return moved.sort((a, b) => a.order! - b.order!).map((p) => p.title).join('');
    };
    expect(move(2, 0)).toBe('cab');
    expect(move(0, 2)).toBe('bca');
    expect(move(0, 1)).toBe('bac');
    expect(move(2, 1)).toBe('acb');
  });
});

describe('paper and size', () => {
  it('uses the page’s own choice, else the notebook’s, else lined A4', () => {
    expect(paperOf(page({}), book)).toBe('squared');
    expect(paperOf(page({ paper: 'dotted' }), book)).toBe('dotted');
    expect(paperOf(page({}), undefined)).toBe('lined');
    expect(sizeOf(page({}), book)).toBe('a5');
    expect(sizeOf(page({ size: 'endless' }), book)).toBe('endless');
    expect(sizeOf(page({}), undefined)).toBe('a4');
  });

  it('lays pages out at real paper sizes', () => {
    expect(SHEET.a4).toEqual({ width: 794, height: 1123 });
    expect(SHEET.a5).toEqual({ width: 559, height: 794 });
    expect(SHEET.endless.height).toBeNull();
  });

  it('names untitled pages by place', () => {
    expect(pageLabel(page({}), 2)).toBe('Page 3');
    expect(pageLabel(page({ title: 'Seeds' }), 2)).toBe('Seeds');
    expect(pageCount(0)).toBe('No pages yet');
    expect(pageCount(1)).toBe('1 page');
    expect(pageCount(4)).toBe('4 pages');
  });
});

describe('in the store', () => {
  it('finds a notebook’s pages through refs', async () => {
    const store = await Store.open({ factory: new IDBFactory() });
    const nb = await store.create('notebook', { title: 'Garden', cover: 'sage', paper: 'lined', size: 'a4' });
    await store.create('page', { title: 'Seeds', day: null, doc: null, text: '', topics: [], links: [], notebook: nb.id, order: 1 });
    expect((await store.referencedBy(nb.id)).map((i) => (i as PageItem).title)).toEqual(['Seeds']);
  });
});

describe('notebooks for a book', () => {
  it('finds a book’s notebooks, oldest first, leaving out deleted ones and other books’', async () => {
    const store = await Store.open({ factory: new IDBFactory() });
    const a = await store.create('notebook', { title: 'Sample novel notes', cover: 'violet', paper: 'lined', size: 'a5', book: 'b1' });
    const b = await store.create('notebook', { title: 'Second read', cover: 'sage', paper: 'dotted', size: 'a5', book: 'b1' });
    await store.create('notebook', { title: 'Other book', cover: 'rose', paper: 'lined', size: 'a5', book: 'b2' });
    await store.create('notebook', { title: 'Loose', cover: 'sky', paper: 'blank', size: 'a4' });
    const gone = await store.create('notebook', { title: 'Gone', cover: 'sky', paper: 'blank', size: 'a4', book: 'b1' });
    await store.remove(gone.id);
    // Made in the same moment, so only which ones matters here; the order is checked below.
    expect(notebooksFor(await store.all('notebook', true), 'b1').map((n) => n.id).sort()).toEqual([a.id, b.id].sort());
  });
  it('lists them oldest first', () => {
    const nb = (id: string, created: number) => ({ id, created, deleted: false, book: 'b1' });
    expect(notebooksFor([nb('late', 30), nb('early', 10), nb('mid', 20)], 'b1').map((n) => n.id)).toEqual(['early', 'mid', 'late']);
  });
});
