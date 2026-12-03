// Bringing a book's Notion page and its subpages into the app: a notebook of pages,
// and the book page's own notes (with links to them) added to the book.

import type { Store } from '../db/store';
import type { BookItem } from '../db/model';
import { newId } from '../lib/id';
import { linksIn, type DocNode } from '../pages/links';
import { plainCover } from './library';
import { docText, markdownToDoc, notionId, type PagePlan, type Target } from './notionPages';

/** Makes the notebook and its pages, and adds the book page's own notes (with links to them) to the book. */
export async function bringNotes(store: Store, book: BookItem, plan: PagePlan): Promise<{ notebook: string; doc: DocNode }> {
  const targets = new Map<string, Target>();
  for (const p of plan.pages) targets.set(p.id, { id: newId(), label: p.title });
  const resolve = (href: string) => targets.get(notionId(href)) ?? null;

  const notebook = await store.create('notebook', { title: book.title.trim() || 'Book notes', cover: plainCover(book.id), paper: 'blank', size: 'endless', source: 'import:notion' });
  let order = 1;
  for (const p of plan.pages) {
    const doc = markdownToDoc(p.body, resolve);
    await store.create('page', {
      id: targets.get(p.id)!.id,
      title: p.title,
      day: null,
      doc,
      text: docText(doc),
      topics: [],
      links: linksIn(doc),
      notebook: notebook.id,
      order: order++,
      paper: null,
      size: null,
      source: 'import:notion',
    });
  }

  // The book's own page: its notes and its list of subpages. Without one, a plain list of the pages.
  const added: DocNode = plan.main
    ? markdownToDoc(plan.main.body, resolve)
    : { type: 'doc', content: plan.pages.map((p) => ({ type: 'paragraph', content: [{ type: 'ref', attrs: { ...targets.get(p.id)! } }] })) };
  const now = (await store.get<'book'>(book.id)) ?? book;
  const had = ((now.doc as DocNode | null)?.content ?? []).filter((n) => n.type !== 'paragraph' || n.content?.length);
  const doc: DocNode = { type: 'doc', content: [...had, ...(added.content ?? [])] };
  await store.update<'book'>(book.id, { doc, text: docText(doc), links: linksIn(doc) });
  return { notebook: notebook.id, doc };
}
