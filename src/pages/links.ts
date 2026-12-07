// Links between notes, kept apart from the editor so they can be tested.
// A link is an inline `ref` node in the editor document: { id, label }, or a
// pulled-in quote (`bookQuote`), which links to its book.

export interface DocNode {
  type?: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  text?: string;
}

/** Every id linked from a document, in order, without repeats. */
export function linksIn(doc: unknown): string[] {
  const out: string[] = [];
  const walk = (n: DocNode | undefined) => {
    if (!n || typeof n !== 'object') return;
    if (n.type === 'ref' && typeof n.attrs?.id === 'string' && !out.includes(n.attrs.id)) out.push(n.attrs.id);
    // A quote pulled into a note links the note to the quote's book.
    // A board note shown in a page links the page to the note.
    if (n.type === 'boardNote' && typeof n.attrs?.id === 'string' && n.attrs.id && !out.includes(n.attrs.id)) out.push(n.attrs.id);
    if (n.type === 'bookQuote' && typeof n.attrs?.book === 'string' && n.attrs.book && !out.includes(n.attrs.book)) out.push(n.attrs.book);
    n.content?.forEach(walk);
  };
  walk(doc as DocNode);
  return out;
}

export interface Linkable {
  id: string;
  title: string;
  kind: 'page' | 'topic' | 'book' | 'show' | 'board' | 'record' | 'collection';
  format?: 'film' | 'series'; // shows only
  collection?: string; // records only: the collection it's in
  aliases?: string[];
  day?: string | null;
  recipe?: boolean; // pages that are recipes
}

function norm(s: string): string {
  return s
    .toLocaleLowerCase('en-GB')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, 'and')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Titles matching what's been typed: titles that start with it first, then words
 * that start with it, then anything containing it. Other names (aliases) count too.
 */
export function matchTitles(query: string, items: Linkable[], limit = 8): Linkable[] {
  const q = norm(query);
  const scored: { item: Linkable; score: number }[] = [];
  for (const item of items) {
    const names = [item.title, ...(item.aliases ?? [])].map(norm);
    let best = -1;
    for (const name of names) {
      let s = -1;
      if (!q) s = 1;
      else if (name === q) s = 4;
      else if (name.startsWith(q)) s = 3;
      else if (name.split(/[\s\-–—/,&()]+/).some((w) => w.startsWith(q))) s = 2;
      else if (name.includes(q)) s = 1;
      best = Math.max(best, s);
    }
    if (best >= 0) scored.push({ item, score: best });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title, 'en-GB'))
    .slice(0, limit)
    .map((s) => s.item);
}

/** Whether a title already exists, so "New page" isn't offered twice. */
export function hasExactTitle(query: string, items: Linkable[]): boolean {
  const q = norm(query);
  return !!q && items.some((i) => [i.title, ...(i.aliases ?? [])].some((n) => norm(n) === q));
}

/**
 * A short bit of text around where a label is mentioned, for "Mentioned in".
 * Falls back to the start of the text.
 */
export function snippetAround(text: string, label: string, width = 120): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (!flat) return '';
  const at = label ? flat.toLocaleLowerCase('en-GB').indexOf(label.toLocaleLowerCase('en-GB')) : -1;
  if (at < 0) return flat.length > width ? flat.slice(0, width).trimEnd() + '…' : flat;
  const start = Math.max(0, at - Math.floor((width - label.length) / 2));
  const end = Math.min(flat.length, start + width);
  return (start > 0 ? '…' : '') + flat.slice(start, end).trim() + (end < flat.length ? '…' : '');
}
