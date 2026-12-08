import { describe, expect, it } from 'vitest';
import {
  askedBy,
  askedIn,
  builtIns,
  collectionFrom,
  copyStrokes,
  fillDoc,
  fillText,
  pageFrom,
  plainText,
  templateFromCollection,
  templateFromPage,
  textsOf,
  titleFrom,
  valuesFrom,
} from '../src/templates/templates';

// Made-up sample content only.
const doc = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Reading log for {{ Date }}' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Book: ' }, { type: 'text', text: '{{book}}', marks: [{ type: 'bold' }] }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Mood: {{Mood}} on {{weekday}}' }, { type: 'ref', attrs: { id: 't1', label: 'Reading' } }] },
    { type: 'paragraph' },
    { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: '{{book}} again' }] }] }] },
  ],
};

describe('placeholders', () => {
  it('lists the words to ask for once each, leaving out the built-in ones', () => {
    expect(askedIn(textsOf(doc))).toEqual(['book', 'Mood']);
    expect(askedIn(['{{title}} {{TIME}} {{today}}'])).toEqual([]);
    expect(askedBy({ title: 'Notes on {{Book}}', doc })).toEqual(['Book', 'Mood']);
  });

  it('ignores braces that are not placeholders', () => {
    expect(askedIn(['{{}} and {{ a\nb }} and {single}'])).toEqual([]);
  });

  it('fills built-in values in British style', () => {
    const v = builtIns(new Date(2026, 11, 8, 9, 5), 'My page');
    expect(v).toEqual({ date: '8 Dec 2026', today: '8 Dec 2026', weekday: 'Tuesday', time: '09:05', title: 'My page' });
  });

  it('fills text by word, whatever its case, and drops what has no value', () => {
    const values = valuesFrom({ book: ' Dune ', Mood: '' }, builtIns(new Date(2026, 11, 8)));
    expect(fillText('{{BOOK}} on {{date}}, mood {{mood}}, {{other}}!', values)).toBe('Dune on 8 Dec 2026, mood , !');
  });

  it('fills a document without changing the template, dropping emptied text', () => {
    const values = valuesFrom({ book: '' }, builtIns(new Date(2026, 11, 8)));
    const out = fillDoc(doc, values) as typeof doc;
    expect(textsOf(out)).toEqual(['Reading log for 8 Dec 2026', 'Book: ', 'Mood:  on Tuesday', ' again']);
    expect(out.content[1].content).toHaveLength(1);
    expect(textsOf(doc)).toContain('{{book}}');
    expect(fillDoc(null, values)).toBeNull();
  });

  it('gives plain text a line per block', () => {
    expect(plainText(fillDoc(doc, valuesFrom({ book: 'Dune', Mood: 'calm' }, builtIns(new Date(2026, 11, 8)))))).toBe(
      'Reading log for 8 Dec 2026\nBook: Dune\nMood: calm on TuesdayReading\n\nDune again',
    );
  });
});

describe('page templates', () => {
  const page = { title: 'Week of {{date}}', day: null, doc, text: 'x', topics: ['t1'], links: ['t1'], paper: 'dotted' as const, size: null };

  it('saves a page as a template', () => {
    const t = templateFromPage(page, '  Weekly  ');
    expect(t).toMatchObject({ name: 'Weekly', makes: 'page', title: 'Week of {{date}}', topics: ['t1'], paper: 'dotted', size: null, props: [] });
    expect(templateFromPage({ ...page, day: '2026-12-08' }, '').title).toBe('');
    expect(templateFromPage(page, '').name).toBe('Untitled template');
  });

  it('makes a page: the title filled, the text filled, links worked out again', () => {
    const t = templateFromPage(page, 'Weekly');
    const values = valuesFrom({ book: 'Dune', Mood: 'calm' }, builtIns(new Date(2026, 11, 8)));
    const title = titleFrom(t, values);
    expect(title).toBe('Week of 8 Dec 2026');
    const p = pageFrom(t, values, title);
    expect(p).toMatchObject({ title, topics: ['t1'], links: ['t1'], paper: 'dotted', size: null });
    expect(p.text).toContain('Book: Dune');
  });

  it('puts the page title where {{title}} is, but never in the title itself', () => {
    expect(titleFrom({ title: '{{title}} notes' }, builtIns(new Date(), 'X'))).toBe('notes');
    const p = pageFrom({ title: '', doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'About {{title}}' }] }] }, topics: [], paper: null, size: null }, {}, 'Plants');
    expect(p.text).toBe('About Plants');
  });

  it('copies handwriting with new stroke ids', () => {
    const strokes = [{ id: 'a', tool: 'pen' as const, colour: 'navy', width: 2, pts: [1, 2, 0.5] }];
    let n = 0;
    const copy = copyStrokes(strokes, () => `s${++n}`);
    expect(copy).toEqual([{ ...strokes[0], id: 's1' }]);
    copy[0].pts.push(9);
    expect(strokes[0].pts).toHaveLength(3);
  });
});

describe('collection layouts', () => {
  const c = {
    title: 'Plants',
    colour: 'sage' as const,
    props: [
      { id: 'name', name: 'Name', type: 'text' as const },
      { id: 'p1', name: 'Light', type: 'select' as const, options: ['Bright', 'Shade'] },
    ],
    views: [{ id: 'v1', name: 'All', layout: 'gallery' as const, filters: [], sort: [], group: null }],
  };

  it('keeps properties and views, not records, as a copy', () => {
    const t = templateFromCollection(c, '');
    expect(t).toMatchObject({ name: 'Plants', makes: 'collection', colour: 'sage' });
    t.props[1].options!.push('Sun');
    expect(c.props[1].options).toEqual(['Bright', 'Shade']);
  });

  it('starts a collection from a layout', () => {
    const t = templateFromCollection(c, 'Plant layout');
    const made = collectionFrom({ colour: t.colour, props: t.props, views: t.views }, 'Herbs');
    expect(made).toMatchObject({ title: 'Herbs', colour: 'sage', props: c.props, views: c.views });
    expect(collectionFrom({ colour: null, props: c.props, views: [] }, 'X')).not.toHaveProperty('views');
  });
});
