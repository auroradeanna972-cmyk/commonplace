import { describe, expect, it } from 'vitest';
import { bookSource, chartProblem, chartTitle, collectionSource, describeChart, describeScatter, EVERYTHING_ELSE, filmSource, fitChart, MAX_GROUPS, newChart, scatter, shares, summarise, type ChartSource } from '../src/collections/charts';
import { NAME_ID } from '../src/collections/collections';
import type { BookItem, ChartItem, CollectionItem, CollectionProp, RecordItem, ShowItem } from '../src/db/model';

// Made-up sample data only.
const props: CollectionProp[] = [
  { id: NAME_ID, name: 'Name', type: 'text' },
  { id: 'type', name: 'Type', type: 'select', options: ['Walk', 'Café', 'Shop'] },
  { id: 'for', name: 'For', type: 'multi', options: [] },
  { id: 'been', name: 'Been', type: 'check' },
  { id: 'stars', name: 'Rating', type: 'rating' },
  { id: 'visits', name: 'Visits', type: 'number' },
  { id: 'day', name: 'Last went', type: 'date' },
  { id: 'near', name: 'Near', type: 'link', target: 'c1' },
  { id: 'pic', name: 'Photo', type: 'photo' },
];

let order = 0;
const rec = (title: string, values: RecordItem['values'] = {}): RecordItem => ({
  id: title, kind: 'record', created: 1, updated: 1, deleted: false, source: 'app', refs: [],
  collection: 'c1', title, values, doc: null, text: '', links: [], related: [], order: ++order,
});

const records = [
  rec('Sample café', { type: 'Café', stars: 4, visits: 3, day: '2026-03-01', been: true, for: ['Calm'] }),
  rec('Sample walk', { type: 'Walk', stars: 5, visits: 6, day: '2026-01-15', for: ['Calm', 'Focus', 'calm'], near: ['Sample café'] }),
  rec('Another café', { type: 'Café', stars: 3, day: '2026-03-20', been: true }),
  rec('Sample shop', { type: 'Shop', visits: 1 }),
  rec('Unsorted place'),
];

const col: CollectionItem = {
  id: 'c1', kind: 'collection', created: 1, updated: 1, deleted: false, source: 'app', refs: [], title: 'Sample places', colour: 'sky', props,
  views: [{ id: 'all', name: 'All', layout: 'table', filters: [], sort: [], group: null }, { id: 'been', name: 'Been', layout: 'table', filters: [{ id: 'f', prop: 'been', op: 'checked', value: null }], sort: [], group: null }],
};
const src: ChartSource = collectionSource(col, records, null, (id) => records.find((r) => r.id === id)?.title);
const chart = (over: Partial<ChartItem>) => ({ title: '', type: 'bar' as const, x: 'type', step: 'month' as const, summary: 'count' as const, y: null, ...over });
const vals = (c: Partial<ChartItem>) => summarise(src, chart(c)).points.map((p) => [p.name, p.value]);

describe('chart sources', () => {
  it('uses the view’s filters and leaves out photos', () => {
    expect(collectionSource(col, records, 'been', () => undefined).rows.map((r) => r.id)).toEqual(['Sample café', 'Another café']);
    expect(src.fields.some((f) => f.type === 'photo')).toBe(false);
    expect(collectionSource(col, records, 'gone', () => undefined).rows).toHaveLength(5);
  });

  it('turns books and films into rows', () => {
    const book = { id: 'b1', kind: 'book', deleted: false, title: 'Sample book', authors: ['A. Writer'], state: 'read', categories: ['fantasy'], rating: 4, pages: 300, year: 2020, started: null, finished: '2026-02-03' } as unknown as BookItem;
    const b = bookSource([book, { ...book, id: 'b2', deleted: true }]);
    expect(b.rows).toHaveLength(1);
    expect(b.rows[0].values.state).toBe('Read');
    const show = {
      id: 's1', kind: 'show', deleted: false, title: 'Sample series', format: 'series', state: 'watched', rating: null, feelings: [], genres: ['Drama'],
      watches: [
        { id: 'w1', day: '2026-01-02', where: 'Netflix', with: '', season: 1, episode: 1 },
        { id: 'w2', day: '2026-01-02', where: 'Netflix', with: '', season: 1, episode: 2 },
        { id: 'w3', day: '2025-12-30', where: ' At home ', with: '' },
      ],
    } as unknown as ShowItem;
    const v = filmSource([show]).rows[0].values;
    expect(v.watches).toBe(2); // one whole watch, and one day of episodes
    expect(v.first).toBe('2025-12-30');
    expect(v.last).toBe('2026-01-02');
    expect(v.where).toEqual(['Netflix', 'At home']);
    expect(v.format).toBe('Series');
  });
});

describe('summarise', () => {
  it('counts by a choice in the choices’ own order', () => {
    expect(vals({})).toEqual([['Walk', 1], ['Café', 2], ['Shop', 1]]);
    const r = summarise(src, chart({}));
    expect(r.noGroup).toBe(1);
    expect(r.rows).toBe(5);
  });

  it('adds up and averages a number, leaving out rows without one', () => {
    expect(vals({ summary: 'sum', y: 'visits' })).toEqual([['Walk', 6], ['Café', 3], ['Shop', 1]]);
    const avg = summarise(src, chart({ summary: 'average', y: 'stars' }));
    expect(avg.points.map((p) => [p.name, p.value])).toEqual([['Walk', 5], ['Café', 3.5]]);
    expect(avg.noNumber).toBe(1); // the shop has no rating
    expect(avg.noGroup).toBe(1);
  });

  it('falls back to a count when the number is missing', () => {
    expect(vals({ summary: 'sum', y: 'gone' })).toEqual(vals({}));
  });

  it('counts a row once in each of its choices, ignoring capitals and repeats', () => {
    expect(vals({ x: 'for' })).toEqual([['Calm', 2], ['Focus', 1]]);
  });

  it('names links and counts tick boxes both ways', () => {
    expect(vals({ x: 'near' })).toEqual([['Sample café', 1]]);
    expect(vals({ x: 'been' })).toEqual([['Ticked', 2], ['Not ticked', 3]]);
  });

  it('runs dates from first to last with the empty months between', () => {
    const r = summarise(src, chart({ x: 'day' }));
    expect(r.points.map((p) => [p.label, p.name, p.value])).toEqual([
      ['Jan', 'January 2026', 1],
      ['Feb', 'February 2026', 0],
      ['Mar', 'March 2026', 2],
    ]);
    expect(r.noGroup).toBe(2);
  });

  it('shows the year on months that cross a year, and groups by year', () => {
    const rows = [rec('x', { day: '2025-12-01' }), rec('y', { day: '2026-01-31' })];
    const s = { ...src, rows };
    expect(summarise(s, chart({ x: 'day' })).points.map((p) => p.label)).toEqual(['Dec ’25', 'Jan ’26']);
    expect(summarise({ ...s, rows: [...rows, rec('z', { day: '2028-05-05' })] }, chart({ x: 'day', step: 'year' })).points.map((p) => [p.name, p.value])).toEqual([['2025', 1], ['2026', 1], ['2027', 0], ['2028', 1]]);
  });

  it('leaves an empty month’s average empty, not zero', () => {
    const r = summarise(src, chart({ x: 'day', summary: 'average', y: 'stars' }));
    expect(r.points.map((p) => p.value)).toEqual([5, null, 3.5]);
  });

  it('runs stars and numbers low to high', () => {
    expect(vals({ x: 'stars' })).toEqual([['3 stars', 1], ['4 stars', 1], ['5 stars', 1]]);
    expect(vals({ x: 'visits' })).toEqual([['1', 1], ['3', 1], ['6', 1]]);
  });

  it('adds the smallest groups of words together past the limit', () => {
    const many = Array.from({ length: 20 }, (_, i) => rec(`r${i}`, { for: [`tag ${String(i % 15).padStart(2, '0')}`] }));
    const r = summarise({ ...src, rows: many }, chart({ x: 'for' }));
    expect(r.points).toHaveLength(MAX_GROUPS);
    expect(r.points.slice(0, 5).every((p) => p.value === 2)).toBe(true);
    expect(r.points[MAX_GROUPS - 1].name).toBe(EVERYTHING_ELSE);
    expect(r.points.reduce((t, p) => t + (p.value ?? 0), 0)).toBe(20);
  });
});

describe('scatter', () => {
  it('plots rows with both numbers, a date across as days', () => {
    const r = scatter(src, { x: 'stars', y: 'visits' });
    expect(r.points.map((p) => [p.name, p.x, p.y])).toEqual([['Sample café', 4, 3], ['Sample walk', 5, 6]]);
    expect(r.left).toBe(3);
    const d = scatter(src, { x: 'day', y: 'stars' });
    expect(d.dates).toBe(true);
    expect(d.points[0].x - d.points[1].x).toBe(16 + 28 + 1); // 15 January to 1 March
  });
});

describe('fitting and words', () => {
  it('starts on the first choice field', () => {
    expect(newChart(src)).toMatchObject({ source: 'c1', type: 'bar', x: 'type', summary: 'count', y: null });
  });

  it('fits fields to the chart type', () => {
    expect(fitChart(chart({ type: 'line' }), src.fields)).toMatchObject({ x: 'day' });
    expect(fitChart(chart({ type: 'scatter' }), src.fields)).toMatchObject({ x: 'stars', y: 'visits' });
    expect(fitChart(chart({ summary: 'sum' }), src.fields)).toMatchObject({ y: 'stars' });
    expect(fitChart(chart({ summary: 'sum' }), props.filter((p) => p.type === 'text'))).toMatchObject({ summary: 'count', y: null });
  });

  it('says when a property it used has gone', () => {
    expect(chartProblem(chart({}), src.fields)).toBeNull();
    expect(chartProblem(chart({ x: 'gone' }), src.fields)).toMatch(/removed/);
    expect(chartProblem(chart({ summary: 'average', y: 'gone' }), src.fields)).toMatch(/number/);
  });

  it('words a title', () => {
    expect(chartTitle(chart({}), src)).toBe('Sample places by Type');
    expect(chartTitle(chart({ x: 'day', step: 'year' }), src)).toBe('Sample places by Last went (by year)');
    expect(chartTitle(chart({ summary: 'average', y: 'stars' }), src)).toBe('Average Rating by Type');
    expect(chartTitle(chart({ type: 'scatter', x: 'stars', y: 'visits' }), src)).toBe('Visits against Rating');
    expect(chartTitle(chart({ title: '  Mine ' }), src)).toBe('Mine');
  });

  it('shares add up to 100', () => {
    expect(shares([1, 1, 1])).toEqual([34, 33, 33]);
    expect(shares([2, 0])).toEqual([100, 0]);
    expect(shares([0, 0])).toEqual([0, 0]);
  });

  it('describes a chart in words, with what it leaves out', () => {
    expect(describeChart(chart({}), src, summarise(src, chart({})))).toBe('Walk: 1 record; Café: 2 records; Shop: 1 record. Not counted: 1 record with no Type.');
    expect(describeChart(chart({ type: 'ring' }), src, summarise(src, chart({})))).toBe('Walk: 1 record (25%); Café: 2 records (50%); Shop: 1 record (25%). Not counted: 1 record with no Type.');
    const avg = chart({ summary: 'average', y: 'stars', x: 'day' });
    expect(describeChart(avg, src, summarise(src, avg))).toBe('January 2026: average 5 from 1 record; February 2026: no records; March 2026: average 3.5 from 2 records. Not counted: 2 records with no Last went.');
    const byType = chart({ summary: 'average', y: 'stars' });
    expect(describeChart(byType, src, summarise(src, byType))).toMatch(/Not counted: 1 record with no Type, and 1 record with no Rating.$/);
    expect(describeScatter({ x: 'stars', y: 'visits' }, src, scatter(src, { x: 'stars', y: 'visits' }))).toBe('2 records, Visits 3 to 6 against Rating 4 to 5. Not shown: 3 records without both.');
  });
});
