// A series' seasons: tick a season, open it to tick episodes, and give each season its own stars.

import { useEffect, useState } from 'preact/hooks';
import type { SeasonInfo, SeasonMark, ShowItem } from '../db/model';
import { StarPicker } from '../library/Stars';
import { cleanRating } from '../library/library';
import { episodeSeen, markFor, ownSeasons, rateSeason, seasonLine, seasonsOf, toggleEpisode, toggleSeason, upTo } from './seasons';
import { episodeNames, tmdbKey } from './tmdb';

export function SeasonsCard({ show, save }: { show: ShowItem; save: (fields: Partial<ShowItem>) => void }) {
  const [open, setOpen] = useState<number | null>(null);
  const seasons = seasonsOf(show);
  const far = upTo(show);
  const fromTmdb = !!show.tmdb && !!show.seasonList?.length;

  /** Saves new marks; the first tick moves a title from Want to watch to Watching. */
  const mark = (marks: SeasonMark[]) => save({ seasonMarks: marks, ...(show.state === 'want' && marks.some((m) => m.done || m.episodes.length) ? { state: 'watching' as const } : {}) });

  return (
    <section class="card seasons-card">
      <div class="card-head">
        <h2>Seasons</h2>
        {far && <span class="seen-answer">{far}</span>}
      </div>
      {!fromTmdb && (
        <label class="choice season-count">
          <span class="label">How many seasons</span>
          <input
            class="field short-field"
            type="number"
            min={0}
            max={60}
            inputMode="numeric"
            value={seasons.filter((s) => s.number > 0).length || ''}
            onChange={(e) => {
              const n = parseInt((e.target as HTMLInputElement).value, 10);
              const list = ownSeasons(show.seasonList ?? seasonsOf(show), Number.isFinite(n) ? n : 0);
              save({ seasonList: list, seasons: list.length || null });
            }}
          />
        </label>
      )}
      {!seasons.length && <p class="caption">{show.tmdb ? 'TMDB has no seasons for this yet.' : 'Add how many seasons it has to tick them off as you go, or look it up to bring them in.'}</p>}
      <ul class="season-list">
        {seasons.map((s) => {
          const m = markFor(show.seasonMarks, s.number);
          const seen = s.episodes ? (m.done ? s.episodes : m.episodes.length) : null;
          return (
            <li key={s.number} class="season-row">
              <div class="season-main">
                <label class="season-tick">
                  <input type="checkbox" checked={m.done} onChange={() => mark(toggleSeason(show.seasonMarks, s.number))} />
                  <span>
                    <span class="season-name">{s.name}</span>
                    <span class="caption">{[seasonLine(s), !m.done && seen ? `${seen} seen` : ''].filter(Boolean).join(' · ') || ' '}</span>
                  </span>
                </label>
                <StarPicker compact label={`Stars for ${s.name}`} rating={m.rating} onChange={(r) => save({ seasonMarks: rateSeason(show.seasonMarks, s.number, cleanRating(r)) })} />
                <button type="button" class="btn btn-small" aria-expanded={open === s.number} onClick={() => setOpen(open === s.number ? null : s.number)}>
                  {open === s.number ? 'Close' : 'Episodes'}
                </button>
              </div>
              {open === s.number && <Episodes show={show} season={s} mark={m} fromTmdb={fromTmdb} onMark={mark} onCount={(n) => save({ seasonList: seasonsOf(show).map((x) => (x.number === s.number ? { ...x, episodes: n } : x)) })} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Episodes({ show, season, mark, fromTmdb, onMark, onCount }: { show: ShowItem; season: SeasonInfo; mark: SeasonMark; fromTmdb: boolean; onMark: (m: SeasonMark[]) => void; onCount: (n: number | null) => void }) {
  const [names, setNames] = useState<Map<number, string>>(new Map());
  useEffect(() => {
    if (!show.tmdb || show.tmdb.type !== 'tv' || !tmdbKey() || !navigator.onLine) return;
    const ctrl = new AbortController();
    episodeNames(show.tmdb.id, season.number, ctrl.signal)
      .then(setNames)
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [show.tmdb?.id, season.number]);

  const count = season.episodes;
  if (!count)
    return (
      <div class="episodes">
        {!fromTmdb ? (
          <label class="choice">
            <span class="label">How many episodes in {season.name}</span>
            <input
              class="field short-field"
              type="number"
              min={1}
              max={300}
              inputMode="numeric"
              onChange={(e) => {
                const n = parseInt((e.target as HTMLInputElement).value, 10);
                onCount(Number.isFinite(n) && n > 0 ? Math.min(300, n) : null);
              }}
            />
          </label>
        ) : (
          <p class="caption">TMDB doesn't list this season's episodes yet. Tick the whole season when you've seen it.</p>
        )}
      </div>
    );
  return (
    <div class="episodes">
      <ul class="episode-list" aria-label={`${season.name} episodes`}>
        {Array.from({ length: count }, (_, i) => i + 1).map((e) => {
          const name = names.get(e);
          return (
            <li key={e}>
              <button type="button" class="episode" aria-pressed={episodeSeen(mark, e)} onClick={() => onMark(toggleEpisode(show.seasonMarks, season.number, e, count))}>
                <span class="episode-number">E{e}</span>
                {name && <span class="episode-name">{name}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {names.size > 0 && <p class="caption">Episode names from TMDB.</p>}
    </div>
  );
}
