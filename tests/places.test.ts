import { describe, expect, it } from 'vitest';
import { byLetter, childrenOf, countUses, indexTopics, pathsTo, placesOf, wouldLoop, type TopicNode } from '../src/topics/places';

// Made-up sample topics, shaped like a commonplace book.
const topics: TopicNode[] = [
  { id: 'sci', title: 'Science', parents: [] },
  { id: 'soc', title: 'Social science', parents: ['sci'] },
  { id: 'ch1', title: 'Chapter 1', parents: [] },
  { id: 'pol', title: 'Politics & International Relations', parents: ['soc', 'ch1'] },
  { id: 'theory', title: 'Political Theory', parents: ['pol'] },
  { id: 'orphan', title: 'Ögham', parents: [] },
];
const index = indexTopics(topics);

describe('pathsTo', () => {
  it('lists every route down to a topic', () => {
    expect(pathsTo('theory', index)).toEqual([
      ['Science', 'Social science', 'Politics & International Relations'],
      ['Chapter 1', 'Politics & International Relations'],
    ]);
  });
  it('gives nothing for a top-level topic', () => {
    expect(pathsTo('sci', index)).toEqual([]);
  });
  it('stops at loops', () => {
    const loopy = indexTopics([
      { id: 'a', title: 'A', parents: ['b'] },
      { id: 'b', title: 'B', parents: ['a'] },
    ]);
    expect(pathsTo('a', loopy)).toEqual([['B']]);
  });
});

describe('placesOf', () => {
  it('adds the chapters that list a topic', () => {
    expect(placesOf('pol', index, [{ id: 'c', name: 'Brain box', topics: ['pol'] }])).toEqual([
      'Science › Social science',
      'Chapter 1',
      'Chapter: Brain box',
    ]);
  });
});

describe('wouldLoop', () => {
  it('refuses a topic as its own ancestor', () => {
    expect(wouldLoop('sci', 'theory', index)).toBe(true);
    expect(wouldLoop('sci', 'sci', index)).toBe(true);
    expect(wouldLoop('theory', 'orphan', index)).toBe(false);
  });
});

describe('counts and lists', () => {
  it('counts pages and sub-topics', () => {
    const c = countUses(new Set(['pol', 'sci']), [
      { kind: 'page', refs: ['pol'] },
      { kind: 'page', refs: ['pol', 'sci'] },
      { kind: 'topic', refs: ['pol'] },
    ]);
    expect(c.get('pol')).toEqual({ pages: 2, topics: 1 });
    expect(c.get('sci')).toEqual({ pages: 1, topics: 0 });
  });
  it('lists children A to Z', () => {
    expect(childrenOf('pol', topics).map((t) => t.id)).toEqual(['theory']);
  });
  it('groups A to Z, accents under their letter', () => {
    const groups = byLetter([{ title: 'Ögham' }, { title: 'art' }, { title: '1984' }, { title: 'Anthropology' }]);
    expect(groups.map(([k, v]) => [k, v.map((x) => x.title)])).toEqual([
      ['A', ['Anthropology', 'art']],
      ['O', ['Ögham']],
      ['#', ['1984']],
    ]);
  });
});
