// Your own templates: saving a page or a collection's layout, and making new ones from it.
// Words in {{double braces}} are placeholders: {{date}}, {{weekday}}, {{time}} and {{title}}
// fill themselves in; any other word ({{book}}, {{mood}}) is asked for when the template is used.
// Kept apart from the screens so it can be tested.

import { shortDate, type Album, type NotebookStyle, type Scrap, type CollectionItem, type Draft, type InkStroke, type PageItem, type TemplateItem } from '../db/model';
import { linksIn, type DocNode } from '../pages/links';
import { newId } from '../lib/id';
import { scrapForTemplate, scrapFromTemplate, scrapText } from '../scrapbook/scrap';
import { albumForTemplate, albumFromTemplate, albumText } from '../albums/album';

const PLACEHOLDER = /\{\{\s*([^{}\n]{1,40}?)\s*\}\}/g;

/** The placeholders that fill themselves in. */
export const BUILT_IN = ['date', 'today', 'weekday', 'time', 'title'];

const key = (word: string) => word.trim().toLocaleLowerCase('en-GB');

/** The words a template asks for when it's used (not the built-in ones), once each, in the order they come. */
export function askedIn(texts: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const t of texts)
    for (const m of t.matchAll(PLACEHOLDER)) {
      const k = key(m[1]);
      if (BUILT_IN.includes(k) || seen.has(k)) continue;
      seen.add(k);
      out.push(m[1].trim());
    }
  return out;
}

/** Every piece of text in a document, in order. */
export function textsOf(doc: unknown): string[] {
  const out: string[] = [];
  const walk = (n: DocNode | undefined) => {
    if (!n || typeof n !== 'object') return;
    if (typeof n.text === 'string') out.push(n.text);
    n.content?.forEach(walk);
  };
  walk(doc as DocNode);
  return out;
}

/** Plain text of a document, a line per block (for search, until the page is next edited). */
export function plainText(doc: unknown): string {
  const lines: string[] = [];
  const walk = (n: DocNode | undefined): string => {
    if (!n || typeof n !== 'object') return '';
    if (typeof n.text === 'string') return n.text;
    if (n.type === 'ref') return String(n.attrs?.label ?? '');
    if (n.type === 'hardBreak') return '\n';
    const inner = (n.content ?? []).map(walk);
    // A block of inline content is one line; a block of blocks has already pushed its lines.
    const inline = (n.content ?? []).every((c) => typeof c.text === 'string' || c.type === 'ref' || c.type === 'hardBreak');
    if ((n.content?.length && inline) || (!n.content?.length && (n.type === 'paragraph' || n.type === 'heading'))) {
      lines.push(inner.join(''));
      return '';
    }
    return '';
  };
  walk(doc as DocNode);
  return lines.join('\n');
}

/** The built-in values at a moment: "8 Dec 2026", "Tuesday", "09:05", and the new page's title. */
export function builtIns(now: Date, title = ''): Record<string, string> {
  const date = shortDate(now.getTime());
  return {
    date,
    today: date,
    weekday: now.toLocaleDateString('en-GB', { weekday: 'long' }),
    time: now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
    title,
  };
}

/** Fills in a text's placeholders. `values` is by lower-case word; anything without a value goes. */
export function fillText(text: string, values: Record<string, string>): string {
  return text.replace(PLACEHOLDER, (_, w: string) => values[key(w)] ?? '');
}

/** Values typed in the form (by the word as written), with the built-in ones, by lower-case word. */
export function valuesFrom(asked: Record<string, string>, built: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = { ...built };
  for (const [w, v] of Object.entries(asked)) out[key(w)] = v.trim();
  return out;
}

/** A copy of a document with its placeholders filled in. Text that ends up empty is dropped (the editor can't hold empty text). */
export function fillDoc(doc: unknown, values: Record<string, string>): unknown {
  if (!doc || typeof doc !== 'object') return doc ?? null;
  const copy = (n: DocNode): DocNode | null => {
    const out: DocNode = { ...n };
    if (n.attrs) out.attrs = { ...n.attrs };
    if (typeof n.text === 'string') {
      out.text = fillText(n.text, values);
      if (!out.text) return null;
    }
    if (n.content) out.content = n.content.map(copy).filter((c): c is DocNode => c !== null);
    return out;
  };
  return copy(doc as DocNode);
}

/** A template of a page (its handwriting is copied by the caller). */
export function templateFromPage(page: Pick<PageItem, 'title' | 'day' | 'doc' | 'text' | 'topics' | 'links' | 'paper' | 'size'> & { scrap?: Scrap; album?: Album }, name: string): Draft<'template'> {
  return {
    ...(page.scrap ? { scrap: scrapForTemplate(page.scrap) } : {}),
    ...(page.album ? { album: albumForTemplate(page.album) } : {}),
    name: name.trim() || 'Untitled template',
    makes: 'page',
    title: page.day ? '' : page.title,
    doc: page.doc ?? null,
    text: page.text,
    topics: [...page.topics],
    links: [...page.links],
    paper: page.paper ?? null,
    size: page.size ?? null,
    colour: null,
    props: [],
    views: [],
  };
}

/** A blank page template, to write from scratch. */
export function blankPageTemplate(name: string): Draft<'template'> {
  return templateFromPage({ title: '', day: null, doc: null, text: '', topics: [], links: [], paper: null, size: null }, name);
}

/** A template of a collection's layout: its properties and views, none of its records. */
export function templateFromCollection(c: Pick<CollectionItem, 'title' | 'colour' | 'props' | 'views'>, name: string): Draft<'template'> {
  return {
    name: name.trim() || c.title.trim() || 'Untitled template',
    makes: 'collection',
    title: '',
    doc: null,
    text: '',
    topics: [],
    links: [],
    paper: null,
    size: null,
    colour: c.colour,
    props: structuredClone(c.props),
    views: structuredClone(c.views ?? []),
  };
}

/** What a page template asks for: its title's and text's placeholders. */
export function askedBy(t: Pick<TemplateItem, 'title' | 'doc'> & { scrap?: Scrap; album?: Album }): string[] {
  return askedIn([t.title, ...textsOf(t.doc), ...(t.scrap?.pieces ?? []).flatMap((p) => [p.words ?? '', p.caption ?? '']), ...(t.album ? [t.album.place, ...t.album.photos.map((p) => p.caption)] : [])]);
}

/** The new page's title: the template's, filled in ({{title}} in a title would be itself, so it goes). */
export function titleFrom(t: Pick<TemplateItem, 'title'>, values: Record<string, string>): string {
  return fillText(t.title, { ...values, title: '' })
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** The fields of a new page made from a template (the caller adds where it goes). */
export function pageFrom(t: Pick<TemplateItem, 'title' | 'doc' | 'topics' | 'paper' | 'size'> & { scrap?: Scrap; album?: Album }, values: Record<string, string>, title: string, makeId: () => string = newId) {
  const all = { ...values, title };
  const doc = fillDoc(t.doc, all);
  if (t.scrap) {
    const scrap = scrapFromTemplate(t.scrap, makeId, (s) => fillText(s, all));
    return { title, doc, text: scrapText(scrap), links: linksIn(doc), topics: [...t.topics], paper: t.paper, size: t.size, scrap };
  }
  if (t.album) {
    const album = albumFromTemplate(t.album, makeId, (s) => fillText(s, all));
    return { title, doc, text: albumText(album), links: linksIn(doc), topics: [...t.topics], paper: t.paper, size: t.size, album };
  }
  return { title, doc, text: plainText(doc), links: linksIn(doc), topics: [...t.topics], paper: t.paper, size: t.size };
}

/** Which notebooks a page template's pages belong in. */
export function templateStyle(t: { scrap?: Scrap; album?: Album }): NotebookStyle {
  return t.scrap ? 'scrapbook' : t.album ? 'album' : 'standard';
}

/** A new collection from a layout template (property and view ids are kept: they only mean something inside one collection). */
export function collectionFrom(t: Pick<TemplateItem, 'colour' | 'props' | 'views'>, title: string): Draft<'collection'> {
  return { title, colour: t.colour ?? 'sage', props: structuredClone(t.props), ...(t.views.length ? { views: structuredClone(t.views) } : {}) };
}

/** Handwriting copied onto a new page, each stroke with an id of its own. */
export function copyStrokes(strokes: InkStroke[], makeId: () => string): InkStroke[] {
  return strokes.map((s) => ({ ...s, id: makeId(), pts: [...s.pts] }));
}

/** "Page template", "Collection layout". */
export function makesLabel(t: Pick<TemplateItem, 'makes'>): string {
  return t.makes === 'page' ? 'Page' : 'Collection layout';
}
