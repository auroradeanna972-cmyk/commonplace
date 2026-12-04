import { describe, expect, it } from 'vitest';
import { NAME_ID } from '../src/collections/collections';
import { applyView, DEFAULT_VIEW, filterWords, groupable, groupRecords, matches, moveValue, newView, opsFor, previewValues, putView, startValues, viewsOf } from '../src/collections/views';
import type { CollectionProp, CollectionView, RecordItem, ViewFilter } from '../src/db/model';

const props: CollectionProp[] = [
  { id: NAME_ID, name: 'Name', type: 'text' },
  { id: 'type', name: 'Type', type: 'select', options: ['Café', 'Walk', 'Shop'] },
  { id: 'for', name: 'For', type: 'multi', options: ['Calm', 'Focus'] },
  { id: 'been', name: 'Been', type: 'check' },
  { id: 'stars', name: 'Rating', type: 'rating' },
  { id: 'day', name: 'Last went', type: 'date' },
  { id: 'near', name: 'Near', type: 'link', target: 'c1' },
];

let order = 0;
const rec = (title: string, values: RecordItem['values'] = {}): RecordItem => ({
  id: title, kind: 'record', created: 1, updated: 1, deleted: false, source: 'app', refs: [],
  collection: 'c1', title, values, doc: null, text: '', links: [], related: [], order: ++order,
});

const a = rec('Sample café', { type: 'Café', stars: 4, day: '2026-03-01', been: true, for: ['Calm'] });
const b = rec('Sample walk', { type: 'Walk', stars: 5, day: '2026-01-15', for: ['Calm', 'Focus'], near: ['Sample café'] });
const c = rec('Another shop', { type: 'Shop', stars: 2.5 });
const d = rec('Unsorted place');
const all = [a, b, c, d];

const view = (over: Partial<CollectionView>): CollectionView => ({ ...DEFAULT_VIEW, ...over });
const f = (prop: string, op: ViewFilter['op'], value: ViewFilter['value'] = null): ViewFilter => ({ id: 'f', prop, op, value });
const byId = (id: string) => props.find((p) => p.id === id);

describe('views', () => {
  it('starts with one table of everything', () => {
    expect(viewsOf({})).toEqual([DEFAULT_VIEW]);
    const v = newView('v2', 'board', '', 'type');
    expect(v).toMatchObject({ name: 'Board', layout: 'board', group: 'type' });
    expect(putView([DEFAULT_VIEW], v).map((x) => x.id)).toEqual(['all', 'v2']);
    expect(putView([DEFAULT_VIEW, v], { ...v, name: 'By type' })[1].name).toBe('By type');
  });
  it('groups only by choices and tick boxes', () => {
    expect(groupable(props).map((p) => p.id)).toEqual(['type', 'for', 'been']);
  });
  it('offers filters that suit each type', () => {
    expect(opsFor('check')).toEqual(['checked', 'unchecked']);
    expect(opsFor('date')).toContain('before');
    expect(opsFor('multi')).toContain('has');
  });
});

describe('filters', () => {
  it('matches each kind of filter', () => {
    expect(matches(a, f(NAME_ID, 'contains', 'CAFE'), byId(NAME_ID))).toBe(true);
    expect(matches(a, f('type', 'is', 'Café'), byId('type'))).toBe(true);
    expect(matches(b, f('type', 'isNot', 'Café'), byId('type'))).toBe(true);
    expect(matches(b, f('for', 'has', 'Focus'), byId('for'))).toBe(true);
    expect(matches(a, f('for', 'hasNot', 'Focus'), byId('for'))).toBe(true);
    expect(matches(c, f('stars', 'gt', 2), byId('stars'))).toBe(true);
    expect(matches(c, f('stars', 'lt', 2), byId('stars'))).toBe(false);
    expect(matches(b, f('day', 'before', '2026-02-01'), byId('day'))).toBe(true);
    expect(matches(a, f('day', 'after', '2026-02-01'), byId('day'))).toBe(true);
    expect(matches(a, f('day', 'eq', '2026-03-01'), byId('day'))).toBe(true);
    expect(matches(a, f('been', 'checked'), byId('been'))).toBe(true);
    expect(matches(b, f('been', 'unchecked'), byId('been'))).toBe(true);
    expect(matches(d, f('type', 'empty'), byId('type'))).toBe(true);
    expect(matches(b, f('near', 'has', 'Sample café'), byId('near'))).toBe(true);
  });
  it('lets everything through while a filter waits for its value, or when its property has gone', () => {
    expect(matches(d, f('type', 'is', null), byId('type'))).toBe(true);
    expect(matches(d, f('gone', 'is', 'x'), undefined)).toBe(true);
  });
  it('keeps only records that meet every filter', () => {
    const v = view({ filters: [f('for', 'has', 'Calm'), f('stars', 'gt', 4)] });
    expect(applyView(all, v, props).map((r) => r.id)).toEqual(['Sample walk']);
  });
  it('describes a filter in words', () => {
    expect(filterWords(f('type', 'is', 'Café'), byId('type'))).toBe('Type is Café');
    expect(filterWords(f('day', 'before', '2026-02-01'), byId('day'))).toBe('Last went is before 1 Feb 2026');
    expect(filterWords(f('been', 'checked'), byId('been'))).toBe('Been is ticked');
    expect(filterWords(f('type', 'is', null), byId('type'))).toBe('Type is …');
  });
});

describe('sorting', () => {
  it('keeps the order things were added when there is no sort', () => {
    expect(applyView([d, c, b, a], DEFAULT_VIEW, props).map((r) => r.id)).toEqual(['Sample café', 'Sample walk', 'Another shop', 'Unsorted place']);
  });
  it('sorts numbers, names and dates, with empty values last either way', () => {
    expect(applyView(all, view({ sort: [{ prop: 'stars', desc: true }] }), props).map((r) => r.id)).toEqual(['Sample walk', 'Sample café', 'Another shop', 'Unsorted place']);
    expect(applyView(all, view({ sort: [{ prop: 'stars', desc: false }] }), props).map((r) => r.id)).toEqual(['Another shop', 'Sample café', 'Sample walk', 'Unsorted place']);
    expect(applyView(all, view({ sort: [{ prop: NAME_ID, desc: false }] }), props).map((r) => r.id)[0]).toBe('Another shop');
    expect(applyView(all, view({ sort: [{ prop: 'day', desc: false }] }), props).map((r) => r.id).slice(0, 2)).toEqual(['Sample walk', 'Sample café']);
  });
  it('sorts choices in your order, then by the next sort', () => {
    const e = rec('Second café', { type: 'Café', stars: 1 });
    const v = view({ sort: [{ prop: 'type', desc: false }, { prop: 'stars', desc: false }] });
    expect(applyView([...all, e], v, props).map((r) => r.id)).toEqual(['Second café', 'Sample café', 'Sample walk', 'Another shop', 'Unsorted place']);
  });
});

describe('groups', () => {
  it('has a group for each choice, in your order, then none', () => {
    const g = groupRecords(all, byId('type')!);
    expect(g.map((x) => [x.label, x.records.map((r) => r.id)])).toEqual([
      ['Café', ['Sample café']],
      ['Walk', ['Sample walk']],
      ['Shop', ['Another shop']],
      ['No type', ['Unsorted place']],
    ]);
  });
  it('puts a record with several choices in each, and keeps values no longer in the list', () => {
    const odd = rec('Odd one', { for: ['Sleep'] });
    const g = groupRecords([...all, odd], byId('for')!);
    expect(g.map((x) => [x.key, x.records.length])).toEqual([['Calm', 2], ['Focus', 1], ['Sleep', 1], ['', 2]]);
  });
  it('splits by a tick box', () => {
    expect(groupRecords(all, byId('been')!).map((x) => [x.label, x.records.length])).toEqual([['Been', 1], ['Not been', 3]]);
  });
  it('moves a record between groups', () => {
    expect(moveValue(byId('type')!, 'Café', 'Café', 'Walk')).toBe('Walk');
    expect(moveValue(byId('type')!, 'Café', 'Café', '')).toBeNull();
    expect(moveValue(byId('for')!, ['Calm', 'Focus'], 'Calm', 'Focus')).toEqual(['Focus']);
    expect(moveValue(byId('for')!, ['Calm'], 'Calm', '')).toBeNull();
    expect(moveValue(byId('for')!, null, '', 'Calm')).toEqual(['Calm']);
    expect(moveValue(byId('been')!, true, 'yes', 'no')).toBe(false);
  });
  it('starts a new record with what the view and group ask for', () => {
    const v = view({ filters: [f('been', 'checked'), f('for', 'has', 'Calm'), f('stars', 'gt', 3)] });
    expect(startValues(v, props, { prop: byId('type')!, key: 'Walk' })).toEqual({ been: true, for: ['Calm'], type: 'Walk' });
    expect(startValues(v, props, { prop: byId('for')!, key: 'Focus' })).toEqual({ been: true, for: ['Calm', 'Focus'] });
  });
});

describe('previews', () => {
  it('shows a few values under the name, leaving out the group', () => {
    expect(previewValues(a, props, () => undefined, 'type').map((x) => x.text)).toEqual(['Calm', '4 stars', '1 Mar 2026']);
  });
});

import { dateProps, linkedFrom, monthGrid, monthTitle, recordsByDay, shiftMonth } from '../src/collections/views';
import type { CollectionItem } from '../src/db/model';

describe('calendar', () => {
  it('names and moves months', () => {
    expect(monthTitle('2026-12')).toBe('December 2026');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(shiftMonth('2026-03', -15)).toBe('2024-12');
  });
  it('lays a month out in weeks starting on Monday', () => {
    const g = monthGrid('2026-12'); // 1 Dec 2026 is a Tuesday
    expect(g[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(g.flat().filter(Boolean)).toHaveLength(31);
    expect(g.every((w) => w.length === 7)).toBe(true);
    expect(monthGrid('2026-02')[0][6]).toBe('2026-02-01'); // a Sunday
  });
  it('puts records on their days and keeps the undated apart', () => {
    const { days, undated } = recordsByDay(all, 'day');
    expect(days.get('2026-03-01')?.map((r) => r.id)).toEqual(['Sample café']);
    expect(undated.map((r) => r.id)).toEqual(['Another shop', 'Unsorted place']);
    expect(dateProps(props).map((p) => p.id)).toEqual(['day']);
  });
});

describe('links both ways', () => {
  it('finds the records that link to one, by collection and property', () => {
    const col = { id: 'c1', kind: 'collection', title: 'Places', colour: 'sky', props, deleted: false } as unknown as CollectionItem;
    const gone = { ...rec('Gone', { near: ['Sample café'] }), deleted: true };
    const found = linkedFrom('Sample café', [...all, gone], [col]);
    expect(found.map((f) => [f.collection.title, f.prop.name, f.records.map((r) => r.id)])).toEqual([['Places', 'Near', ['Sample walk']]]);
    expect(linkedFrom('Another shop', all, [col])).toEqual([]);
  });
});
