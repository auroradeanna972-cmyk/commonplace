// Bringing books across from a Notion database export (Markdown & CSV). Pure, so it's
// tested with made-up files. Only the columns a book needs are read.

import type { BookItem, Draft, ReadingState } from '../db/model';
import { cleanCategory, cleanRating } from './library';

/** Reads CSV text: quoted cells, commas and line breaks inside quotes, a leading BOM. */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim()));
}

/** A Notion file's name without its id or "_all": "Currently reading cd2d…_all.csv" → "Currently reading". */
export function databaseName(fileName: string): string {
  return fileName
    .replace(/\.csv$/i, '')
    .replace(/_all$/i, '')
    .replace(/\s+[0-9a-f]{32}$/i, '')
    .trim();
}

/** The reading state a database's name suggests, or null if it doesn't say. */
export function stateFromName(name: string): ReadingState | null {
  const n = name.toLocaleLowerCase('en-GB');
  if (/currently|reading now|^reading$|in progress/.test(n)) return 'reading';
  if (/complete|finished|^read$|done|read books|have read/.test(n)) return 'read';
  if (/wish|want|buy/.test(n)) return 'wish';
  if (/tbr|to be read|to read|unread|shelf|owned/.test(n)) return 'tbr';
  if (/plan|next|up next/.test(n)) return 'planned';
  if (/dnf|did not finish|abandon|gave up/.test(n)) return 'dnf';
  return null;
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const pad = (n: number) => String(n).padStart(2, '0');

/**
 * A Notion date as 'YYYY-MM-DD': "May 2, 2021", "2 May 2021", "2021/05/02", "2021-05-02".
 * A range ("May 2, 2021 → May 9, 2021") gives its end. Null when it isn't a date.
 */
export function notionDate(raw: string): string | null {
  const t = raw.split('→').pop()!.replace(/\s+\d{1,2}:\d{2}.*$/, '').trim(); // drop a time
  let y = 0;
  let m = 0;
  let d = 0;
  let r: RegExpExecArray | null;
  if ((r = /^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(t))) {
    m = MONTHS.findIndex((x) => x.startsWith(r![1].toLowerCase().slice(0, 3))) + 1;
    d = Number(r[2]);
    y = Number(r[3]);
  } else if ((r = /^(\d{1,2})\s+([A-Za-z]+)\.?,?\s+(\d{4})$/.exec(t))) {
    d = Number(r[1]);
    m = MONTHS.findIndex((x) => x.startsWith(r![2].toLowerCase().slice(0, 3))) + 1;
    y = Number(r[3]);
  } else if ((r = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(t))) {
    y = Number(r[1]);
    m = Number(r[2]);
    d = Number(r[3]);
  } else return null;
  if (!y || m < 1 || m > 12 || d < 1) return null;
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCMonth() !== m - 1) return null; // 31 June and the like
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Stars from a Notion score: ⭐️⭐️⭐️, "4", "4.5", "3/5", "★★★½". */
export function notionStars(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const stars = (t.match(/[⭐★]/gu) ?? []).length;
  if (stars) return cleanRating(stars + (/½/.test(t) ? 0.5 : 0));
  const n = /^(\d+(?:\.\d+)?)\s*(?:\/\s*(\d+))?/.exec(t);
  if (!n) return null;
  const v = Number(n[1]) * (n[2] ? 5 / Number(n[2]) : 1);
  return cleanRating(Math.round(v * 2) / 2);
}

export interface NotionBook {
  title: string;
  authors: string[];
  finished: string | null;
  pages: number | null;
  publisher: string;
  rating: number | null;
  categories: string[];
  series: string;
}

export interface ReadOptions {
  /** Add "Fiction" or "Non-fiction" to the categories. */
  fictionAsCategory: boolean;
}

const tidy = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** Finds a column by its Notion name, ignoring capitals and spaces. */
function column(headers: string[], ...names: RegExp[]): number[] {
  const out: number[] = [];
  headers.forEach((h, i) => {
    const k = h.trim().toLocaleLowerCase('en-GB');
    if (names.some((re) => re.test(k))) out.push(i);
  });
  return out;
}

/** The books in a Notion database export (the _all.csv has every column). */
export function readNotionCsv(text: string, opts: ReadOptions): { books: NotionBook[]; columns: string[]; unused: string[] } {
  const rows = parseCsv(text);
  if (!rows.length) return { books: [], columns: [], unused: [] };
  const headers = rows[0].map((h) => h.trim());
  const title = column(headers, /^(name|title|book|book title)$/)[0] ?? 0;
  // Author, Author (1), Copy of Author, Co-author…: each cell is one name (some have commas, like "Name, PhD").
  const authorCols = column(headers, /^author/, /^copy of author/, /^co-?author/, /^authors?\s*\(\d+\)$/, /^editor/, /^translator/);
  const finished = column(headers, /^(finished|date finished|date read|read on|completed|end date)$/)[0];
  const pages = column(headers, /^(page count|pages|number of pages|no\. of pages)$/)[0];
  const publisher = column(headers, /^publisher$/)[0];
  const score = column(headers, /^(score|rating|stars)\b/)[0];
  const tags = column(headers, /^(tags|categories|category|genre|genres)$/)[0];
  const fiction = column(headers, /^fiction\s*\/\s*non-?fiction$/, /^(type|fiction)$/)[0];
  const series = column(headers, /^series$/)[0];
  const used = new Set([title, ...authorCols, finished, pages, publisher, score, tags, fiction, series].filter((i) => i !== undefined));

  const books: NotionBook[] = [];
  for (const row of rows.slice(1)) {
    const t = tidy(row[title]);
    if (!t) continue;
    const authors: string[] = [];
    for (const i of authorCols) {
      const a = tidy(row[i]);
      if (a && !authors.some((x) => x.toLocaleLowerCase('en-GB') === a.toLocaleLowerCase('en-GB'))) authors.push(a);
    }
    const categories: string[] = [];
    const add = (c: string) => {
      const x = cleanCategory(c);
      if (x && !categories.some((y) => y.toLocaleLowerCase('en-GB') === x.toLocaleLowerCase('en-GB'))) categories.push(x);
    };
    if (opts.fictionAsCategory && fiction !== undefined) {
      const f = tidy(row[fiction]).toLocaleLowerCase('en-GB');
      if (/^non/.test(f)) add('Non-fiction');
      else if (f.startsWith('fiction')) add('Fiction');
    }
    if (tags !== undefined) tidy(row[tags]).split(',').forEach(add);
    const p = pages !== undefined ? parseInt(tidy(row[pages]).replace(/[^\d]/g, ''), 10) : NaN;
    books.push({
      title: t,
      authors,
      finished: finished !== undefined ? notionDate(tidy(row[finished])) : null,
      pages: Number.isFinite(p) && p > 0 && p < 20000 ? p : null,
      publisher: publisher !== undefined ? tidy(row[publisher]) : '',
      rating: score !== undefined ? notionStars(row[score] ?? '') : null,
      categories,
      series: series !== undefined ? tidy(row[series]) : '',
    });
  }
  return { books, columns: headers, unused: headers.filter((_, i) => !used.has(i) && headers[i]) };
}

const fold = (s: string) =>
  s
    .toLocaleLowerCase('en-GB')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[‘’`]/g, "'")
    .replace(/^(the|a|an)\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const surname = (a: string) =>
  fold(a.split(',')[0])
    .replace(/(\s+(phd|psyd|md|dr|jr|sr|ii|iii))+$/, '')
    .split(' ')
    .pop() ?? '';

/** Whether a book is already in the Library: the same title and, if both have one, the same first author's surname. */
export function sameBook(a: Pick<BookItem, 'title' | 'authors'>, b: Pick<BookItem, 'title' | 'authors'>): boolean {
  if (fold(a.title) !== fold(b.title)) return false;
  if (!a.authors.length || !b.authors.length) return true;
  return surname(a.authors[0]) === surname(b.authors[0]);
}

export interface ImportFile {
  name: string;
  text: string;
}

/** One Notion database: the file used for it, the state its books get, and what was read. */
export interface ImportGroup {
  database: string;
  file: string;
  state: ReadingState | null;
  books: NotionBook[];
  unused: string[];
}

/**
 * Groups the picked files by database. Notion exports each database twice (the view's
 * columns, and "_all" with every column), so "_all" is used when both are there.
 */
export function groupFiles(files: ImportFile[], opts: ReadOptions): ImportGroup[] {
  const byName = new Map<string, ImportFile>();
  for (const f of files) {
    const key = databaseName(f.name);
    const had = byName.get(key);
    const isAll = /_all\.csv$/i.test(f.name);
    if (!had || (isAll && !/_all\.csv$/i.test(had.name))) byName.set(key, f);
  }
  return [...byName.entries()].map(([database, f]) => {
    const r = readNotionCsv(f.text, opts);
    return { database, file: f.name, state: stateFromName(database), books: r.books, unused: r.unused };
  });
}

export interface ImportRow {
  book: NotionBook;
  group: number;
  /** Why it won't be added: already in the Library, or earlier in these files. */
  skip: null | 'library' | 'twice';
}

/** Every book to bring across, with the ones already in the Library (or picked twice) marked. */
export function importRows(groups: ImportGroup[], library: Pick<BookItem, 'title' | 'authors'>[]): ImportRow[] {
  const rows: ImportRow[] = [];
  groups.forEach((g, group) => {
    for (const book of g.books) {
      const skip = library.some((b) => sameBook(b, book)) ? 'library' : rows.some((r) => !r.skip && sameBook(r.book, book)) ? 'twice' : null;
      rows.push({ book, group, skip });
    }
  });
  return rows;
}

/** A Library book from a Notion row. A finished date is kept only for books read or put down. */
export function bookFrom(b: NotionBook, state: ReadingState, lookups: boolean): Draft<'book'> {
  return {
    title: b.title,
    authors: b.authors,
    isbn: '',
    pages: b.pages,
    year: null,
    publisher: b.publisher,
    state,
    categories: b.categories,
    rating: b.rating,
    started: null,
    finished: state === 'read' || state === 'dnf' ? b.finished : null,
    doc: null,
    text: '',
    links: [],
    series: b.series,
    lookup: lookups ? 'pending' : null,
    source: 'import:notion',
  };
}
