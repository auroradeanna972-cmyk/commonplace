import { describe, expect, it } from 'vitest';
import { embedChoices, embedHref, matchEmbeds, parseEmbed, sourceInfo, viewRef } from '../src/collections/embeds';
import type { ChartItem, CollectionItem } from '../src/db/model';

// Made-up sample data only.
const base = { kind: 'collection' as const, created: 1, deleted: false, source: 'app' as const, refs: [] };
const walks: CollectionItem = {
  ...base, id: 'c1', updated: 5, title: 'Sample walks', colour: 'sage',
  props: [{ id: 'name', name: 'Name', type: 'text' }, { id: 'type', name: 'Type', type: 'select', options: ['Hill'] }],
  views: [{ id: 'all', name: 'All', layout: 'table', filters: [], sort: [], group: null }, { id: 'fav', name: 'Favourites', layout: 'gallery', filters: [], sort: [], group: null }],
};
const gone: CollectionItem = { ...walks, id: 'c2', title: 'Gone', deleted: true };
const plain: CollectionItem = { ...walks, id: 'c3', title: 'Sample plants', updated: 9, views: undefined };
const chart = (id: string, source: string, over: Partial<ChartItem> = {}): ChartItem => ({
  id, kind: 'chart', created: 1, updated: 7, deleted: false, source, refs: [],
  title: '', view: null, type: 'bar', x: 'type', step: 'month', summary: 'count', y: null, ...over,
} as unknown as ChartItem);
const onWalks = chart('k1', 'c1');
const onBooks = chart('k2', 'books', { x: 'categories', updated: 3 });
const onGone = chart('k3', 'c2');

describe('embed references', () => {
  it('tells views from charts', () => {
    expect(parseEmbed(viewRef('c1', 'fav'))).toEqual({ kind: 'view', collection: 'c1', view: 'fav' });
    expect(parseEmbed('k1')).toEqual({ kind: 'chart', id: 'k1' });
  });

  it('opens a chart where it lives and a view in its collection', () => {
    const src = (id: string) => ({ k1: 'c1', k2: 'books', k4: 'films' })[id];
    expect(embedHref(parseEmbed('k1'), src)).toBe('#/collection/c1');
    expect(embedHref(parseEmbed('k2'), src)).toBe('#/reading');
    expect(embedHref(parseEmbed('k4'), src)).toBe('#/watching');
    expect(embedHref(parseEmbed('nope'), src)).toBeNull();
    expect(embedHref(parseEmbed(viewRef('c1', 'fav')), src)).toBe('#/collection/c1');
  });

  it('names a chart’s source, or none once its collection is deleted', () => {
    const find = (id: string) => [walks, gone].find((c) => c.id === id);
    expect(sourceInfo('c1', find)?.name).toBe('Sample walks');
    expect(sourceInfo('books', find)?.name).toBe('Books');
    expect(sourceInfo('c2', find)).toBeNull();
  });
});

describe('embed choices', () => {
  const choices = embedChoices([onWalks, onBooks, onGone], [walks, gone, plain]);

  it('lists charts and every view, newest first, leaving out deleted ones', () => {
    expect(choices.map((c) => [c.title, c.label])).toEqual([
      ['Sample plants · All', 'View · table'],
      ['Sample walks by Type', 'Chart · Sample walks'],
      ['Sample walks · All', 'View · table'],
      ['Sample walks · Favourites', 'View · gallery'],
      ['Books by Category', 'Chart · Books'],
    ]);
  });

  it('finds them by every typed word', () => {
    expect(matchEmbeds('walks fav', choices).map((c) => c.ref)).toEqual([viewRef('c1', 'fav')]);
    expect(matchEmbeds('chart', choices).map((c) => c.ref)).toEqual(['k1', 'k2']);
    expect(matchEmbeds('books]]', choices).map((c) => c.ref)).toEqual(['k2']);
    expect(matchEmbeds('  ', choices)).toEqual([]);
  });
});
