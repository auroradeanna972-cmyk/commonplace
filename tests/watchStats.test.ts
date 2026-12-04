import { describe, expect, it } from 'vitest';
import type { ShowItem } from '../src/db/model';
import { averageRating, starsByGenre, topPlaces, watchedOverTime, watchSummary, yearsWatched } from '../src/media/watchStats';

// Made-up titles only.
type S = Pick<ShowItem, 'format' | 'state' | 'rating' | 'watches' | 'genres' | 'title'>;
const w = (day: string | null, where = '', episode?: number) => ({ id: `${day}${episode}`, day, where, with: '', ...(episode ? { season: 1, episode } : {}) });
const film = (title: string, rating: number | null, genres: string[], ...watches: ReturnType<typeof w>[]): S => ({ title, format: 'film', state: 'watched', rating, genres, watches });
const series = (title: string, rating: number | null, genres: string[], ...watches: ReturnType<typeof w>[]): S => ({ title, format: 'series', state: 'watching', rating, genres, watches });

const shows: S[] = [
  film('Moonfield', 4.5, ['Drama', 'Romance'], w('2024-12-20', 'Cinema'), w('2025-01-14', 'Netflix')),
  film('Quiet Harbour', 3, ['Drama'], w('2025-03-02', 'Netflix')),
  film('Paper Lantern', 2, ['Comedy'], w(null)),
  series('Harbour Lights', 4, ['Drama', 'Crime'], w('2025-02-01', 'Netflix', 1), w('2025-02-01', 'Netflix', 2), w('2025-02-03', 'Netflix', 3)),
];

describe('Your watching', () => {
  it('lists the years with a dated watch', () => {
    expect(yearsWatched(shows)).toEqual([2025, 2024]);
  });
  it('counts films and episodes over time', () => {
    expect(watchedOverTime(shows, null, 'film').map((b) => [b.label, b.value])).toEqual([
      ['2024', 1],
      ['2025', 2],
    ]);
    const months = watchedOverTime(shows, 2025, 'episode');
    expect(months).toHaveLength(12);
    expect(months[1]).toEqual({ label: 'Feb', name: 'February', value: 3 });
  });
  it('sums up a year', () => {
    expect(watchSummary(shows, 2025)).toEqual({ films: 2, filmWatches: 2, episodes: 3, series: 1 });
    expect(watchSummary(shows, null).filmWatches).toBe(3);
  });
  it('averages stars, overall and by genre', () => {
    expect(averageRating(shows, null)).toEqual({ average: 3.4, rated: 4 });
    expect(averageRating(shows, 2024)).toEqual({ average: 4.5, rated: 1 });
    expect(starsByGenre(shows, null)).toEqual([{ genre: 'Drama', average: 3.8, count: 3 }]);
    expect(starsByGenre(shows, null, 1).map((g) => g.genre)).toEqual(['Romance', 'Crime', 'Drama', 'Comedy']);
  });
  it('counts places, with episodes once per series and day', () => {
    expect(topPlaces(shows, null)).toEqual([
      { name: 'Netflix', count: 4 },
      { name: 'Cinema', count: 1 },
    ]);
  });
});
