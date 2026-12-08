// Settings: storage on this device, and tools.

import { OFF_CREDIT, UK_CREDIT } from '../../recipes/nutrition';
import { useEffect, useState } from 'preact/hooks';
import { useLive } from '../context';
import { shortDate } from '../../db/model';
import { storageStatus, type StorageStatus } from '../storage';
import { inAndroidApp, inWindowsApp } from '../native';
import { BackupCard } from '../../backup/BackupCard';
import { SyncCard } from '../../sync/SyncCard';
import { TmdbCard } from '../../media/TmdbCard';
import { TemplatesCard } from '../../templates/TemplateParts';

function size(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

/** The build time as '2 Dec 2026, 15:40', which tells you which version this device has. */
function version(): string {
  const d = new Date(__BUILD__);
  return `${shortDate(d.getTime())}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

export function SettingsScreen() {
  const counts = useLive(async (s) => {
    const all = await s.all();
    const box = await s.outbox();
    return { pages: all.filter((i) => i.kind === 'page').length, topics: all.filter((i) => i.kind === 'topic').length, queued: box.length };
  }, []);
  const [status, setStatus] = useState<StorageStatus>();
  useEffect(() => void storageStatus().then(setStatus), []);

  return (
    <div class="page-wrap">
      <header class="screen-head">
        <h1>Settings</h1>
      </header>

      <section class="card">
        <h2>On this device</h2>
        <dl class="facts">
          <dt>Pages</dt>
          <dd>{counts?.pages ?? '–'}</dd>
          <dt>Topics</dt>
          <dd>{counts?.topics ?? '–'}</dd>
          <dt>Changes waiting to sync</dt>
          <dd>{counts?.queued ?? '–'}</dd>
          <dt>Space used</dt>
          <dd>{status?.used != null ? size(status.used) : '–'}</dd>
          <dt>Kept safe from clean-up</dt>
          <dd>{status ? (status.persisted ? 'Yes' : 'Not yet') : '–'}</dd>
          <dt>Works offline</dt>
          <dd>{status ? (status.offline ? 'Yes' : 'Not here') : '–'}</dd>
          <dt>Version</dt>
          <dd>{version()}</dd>
        </dl>
        {inAndroidApp() && (
          <p class="caption note">
            This is the Android app, with its own copy of your notes, apart from the website’s in Chrome. Sign in to Sync below to keep them matched, or restore a backup to bring
            notes in.
          </p>
        )}
        {inWindowsApp() && (
          <p class="caption note">
            This is the Windows app, with its own copy of your notes, apart from Edge’s. Sign in to Sync below to keep them matched, or restore a backup to bring notes in.
          </p>
        )}
        {status && !status.secure && (
          <p class="caption note">
            This address isn't secure (plain http), so the browser won't keep the app offline or protect its storage. That comes with the app's https home.
          </p>
        )}
      </section>

      <SyncCard />

      <BackupCard />

      <TmdbCard />

      <TemplatesCard />

      <section class="card">
        <h2>Tools</h2>
        <ul class="link-list">
          <li>
            <a href="#/import">Bring books from Notion</a>
            <span class="caption">Add the books from a Notion database export (its CSV files)</span>
          </li>
          <li>
            <a href="#/media-import">Bring in films and series</a>
            <span class="caption">From your Netflix viewing history or a Letterboxd export</span>
          </li>
          <li>
            <a href="./pen-test.html">Pen test</a>
            <span class="caption">Check how the pen feels on this device</span>
          </li>
          <li>
            <a href="./styleguide.html">Style guide</a>
            <span class="caption">Colours, type and the pieces the app is built from</span>
          </li>
        </ul>
      </section>

      <section class="card">
        <h2>Recipe nutrition</h2>
        <p class="caption">{UK_CREDIT} Contains public sector information licensed under the Open Government Licence v3.0.</p>
        <p class="caption">{OFF_CREDIT} Only a pack's barcode number is sent, when you look one up.</p>
      </section>
    </div>
  );
}
