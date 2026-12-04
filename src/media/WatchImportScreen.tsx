// Filling in the past from Netflix and Letterboxd. Pick the file (CSV or the ZIP),
// check the preview, then add. Only what's new is added: titles already in Media get
// their missing watches, and your own stars and words are never changed.

import { useEffect, useMemo, useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { setSection } from '../app/router';
import { ratingWords } from '../library/library';
import { fillShowsPending } from './fill';
import { dayShort, formatLabel, watchStateLabel } from './media';
import { tmdbKey } from './tmdb';
import { netflixProfiles, planImport, readLetterboxd, readNetflix, rowChanges, type ImportTitle } from './watchImport';
import { csvFilesIn } from './zip';

const PREVIEW = 200;
type From = 'netflix' | 'letterboxd';
type Files = { name: string; text: string }[];

const n = (x: number, one: string, many: string) => `${x.toLocaleString('en-GB')} ${x === 1 ? one : many}`;

/** Netflix's file: the short NetflixViewingHistory.csv, or ViewingActivity.csv from the full download. */
function netflixFile(files: Files) {
  return files.find((f) => /viewingactivity\.csv$/i.test(f.name)) ?? files.find((f) => /netflixviewinghistory.*\.csv$/i.test(f.name)) ?? files.find((f) => /^title,/i.test(f.text.replace(/^﻿/, '')));
}

export function WatchImportScreen() {
  const store = useStore();
  const shows = useLive((s) => s.all('show'), []);
  const [from, setFrom] = useState<From>('netflix');
  const [files, setFiles] = useState<Files>([]);
  const [profile, setProfile] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  const [lookups, setLookups] = useState(true);
  const [adding, setAdding] = useState(false);
  const [done, setDone] = useState<{ added: number; updated: number } | null>(null);
  const hasKey = !!tmdbKey();

  useEffect(() => {
    setSection('media');
    return () => setSection(null);
  }, []);

  const nf = from === 'netflix' ? netflixFile(files) : undefined;
  const profiles = useMemo(() => (nf ? netflixProfiles(nf.text) : []), [nf]);
  const titles: ImportTitle[] = useMemo(() => {
    if (from === 'netflix') return nf && (!profiles.length || profile) ? readNetflix(nf.text, profiles.length ? profile : null) : [];
    return readLetterboxd(files);
  }, [from, files, nf, profile, profiles]);
  const rows = useMemo(() => (shows ? planImport(titles, shows) : []), [titles, shows, done]);
  const toAdd = rows.filter((r) => !r.existing);
  const toUpdate = rows.filter((r) => r.existing && !r.skip);
  const skipped = rows.length - toAdd.length - toUpdate.length;

  const pick = async (list: FileList | null) => {
    setProblem('');
    setDone(null);
    setProfile(null);
    if (!list?.length) return;
    const read: Files = [];
    try {
      for (const f of Array.from(list)) {
        if (/\.zip$/i.test(f.name)) read.push(...(await csvFilesIn(await f.arrayBuffer())));
        else if (/\.csv$/i.test(f.name)) read.push({ name: f.name, text: await f.text() });
      }
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'That file couldn’t be read.');
    }
    if (!read.length) setProblem((p) => p || 'No CSV files found. Pick the .csv file, or the .zip as it downloaded.');
    setFiles(read);
  };

  const add = async () => {
    setAdding(true);
    try {
      for (const r of [...toAdd, ...toUpdate]) {
        const { create, update } = rowChanges(r, lookups && hasKey);
        if (create) await store.create('show', create);
        else if (update && r.existing) await store.update<'show'>(r.existing.id, update);
      }
      setDone({ added: toAdd.length, updated: toUpdate.length });
      setFiles([]);
      if (lookups && hasKey) void fillShowsPending(store).catch(() => undefined);
    } finally {
      setAdding(false);
    }
  };

  const nothingFound = files.length > 0 && !titles.length && !(from === 'netflix' && profiles.length && !profile);

  return (
    <div class="page-wrap import-wrap">
      <p class="label">
        <a class="back-link" href="#/media">
          ‹ Media
        </a>
      </p>
      <header class="screen-head">
        <h1>Bring in what you’ve watched</h1>
      </header>

      {done && (
        <section class="card" role="status">
          <h2>{[done.added ? n(done.added, 'title added', 'titles added') : '', done.updated ? n(done.updated, 'title filled in', 'titles filled in') : ''].filter(Boolean).join(', ') || 'Nothing new to add'}</h2>
          <p>{lookups && hasKey ? (navigator.onLine ? 'Posters and details are being looked up on TMDB in the background. Only clear matches are used.' : 'Posters and details will be looked up on TMDB once you’re back online.') : 'Each title’s page has a Look up button if you’d like a poster later.'}</p>
          <div class="button-row">
            <a class="btn btn-primary" href="#/media">
              Go to Media
            </a>
            <a class="btn" href="#/watching">
              Your watching
            </a>
          </div>
        </section>
      )}

      <div class="segmented" role="group" aria-label="Bring in from">
        {(['netflix', 'letterboxd'] as const).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={from === f}
            onClick={() => {
              setFrom(f);
              setFiles([]);
              setProblem('');
              setDone(null);
            }}
          >
            {f === 'netflix' ? 'Netflix' : 'Letterboxd'}
          </button>
        ))}
      </div>

      <section class="card">
        <h2>1. Download your history</h2>
        {from === 'netflix' ? (
          <ol class="steps">
            <li>On netflix.com, open Account, then Profiles, choose your profile and open Viewing activity.</li>
            <li>At the bottom, choose Download all. You get NetflixViewingHistory.csv.</li>
            <li>Or, if you asked Netflix for all your personal information, use the ZIP it sent: this app finds ViewingActivity.csv inside and asks which profile is yours.</li>
          </ol>
        ) : (
          <ol class="steps">
            <li>On letterboxd.com, open Settings, then Data, and choose Export your data.</li>
            <li>You get a ZIP. Pick it as it is; this app reads the diary, watched, ratings and watchlist files inside.</li>
          </ol>
        )}
      </section>

      <section class="card">
        <h2>2. Pick the file</h2>
        <label class="choice">
          <input
            class="field"
            aria-label={from === 'netflix' ? 'Netflix file' : 'Letterboxd file'}
            type="file"
            accept=".csv,.zip,text/csv,application/zip"
            multiple
            onChange={(e) => void pick((e.target as HTMLInputElement).files)}
          />
        </label>
        <p class="caption">The file is read on this device and not kept. Nothing is sent anywhere{lookups && hasKey ? ' except the titles, to TMDB, to find posters' : ''}.</p>
        {problem && <p class="caption note">{problem}</p>}
        {nothingFound && <p class="caption note">{from === 'netflix' ? 'No viewing history found in that file. It should have Title and Date columns.' : 'No films found. Pick the ZIP from Letterboxd, or its diary.csv, watched.csv, ratings.csv or watchlist.csv.'}</p>}
        {profiles.length > 0 && (
          <label class="choice">
            <span class="label">Which profile is yours?</span>
            <select class="field" value={profile ?? ''} onChange={(e) => setProfile((e.target as HTMLSelectElement).value || null)}>
              <option value="" disabled>
                Choose…
              </option>
              {profiles.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>

      {rows.length > 0 && (
        <section class="card">
          <h2>3. Check and add</h2>
          <p>
            {[toAdd.length ? n(toAdd.length, 'new title', 'new titles') : '', toUpdate.length ? `${n(toUpdate.length, 'title', 'titles')} already here with something new` : '', skipped ? `${n(skipped, 'title', 'titles')} already here and left alone` : ''].filter(Boolean).join(', ')}.
          </p>
          <p class="caption">
            {from === 'netflix'
              ? 'Films go to Watched and series to Watching, with each episode ticked. Episodes are numbered in the order you watched them, so check the seasons on a series’ page.'
              : 'Watched films come with their dates and stars; your watchlist goes to Want to watch.'}{' '}
            Titles already in Media only gain watches they don’t have. Stars are filled in only where you have none.
          </p>
          <label class="check-row">
            <input type="checkbox" checked={lookups && hasKey} disabled={!hasKey} onChange={(e) => setLookups((e.target as HTMLInputElement).checked)} />
            <span>{hasKey ? 'Look up posters and details on TMDB (only clear matches)' : 'Looking up posters needs a TMDB key in Settings'}</span>
          </label>
          <div class="button-row">
            <button type="button" class="btn btn-primary" disabled={adding || !(toAdd.length + toUpdate.length)} onClick={add}>
              {adding ? 'Adding…' : `Add ${n(toAdd.length + toUpdate.length, 'title', 'titles')}`}
            </button>
          </div>
          <ul class="import-preview">
            {rows.slice(0, PREVIEW).map((r, i) => {
              const t = r.item;
              const dated = r.newWatches.filter((w) => w.day).map((w) => w.day!).sort();
              const eps = r.newWatches.filter((w) => w.episode !== undefined).length;
              const what = r.skip
                ? 'Already in Media, left alone'
                : r.existing
                  ? ['Already in Media', r.newWatches.length ? `adds ${eps ? n(eps, 'episode', 'episodes') : n(r.newWatches.length, 'watch', 'watches')}` : '', r.existing.rating === null && t.rating !== null ? `adds ${ratingWords(t.rating)}` : ''].filter(Boolean).join(' · ')
                  : [formatLabel(t.format), t.year, watchStateLabel(t.state), eps ? n(eps, 'episode', 'episodes') : r.newWatches.length > 1 ? n(r.newWatches.length, 'watch', 'watches') : '', t.rating !== null ? ratingWords(t.rating) : ''].filter(Boolean).join(' · ');
              return (
                <li key={i} class={r.skip ? 'skipped' : ''}>
                  <div class="import-title">
                    <strong>{t.title}</strong>
                  </div>
                  <div class="caption">
                    {what}
                    {!r.skip && dated.length > 0 && ` · ${dated.length > 1 ? `${dayShort(dated[0])} to ${dayShort(dated[dated.length - 1])}` : dayShort(dated[0])}`}
                  </div>
                </li>
              );
            })}
          </ul>
          {rows.length > PREVIEW && <p class="caption">and {n(rows.length - PREVIEW, 'more title', 'more titles')}.</p>}
        </section>
      )}
    </div>
  );
}
