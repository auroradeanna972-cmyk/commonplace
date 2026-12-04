import { describe, expect, it } from 'vitest';
import { addOption, byOrder, changeOption, convertValue, newCollection, newProp, NAME_ID, optionsAfter, parseNumber, relatedOf, safeUrl, setValue, showValue, STARTERS, tidyUrl } from '../src/collections/collections';
import { refsOf, type CollectionProp, type RecordItem } from '../src/db/model';

let n = 0;
const id = () => `p${++n}`;

const props: CollectionProp[] = [
  { id: NAME_ID, name: 'Name', type: 'text' },
  { id: 'kind', name: 'Type', type: 'select', options: ['Café', 'Walk'] },
  { id: 'tags', name: 'For', type: 'multi', options: ['Calm', 'Focus'] },
  { id: 'near', name: 'Near', type: 'link', target: 'c2' },
];

const record = (over: Partial<RecordItem> = {}): RecordItem => ({
  id: 'r1', kind: 'record', created: 1, updated: 1, deleted: false, source: 'app', refs: [],
  collection: 'c1', title: 'Sample place', values: {}, doc: null, text: '', links: [], related: [], ...over,
});

describe('making collections', () => {
  it('starts every collection with the name, then the starter’s properties with fresh ids', () => {
    n = 0;
    const c = newCollection(STARTERS[0], id);
    expect(c.title).toBe('Places');
    expect(c.props[0]).toEqual({ id: NAME_ID, name: 'Name', type: 'text' });
    expect(c.props.slice(1).map((p) => p.id)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
    // Choices are copied, so changing them never changes the starter.
    c.props[1].options!.push('Pub');
    expect(STARTERS[0].props[0].options).not.toContain('Pub');
  });
  it('gives an empty collection a name and one text property', () => {
    const c = newCollection(null, id, 'Recipes to try');
    expect(c.title).toBe('Recipes to try');
    expect(c.props.map((p) => p.type)).toEqual(['text', 'text']);
  });
  it('has the four starters', () => {
    expect(STARTERS.map((s) => s.title)).toEqual(['Places', 'Plants', 'Crystals', 'Study topics']);
  });
});

describe('values', () => {
  it('saves the name as the title', () => {
    expect(setValue(props, record(), NAME_ID, 'Corner café')).toEqual({ title: 'Corner café' });
  });
  it('leaves empty values out', () => {
    const r = record({ values: { kind: 'Café' } });
    expect(setValue(props, r, 'kind', null).values).toEqual({});
    expect(setValue(props, r, 'tags', []).values).toEqual({ kind: 'Café' });
  });
  it('keeps the linked records in step and puts them in refs', () => {
    const change = setValue(props, record(), 'near', ['r9', 'r8']);
    expect(change.related).toEqual(['r9', 'r8']);
    const r = record({ ...change, links: ['page1'] });
    expect(refsOf(r).sort()).toEqual(['page1', 'r8', 'r9']);
    expect(relatedOf(props, { tags: ['Calm'] })).toEqual([]);
  });
  it('reads numbers as typed', () => {
    expect(parseNumber('1,200.50')).toBe(1200.5);
    expect(parseNumber('£3')).toBe(3);
    expect(parseNumber('-2')).toBe(-2);
    expect(parseNumber('a few')).toBeNull();
    expect(parseNumber('')).toBeNull();
  });
  it('tidies web addresses and only opens http ones', () => {
    expect(tidyUrl('example.com/menu')).toBe('https://example.com/menu');
    expect(tidyUrl('http://example.com')).toBe('http://example.com');
    expect(tidyUrl('  ')).toBeNull();
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('https://example.com')).toBe('https://example.com');
  });
  it('shows values in words', () => {
    const t = (i: string) => (i === 'r9' ? 'The park' : undefined);
    expect(showValue({ id: 'd', name: 'D', type: 'date' }, '2026-03-12', t)).toBe('12 Mar 2026');
    expect(showValue({ id: 'r', name: 'R', type: 'rating' }, 3.5, t)).toBe('3½ stars');
    expect(showValue({ id: 'n', name: 'N', type: 'number' }, 1200.5, t)).toBe('1,200.5');
    expect(showValue(props[2], ['Calm', 'Focus'], t)).toBe('Calm, Focus');
    expect(showValue(props[3], ['r9', 'gone'], t)).toBe('The park, A deleted record');
    expect(showValue({ id: 'u', name: 'U', type: 'url' }, 'https://www.example.com/', t)).toBe('example.com');
    expect(showValue({ id: 'c', name: 'C', type: 'check' }, true, t)).toBe('Yes');
    expect(showValue({ id: 'c', name: 'C', type: 'check' }, undefined, t)).toBe('');
  });
});

describe('choices', () => {
  it('adds a choice once, ignoring capitals and blanks', () => {
    expect(addOption(props[1], ' Shop ').options).toEqual(['Café', 'Walk', 'Shop']);
    expect(addOption(props[1], 'café')).toBe(props[1]);
    expect(addOption(props[1], '  ')).toBe(props[1]);
  });
  it('renames and removes a choice in every record that has it', () => {
    const rs = [record({ id: 'a', values: { kind: 'Café' } }), record({ id: 'b', values: { kind: 'Walk' } }), record({ id: 'c', values: { tags: ['Calm', 'Focus'] } })];
    expect(changeOption(props[1], rs, 'Café', 'Coffee')).toEqual([{ id: 'a', values: { kind: 'Coffee' } }]);
    expect(changeOption(props[1], rs, 'Café', null)).toEqual([{ id: 'a', values: {} }]);
    expect(changeOption(props[2], rs, 'Calm', 'Focus')).toEqual([{ id: 'c', values: { tags: ['Focus'] } }]);
    expect(changeOption(props[2], rs, 'Focus', null)).toEqual([{ id: 'c', values: { tags: ['Calm'] } }]);
  });
});

describe('changing a property’s type', () => {
  it('keeps what it can', () => {
    expect(convertValue('text', 'number', '12')).toBe(12);
    expect(convertValue('text', 'number', 'twelve')).toBeNull();
    expect(convertValue('number', 'text', 12.5)).toBe('12.5');
    expect(convertValue('select', 'multi', 'Café')).toEqual(['Café']);
    expect(convertValue('multi', 'select', ['Calm', 'Focus'])).toBe('Calm');
    expect(convertValue('text', 'multi', 'Calm, Focus')).toEqual(['Calm', 'Focus']);
    expect(convertValue('text', 'check', 'yes')).toBe(true);
    expect(convertValue('number', 'rating', 3.3)).toBe(3.5);
    expect(convertValue('number', 'rating', 9)).toBe(5);
    expect(convertValue('rating', 'text', 4)).toBe('4 stars');
    expect(convertValue('date', 'text', '2026-03-12')).toBe('12 Mar 2026');
    expect(convertValue('text', 'url', 'example.com')).toBe('https://example.com');
    expect(convertValue('text', 'link', 'anything')).toBeNull();
  });
  it('adds the choices that converted values need', () => {
    expect(optionsAfter(newProp('multi', 'x'), [['Calm'], 'Focus', ['Calm'], null])).toEqual(['Calm', 'Focus']);
    expect(optionsAfter(newProp('text', 'x'), ['a'])).toBeUndefined();
  });
});

describe('order', () => {
  it('keeps rows in the order they were added', () => {
    const rs = [record({ id: 'b', order: 2 }), record({ id: 'a', order: 1 }), record({ id: 'c', created: 0 })];
    expect(byOrder(rs).map((r) => r.id)).toEqual(['c', 'a', 'b']);
  });
});
