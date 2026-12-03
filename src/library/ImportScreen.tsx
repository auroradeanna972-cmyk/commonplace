// Bringing a Notion book database across. Pick the CSV files from Notion's export, check
// the preview, then add them. Books already in the Library are left alone.

import { useEffect, useMemo, useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { setSection } from '../app/router';
import { shortDate, type ReadingState } from '../db/model';
import { fillPending } from './fill';
import { stateLabel, STATES } from './library';
import { bookFrom, groupFiles, importRows, type ImportFile } from './notion';
import { Stars } from './Stars';

export function ImportScreen() {
  const store = useStore();
  const library = useLive((s) => s.all('book'), []);
  const [files, setFiles] = useState<ImportFile[]>([]);
  const [fiction, setFiction] = useState(true);
  const [lookups, setLookups] = useState(true);
  const [states, setStates] = useState<Record<string, ReadingState>>({});
  const [unreadable, setUnreadable] = useState('');
  const [adding, setAdding] = useState(false);
  const [done, setDone] = useState<number | null>(null);

  useEffect(() => {
    setSection('library');
    return () => setSection(null);
  }, []);

  const groups = useMemo(() => groupFiles(files, { fictionAsCategory: fiction }), [files, fiction]);
  const rows = useMemo(() => (library ? importRows(groups, library) : []), [groups, library, done]);
  const stateOf = (i: number): ReadingState | null => states[groups[i].database] ?? groups[i].state;
  const toAdd = rows.filter((r) => !r.skip);
  const needsState = groups.some((_, i) => !stateOf(i));

  const pick = async (list: FileList | null) => {
    if (!list?.length) return;
    const read: ImportFile[] = [];
    const bad: string[] = [];
    for (const f of Array.from(list)) {
      if (!/\.csv$/i.test(f.name)) {
        bad.push(f.name);
        continue;
      }
      read.push({ name: f.name, text: await f.text() });
    }
    setUnreadable(bad.length ? `Left out (not CSV files): ${bad.join(', ')}. In a Notion export the books are in the files ending .csv.` : '');
    setFiles(read);
    setDone(null);
  };

  const add = async () => {
    setAdding(true);
    try {
      for (const r of toAdd) await store.create('book', bookFrom(r.book, stateOf(r.group)!, lookups));
      setDone(toAdd.length);
      setFiles([]);
      if (lookups) void fillPending(store).catch(() => undefined);
    } finally {
      setAdding(false);
    }
  };

  return (
    <div class="page-wrap import-wrap">
      <p class="label">
        <a class="back-link" href="#/library">
          ‹ Library
        </a>
      </p>
      <header class="screen-head">
        <h1>Bring books from Notion</h1>
      </header>

      {done !== null && (
        <section class="card" role="status">
          <h2>{done === 1 ? '1 book added' : `${done} books added`}</h2>
          <p>
            {lookups && navigator.onLine
              ? 'Covers, ISBNs and page counts are being looked up on Open Library in the background. Only clear matches are used, and only empty details are filled in.'
              : lookups
                ? 'Covers and details will be looked up on Open Library once you’re back online.'
                : 'Each book page has a Look up button if you’d like a cover later.'}
          </p>
          <div class="button-row">
            <a class="btn btn-primary" href="#/library">
              Go to the Library
            </a>
          </div>
        </section>
      )}

      <section class="card">
        <h2>1. Export from Notion</h2>
        <ol class="steps">
          <li>In Notion, open the book database and choose ••• then Export.</li>
          <li>Choose Markdown &amp; CSV and download the zip.</li>
          <li>Unzip it. Each database has a CSV file; the one ending “_all” has every column.</li>
        </ol>
      </section>

      <section class="card">
        <h2>2. Pick the CSV files</h2>
        <label class="choice">
          <input
            class="field"
            aria-label="CSV files from Notion"
            type="file"
            accept=".csv,text/csv"
            multiple
            onChange={(e) => {
              const input = e.target as HTMLInputElement;
              void pick(input.files);
            }}
          />
        </label>
        <p class="caption">You can pick several at once, such as Currently reading and Complete. The files are read on this device and not kept.</p>
        {unreadable && <p class="caption note">{unreadable}</p>}
      </section>

      {groups.length > 0 && (
        <section class="card">
          <h2>3. Check each list</h2>
          <ul class="import-groups">
            {groups.map((g, i) => (
              <li key={g.database}>
                <div>
                  <strong>{g.database || 'Untitled'}</strong>
                  <span class="caption">
                    {' '}
                    · {g.books.length === 1 ? '1 book' : `${g.books.length} books`}
                  </span>
                </div>
                <label class="choice">
                  <span class="label">Goes to</span>
                  <select
                    class="field"
                    value={stateOf(i) ?? ''}
                    onChange={(e) => setStates({ ...states, [g.database]: (e.target as HTMLSelectElement).value as ReadingState })}
                  >
                    {!stateOf(i) && (
                      <option value="" disabled>
                        Choose…
                      </option>
                    )}
                    {STATES.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
                {g.unused.length > 0 && <p class="caption">Not brought across: {g.unused.join(', ')}</p>}
              </li>
            ))}
          </ul>
          <label class="check-row">
            <input type="checkbox" checked={fiction} onChange={(e) => setFiction((e.target as HTMLInputElement).checked)} />
            <span>Add Fiction or Non-fiction as a category</span>
          </label>
          <label class="check-row">
            <input type="checkbox" checked={lookups} onChange={(e) => setLookups((e.target as HTMLInputElement).checked)} />
            <span>Look up covers, ISBNs and page counts on Open Library (only clear matches; only empty details)</span>
          </label>
        </section>
      )}

      {rows.length > 0 && (
        <section class="card">
          <h2>4. Add them</h2>
          <p>
            {toAdd.length === 1 ? '1 book to add' : `${toAdd.length} books to add`}
            {rows.length > toAdd.length && `, ${rows.length - toAdd.length} already here and left alone`}.
          </p>
          <div class="button-row">
            <button type="button" class="btn btn-primary" disabled={!toAdd.length || needsState || adding} onClick={add}>
              {adding ? 'Adding…' : toAdd.length === 1 ? 'Add 1 book' : `Add ${toAdd.length} books`}
            </button>
          </div>
          {needsState && <p class="caption note">Choose where each list goes first.</p>}
          <ul class="import-preview">
            {rows.map((r, i) => {
              const state = stateOf(r.group);
              const b = r.book;
              return (
                <li key={i} class={r.skip ? 'skipped' : ''}>
                  <div class="import-title">
                    <strong>{b.title}</strong>
                    {b.authors.length > 0 && <span> · {b.authors.join(', ')}</span>}
                  </div>
                  <div class="caption">
                    {r.skip === 'library' ? 'Already in your Library, left alone' : r.skip === 'twice' ? 'Also in another list, added once' : [state ? stateLabel(state) : '', (state === 'read' || state === 'dnf') && b.finished ? `finished ${shortDate(new Date(`${b.finished}T12:00`).getTime())}` : '', b.series, b.categories.join(', ')].filter(Boolean).join(' · ')}
                  </div>
                  {!r.skip && b.rating !== null && <Stars rating={b.rating} size={14} />}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
