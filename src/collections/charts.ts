// Charts of your own: what a chart draws from, and the numbers behind it.
// Pure, so it's tested with made-up records, books and films.

import type { BookItem, ChartItem, ChartSummary, ChartType, CollectionItem, CollectionProp, Draft, RecordItem, RecordValue, ShowItem } from '../db/model';
import { STATES } from '../library/library';
import { starsText } from '../library/stats';
import { FORMATS, WATCH_STATES } from '../media/media';
import { formatNumber, NAME_ID, shortDay } from './collections';
import { applyView, viewsOf } from './views';

/** The sources that aren't collections. */
export const BOOKS = 'books';
export const FILMS = 'films';

export const CHART_LABELS: Record<ChartType, string> = { bar: 'Bars', line: 'Line', ring: 'Ring', scatter: 'Scatter' };
export const CHART_TYPES = Object.keys(CHART_LABELS) as ChartType[];
export const SUMMARY_LABELS: Record<ChartSummary, string> = { count: 'Count', sum: 'Total', average: 'Average' };
export const SUMMARIES = Object.keys(SUMMARY_LABELS) as ChartSummary[];

/** At most this many groups are drawn for words and choices; the rest are added together. */
export const MAX_GROUPS = 12;
export const EVERYTHING_ELSE = 'Everything else';

/** One thing a chart counts (a record, a book or a film), with its values by field id. */
export interface ChartRow {
  id: string;
  title: string;
  values: Record<string, RecordValue>;
}

/** Where a chart's rows come from, and the fields it can use. */
export interface ChartSource {
  id: string;
  name: string; // "Places", "Books", "Films and series"
  unit: [string, string]; // what one row is called
  fields: CollectionProp[];
  rows: ChartRow[];
  nameOf: (id: string) => string | undefined; // names linked records
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

// ---------------------------------------------------------------- sources

export const BOOK_FIELDS: CollectionProp[] = [
  { id: NAME_ID, name: 'Title', type: 'text' },
  { id: 'authors', name: 'Author', type: 'multi' },
  { id: 'state', name: 'Reading state', type: 'select', options: STATES.map((s) => s.label) },
  { id: 'categories', name: 'Category', type: 'multi' },
  { id: 'series', name: 'Series', type: 'text' },
  { id: 'rating', name: 'Stars', type: 'rating' },
  { id: 'pages', name: 'Pages', type: 'number' },
  { id: 'year', name: 'Year published', type: 'number' },
  { id: 'started', name: 'Started', type: 'date' },
  { id: 'finished', name: 'Finished', type: 'date' },
];

/** Your books as chart rows. */
export function bookSource(books: BookItem[]): ChartSource {
  return {
    id: BOOKS,
    name: 'Books',
    unit: ['book', 'books'],
    fields: BOOK_FIELDS,
    nameOf: () => undefined,
    rows: books
      .filter((b) => !b.deleted)
      .map((b) => ({
        id: b.id,
        title: b.title,
        values: {
          authors: b.authors,
          state: STATES.find((s) => s.key === b.state)?.label ?? null,
          categories: b.categories,
          series: b.series ?? null,
          rating: b.rating,
          pages: b.pages,
          year: b.year,
          started: b.started,
          finished: b.finished,
        },
      })),
  };
}

export const FILM_FIELDS: CollectionProp[] = [
  { id: NAME_ID, name: 'Title', type: 'text' },
  { id: 'format', name: 'Film or series', type: 'select', options: FORMATS.map((f) => f.label) },
  { id: 'state', name: 'Watching state', type: 'select', options: WATCH_STATES.map((s) => s.label) },
  { id: 'genres', name: 'Genre', type: 'multi' },
  { id: 'feelings', name: 'Feeling', type: 'multi' },
  { id: 'where', name: 'Where watched', type: 'multi' },
  { id: 'rating', name: 'Stars', type: 'rating' },
  { id: 'year', name: 'Year released', type: 'number' },
  { id: 'runtime', name: 'Minutes', type: 'number' },
  { id: 'watches', name: 'Times watched', type: 'number' },
  { id: 'first', name: 'First watched', type: 'date' },
  { id: 'last', name: 'Last watched', type: 'date' },
];

/** Your films and series as chart rows. Times watched counts whole watches (episodes of a series count once per day). */
export function filmSource(shows: ShowItem[]): ChartSource {
  return {
    id: FILMS,
    name: 'Films and series',
    unit: ['film or series', 'films and series'],
    fields: FILM_FIELDS,
    nameOf: () => undefined,
    rows: shows
      .filter((s) => !s.deleted)
      .map((s) => {
        const days = s.watches.map((w) => w.day).filter(isDay).sort();
        const whole = s.watches.filter((w) => w.episode == null).length;
        const episodeDays = new Set(s.watches.filter((w) => w.episode != null).map((w) => w.day ?? w.id)).size;
        const where = [...new Set(s.watches.map((w) => w.where.trim()).filter(Boolean))];
        return {
          id: s.id,
          title: s.title,
          values: {
            format: s.format === 'series' ? 'Series' : 'Film',
            state: WATCH_STATES.find((x) => x.key === s.state)?.label ?? null,
            genres: s.genres ?? [],
            feelings: s.feelings,
            where,
            rating: s.rating,
            year: s.year,
            runtime: s.runtime ?? null,
            watches: whole + episodeDays || null,
            first: days[0] ?? null,
            last: days[days.length - 1] ?? null,
          },
        };
      }),
  };
}

/** A collection's records as chart rows, through one of its views' filters (or all of them). Photos and web addresses can't be charted. */
export function collectionSource(col: CollectionItem, records: RecordItem[], viewId: string | null, nameOf: (id: string) => string | undefined): ChartSource {
  const view = viewId ? viewsOf(col).find((v) => v.id === viewId) : undefined;
  const own = records.filter((r) => r.collection === col.id && !r.deleted);
  const shown = view ? applyView(own, view, col.props, nameOf) : own;
  return {
    id: col.id,
    name: col.title.trim() || 'Untitled collection',
    unit: ['record', 'records'],
    fields: col.props.filter((p) => p.type !== 'photo' && p.type !== 'url'),
    rows: shown.map((r) => ({ id: r.id, title: r.title, values: r.values })),
    nameOf,
  };
}

// ---------------------------------------------------------------- fields

const NUMERIC = new Set(['number', 'rating']);

/** Fields a chart of this type can group by (bar, line, ring) or plot across (scatter). */
export function xFields(fields: CollectionProp[], type: ChartType): CollectionProp[] {
  // A line runs along time first; a scatter across numbers first.
  if (type === 'line') return [...fields.filter((f) => f.type === 'date'), ...fields.filter((f) => NUMERIC.has(f.type))];
  if (type === 'scatter') return [...fields.filter((f) => NUMERIC.has(f.type)), ...fields.filter((f) => f.type === 'date')];
  return fields;
}

/** Fields that can be added up, averaged or plotted up a scatter. */
export function yFields(fields: CollectionProp[]): CollectionProp[] {
  return fields.filter((f) => NUMERIC.has(f.type));
}

/** A first chart for a source: bars counting the first choice, tick-box or date field (or the name). */
export function newChart(source: ChartSource, view: string | null = null): Draft<'chart'> {
  const pick = source.fields.find((f) => f.type === 'select' || f.type === 'multi') ?? source.fields.find((f) => f.type === 'check' || f.type === 'date') ?? source.fields[0];
  return { title: '', source: source.id, view, type: 'bar', x: pick?.id ?? NAME_ID, step: 'month', summary: 'count', y: null };
}

/** A chart's settings made to fit its type and source: fields that can't be used are swapped for ones that can. */
export function fitChart<C extends Pick<ChartItem, 'type' | 'x' | 'summary' | 'y'>>(chart: C, fields: CollectionProp[]): C {
  const xs = xFields(fields, chart.type);
  const ys = yFields(fields);
  const x = xs.some((f) => f.id === chart.x) ? chart.x : (xs[0]?.id ?? chart.x);
  if (chart.type === 'scatter') {
    const y = ys.find((f) => f.id === chart.y && f.id !== x)?.id ?? ys.find((f) => f.id !== x)?.id ?? ys[0]?.id ?? null;
    return { ...chart, x, y };
  }
  if (chart.summary === 'count') return { ...chart, x, y: null };
  const y = ys.some((f) => f.id === chart.y) ? chart.y : (ys[0]?.id ?? null);
  return y ? { ...chart, x, y } : { ...chart, x, summary: 'count', y: null };
}

/** Why a chart can't be drawn any more (a property it used was removed or changed), or null. */
export function chartProblem(chart: Pick<ChartItem, 'type' | 'x' | 'summary' | 'y'>, fields: CollectionProp[]): string | null {
  if (!xFields(fields, chart.type).some((f) => f.id === chart.x)) return 'A property this chart used was removed or changed. Edit the chart to choose another.';
  const needsY = chart.type === 'scatter' || chart.summary !== 'count';
  if (needsY && !yFields(fields).some((f) => f.id === chart.y)) return 'The number this chart used was removed or changed. Edit the chart to choose another.';
  return null;
}

// ---------------------------------------------------------------- the numbers

/** One bar, point or slice. */
export interface ChartPoint {
  key: string;
  label: string; // short, under a bar
  name: string; // in full, for the description and the key
  value: number | null; // null: an average with nothing to average
  count: number; // rows in it
  sum: number;
}

export interface ChartResult {
  points: ChartPoint[];
  rows: number; // rows looked at
  noGroup: number; // rows with nothing in the grouping field, left out
  noNumber: number; // rows with a group but no number to add up or average, left out
}

const valueOf = (row: ChartRow, field: CollectionProp): RecordValue | undefined => (field.id === NAME_ID ? row.title : row.values[field.id]);

function numberOf(row: ChartRow, field: CollectionProp): number | null {
  const v = valueOf(row, field);
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

interface Key {
  key: string;
  label: string;
  name: string;
}

function keysOf(row: ChartRow, field: CollectionProp, step: ChartItem['step'], nameOf: ChartSource['nameOf']): Key[] {
  const v = valueOf(row, field);
  switch (field.type) {
    case 'date':
      if (!isDay(v)) return [];
      return [dateKey(step === 'year' ? v.slice(0, 4) : v.slice(0, 7))];
    case 'check':
      return v === true ? [{ key: 'yes', label: 'Ticked', name: 'Ticked' }] : [{ key: 'no', label: 'Not ticked', name: 'Not ticked' }];
    case 'number':
      return typeof v === 'number' && Number.isFinite(v) ? [{ key: String(v), label: formatNumber(v), name: formatNumber(v) }] : [];
    case 'rating':
      return typeof v === 'number' && v > 0 ? [{ key: String(v), label: `${starsText(v)} ★`, name: `${starsText(v)} ${v === 1 ? 'star' : 'stars'}` }] : [];
    case 'multi':
    case 'link': {
      if (!Array.isArray(v)) return [];
      const seen = new Map<string, Key>();
      for (const item of v) {
        const text = field.type === 'link' ? (nameOf(item)?.trim() || 'Untitled') : item.trim();
        const key = field.type === 'link' ? item : text.toLocaleLowerCase('en-GB');
        if (text && !seen.has(key)) seen.set(key, { key, label: text, name: text });
      }
      return [...seen.values()];
    }
    default: {
      const text = typeof v === 'string' ? v.trim() : v == null ? '' : String(v);
      return text ? [{ key: text.toLocaleLowerCase('en-GB'), label: text, name: text }] : [];
    }
  }
}

/** '2026-03' → Mar, March 2026; '2026' → 2026. */
function dateKey(key: string): Key {
  if (key.length === 4) return { key, label: key, name: key };
  const m = Number(key.slice(5, 7)) - 1;
  return { key, label: MONTHS[m].slice(0, 3), name: `${MONTHS[m]} ${key.slice(0, 4)}` };
}

function nextKey(key: string): string {
  if (key.length === 4) return String(Number(key) + 1);
  const y = Number(key.slice(0, 4));
  const m = Number(key.slice(5, 7));
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

/**
 * The numbers behind a bar, line or ring chart: rows grouped by a field, then counted,
 * or a number field added up (sum) or averaged. A row in several groups (several choices
 * or links) counts in each. Dates run from the first to the last with empty months or
 * years in between; numbers and stars run low to high; choices keep their order; words
 * and links are most first, with the smallest added together past MAX_GROUPS.
 */
export function summarise(source: Pick<ChartSource, 'fields' | 'rows' | 'nameOf'>, chart: Pick<ChartItem, 'x' | 'step' | 'summary' | 'y'>): ChartResult {
  const xf = source.fields.find((f) => f.id === chart.x);
  const yf = chart.summary === 'count' ? undefined : yFields(source.fields).find((f) => f.id === chart.y);
  const summary: ChartSummary = yf ? chart.summary : 'count';
  const out: ChartResult = { points: [], rows: source.rows.length, noGroup: 0, noNumber: 0 };
  if (!xf) return out;

  const buckets = new Map<string, ChartPoint>();
  for (const row of source.rows) {
    const keys = keysOf(row, xf, chart.step, source.nameOf);
    if (!keys.length) {
      out.noGroup++;
      continue;
    }
    const n = yf ? numberOf(row, yf) : 0;
    if (n === null) {
      out.noNumber++;
      continue;
    }
    for (const k of keys) {
      const b = buckets.get(k.key) ?? { ...k, value: 0, count: 0, sum: 0 };
      b.count++;
      b.sum += n;
      buckets.set(k.key, b);
    }
  }

  let points = [...buckets.values()];
  if (xf.type === 'date' && points.length) {
    const keys = points.map((p) => p.key).sort();
    const filled: ChartPoint[] = [];
    for (let k = keys[0]; k <= keys[keys.length - 1]; k = nextKey(k)) filled.push(buckets.get(k) ?? { ...dateKey(k), value: 0, count: 0, sum: 0 });
    // Months over more than one year show the year too.
    if (chart.step === 'month' && keys[0].slice(0, 4) !== keys[keys.length - 1].slice(0, 4)) for (const p of filled) p.label = `${p.label} ’${p.key.slice(2, 4)}`;
    points = filled;
  } else if (NUMERIC.has(xf.type)) {
    points.sort((a, b) => Number(a.key) - Number(b.key));
  } else if (xf.type === 'check') {
    points.sort((a) => (a.key === 'yes' ? -1 : 1));
  } else if (xf.type === 'select' && xf.options) {
    const order = xf.options.map((o) => o.toLocaleLowerCase('en-GB'));
    const at = (k: string) => (order.indexOf(k) < 0 ? order.length : order.indexOf(k));
    points.sort((a, b) => at(a.key) - at(b.key) || a.name.localeCompare(b.name, 'en-GB'));
  } else {
    const size = (p: ChartPoint) => (summary === 'count' ? p.count : p.sum);
    points.sort((a, b) => size(b) - size(a) || a.name.localeCompare(b.name, 'en-GB'));
    if (points.length > MAX_GROUPS) {
      const rest = points.slice(MAX_GROUPS - 1);
      points = [...points.slice(0, MAX_GROUPS - 1), { key: '\u0000rest', label: EVERYTHING_ELSE, name: EVERYTHING_ELSE, value: 0, count: rest.reduce((t, p) => t + p.count, 0), sum: rest.reduce((t, p) => t + p.sum, 0) }];
    }
  }

  for (const p of points) p.value = summary === 'count' ? p.count : summary === 'sum' ? p.sum : p.count ? p.sum / p.count : null;
  out.points = points;
  return out;
}

export interface ScatterPoint {
  id: string;
  name: string;
  x: number; // a date is days since 1 January 1970
  y: number;
}

export interface ScatterResult {
  points: ScatterPoint[];
  rows: number;
  left: number; // rows missing either number
  dates: boolean; // across is a date
}

const dayNumber = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) / 86400000;

/** '2026-03-04' from a day number. */
export function dayFromNumber(n: number): string {
  return new Date(Math.round(n) * 86400000).toISOString().slice(0, 10);
}

/** One dot per row with both numbers (a date counts as a number across). */
export function scatter(source: Pick<ChartSource, 'fields' | 'rows'>, chart: Pick<ChartItem, 'x' | 'y'>): ScatterResult {
  const xf = source.fields.find((f) => f.id === chart.x);
  const yf = source.fields.find((f) => f.id === chart.y);
  const out: ScatterResult = { points: [], rows: source.rows.length, left: 0, dates: xf?.type === 'date' };
  if (!xf || !yf) return out;
  for (const row of source.rows) {
    const xv = valueOf(row, xf);
    const x = xf.type === 'date' ? (isDay(xv) ? dayNumber(xv) : null) : numberOf(row, xf);
    const y = numberOf(row, yf);
    if (x === null || y === null) out.left++;
    else out.points.push({ id: row.id, name: row.title.trim() || 'Untitled', x, y });
  }
  return out;
}

// ---------------------------------------------------------------- words

const plural = (n: number, unit: [string, string]) => `${n.toLocaleString('en-GB')} ${n === 1 ? unit[0] : unit[1]}`;
const fieldName = (fields: CollectionProp[], id: string | null) => fields.find((f) => f.id === id)?.name ?? 'a removed property';

/** A chart's title from what it shows, when you haven't named it: "Places by Type", "Average Stars by Genre". */
export function chartTitle(chart: Pick<ChartItem, 'title' | 'type' | 'x' | 'step' | 'summary' | 'y'>, source: Pick<ChartSource, 'name' | 'fields'>): string {
  if (chart.title.trim()) return chart.title.trim();
  const x = fieldName(source.fields, chart.x);
  const xf = source.fields.find((f) => f.id === chart.x);
  const by = xf?.type === 'date' ? `${x} (${chart.step === 'year' ? 'by year' : 'by month'})` : x;
  if (chart.type === 'scatter') return `${fieldName(source.fields, chart.y)} against ${x}`;
  if (chart.summary === 'count') return `${source.name} by ${by}`;
  return `${SUMMARY_LABELS[chart.summary]} ${fieldName(source.fields, chart.y)} by ${by}`;
}

/** A number as shown on a chart: whole, or to 1 decimal place for an average. */
export function chartNumber(v: number | null, summary: ChartSummary): string {
  if (v === null) return '–';
  return summary === 'average' ? v.toLocaleString('en-GB', { maximumFractionDigits: 1 }) : formatNumber(v);
}

/** Each slice's share of the ring, in whole percent, adding up to 100 (the largest remainders round up). */
export function shares(values: number[]): number[] {
  const total = values.reduce((t, v) => t + Math.max(0, v), 0);
  if (!total) return values.map(() => 0);
  const raw = values.map((v) => (Math.max(0, v) / total) * 100);
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((t, v) => t + v, 0);
  const order = raw.map((v, i) => ({ i, r: v - Math.floor(v) })).sort((a, b) => b.r - a.r);
  for (const { i } of order) {
    if (left <= 0) break;
    if (raw[i] > 0) {
      out[i]++;
      left--;
    }
  }
  return out;
}

/** What a bar, line or ring chart shows, in words, for screen readers and as its caption. */
export function describeChart(chart: Pick<ChartItem, 'type' | 'x' | 'summary' | 'y'>, source: Pick<ChartSource, 'unit' | 'fields'>, result: ChartResult): string {
  const pts = result.points.filter((p) => chart.type !== 'ring' || (p.value ?? 0) > 0);
  if (!pts.length) return `Nothing to show yet.${leftOut(chart, source, result)}`;
  const pct = chart.type === 'ring' ? shares(pts.map((p) => p.value ?? 0)) : [];
  const what = (p: ChartPoint, i: number) => {
    const v = chart.summary === 'count' ? plural(p.count, source.unit) : `${chart.summary === 'sum' ? 'total' : 'average'} ${chartNumber(p.value, chart.summary)}`;
    const share = chart.type === 'ring' ? ` (${pct[i]}%)` : '';
    const from = chart.summary === 'average' && p.value !== null ? ` from ${plural(p.count, source.unit)}` : '';
    return `${p.name}: ${p.value === null ? `no ${source.unit[1]}` : v}${share}${from}`;
  };
  return `${pts.map(what).join('; ')}.${leftOut(chart, source, result)}`;
}

/** The note under a chart about what it leaves out. */
export function leftOut(chart: Pick<ChartItem, 'x' | 'y'>, source: Pick<ChartSource, 'unit' | 'fields'>, result: Pick<ChartResult, 'noGroup' | 'noNumber'>): string {
  const parts: string[] = [];
  if (result.noGroup) parts.push(`${plural(result.noGroup, source.unit)} with no ${fieldName(source.fields, chart.x)}`);
  if (result.noNumber) parts.push(`${plural(result.noNumber, source.unit)} with no ${fieldName(source.fields, chart.y)}`);
  return parts.length ? ` Not counted: ${parts.join(', and ')}.` : '';
}

/** What a scatter shows, in words. */
export function describeScatter(chart: Pick<ChartItem, 'x' | 'y'>, source: Pick<ChartSource, 'unit' | 'fields'>, result: ScatterResult): string {
  const x = fieldName(source.fields, chart.x);
  const y = fieldName(source.fields, chart.y);
  const left = result.left ? ` Not shown: ${plural(result.left, source.unit)} without both.` : '';
  if (!result.points.length) return `Nothing to show yet.${left}`;
  const xs = result.points.map((p) => p.x);
  const ys = result.points.map((p) => p.y);
  const show = (n: number) => (result.dates ? shortDay(dayFromNumber(n)) : formatNumber(n));
  const range = (lo: number, hi: number, f: (n: number) => string) => (lo === hi ? f(lo) : `${f(lo)} to ${f(hi)}`);
  return `${plural(result.points.length, source.unit)}, ${y} ${range(Math.min(...ys), Math.max(...ys), formatNumber)} against ${x} ${range(Math.min(...xs), Math.max(...xs), show)}.${left}`;
}
