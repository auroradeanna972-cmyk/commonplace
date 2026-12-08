// JSON export, restore, and the weekly backup file.
// Where the browser allows it (Edge on the Surface), the backup is written straight
// into a folder you choose; otherwise it downloads.

import { saveInApp } from '../app/native';
import { dayKey, type Item } from '../db/model';
import type { Store } from '../db/store';

export const BACKUP_EVERY_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface BackupFile {
  app: 'commonplace';
  version: 1;
  exported: string; // ISO time, UTC
  items: Item[];
}

export function makeBackup(items: Item[], now: Date = new Date()): BackupFile {
  return { app: 'commonplace', version: 1, exported: now.toISOString(), items };
}

export function backupName(now: Date = new Date()): string {
  return `commonplace-${dayKey(now)}.json`;
}

/** Whether a weekly backup is due: never made, or 7 days or more ago. */
export function backupDue(last: number | undefined, now: number): boolean {
  return last === undefined || now - last >= BACKUP_EVERY_DAYS * DAY_MS;
}

/** Reads a backup file's text; throws with a plain reason if it isn't one. */
export function readBackup(text: string): BackupFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("This file isn't a Commonplace backup (it isn't JSON).");
  }
  const b = data as Partial<BackupFile>;
  if (b?.app !== 'commonplace' || !Array.isArray(b.items)) throw new Error("This file isn't a Commonplace backup.");
  if (b.version !== 1) throw new Error('This backup is from a newer version of Commonplace.');
  const ok = b.items.every((i) => i && typeof i.id === 'string' && typeof i.updated === 'number' && ['food', 'page', 'topic', 'contents', 'notebook', 'ink', 'book', 'cover', 'quote', 'show', 'board', 'note', 'picture', 'collection', 'record', 'chart', 'template'].includes(i.kind));
  if (!ok) throw new Error('Some items in this backup are damaged, so nothing was restored.');
  return b as BackupFile;
}

// ---- writing files (browser only) ----

const LAST_KEY = 'lastBackup';
const FOLDER_KEY = 'backupFolder';

type DirHandle = FileSystemDirectoryHandle & {
  queryPermission?(o: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission?(o: { mode: 'readwrite' }): Promise<PermissionState>;
};

export function canUseFolder(): boolean {
  return window.isSecureContext && 'showDirectoryPicker' in window;
}

export async function lastBackup(store: Store): Promise<number | undefined> {
  return store.getMeta<number>(LAST_KEY);
}

export async function backupFolder(store: Store): Promise<DirHandle | undefined> {
  return store.getMeta<DirHandle>(FOLDER_KEY);
}

export async function chooseFolder(store: Store): Promise<string | null> {
  const pick = (window as unknown as { showDirectoryPicker(o: object): Promise<DirHandle> }).showDirectoryPicker;
  try {
    const dir = await pick({ id: 'commonplace-backup', mode: 'readwrite', startIn: 'documents' });
    await store.setMeta(FOLDER_KEY, dir);
    return dir.name;
  } catch {
    return null; // cancelled
  }
}

async function contents(store: Store): Promise<string> {
  return JSON.stringify(makeBackup(await store.all(undefined, true)), null, 1);
}

export function download(name: string, text: string): void {
  if (saveInApp(name, 'application/json', text)) return; // the Android app: its "Save as" screen
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Download every item as JSON (an export is also counted as a backup). */
export async function exportNow(store: Store): Promise<void> {
  download(backupName(), await contents(store));
  await store.setMeta(LAST_KEY, Date.now());
}

/**
 * Write the backup into the chosen folder. `ask` may show the browser's permission
 * prompt, so pass it only from a button press. Returns where it went, or null.
 */
export async function backUpToFolder(store: Store, ask: boolean): Promise<string | null> {
  const dir = await backupFolder(store);
  if (!dir) return null;
  let state = (await dir.queryPermission?.({ mode: 'readwrite' })) ?? 'granted';
  if (state !== 'granted' && ask) state = (await dir.requestPermission?.({ mode: 'readwrite' })) ?? 'denied';
  if (state !== 'granted') return null;
  const file = await dir.getFileHandle(backupName(), { create: true });
  const w = await file.createWritable();
  await w.write(await contents(store));
  await w.close();
  await store.setMeta(LAST_KEY, Date.now());
  return `${dir.name}/${backupName()}`;
}

/** On start: if a backup is due and the folder can be written without asking, do it quietly. */
export async function quietBackup(store: Store): Promise<void> {
  try {
    if (!canUseFolder() || !backupDue(await lastBackup(store), Date.now())) return;
    if ((await store.all()).length === 0) return;
    await backUpToFolder(store, false);
  } catch {
    /* tried again next time */
  }
}

/** Bring items back from a backup: newer versions win, nothing newer is overwritten. */
export async function restore(store: Store, text: string): Promise<number> {
  const b = readBackup(text);
  return (await store.applyRemote(b.items)).length;
}
