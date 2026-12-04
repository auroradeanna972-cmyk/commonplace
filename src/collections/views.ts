// Views of a collection: which records show (filters), in what order (sorts) and
// in which groups (a choice, several choices or a tick box). Kept apart from the
// screens so they can be tested.

import type { CollectionItem, CollectionProp, CollectionView, FilterOp, PropType, RecordItem, RecordValue, ViewFilter, ViewLayout } from '../db/model';
import { byOrder, isEmpty, NAME_ID, recordName, shortDay, showValue } from './collections';

export const LAYOUT_LABELS: Record<ViewLayout, string> = { table: 'Table', list: 'List', gallery: 'Gallery', board: 'Board', calendar: 'Calendar', shelf: 'Shelf' };
export const LAYOUTS = Object.keys(LAYOUT_LABELS) as ViewLayout[];

export const DEFAULT_VIEW: CollectionView = { id: 'all', name: 'All', layout: 'table', filters: [], sort: [], group: null };

/** A collection's views; one table of everything until you make your own. */
export function viewsOf(col: Pick<CollectionItem, 'views'>): CollectionView[] {
  return col.views?.length ? col.views : [DEFAULT_VIEW];
}

export function newView(id: string, layout: ViewLayout, name?: string, group: string | null = null): CollectionView {
  return { id, name: name?.trim() || LAYOUT_LABELS[layout], layout, filters: [], sort: [], group };
}

/** The views with one changed (or added at the end). */
export function putView(views: CollectionView[], view: CollectionView): CollectionView[] {
  return views.some((v) => v.id === view.id) ? views.map((v) => (v.id === view.id ? view : v)) : [...views, view];
}

/** Properties a view can group by. */
export function groupable(props: CollectionProp[]): CollectionProp[] {
  return props.filter((p) => p.type === 'select' || p.type === 'multi' || p.type === 'check');
}

/** What each type of property can be filtered by, in words. */
export const OP_LABELS: Record<FilterOp, string> = {
  contains: 'contains',
  is: 'is',
  isNot: 'is not',
  has: 'includes',
  hasNot: 'doesn’t include',
  eq: 'is',
  gt: 'is more than',
  lt: 'is less than',
  before: 'is before',
  after: 'is after',
  checked: 'is ticked',
  unchecked: 'isn’t ticked',
  empty: 'is empty',
  notEmpty: 'isn’t empty',
};

export function opsFor(type: PropType): FilterOp[] {
  switch (type) {
    case 'text':
    case 'url':
      return ['contains', 'empty', 'notEmpty'];
    case 'number':
    case 'rating':
      return ['eq', 'gt', 'lt', 'empty', 'notEmpty'];
    case 'date':
      return ['eq', 'before', 'after', 'empty', 'notEmpty'];
    case 'select':
      return ['is', 'isNot', 'empty', 'notEmpty'];
    case 'multi':
    case 'link':
      return ['has', 'hasNot', 'empty', 'notEmpty'];
    case 'check':
      return ['checked', 'unchecked'];
    case 'photo':
      return ['empty', 'notEmpty'];
  }
}

/** Whether a filter needs something to compare with. */
export function needsValue(op: FilterOp): boolean {
  return !['checked', 'unchecked', 'empty', 'notEmpty'].includes(op);
}

function fold(s: string): string {
  return s.toLocaleLowerCase('en-GB').normalize('NFKD').replace(/[̀-ͯ]/g, '');
}

function valueOf(r: RecordItem, prop: CollectionProp): RecordValue | undefined {
  return prop.id === NAME_ID ? r.title : r.values[prop.id];
}

/** Whether a record meets one filter. A filter still waiting for its value lets everything through. */
export function matches(r: RecordItem, f: ViewFilter, prop: CollectionProp | undefined): boolean {
  if (!prop) return true; // its property was deleted
  const v = valueOf(r, prop);
  if (f.op === 'empty') return isEmpty(v ?? null);
  if (f.op === 'notEmpty') return !isEmpty(v ?? null);
  if (f.op === 'checked') return v === true;
  if (f.op === 'unchecked') return v !== true;
  if (f.value === null || f.value === '') return true;
  const want = f.value;
  switch (f.op) {
    case 'contains':
      return typeof v === 'string' && fold(v).includes(fold(String(want)));
    case 'is':
      return v === want;
    case 'isNot':
      return v !== want;
    case 'has':
      return Array.isArray(v) && v.includes(String(want));
    case 'hasNot':
      return !Array.isArray(v) || !v.includes(String(want));
    case 'eq':
      return prop.type === 'date' ? v === want : typeof v === 'number' && v === Number(want);
    case 'gt':
      return typeof v === 'number' && v > Number(want);
    case 'lt':
      return typeof v === 'number' && v < Number(want);
    case 'before':
      return typeof v === 'string' && v < String(want);
    case 'after':
      return typeof v === 'string' && v > String(want);
  }
  return true;
}

/** Compares two values of a property; empty values always go last, whichever way round. */
function compare(prop: CollectionProp, a: RecordValue | undefined, b: RecordValue | undefined, titleOf: (id: string) => string | undefined): number {
  const ea = isEmpty(a ?? null);
  const eb = isEmpty(b ?? null);
  if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (prop.type === 'check') return (a === true ? 0 : 1) - (b === true ? 0 : 1);
  if (prop.type === 'select' && prop.options?.length) {
    const ia = prop.options.indexOf(String(a));
    const ib = prop.options.indexOf(String(b));
    if (ia >= 0 && ib >= 0) return ia - ib;
  }
  const sa = prop.type === 'date' ? String(a) : showValue(prop, a ?? null, titleOf);
  const sb = prop.type === 'date' ? String(b) : showValue(prop, b ?? null, titleOf);
  return sa.localeCompare(sb, 'en-GB', { numeric: true, sensitivity: 'base' });
}

/** The records a view shows, in its order (the order they were added when it has no sort). */
export function applyView(records: RecordItem[], view: CollectionView, props: CollectionProp[], titleOf: (id: string) => string | undefined = () => undefined): RecordItem[] {
  const byId = new Map(props.map((p) => [p.id, p]));
  const shown = byOrder(records).filter((r) => view.filters.every((f) => matches(r, f, byId.get(f.prop))));
  const sorts = view.sort.filter((s) => byId.has(s.prop));
  if (!sorts.length) return shown;
  return shown
    .map((r, i) => ({ r, i }))
    .sort((x, y) => {
      for (const s of sorts) {
        const p = byId.get(s.prop)!;
        const va = valueOf(x.r, p);
        const vb = valueOf(y.r, p);
        const c = compare(p, va, vb, titleOf);
        if (c && !isEmpty(va ?? null) && !isEmpty(vb ?? null)) return s.desc ? -c : c;
        if (c) return c; // empties last either way
      }
      return x.i - y.i;
    })
    .map((x) => x.r);
}

export interface Group {
  key: string; // the choice, 'yes' / 'no' for a tick box, or '' for none
  label: string;
  records: RecordItem[];
}

/** Records split by a property: one group per choice (in your order, empty ones too), then "No …". A record with several choices is in each. */
export function groupRecords(records: RecordItem[], prop: CollectionProp): Group[] {
  if (prop.type === 'check') {
    return [
      { key: 'yes', label: prop.name, records: records.filter((r) => r.values[prop.id] === true) },
      { key: 'no', label: `Not ${prop.name.toLocaleLowerCase('en-GB')}`, records: records.filter((r) => r.values[prop.id] !== true) },
    ];
  }
  const options = [...(prop.options ?? [])];
  // Values no longer in the list still get a group.
  for (const r of records) {
    const v = r.values[prop.id];
    for (const o of Array.isArray(v) ? v : typeof v === 'string' ? [v] : []) if (!options.includes(o)) options.push(o);
  }
  const groups: Group[] = options.map((o) => ({ key: o, label: o, records: [] }));
  const none: Group = { key: '', label: `No ${prop.name.toLocaleLowerCase('en-GB')}`, records: [] };
  for (const r of records) {
    const v = r.values[prop.id];
    const list = Array.isArray(v) ? v : typeof v === 'string' && v ? [v] : [];
    if (!list.length) none.records.push(r);
    for (const o of list) groups.find((g) => g.key === o)?.records.push(r);
  }
  return [...groups, none];
}

/** The value a record gets when it's moved from one group to another. */
export function moveValue(prop: CollectionProp, value: RecordValue | undefined, from: string, to: string): RecordValue {
  if (prop.type === 'check') return to === 'yes';
  if (prop.type === 'multi') {
    const list = (Array.isArray(value) ? value : []).filter((x) => x !== from);
    return to ? [...new Set([...list, to])] : list.length ? list : null;
  }
  return to || null;
}

/** The values a new record starts with when it's added in a group, or in a view whose filters ask for something. */
export function startValues(view: CollectionView, props: CollectionProp[], group?: { prop: CollectionProp; key: string }): Record<string, RecordValue> {
  const out: Record<string, RecordValue> = {};
  const byId = new Map(props.map((p) => [p.id, p]));
  for (const f of view.filters) {
    const p = byId.get(f.prop);
    if (!p || p.id === NAME_ID) continue;
    if (f.op === 'checked') out[p.id] = true;
    else if (f.op === 'is' && typeof f.value === 'string' && f.value) out[p.id] = f.value;
    else if (f.op === 'has' && typeof f.value === 'string' && f.value) out[p.id] = [...((out[p.id] as string[] | undefined) ?? []), f.value];
  }
  if (group && group.key) out[group.prop.id] = moveValue(group.prop, out[group.prop.id], '', group.key);
  return out;
}

/** A filter in words, for its chip: "Type is Café". */
export function filterWords(f: ViewFilter, prop: CollectionProp | undefined, titleOf: (id: string) => string | undefined = () => undefined): string {
  if (!prop) return 'A deleted property';
  const op = OP_LABELS[f.op];
  if (!needsValue(f.op)) return `${prop.name} ${op}`;
  if (f.value === null || f.value === '') return `${prop.name} ${op} …`;
  const v = prop.type === 'date' ? shortDay(String(f.value)) : prop.type === 'link' ? (titleOf(String(f.value)) ?? 'a deleted record') : prop.type === 'rating' ? `${f.value} ${f.value === 1 ? 'star' : 'stars'}` : String(f.value);
  return `${prop.name} ${op} ${v}`;
}

/** The few values a list row or a gallery card shows under the name. */
export function previewValues(r: RecordItem, props: CollectionProp[], titleOf: (id: string) => string | undefined, skip: string | null = null, max = 3): { prop: CollectionProp; text: string }[] {
  const out: { prop: CollectionProp; text: string }[] = [];
  for (const p of props) {
    if (p.id === NAME_ID || p.id === skip || p.type === 'check' || p.type === 'photo') continue;
    const text = showValue(p, r.values[p.id], titleOf);
    if (text) out.push({ prop: p, text });
    if (out.length >= max) break;
  }
  return out;
}

export { recordName };

// ---- calendar ----

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Date properties a calendar can use. */
export function dateProps(props: CollectionProp[]): CollectionProp[] {
  return props.filter((p) => p.type === 'date');
}

/** '2026-12' → 'December 2026'. */
export function monthTitle(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

/** '2026-12' moved on (or back) by some months. */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number);
  const total = y * 12 + (m - 1) + by;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

/** A month as weeks, Monday first; days outside the month are null. */
export function monthGrid(month: string): (string | null)[][] {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // Monday = 0
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)];
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** Records by the day in a date property (in the order given), and the ones with no date. */
export function recordsByDay(records: RecordItem[], propId: string): { days: Map<string, RecordItem[]>; undated: RecordItem[] } {
  const days = new Map<string, RecordItem[]>();
  const undated: RecordItem[] = [];
  for (const r of records) {
    const v = r.values[propId];
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) days.set(v, [...(days.get(v) ?? []), r]);
    else undated.push(r);
  }
  return { days, undated };
}

// ---- links both ways ----

export interface LinkedFrom {
  collection: CollectionItem;
  prop: CollectionProp;
  records: RecordItem[];
}

/** The records whose link properties point at a record, by collection and property. */
export function linkedFrom(id: string, records: RecordItem[], collections: CollectionItem[]): LinkedFrom[] {
  const out: LinkedFrom[] = [];
  for (const c of collections) {
    if (c.deleted) continue;
    for (const p of c.props) {
      if (p.type !== 'link') continue;
      const from = byOrder(records.filter((r) => !r.deleted && r.collection === c.id && r.id !== id && Array.isArray(r.values[p.id]) && (r.values[p.id] as string[]).includes(id)));
      if (from.length) out.push({ collection: c, prop: p, records: from });
    }
  }
  return out;
}
