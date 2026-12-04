// Collections: tables of your own (Places, Plants, Crystals…). Kept apart from the
// screens so the rules can be tested: making a collection, setting and showing values,
// and changing a property's choices or type without losing what's typed.

import type { CollectionProp, CoverColour, Draft, PropType, RecordItem, RecordValue } from '../db/model';
import { ratingWords } from '../library/library';

export const NAME_ID = 'name';

export const TYPE_LABELS: Record<PropType, string> = {
  text: 'Text',
  number: 'Number',
  date: 'Date',
  select: 'Choice',
  multi: 'Several choices',
  check: 'Tick box',
  rating: 'Stars',
  url: 'Web address',
  link: 'Link to a collection',
  photo: 'Photo',
};

export const PROP_TYPES = Object.keys(TYPE_LABELS) as PropType[];

export const COLLECTION_COLOURS: CoverColour[] = ['sage', 'violet', 'apricot', 'rose', 'sky'];

type PropDraft = Omit<CollectionProp, 'id'>;

export interface Starter {
  key: string;
  title: string;
  colour: CoverColour;
  blurb: string;
  props: PropDraft[]; // after the name
}

export const STARTERS: Starter[] = [
  {
    key: 'places',
    title: 'Places',
    colour: 'sky',
    blurb: 'Cafés, walks and places to go back to',
    props: [
      { name: 'Type', type: 'select', options: ['Café', 'Restaurant', 'Shop', 'Walk', 'Museum', 'Other'] },
      { name: 'Area', type: 'text' },
      { name: 'Been', type: 'check' },
      { name: 'Rating', type: 'rating' },
      { name: 'Last went', type: 'date' },
      { name: 'Website', type: 'url' },
    ],
  },
  {
    key: 'plants',
    title: 'Plants',
    colour: 'sage',
    blurb: 'What each likes and when it was last watered',
    props: [
      { name: 'Also called', type: 'text' },
      { name: 'Where', type: 'select', options: ['Windowsill', 'Bedroom', 'Kitchen', 'Bathroom', 'Garden'] },
      { name: 'Light', type: 'select', options: ['Bright', 'Bright, indirect', 'Shade'] },
      { name: 'Watering', type: 'select', options: ['Weekly', 'Fortnightly', 'When dry'] },
      { name: 'Last watered', type: 'date' },
      { name: 'Got it', type: 'date' },
    ],
  },
  {
    key: 'crystals',
    title: 'Crystals',
    colour: 'violet',
    blurb: 'Each stone, what it means to you and where it came from',
    props: [
      { name: 'Colour', type: 'text' },
      { name: 'For', type: 'multi', options: ['Calm', 'Focus', 'Protection', 'Sleep', 'Love', 'Energy'] },
      { name: 'Where from', type: 'text' },
      { name: 'Got it', type: 'date' },
      { name: 'Price', type: 'number' },
    ],
  },
  {
    key: 'study',
    title: 'Study topics',
    colour: 'apricot',
    blurb: 'What you’re learning, how sure you feel and when to look again',
    props: [
      { name: 'Subject', type: 'select', options: [] },
      { name: 'Stage', type: 'select', options: ['To start', 'Learning', 'Revising', 'Done'] },
      { name: 'Confidence', type: 'rating' },
      { name: 'Look again', type: 'date' },
      { name: 'Source', type: 'url' },
    ],
  },
];

/** A new collection, empty or from a starter. `makeId` gives property ids. */
export function newCollection(starter: Starter | null, makeId: () => string, title?: string): Draft<'collection'> {
  return {
    title: title ?? starter?.title ?? '',
    colour: starter?.colour ?? 'sage',
    props: [{ id: NAME_ID, name: 'Name', type: 'text' }, ...(starter?.props ?? [{ name: 'Notes', type: 'text' as const }]).map((p) => ({ ...p, ...(p.options ? { options: [...p.options] } : {}), id: makeId() }))],
  };
}

export function newRecord(collection: string, title = '', order = Date.now()): Draft<'record'> {
  return { collection, title, values: {}, doc: null, text: '', links: [], related: [], order };
}

/** The records a record's link properties point at. */
export function relatedOf(props: CollectionProp[], values: Record<string, RecordValue>): string[] {
  const out = new Set<string>();
  for (const p of props) {
    const v = values[p.id];
    if (p.type === 'link' && Array.isArray(v)) v.forEach((id) => out.add(id));
  }
  return [...out];
}

/** The change to save when one value is set (the name is the record's title). Empty values are left out. */
export function setValue(props: CollectionProp[], record: Pick<RecordItem, 'values'>, propId: string, value: RecordValue): Partial<RecordItem> {
  if (propId === NAME_ID) return { title: typeof value === 'string' ? value : String(value ?? '') };
  const values = { ...record.values };
  if (isEmpty(value)) delete values[propId];
  else values[propId] = value;
  return { values, related: relatedOf(props, values) };
}

export function isEmpty(v: RecordValue | undefined): boolean {
  return v === null || v === undefined || v === '' || v === false || (Array.isArray(v) && !v.length);
}

/** '1,200.50', '£3', ' 7 ' → a number; anything else → null. */
export function parseNumber(input: string): number | null {
  const t = input.replace(/[£$€,\s]/g, '');
  if (!t || !/^-?\d*\.?\d+$/.test(t)) return null;
  return Number(t);
}

/** 'example.com' → 'https://example.com'; '' → null. */
export function tidyUrl(input: string): string | null {
  const t = input.trim();
  if (!t) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(t)) return t;
  return `https://${t}`;
}

/** Only http and https addresses are opened as links. */
export function safeUrl(v: string): string | null {
  return /^https?:\/\//i.test(v) ? v : null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '2026-03-12' → '12 Mar 2026'. */
export function shortDay(day: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return day;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

export function formatNumber(n: number): string {
  return n.toLocaleString('en-GB', { maximumFractionDigits: 2 });
}

/** A value as words, for cells, lists and screen readers. `titleOf` names linked records. */
export function showValue(prop: CollectionProp, value: RecordValue | undefined, titleOf: (id: string) => string | undefined): string {
  if (isEmpty(value) && prop.type !== 'check') return '';
  switch (prop.type) {
    case 'number':
      return typeof value === 'number' ? formatNumber(value) : String(value);
    case 'date':
      return typeof value === 'string' ? shortDay(value) : '';
    case 'check':
      return value === true ? 'Yes' : '';
    case 'rating':
      return typeof value === 'number' ? ratingWords(value) : '';
    case 'multi':
      return Array.isArray(value) ? value.join(', ') : String(value);
    case 'link':
      return Array.isArray(value) ? value.map((id) => titleOf(id) ?? 'A deleted record').join(', ') : '';
    case 'url':
      return typeof value === 'string' ? value.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '') : '';
    case 'photo':
      return typeof value === 'string' ? 'Photo' : '';
    default:
      return String(value);
  }
}

/** A new property; choices start empty, links start with no collection chosen. */
export function newProp(type: PropType, id: string, name?: string): CollectionProp {
  return { id, name: name?.trim() || TYPE_LABELS[type], type, ...(type === 'select' || type === 'multi' ? { options: [] } : {}), ...(type === 'link' ? { target: null } : {}) };
}

/** Adds a choice (trimmed; nothing happens if it's blank or already there, ignoring capitals). */
export function addOption(prop: CollectionProp, option: string): CollectionProp {
  const o = option.trim();
  const options = prop.options ?? [];
  if (!o || options.some((x) => x.toLocaleLowerCase('en-GB') === o.toLocaleLowerCase('en-GB'))) return prop;
  return { ...prop, options: [...options, o] };
}

/** A value turned into what a property of another type keeps, so changing type loses as little as it can. */
export function convertValue(from: PropType, to: PropType, value: RecordValue | undefined, titleOf: (id: string) => string | undefined = () => undefined): RecordValue {
  if (isEmpty(value) && value !== false) return null;
  if (from === to) return value ?? null;
  if (from === 'photo') return null; // a photo can't become anything else
  const asText = showValue({ id: '', name: '', type: from }, value ?? null, titleOf);
  switch (to) {
    case 'text':
      return asText || null;
    case 'number':
      return typeof value === 'number' ? value : parseNumber(asText);
    case 'date':
      return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
    case 'select':
      return Array.isArray(value) && from === 'multi' ? (value[0] ?? null) : from === 'text' && asText ? asText : null;
    case 'multi':
      return from === 'select' && typeof value === 'string' ? [value] : from === 'text' && asText ? asText.split(/\s*,\s*/).filter(Boolean) : null;
    case 'check':
      return value === true || /^(yes|y|true|done|1)$/i.test(asText) ? true : null;
    case 'rating': {
      const n = typeof value === 'number' ? value : parseNumber(asText);
      return n === null ? null : Math.min(5, Math.max(0.5, Math.round(n * 2) / 2));
    }
    case 'url':
      return from === 'text' && asText && !/\s/.test(asText) ? tidyUrl(asText) : null;
    case 'link':
    case 'photo':
      return null;
  }
}

/** Choices a converted property needs, so values brought over from text or another choice list stay picked. */
export function optionsAfter(prop: CollectionProp, values: RecordValue[]): string[] | undefined {
  if (prop.type !== 'select' && prop.type !== 'multi') return undefined;
  let p = { ...prop, options: prop.options ?? [] };
  for (const v of values) for (const o of Array.isArray(v) ? v : typeof v === 'string' ? [v] : []) p = addOption(p, o) as typeof p;
  return p.options;
}

/** A choice renamed or removed (to = null) in every record that has it. Returns only the records that change, with their new values. */
export function changeOption(prop: CollectionProp, records: Pick<RecordItem, 'id' | 'values'>[], from: string, to: string | null): { id: string; values: Record<string, RecordValue> }[] {
  const out: { id: string; values: Record<string, RecordValue> }[] = [];
  for (const r of records) {
    const v = r.values[prop.id];
    let next: RecordValue | undefined = v;
    if (prop.type === 'select' && v === from) next = to;
    else if (prop.type === 'multi' && Array.isArray(v) && v.includes(from)) {
      const list = v.map((x) => (x === from ? to : x)).filter((x): x is string => x !== null);
      next = [...new Set(list)];
    } else continue;
    const values = { ...r.values };
    if (isEmpty(next ?? null)) delete values[prop.id];
    else values[prop.id] = next as RecordValue;
    out.push({ id: r.id, values });
  }
  return out;
}

/** Records in the order they were added. */
export function byOrder(records: RecordItem[]): RecordItem[] {
  return records.slice().sort((a, b) => (a.order ?? a.created) - (b.order ?? b.created) || a.created - b.created);
}

export function recordName(r: Pick<RecordItem, 'title'>): string {
  return r.title.trim() || 'Untitled';
}

export function countLine(n: number): string {
  return n === 1 ? '1 record' : `${n} records`;
}
