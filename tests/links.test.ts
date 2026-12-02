import { describe, expect, it } from 'vitest';
import { hasExactTitle, linksIn, matchTitles, snippetAround, type Linkable } from '../src/pages/links';

const doc = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'See ' }, { type: 'ref', attrs: { id: 'a', label: 'Basil' } }] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'ref', attrs: { id: 'b', label: 'Mint' } }, { type: 'ref', attrs: { id: 'a', label: 'Basil' } }] }] }] },
  ],
};

const items: Linkable[] = [
  { id: '1', title: 'Politics & International Relations', kind: 'topic', aliases: ['IR'] },
  { id: '2', title: 'Political Theory', kind: 'topic' },
  { id: '3', title: 'Party Politics', kind: 'topic' },
  { id: '4', title: 'Pottery class', kind: 'page' },
  { id: '5', title: 'Café notes', kind: 'page' },
];

describe('linksIn', () => {
  it('finds links anywhere in the document, once each', () => {
    expect(linksIn(doc)).toEqual(['a', 'b']);
  });
  it('copes with an empty document', () => {
    expect(linksIn(null)).toEqual([]);
  });
});

describe('matchTitles', () => {
  it('puts titles starting with the text first, then word starts', () => {
    expect(matchTitles('pol', items).map((i) => i.id)).toEqual(['2', '1', '3']);
  });
  it('matches other names', () => {
    expect(matchTitles('ir', items).map((i) => i.id)).toEqual(['1']);
  });
  it('ignores accents and treats & as and', () => {
    expect(matchTitles('cafe', items).map((i) => i.id)).toEqual(['5']);
    expect(matchTitles('politics and', items).map((i) => i.id)).toEqual(['1']);
  });
  it('lists everything A to Z when nothing is typed', () => {
    expect(matchTitles('', items, 2).map((i) => i.id)).toEqual(['5', '3']);
  });
  it('spots an existing title', () => {
    expect(hasExactTitle('political theory', items)).toBe(true);
    expect(hasExactTitle('political', items)).toBe(false);
  });
});

describe('snippetAround', () => {
  it('shows text around the mention', () => {
    const text = 'A long morning in the garden. Repotted the Basil and the mint, then tea.';
    const s = snippetAround(text, 'Basil', 30);
    expect(s).toContain('the Basil and');
    expect(s.startsWith('…') && s.endsWith('…')).toBe(true);
    expect(s.length).toBeLessThanOrEqual(32);
  });
  it('falls back to the start', () => {
    expect(snippetAround('Short note', 'Missing')).toBe('Short note');
  });
});
