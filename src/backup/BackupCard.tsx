// Backups in Settings, and a quiet line on Today when one is due.

import { useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { shortDate } from '../db/model';
import { backUpToFolder, backupDue, backupFolder, canUseFolder, chooseFolder, exportNow, lastBackup, restore } from './backup';

function ago(ms: number | undefined): string {
  if (!ms) return 'Never';
  const days = Math.floor((Date.now() - ms) / 86_400_000);
  if (days <= 0) return `Today (${shortDate(ms)})`;
  if (days === 1) return 'Yesterday';
  return `${days} days ago (${shortDate(ms)})`;
}

export function BackupCard() {
  const store = useStore();
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const info = useLive(async (s) => ({ last: await lastBackup(s), folder: (await backupFolder(s))?.name ?? null }), [msg]);
  const folders = canUseFolder();

  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    try {
      setMsg(await fn());
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section class="card">
      <h2>Backup</h2>
      <dl class="facts">
        <dt>Last backup</dt>
        <dd>{info ? ago(info.last) : '–'}</dd>
        {folders && (
          <>
            <dt>Weekly backup folder</dt>
            <dd>{info?.folder ?? 'Not chosen'}</dd>
          </>
        )}
      </dl>
      <p class="caption note">
        {folders
          ? 'Once a week, Commonplace saves a copy of every note into the folder you choose, by itself when it can. The files are plain JSON and are not encrypted.'
          : "This browser can't save into a folder, so backups download instead. Download one now and then and keep it somewhere safe. The file is plain JSON and is not encrypted."}
      </p>
      <div class="button-row">
        {folders && (
          <button class="btn" disabled={busy} onClick={() => run(async () => ((await chooseFolder(store)) ? 'Folder chosen.' : ''))}>
            {info?.folder ? 'Change folder' : 'Choose folder'}
          </button>
        )}
        {folders && info?.folder && (
          <button class="btn btn-primary" disabled={busy} onClick={() => run(async () => {
                const where = await backUpToFolder(store, true);
                return where ? `Saved ${where}.` : 'The folder needs permission again. Try once more and choose Allow.';
              })}>
            Back up now
          </button>
        )}
        <button class="btn" disabled={busy} onClick={() => run(async () => (await exportNow(store), 'Downloaded.'))}>
          Download a copy (JSON)
        </button>
        <label class="btn file-btn">
          Restore from a file
          <input
            type="file"
            accept="application/json,.json"
            class="sr-only"
            onChange={(e) => {
              const input = e.target as HTMLInputElement;
              const file = input.files?.[0];
              input.value = '';
              if (file)
                void run(async () => {
                  const n = await restore(store, await file.text());
                  return n ? `Restored ${n} ${n === 1 ? 'item' : 'items'}. Anything newer on this device was kept.` : 'Nothing to restore: this device already has everything in that file, or newer.';
                });
            }}
          />
        </label>
      </div>
      {msg && (
        <p class="caption note" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}

/** A quiet line on Today when the weekly backup is due and couldn't happen by itself. */
export function BackupNudge() {
  const info = useLive(async (s) => ({ last: await lastBackup(s), count: (await s.all()).length }), []);
  if (!info || !info.count || !backupDue(info.last, Date.now())) return null;
  return (
    <p class="caption nudge">
      {info.last ? `Last backup ${ago(info.last).toLowerCase()}.` : 'No backup yet.'} <a href="#/settings">Back up in Settings</a>
    </p>
  );
}
