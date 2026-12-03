// Notion pages turned into notes, with made-up Markdown only.

import { describe, expect, it } from 'vitest';
import { docText, inlineNodes, markdownToDoc, notionId, planPages, readNotionPage } from '../src/library/notionPages';
import { linksIn } from '../src/pages/links';

const A = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const B = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const C = 'cccccccccccccccccccccccccccccccc';

describe('notionId', () => {
  it('finds the id at the end of a file name or link', () => {
    expect(notionId(`Lecture 1 Moths ${A}.md`)).toBe(A);
    expect(notionId(`The%20Lantern%20Orchard/Lecture%201%20Moths%20${A}.md`)).toBe(A);
    expect(notionId('Untitled.png')).toBe('');
  });
});

describe('readNotionPage', () => {
  it('splits the title, the row columns and the body', () => {
    const p = readNotionPage(
      `The Lantern Orchard ${C}.md`,
      `# The Lantern Orchard\n\nAuthor: Wren Hollis\nScore /5: ⭐️⭐️⭐️\nFinished: March 3, 2022\n\n![Untitled](Untitled.png)\n\n[Lecture 2: Frost](Lecture%202%20Frost%20${B}.md)\n\n[Lecture 1: Moths](Lecture%201%20Moths%20${A}.md)\n`,
    );
    expect(p.title).toBe('The Lantern Orchard');
    expect(p.props).toEqual({ Author: 'Wren Hollis', 'Score /5': '⭐️⭐️⭐️', Finished: 'March 3, 2022' });
    expect(p.links).toEqual([B, A]);
    expect(p.body.startsWith('![Untitled]')).toBe(true);
  });
  it('keeps a first paragraph that only looks a little like columns', () => {
    const p = readNotionPage(`Moths ${A}.md`, '# Moths\n\nNote: moths fly at night\nand they like lamps.\n');
    expect(p.props).toEqual({});
    expect(p.body).toBe('Note: moths fly at night\nand they like lamps.');
  });
});

describe('inlineNodes', () => {
  const none = () => null;
  it('reads bold, italic, code, strikethrough and links', () => {
    expect(inlineNodes('A **bold** and *soft* `x` ~~gone~~ [site](https://example.org)', none)).toEqual([
      { type: 'text', text: 'A ' },
      { type: 'text', text: 'bold', marks: [{ type: 'bold' }] },
      { type: 'text', text: ' and ' },
      { type: 'text', text: 'soft', marks: [{ type: 'italic' }] },
      { type: 'text', text: ' ' },
      { type: 'text', text: 'x', marks: [{ type: 'code' }] },
      { type: 'text', text: ' ' },
      { type: 'text', text: 'gone', marks: [{ type: 'strike' }] },
      { type: 'text', text: ' ' },
      { type: 'text', text: 'site', marks: [{ type: 'link', attrs: { href: 'https://example.org' } }] },
    ]);
  });
  it('links bare web addresses, keeping the full stop after them out', () => {
    expect(inlineNodes('See https://example.org/a?b=1.', none)).toEqual([
      { type: 'text', text: 'See ' },
      { type: 'text', text: 'https://example.org/a?b=1', marks: [{ type: 'link', attrs: { href: 'https://example.org/a?b=1' } }] },
      { type: 'text', text: '.' },
    ]);
  });
  it('turns links to other exported pages into links between notes', () => {
    const resolve = (href: string) => (notionId(href) === A ? { id: 'p1', label: 'Moths' } : null);
    expect(inlineNodes(`Read [Lecture 1](Lecture%201%20${A}.md) and [Gone](Gone%20${B}.md)`, resolve)).toEqual([
      { type: 'text', text: 'Read ' },
      { type: 'ref', attrs: { id: 'p1', label: 'Moths' } },
      { type: 'text', text: ' and Gone' },
    ]);
  });
  it('makes web pictures into links and leaves exported picture files out', () => {
    expect(inlineNodes('![](https://example.org/p.jpg)![Untitled](Untitled.png)', none)).toEqual([{ type: 'text', text: 'Picture', marks: [{ type: 'link', attrs: { href: 'https://example.org/p.jpg' } }] }]);
  });
  it('leaves underscores inside words alone', () => {
    expect(inlineNodes('snake_case_name', none)).toEqual([{ type: 'text', text: 'snake_case_name' }]);
  });
});

describe('markdownToDoc', () => {
  it('reads headings, paragraphs, quotes, rules and code', () => {
    const doc = markdownToDoc('## Moths\n\nFirst line\nsecond line\n\n> A quote\n> carried on\n\n---\n\n```\nlet x = 1\n```');
    expect(doc.content!.map((n) => n.type)).toEqual(['heading', 'paragraph', 'blockquote', 'horizontalRule', 'codeBlock']);
    expect(doc.content![0].attrs).toEqual({ level: 2 });
    expect(doc.content![1].content!.map((n) => n.type)).toEqual(['text', 'hardBreak', 'text']);
    expect(docText(doc)).toBe('Moths\nFirst line\nsecond line\nA quote\ncarried on\nlet x = 1');
  });
  it('nests lists by their indent and keeps numbered and tick lists apart', () => {
    const doc = markdownToDoc('- One\n    - One a\n        - deeper\n    - One b\n- Two\n\n1. First\n2. Second\n\n- [ ] Undone\n- [x] Done');
    expect(doc.content!.map((n) => n.type)).toEqual(['bulletList', 'orderedList', 'taskList']);
    const one = doc.content![0].content![0];
    expect(one.content!.map((n) => n.type)).toEqual(['paragraph', 'bulletList']);
    expect(one.content![1].content!).toHaveLength(2);
    expect(one.content![1].content![0].content![1].type).toBe('bulletList');
    expect(doc.content![2].content!.map((n) => n.attrs!.checked)).toEqual([false, true]);
    expect(docText(doc).split('\n')).toEqual(['One', 'One a', 'deeper', 'One b', 'Two', 'First', 'Second', 'Undone', 'Done']);
  });
  it('drops Notion callout tags and gives an empty page a paragraph', () => {
    expect(docText(markdownToDoc('<aside>\nKeep this\n</aside>'))).toBe('Keep this');
    expect(markdownToDoc('')).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] });
  });
  it('links the note to the pages it mentions', () => {
    const doc = markdownToDoc(`[Moths](Moths%20${A}.md)`, () => ({ id: 'p1', label: 'Moths' }));
    expect(linksIn(doc)).toEqual(['p1']);
  });
});

describe('planPages', () => {
  const page = (id: string, title: string, links: string[] = []) => ({ id, file: `${title} ${id}.md`, title, props: {}, body: '', links });
  it('finds the book page and orders its subpages as it lists them', () => {
    const plan = planPages([page(A, 'Lecture 10: Late'), page(C, 'The Lantern Orchard', [B, A]), page(B, 'Lecture 2: Frost'), page('d'.repeat(32), 'Extra')], 'The Lantern Orchard');
    expect(plan.main!.title).toBe('The Lantern Orchard');
    expect(plan.pages.map((p) => p.title)).toEqual(['Lecture 2: Frost', 'Lecture 10: Late', 'Extra']);
  });
  it('falls back to the page the others hang from when the title differs', () => {
    expect(planPages([page(A, 'Moths'), page(C, 'Lantern notes', [A])], 'Something else').main!.title).toBe('Lantern notes');
    expect(planPages([page(A, 'Moths')], 'Other').main).toBeNull();
  });
});

describe('awkward links', () => {
  it('reads link text with [brackets] and file links with (brackets)', () => {
    const href = `Lecture%205%20Moths%20(The%20Last)%20${A}.md`;
    expect(readNotionPage(`Book ${C}.md`, `# Book\n\n[Lecture 5: Moths (The Last)](${href})`).links).toEqual([A]);
    expect(inlineNodes(`[[ Notes on frost ]](${href}) and [x [y] z](https://example.org)`, () => ({ id: 'p5', label: 'Lecture 5' }))).toEqual([
      { type: 'ref', attrs: { id: 'p5', label: 'Lecture 5' } },
      { type: 'text', text: ' and ' },
      { type: 'text', text: 'x [y] z', marks: [{ type: 'link', attrs: { href: 'https://example.org' } }] },
    ]);
  });
});
