// A series' seasons: ticking seasons and episodes, stars per season, and how far
// you've got ("Up to S2 E5"). Pure, so it's tested without a browser.

import type { SeasonInfo, SeasonMark, ShowItem } from '../db/model';

type Seasoned = Pick<ShowItem, 'seasonList' | 'seasonMarks' | 'seasons'>;

/** The seasons to show: TMDB's (or yours), else 1 to the number of seasons. Specials go last. */
export function seasonsOf(show: Seasoned): SeasonInfo[] {
  let list = show.seasonList ?? [];
  if (!list.length && show.seasons) list = Array.from({ length: show.seasons }, (_, i) => ({ number: i + 1, name: `Season ${i + 1}`, episodes: null, year: null }));
  return list.slice().sort((a, b) => (a.number === 0 ? 1 : b.number === 0 ? -1 : a.number - b.number));
}

/** The regular seasons (not Specials). */
export function regularSeasons(show: Seasoned): SeasonInfo[] {
  return seasonsOf(show).filter((s) => s.number > 0);
}

export function markFor(marks: SeasonMark[] | undefined, season: number): SeasonMark {
  return marks?.find((m) => m.season === season) ?? { season, done: false, episodes: [], rating: null };
}

/** Replaces one season's mark, leaving out marks with nothing in them. */
function put(marks: SeasonMark[] | undefined, mark: SeasonMark): SeasonMark[] {
  const rest = (marks ?? []).filter((m) => m.season !== mark.season);
  const empty = !mark.done && !mark.episodes.length && mark.rating === null;
  return (empty ? rest : [...rest, mark]).sort((a, b) => a.season - b.season);
}

/** Ticking a whole season, or unticking it (which clears its episode ticks too; stars stay). */
export function toggleSeason(marks: SeasonMark[] | undefined, season: number): SeasonMark[] {
  const m = markFor(marks, season);
  return put(marks, { ...m, done: !m.done, episodes: [] });
}

/**
 * Ticking an episode. Ticking every episode marks the season done; unticking one in a
 * season marked done keeps the rest ticked.
 */
export function toggleEpisode(marks: SeasonMark[] | undefined, season: number, episode: number, count: number | null): SeasonMark[] {
  const m = markFor(marks, season);
  let eps = m.done && count ? Array.from({ length: count }, (_, i) => i + 1) : m.episodes;
  eps = eps.includes(episode) ? eps.filter((e) => e !== episode) : [...eps, episode].sort((a, b) => a - b);
  const done = !!count && eps.length >= count;
  return put(marks, { ...m, done, episodes: done ? [] : eps });
}

/** Whether an episode is ticked (every episode counts in a season marked done). */
export function episodeSeen(mark: SeasonMark, episode: number): boolean {
  return mark.done || mark.episodes.includes(episode);
}

export function rateSeason(marks: SeasonMark[] | undefined, season: number, rating: number | null): SeasonMark[] {
  return put(marks, { ...markFor(marks, season), rating });
}

/** How far you've got: 'Up to S2 E5', 'Up to the end of S2', 'All 3 seasons', or null before you start. */
export function upTo(show: Seasoned): string | null {
  const marks = (show.seasonMarks ?? []).filter((m) => m.season > 0 && (m.done || m.episodes.length));
  if (!marks.length) return null;
  const last = marks.reduce((a, b) => (b.season > a.season ? b : a));
  const regular = regularSeasons(show);
  if (last.done) {
    const all = regular.length > 0 && regular.every((s) => markFor(show.seasonMarks, s.number).done);
    if (all) return regular.length === 1 ? 'The whole season' : `All ${regular.length} seasons`;
    return `Up to the end of S${last.season}`;
  }
  return `Up to S${last.season} E${Math.max(...last.episodes)}`;
}

/** A season's line: '7 episodes · 2008'. */
export function seasonLine(s: SeasonInfo): string {
  return [s.episodes ? `${s.episodes} ${s.episodes === 1 ? 'episode' : 'episodes'}` : '', s.year].filter(Boolean).join(' · ');
}

/** Seasons you added yourself: 1 to n, keeping any episode counts you'd set. */
export function ownSeasons(list: SeasonInfo[] | undefined, n: number): SeasonInfo[] {
  const count = Math.max(0, Math.min(60, Math.floor(n)));
  return Array.from({ length: count }, (_, i) => list?.find((s) => s.number === i + 1) ?? { number: i + 1, name: `Season ${i + 1}`, episodes: null, year: null });
}

/** Seasons from TMDB's answer for a series. */
export function parseSeasons(raw: unknown): SeasonInfo[] {
  const list = (raw as Record<string, unknown>[] | undefined) ?? [];
  return list
    .filter((s) => typeof s.season_number === 'number')
    .map((s) => {
      const y = parseInt(String(s.air_date ?? '').slice(0, 4), 10);
      const n = s.season_number as number;
      return {
        number: n,
        name: String(s.name ?? '').trim() || (n === 0 ? 'Specials' : `Season ${n}`),
        episodes: typeof s.episode_count === 'number' && s.episode_count > 0 ? s.episode_count : null,
        year: Number.isFinite(y) && y > 1800 ? y : null,
      };
    });
}
