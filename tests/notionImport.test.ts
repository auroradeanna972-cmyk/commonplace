// Bringing a book's Notion notes in, with made-up pages and a fake database.

import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { Store } from '../src/db/store';
import { newBook } from '../src/library/library';
import { bringNotes } from '../src/library/notionImport';
import { planPages, readNotionPage } from '../src/library/notionPages';

const A = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const B = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const C = 'cccccccccccccccccccccccccccccccc';

describe('bringNotes', () => {
  it('makes a notebook of the subpages and adds the book page’s notes, linked, after yours', async () => {
    const store = await Store.open({ factory: new IDBFactory() });
    const mine = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'My own thought.' }] }] };
    const book = await store.create('book', { ...newBook('The Lantern Orchard', ['Wren Hollis'], 'read'), doc: mine, text: 'My own thought.' });
    const pages = [
      readNotionPage(`The Lantern Orchard ${C}.md`, `# The Lantern Orchard\n\nAuthor: Wren Hollis\n\n![Untitled](Untitled.png)\n\n[Lecture 2: Frost](Lecture%202%20Frost%20${B}.md)\n\n[Lecture 1: Moths](Lecture%201%20Moths%20${A}.md)`),
      readNotionPage(`Lecture 1 Moths ${A}.md`, '# Lecture 1: Moths\n\n- They like **lamps**\n    - and porches\n\nSee [the next one](Lecture%202%20Frost%20' + B + '.md).'),
      readNotionPage(`Lecture 2 Frost ${B}.md`, '# Lecture 2: Frost\n\n> Cold mornings.'),
    ];
    const r = await bringNotes(store, book, planPages(pages, book.title));

    const nb = await store.get<'notebook'>(r.notebook);
    expect(nb).toMatchObject({ title: 'The Lantern Orchard', paper: 'blank', size: 'endless', source: 'import:notion' });
    const made = (await store.all('page')).filter((p) => p.notebook === r.notebook).sort((a, b) => a.order! - b.order!);
    expect(made.map((p) => p.title)).toEqual(['Lecture 2: Frost', 'Lecture 1: Moths']);
    expect(made[1].text).toBe('They like lamps\nand porches\nSee Lecture 2: Frost.');
    expect(made[1].links).toEqual([made[0].id]);

    const after = (await store.get<'book'>(book.id))!;
    expect(after.text).toBe('My own thought.\nLecture 2: Frost\nLecture 1: Moths');
    expect(after.links).toEqual([made[0].id, made[1].id]);
  });
});
