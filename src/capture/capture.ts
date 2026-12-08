// Quick capture (8b): a note, a photo or a book, added to the end of a day's page.
// The day's page is made if there isn't one yet. Pure document helpers are kept apart
// from the saving so they can be tested.

import type { PageItem } from '../db/model';
import type { Store } from '../db/store';
import { linksIn, type DocNode } from '../pages/links';
import { flushPages } from '../pages/flush';

/** "14:32": when something was captured, in the phone's own time. */
export function timeLabel(at: Date): string {
  return `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
}

/** A typed note: a paragraph per line, the first starting with the time in italics. */
export function noteBlocks(text: string, at: Date): DocNode[] {
  const lines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trimEnd());
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  if (!lines.length) return [];
  lines[0] = lines[0].trimStart();
  return lines.map((line, i) => {
    const content: DocNode[] = [];
    if (i === 0)
      content.push(
        {
          type: 'text',
          text: timeLabel(at),
          marks: [{ type: 'italic' }],
        } as DocNode,
        { type: 'text', text: ' ' },
      );
    if (line) content.push({ type: 'text', text: line });
    return content.length ? { type: 'paragraph', content } : { type: 'paragraph' };
  });
}

/** A photo on a page: which picture, and its caption. */
export function pictureBlock(picture: string, caption: string): DocNode {
  return { type: 'pagePicture', attrs: { picture, caption: caption.trim() } };
}

/** "14:32 Added Book to To be read", with the book as a link; or just the link when it was already yours. */
export function bookBlock(book: { id: string; title: string }, at: Date, addedTo: string | null): DocNode {
  const ref = {
    type: 'ref',
    attrs: { id: book.id, label: book.title.trim() || 'Untitled' },
  };
  const time = {
    type: 'text',
    text: timeLabel(at),
    marks: [{ type: 'italic' }],
  } as DocNode;
  return {
    type: 'paragraph',
    content: addedTo ? [time, { type: 'text', text: ' Added ' }, ref, { type: 'text', text: ` to ${addedTo}` }] : [time, { type: 'text', text: ' ' }, ref],
  };
}

/** The words of some blocks, a line each, as the editor would give them. */
export function blocksText(blocks: DocNode[]): string {
  const line = (n: DocNode): string => {
    if (typeof n.text === 'string') return n.text;
    if (n.type === 'ref') return String(n.attrs?.label ?? '');
    if (n.type === 'pagePicture') return String(n.attrs?.caption ?? '');
    return (n.content ?? []).map(line).join('');
  };
  return blocks.map(line).join('\n');
}

const emptyParagraph = (n: DocNode | undefined) => n?.type === 'paragraph' && !n.content?.length;

/** A page's document with blocks added at the end (an empty last line is used up first). */
export function appendBlocks(doc: unknown, blocks: DocNode[]): DocNode {
  const d = doc && typeof doc === 'object' && (doc as DocNode).type === 'doc' ? (doc as DocNode) : { type: 'doc', content: [] };
  const content = [...(d.content ?? [])];
  while (content.length && emptyParagraph(content[content.length - 1])) content.pop();
  const added = [...content, ...blocks];
  // A photo last would be picked when the page opens (and typing would replace it): a line to write on after it.
  if (added.length && added[added.length - 1].type !== 'paragraph') added.push({ type: 'paragraph' });
  return { ...d, content: added };
}

/** The page's text with the new blocks' words after it. */
export function appendText(text: string, blocks: DocNode[]): string {
  const add = blocksText(blocks);
  const before = text.replace(/\n+$/, '');
  return before ? `${before}\n${add}` : add;
}

/** Fired after something is added to a day's page, so an open copy of it starts again from what was saved. */
export const CAPTURED = 'commonplace:captured';

/**
 * Adds blocks to the end of a day's page, making the page first if needed. `blocks` is given
 * the page's id (a photo belongs to its page). Anything being typed on an open page is saved first.
 */
export async function addToDay(store: Store, day: string, blocks: (pageId: string) => Promise<DocNode[]>): Promise<PageItem> {
  await flushPages();
  let page = await store.dayPage(day);
  if (!page)
    page = await store.create('page', {
      title: '',
      day,
      doc: null,
      text: '',
      topics: [],
      links: [],
    });
  const add = await blocks(page.id);
  if (!add.length) return page;
  const fresh = (await store.get<'page'>(page.id)) ?? page;
  const doc = appendBlocks(fresh.doc, add);
  const saved = await store.update<'page'>(page.id, {
    doc,
    text: appendText(fresh.text, add),
    links: linksIn(doc),
  });
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(CAPTURED, { detail: { day, page: saved } }));
  return saved;
}

/** Whether a picture is still used on any page (outside the one just changed, which isn't saved yet). */
export function pictureUsed(pages: Pick<PageItem, 'id' | 'doc' | 'deleted'>[], picture: string): boolean {
  const walk = (n: DocNode | undefined): boolean => !!n && typeof n === 'object' && ((n.type === 'pagePicture' && n.attrs?.picture === picture) || (n.content ?? []).some(walk));
  return pages.some((p) => !p.deleted && walk(p.doc as DocNode));
}
