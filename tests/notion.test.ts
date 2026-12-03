// Reading a Notion book database export, with made-up files only.

import { describe, expect, it } from 'vitest';
import { bookFrom, databaseName, groupFiles, importRows, notionDate, notionStars, parseCsv, readNotionCsv, sameBook, stateFromName } from '../src/library/notion';

describe('parseCsv', () => {
  it('reads quoted cells, commas, line breaks, doubled quotes and a BOM', () => {
    const rows = parseCsv('﻿Name,Note\r\n"Salt, Road","Said ""hello""\nthen left"\r\n\r\nPlain,\n');
    expect(rows).toEqual([
      ['Name', 'Note'],
      ['Salt, Road', 'Said "hello"\nthen left'],
      ['Plain', ''],
    ]);
  });
  it('keeps a last row with no line break', () => {
    expect(parseCsv('a,b\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
});

describe('file names', () => {
  it('drops the id and _all', () => {
    expect(databaseName('Currently reading 0123456789abcdef0123456789abcdef_all.csv')).toBe('Currently reading');
    expect(databaseName('Complete 0123456789abcdef0123456789abcdef.csv')).toBe('Complete');
    expect(databaseName('Books.csv')).toBe('Books');
  });
  it('guesses the reading state from the name', () => {
    expect(stateFromName('Currently reading')).toBe('reading');
    expect(stateFromName('Complete')).toBe('read');
    expect(stateFromName('Wish list')).toBe('wish');
    expect(stateFromName('To be read')).toBe('tbr');
    expect(stateFromName('DNF')).toBe('dnf');
    expect(stateFromName('Books')).toBeNull();
  });
});

describe('notionDate', () => {
  it('reads the ways Notion writes dates', () => {
    expect(notionDate('May 2, 2021')).toBe('2021-05-02');
    expect(notionDate('2 May 2021')).toBe('2021-05-02');
    expect(notionDate('2021/05/02')).toBe('2021-05-02');
    expect(notionDate('2021-5-2')).toBe('2021-05-02');
    expect(notionDate('Sept 9, 2020')).toBe('2020-09-09');
  });
  it('takes the end of a range and drops a time', () => {
    expect(notionDate('May 2, 2021 → May 9, 2021')).toBe('2021-05-09');
    expect(notionDate('May 2, 2021 10:30 AM')).toBe('2021-05-02');
  });
  it('gives null for anything else', () => {
    expect(notionDate('')).toBeNull();
    expect(notionDate('June 31, 2021')).toBeNull();
    expect(notionDate('someday')).toBeNull();
  });
});

describe('notionStars', () => {
  it('counts stars, with or without the emoji variation', () => {
    expect(notionStars('⭐️⭐️⭐️⭐️')).toBe(4);
    expect(notionStars('⭐⭐⭐')).toBe(3);
    expect(notionStars('★★★½')).toBe(3.5);
  });
  it('reads numbers', () => {
    expect(notionStars('4')).toBe(4);
    expect(notionStars('4.5')).toBe(4.5);
    expect(notionStars('3/5')).toBe(3);
    expect(notionStars('8/10')).toBe(4);
    expect(notionStars('')).toBeNull();
    expect(notionStars('loved it')).toBeNull();
  });
});

const SAMPLE = [
  'Name,Author,Author (1),Copy of Author,Fiction/Non-Fiction,Finished,Page Count,Publisher,Score /5,Series,Tags,Mood',
  '"The Lantern Orchard ",Wren Hollis,,Ada Fenn,Fiction,"March 3, 2022",312,Moth Press,⭐️⭐️⭐️⭐️,Orchard Cycle,"cosy, Folk tales",calm',
  'Small Rivers,"Tamsin Reed, PhD",Tamsin Reed,,Non-Fiction,,abc,,,,"Nature,  nature ",',
  ',Nobody,,,,,,,,,,',
  'Glass Weather,,,,,"April 1, 2023",0,,★★,,,',
].join('\n');

describe('readNotionCsv', () => {
  const { books, unused } = readNotionCsv(SAMPLE, { fictionAsCategory: true });
  it('reads each book and skips rows with no title', () => {
    expect(books.map((b) => b.title)).toEqual(['The Lantern Orchard', 'Small Rivers', 'Glass Weather']);
  });
  it('joins the author columns in order, one name per cell, no repeats', () => {
    expect(books[0].authors).toEqual(['Wren Hollis', 'Ada Fenn']);
    expect(books[1].authors).toEqual(['Tamsin Reed, PhD', 'Tamsin Reed']);
    expect(books[2].authors).toEqual([]);
  });
  it('reads the other columns', () => {
    expect(books[0]).toMatchObject({ finished: '2022-03-03', pages: 312, publisher: 'Moth Press', rating: 4, series: 'Orchard Cycle' });
    expect(books[1]).toMatchObject({ finished: null, pages: null, publisher: '', rating: null, series: '' });
    expect(books[2]).toMatchObject({ pages: null, rating: 2 });
  });
  it('makes categories from fiction and the tags, tidied and without repeats', () => {
    expect(books[0].categories).toEqual(['Fiction', 'Cosy', 'Folk tales']);
    expect(books[1].categories).toEqual(['Non-fiction', 'Nature']);
    expect(books[2].categories).toEqual([]);
  });
  it('can leave fiction out', () => {
    expect(readNotionCsv(SAMPLE, { fictionAsCategory: false }).books[0].categories).toEqual(['Cosy', 'Folk tales']);
  });
  it('says which columns it left alone', () => {
    expect(unused).toEqual(['Mood']);
  });
  it('copes with an empty file or just a name column', () => {
    expect(readNotionCsv('', { fictionAsCategory: true }).books).toEqual([]);
    expect(readNotionCsv('Name,Score /5\nPaper Moons,⭐️⭐️⭐️⭐️⭐️\n', { fictionAsCategory: true }).books[0]).toMatchObject({ title: 'Paper Moons', rating: 5, authors: [] });
  });
});

describe('sameBook', () => {
  it('matches the same title and first author surname, however written', () => {
    expect(sameBook({ title: 'The Lantern Orchard', authors: ['Wren Hollis'] }, { title: 'lantern orchard', authors: ['W. Hollis'] })).toBe(true);
    expect(sameBook({ title: 'Small Rivers', authors: ['Tamsin Reed, PhD'] }, { title: 'Small Rivers', authors: ['Tamsin Reed'] })).toBe(true);
    expect(sameBook({ title: 'Small Rivers', authors: ['Tamsin Reed PhD'] }, { title: 'Small Rivers', authors: ['Tamsin Reed'] })).toBe(true);
    expect(sameBook({ title: 'Café Nights', authors: [] }, { title: 'Cafe nights', authors: ['Ada Fenn'] })).toBe(true);
  });
  it('keeps different books apart', () => {
    expect(sameBook({ title: 'Small Rivers', authors: ['Tamsin Reed'] }, { title: 'Small Rivers', authors: ['Ada Fenn'] })).toBe(false);
    expect(sameBook({ title: 'Small Rivers', authors: [] }, { title: 'Big Rivers', authors: [] })).toBe(false);
  });
});

describe('bringing files across', () => {
  const plain = 'Name,Score /5\nThe Lantern Orchard,⭐️⭐️⭐️⭐️\n';
  const all = 'Name,Author,Finished,Score /5,Series\nThe Lantern Orchard,Wren Hollis,"March 3, 2022",⭐️⭐️⭐️⭐️,Orchard Cycle\nSmall Rivers,Tamsin Reed,,⭐️⭐️⭐️,\n';
  const reading = 'Name,Author\nGlass Weather,Ada Fenn\nsmall rivers,Tamsin Reed\n';
  const id = '0123456789abcdef0123456789abcdef';
  const groups = groupFiles(
    [
      { name: `Complete ${id}.csv`, text: plain },
      { name: `Complete ${id}_all.csv`, text: all },
      { name: `Currently reading ${id}_all.csv`, text: reading },
    ],
    { fictionAsCategory: true },
  );
  it('uses the _all file when a database was picked twice, and guesses each state', () => {
    expect(groups.map((g) => [g.database, g.state, g.books.length])).toEqual([
      ['Complete', 'read', 2],
      ['Currently reading', 'reading', 2],
    ]);
    expect(groups[0].file).toMatch(/_all\.csv$/);
  });
  it('marks books already in the Library or picked twice', () => {
    const rows = importRows(groups, [{ title: 'Glass Weather', authors: ['A. Fenn'] }]);
    expect(rows.map((r) => [r.book.title, r.skip])).toEqual([
      ['The Lantern Orchard', null],
      ['Small Rivers', null],
      ['Glass Weather', 'library'],
      ['small rivers', 'twice'],
    ]);
  });
  it('makes a Library book, keeping a finished date only for books read or put down', () => {
    const b = groups[0].books[0];
    expect(bookFrom(b, 'read', true)).toMatchObject({ title: 'The Lantern Orchard', authors: ['Wren Hollis'], finished: '2022-03-03', rating: 4, series: 'Orchard Cycle', state: 'read', lookup: 'pending', source: 'import:notion', started: null });
    expect(bookFrom(b, 'reading', false)).toMatchObject({ finished: null, lookup: null });
  });
});
