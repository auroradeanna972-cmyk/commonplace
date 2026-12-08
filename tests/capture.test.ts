import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { addToDay, appendBlocks, appendText, blocksText, bookBlock, noteBlocks, pictureBlock, pictureUsed, timeLabel } from '../src/capture/capture';
import { Store } from '../src/db/store';
import type { DocNode } from '../src/pages/links';

// Made-up sample notes only.
const at = new Date(2026, 11, 8, 9, 5);

describe('what quick capture adds', () => {
  it('stamps a note with the time, a paragraph a line, without blank ends', () => {
    expect(timeLabel(at)).toBe('09:05');
    const blocks = noteBlocks('\n  Seed swap on Saturday\n\nBring labels\n\n', at);
    expect(blocks).toHaveLength(3);
    expect(blocks[0].content?.map((c) => c.text)).toEqual(['09:05', ' ', 'Seed swap on Saturday']);
    expect(blocks[1]).toEqual({ type: 'paragraph' });
    expect(blocksText(blocks)).toBe('09:05 Seed swap on Saturday\n\nBring labels');
    expect(noteBlocks('   \n ', at)).toEqual([]);
  });

  it('links a book, saying where it went when it was just added', () => {
    const added = bookBlock({ id: 'b1', title: 'A Made-up Book' }, at, 'To be read');
    expect(blocksText([added])).toBe('09:05 Added A Made-up Book to To be read');
    expect(added.content?.find((c) => c.type === 'ref')?.attrs).toEqual({
      id: 'b1',
      label: 'A Made-up Book',
    });
    expect(blocksText([bookBlock({ id: 'b1', title: ' ' }, at, null)])).toBe('09:05 Untitled');
  });

  it('adds to the end of a page, using up an empty last line', () => {
    const doc = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Morning' }] }, { type: 'paragraph' }],
    };
    const pic = pictureBlock('pic1', '  The allotment ');
    const next = appendBlocks(doc, [pic]);
    expect(next.content?.map((n) => n.type)).toEqual(['paragraph', 'pagePicture', 'paragraph']); // a line to write on after the photo
    expect(pic.attrs).toEqual({ picture: 'pic1', caption: 'The allotment' });
    expect(appendBlocks(null, [pic])).toEqual({
      type: 'doc',
      content: [pic, { type: 'paragraph' }],
    });
    expect(appendBlocks(next, noteBlocks('Later', at)).content?.map((n) => n.type)).toEqual(['paragraph', 'pagePicture', 'paragraph']);
    expect(appendText('Morning\n', [pic])).toBe('Morning\nThe allotment');
    expect(appendText('', [pic])).toBe('The allotment');
  });

  it('knows when a photo is still on a page', () => {
    const pages = [
      {
        id: 'p1',
        deleted: false,
        doc: { type: 'doc', content: [pictureBlock('pic1', '')] },
      },
      {
        id: 'p2',
        deleted: true,
        doc: { type: 'doc', content: [pictureBlock('pic2', '')] },
      },
    ];
    expect(pictureUsed(pages, 'pic1')).toBe(true);
    expect(pictureUsed(pages, 'pic2')).toBe(false);
    expect(pictureUsed(pages, 'pic3')).toBe(false);
  });
});

describe('adding to a day', () => {
  it("makes the day's page when there isn't one, then adds to the same page", async () => {
    const store = await Store.open({ factory: new IDBFactory() });
    const first = await addToDay(store, '2026-12-08', async () => noteBlocks('First thought', at));
    expect(first.day).toBe('2026-12-08');
    expect(first.text).toBe('09:05 First thought');
    let owner = '';
    const second = await addToDay(store, '2026-12-08', async (pageId) => {
      owner = pageId;
      return [bookBlock({ id: 'b1', title: 'A Made-up Book' }, at, null)];
    });
    expect(owner).toBe(first.id);
    expect(second.id).toBe(first.id);
    expect(second.text).toBe('09:05 First thought\n09:05 A Made-up Book');
    expect(second.links).toEqual(['b1']);
    expect((second.doc as DocNode).content).toHaveLength(2);
    expect((await store.all('page')).length).toBe(1);
  });
});
