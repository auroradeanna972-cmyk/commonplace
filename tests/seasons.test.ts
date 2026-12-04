import { describe, expect, it } from 'vitest';
import type { SeasonMark } from '../src/db/model';
import { seenAnswer } from '../src/media/media';
import { episodeSeen, markFor, ownSeasons, parseSeasons, rateSeason, seasonLine, seasonsOf, toggleEpisode, toggleSeason, upTo } from '../src/media/seasons';

const list = [
  { number: 0, name: 'Specials', episodes: 2, year: null },
  { number: 1, name: 'Season 1', episodes: 6, year: 2019 },
  { number: 2, name: 'Season 2', episodes: 8, year: 2021 },
];

describe('seasons', () => {
  it('lists seasons with Specials last, or 1 to n when only the count is known', () => {
    expect(seasonsOf({ seasonList: list }).map((s) => s.number)).toEqual([1, 2, 0]);
    expect(seasonsOf({ seasons: 3 }).map((s) => s.name)).toEqual(['Season 1', 'Season 2', 'Season 3']);
  });
  it('reads TMDB seasons', () => {
    expect(parseSeasons([{ season_number: 0, name: '', episode_count: 0, air_date: null }, { season_number: 1, name: 'Season 1', episode_count: 6, air_date: '2019-04-01' }])).toEqual([
      { number: 0, name: 'Specials', episodes: null, year: null },
      { number: 1, name: 'Season 1', episodes: 6, year: 2019 },
    ]);
  });
  it('keeps your episode counts when changing how many seasons', () => {
    const own = ownSeasons([{ number: 1, name: 'Season 1', episodes: 10, year: null }], 2);
    expect(own.map((s) => s.episodes)).toEqual([10, null]);
    expect(seasonLine(list[1])).toBe('6 episodes · 2019');
  });
});

describe('ticking', () => {
  it('ticks a whole season, and unticking clears its episodes but keeps stars', () => {
    let marks: SeasonMark[] = rateSeason([], 1, 4);
    marks = toggleEpisode(marks, 1, 2, 6);
    marks = toggleSeason(marks, 1);
    expect(markFor(marks, 1)).toEqual({ season: 1, done: true, episodes: [], rating: 4 });
    marks = toggleSeason(marks, 1);
    expect(markFor(marks, 1)).toEqual({ season: 1, done: false, episodes: [], rating: 4 });
  });
  it('ticking every episode finishes the season; unticking one keeps the others', () => {
    let marks: SeasonMark[] = [];
    for (let e = 1; e <= 3; e++) marks = toggleEpisode(marks, 2, e, 3);
    expect(markFor(marks, 2).done).toBe(true);
    marks = toggleEpisode(marks, 2, 2, 3);
    expect(markFor(marks, 2)).toMatchObject({ done: false, episodes: [1, 3] });
    expect(episodeSeen(markFor(marks, 2), 1)).toBe(true);
    expect(episodeSeen(markFor(marks, 2), 2)).toBe(false);
  });
  it('drops a season with nothing left in it', () => {
    expect(toggleEpisode(toggleEpisode([], 1, 1, 6), 1, 1, 6)).toEqual([]);
  });
});

describe('how far', () => {
  it('says how far you have got', () => {
    expect(upTo({ seasonList: list, seasonMarks: [] })).toBeNull();
    expect(upTo({ seasonList: list, seasonMarks: [{ season: 1, done: true, episodes: [], rating: null }, { season: 2, done: false, episodes: [1, 5], rating: null }] })).toBe('Up to S2 E5');
    expect(upTo({ seasonList: list, seasonMarks: [{ season: 1, done: true, episodes: [], rating: null }] })).toBe('Up to the end of S1');
    expect(upTo({ seasonList: list, seasonMarks: [1, 2].map((season) => ({ season, done: true, episodes: [], rating: null })) })).toBe('All 2 seasons');
  });
  it('specials do not count', () => {
    expect(upTo({ seasonList: list, seasonMarks: [{ season: 0, done: true, episodes: [], rating: null }] })).toBeNull();
  });
  it('shows in the Have I seen it answer while watching', () => {
    const show = { format: 'series' as const, state: 'watching' as const, rating: null, watches: [], seasonList: list, seasonMarks: [{ season: 2, done: false, episodes: [3], rating: null }] };
    expect(seenAnswer(show)).toBe('Watching · up to S2 E3');
  });
});
