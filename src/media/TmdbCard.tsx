// Settings: your TMDB key for film and series posters and details. Kept on this
// device only (not synced, not in backups), so it's pasted once on each device.

import { useState } from 'preact/hooks';
import { useStore } from '../app/context';
import { fillShowsPending } from './fill';
import { keyLooksRight, searchTmdb, setTmdbKey, tmdbKey } from './tmdb';

export function TmdbCard() {
  const store = useStore();
  const [saved, setSaved] = useState(tmdbKey());
  const [typed, setTyped] = useState('');
  const [note, setNote] = useState('');

  const save = async () => {
    const k = typed.trim();
    if (!keyLooksRight(k)) {
      setNote("That doesn't look like TMDB's API key: it's 32 letters and numbers (the shorter one, not the long read access token).");
      return;
    }
    setTmdbKey(k);
    setSaved(k);
    setTyped('');
    setNote('Saved on this device. Checking it…');
    try {
      await searchTmdb('test');
      setNote('Saved on this device, and TMDB accepted it.');
      void fillShowsPending(store).catch(() => undefined);
    } catch (e) {
      setNote((e as Error).message === 'The key was not accepted' ? "Saved, but TMDB didn't accept it. Check it's the API key from TMDB's Settings → API." : "Saved. It'll be checked the next time you're online.");
    }
  };

  return (
    <section class="card">
      <h2>Film and series lookups</h2>
      <p class="caption">
        Posters, details and where to watch in the UK come from The Movie Database (TMDB), with your own free key. It stays on this device: it isn't synced or put in backups, so paste it once on each device.
      </p>
      {saved ? (
        <div class="button-row">
          <span>Key saved on this device (ending {saved.slice(-4)})</span>
          <button
            class="btn btn-small"
            type="button"
            onClick={() => {
              setTmdbKey('');
              setSaved('');
              setNote('Removed from this device.');
            }}
          >
            Remove
          </button>
        </div>
      ) : (
        <form
          class="button-row"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <input class="field" value={typed} autocomplete="off" spellcheck={false} placeholder="Paste your TMDB API key" aria-label="TMDB API key" onInput={(e) => setTyped((e.target as HTMLInputElement).value)} />
          <button class="btn btn-primary" type="submit" disabled={!typed.trim()}>
            Save
          </button>
        </form>
      )}
      {note && (
        <p class="caption" role="status">
          {note}
        </p>
      )}
      <p class="caption">This app uses the TMDB API but is not endorsed or certified by TMDB. Where to watch is from JustWatch, through TMDB.</p>
    </section>
  );
}
