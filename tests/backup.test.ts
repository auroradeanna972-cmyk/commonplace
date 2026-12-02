import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { backupDue, backupName, makeBackup, readBackup } from '../src/backup/backup';
import { Store } from '../src/db/store';

const DAY = 24 * 60 * 60 * 1000;

describe('backup timing', () => {
  it('is due when never made or a week old', () => {
    expect(backupDue(undefined, 0)).toBe(true);
    expect(backupDue(0, 7 * DAY - 1)).toBe(false);
    expect(backupDue(0, 7 * DAY)).toBe(true);
  });
  it('names the file by local date', () => {
    expect(backupName(new Date(2026, 11, 2, 23, 30))).toBe('commonplace-2026-12-02.json');
  });
});

describe('backup files', () => {
  it('round-trips through JSON and restores into another store', async () => {
    const a = await Store.open({ factory: new IDBFactory() });
    await a.create('page', { title: 'Sample', day: null, doc: null, text: 'Made-up note', topics: [], links: [] });
    const text = JSON.stringify(makeBackup(await a.all(undefined, true)));
    const b = await Store.open({ factory: new IDBFactory() });
    const restored = await b.applyRemote(readBackup(text).items);
    expect(restored).toHaveLength(1);
    expect((await b.all('page'))[0].title).toBe('Sample');
  });
  it('refuses files that are not backups, with a plain reason', () => {
    expect(() => readBackup('not json')).toThrow(/isn't JSON/);
    expect(() => readBackup('{"app":"other","items":[]}')).toThrow(/isn't a Commonplace backup/);
    expect(() => readBackup('{"app":"commonplace","version":2,"items":[]}')).toThrow(/newer version/);
    expect(() => readBackup('{"app":"commonplace","version":1,"items":[{"id":1}]}')).toThrow(/damaged/);
  });
});
