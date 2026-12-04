import { describe, expect, it } from 'vitest';
import type { ShowItem } from '../src/db/model';
import { byYearWatched, changeWatchState, cleanFeeling, filterChoices, filterShows, findShows, hasTitle, lastWatched, moreFilters, newShow, NO_SHOW_FILTER, ownFeelings, placesIn, seenAnswer, showLine, sortShows, sortShowsBy } from '../src/media/media';

let n = 0;
function show(title: string, extra: Partial<ShowItem> = {}): ShowItem {
  n++;
  return { id: `s${n}`, kind: 'show', created: n, updated: n, deleted: false, source: 'test', refs: [], ...newShow(title), ...extra };
}
const watch = (day: string | null) => ({ id: `w${day}`, day, where: '', with: '' });

describe('Have I seen it?', () => {
  it('says when you watched it and your stars', () => {
    expect(seenAnswer(show('Moonfield', { state: 'watched', rating: 4.5, watches: [watch('2025-03-14')] }))).toBe('Watched 14 Mar 2025 · 4½ stars');
  });
  it('uses the latest watch and counts rewatches', () => {
    expect(seenAnswer(show('Moonfield', { state: 'watched', watches: [watch('2021-01-02'), watch('2024-06-30'), watch(null)] }))).toBe('Watched 30 Jun 2024 · seen three times');
  });
  it('copes with a watch with no date', () => {
    expect(seenAnswer(show('Moonfield', { state: 'watched', watches: [watch(null)] }))).toBe('Watched');
  });
  it('says the state when not watched', () => {
    expect(seenAnswer(show('Moonfield'))).toBe('Want to watch');
    expect(seenAnswer(show('Moonfield', { state: 'stopped', rating: 2 }))).toBe('Stopped watching · 2 stars');
  });
});

describe('finding titles', () => {
  const list = [show('The Paper Lantern'), show('Lantern Bay'), show('A Quiet Harbour'), show('Harbour Lights Lantern')];
  it('puts the same title first, ignoring "the"', () => {
    expect(findShows('paper lantern', list)[0].title).toBe('The Paper Lantern');
    expect(findShows('the paper lantern', list)[0].title).toBe('The Paper Lantern');
  });
  it('then titles starting with it, then any holding every word', () => {
    expect(findShows('lantern', list).map((s) => s.title)).toEqual(['Lantern Bay', 'Harbour Lights Lantern', 'The Paper Lantern']);
  });
  it('finds nothing for an empty search', () => {
    expect(findShows('  ', list)).toEqual([]);
  });
  it('knows a title already in the list, written any way', () => {
    expect(hasTitle('paper LANTERN', list)).toBe(true);
    expect(hasTitle('quiet harbour', list)).toBe(true);
    expect(hasTitle('Paper', list)).toBe(false);
  });
});

describe('states and watches', () => {
  it('marking Watched adds a watch today only when there is none', () => {
    const fresh = changeWatchState({ watches: [] }, 'watched', '2026-12-03');
    expect(fresh.watches?.[0].day).toBe('2026-12-03');
    expect(changeWatchState({ watches: [watch('2020-01-01')] }, 'watched', '2026-12-03').watches).toBeUndefined();
    expect(changeWatchState({ watches: [] }, 'watching', '2026-12-03').watches).toBeUndefined();
  });
  it('finds the last watch', () => {
    expect(lastWatched({ watches: [watch('2023-01-01'), watch(null), watch('2025-02-02')] })).toBe('2025-02-02');
    expect(lastWatched({ watches: [] })).toBeNull();
  });
  it('sorts Watching, Want to watch, Watched (newest), Stopped', () => {
    const a = show('A', { state: 'watched', watches: [watch('2020-01-01')] });
    const b = show('B', { state: 'stopped' });
    const c = show('C', { state: 'watched', watches: [watch('2025-01-01')] });
    const d = show('D', { state: 'watching' });
    const e = show('E');
    expect(sortShows([a, b, c, d, e]).map((s) => s.title)).toEqual(['D', 'E', 'C', 'A', 'B']);
  });
});

describe('words', () => {
  it('tidies feelings and keeps your own apart', () => {
    expect(cleanFeeling('  Cosy   Autumn ')).toBe('cosy autumn');
    expect(ownFeelings([show('x', { feelings: ['funny', 'cosy autumn'] })])).toEqual(['cosy autumn']);
  });
  it('offers the usual places and your own', () => {
    const places = placesIn([show('x', { watches: [{ ...watch(null), where: 'Village hall' }, { ...watch(null), where: 'netflix' }] })]);
    expect(places).toContain('Village hall');
    expect(places.filter((p) => p.toLowerCase() === 'netflix')).toHaveLength(1);
  });
  it('describes a title', () => {
    expect(showLine({ format: 'series', year: 2019 })).toBe('Series · 2019');
    expect(showLine({ format: 'film', year: null })).toBe('Film');
  });
});

describe('filters and years', () => {
  const a = show('Alpha', { state: 'watched', rating: 4.5, feelings: ['funny'], recommendedBy: 'Sam', genres: ['Comedy'], year: 2019, watches: [{ ...watch('2025-03-01'), where: 'Netflix' }, { ...watch('2023-07-01'), where: 'Cinema' }] });
  const b = show('Bravo', { format: 'series', state: 'watching', rating: 3, genres: ['Drama'], year: 2021, available: { link: '', stream: ['BBC iPlayer'], free: [], rent: [], buy: [], checked: '2026-12-01' } });
  const c = show('Charlie', { state: 'watched', watches: [watch(null), watch('2025-01-05')] });
  it('filters by stars, feeling, who, genre, year and service', () => {
    expect(filterShows([a, b, c], { ...NO_SHOW_FILTER, minRating: 4 }).map((s) => s.title)).toEqual(['Alpha']);
    expect(filterShows([a, b, c], { ...NO_SHOW_FILTER, feeling: 'FUNNY' }).map((s) => s.title)).toEqual(['Alpha']);
    expect(filterShows([a, b, c], { ...NO_SHOW_FILTER, recommendedBy: 'sam' }).map((s) => s.title)).toEqual(['Alpha']);
    expect(filterShows([a, b, c], { ...NO_SHOW_FILTER, genre: 'drama' }).map((s) => s.title)).toEqual(['Bravo']);
    expect(filterShows([a, b, c], { ...NO_SHOW_FILTER, year: 2021 }).map((s) => s.title)).toEqual(['Bravo']);
    expect(filterShows([a, b, c], { ...NO_SHOW_FILTER, service: 'cinema' }).map((s) => s.title)).toEqual(['Alpha']);
    expect(filterShows([a, b, c], { ...NO_SHOW_FILTER, service: 'BBC iPlayer' }).map((s) => s.title)).toEqual(['Bravo']);
    expect(moreFilters(NO_SHOW_FILTER)).toBe(false);
    const d = show('Delta', { topics: ['t1'] });
    expect(filterShows([a, d], { ...NO_SHOW_FILTER, topic: 't1' }).map((s) => s.title)).toEqual(['Delta']);
  });
  it('lists the choices in use', () => {
    const ch = filterChoices([a, b, c]);
    expect(ch.genres).toEqual(['Comedy', 'Drama']);
    expect(ch.services).toEqual(['BBC iPlayer', 'Cinema', 'Netflix']);
    expect(ch.years).toEqual([2021, 2019]);
  });
  it('groups by year watched, a title in each year it was watched', () => {
    const years = byYearWatched([a, b, c]);
    expect(years.map((y) => [y.year, y.shows.map((s) => s.title)])).toEqual([
      [2025, ['Alpha', 'Charlie']],
      [2023, ['Alpha']],
      [null, ['Charlie']],
    ]);
  });
  it('sorts by stars and by last watched', () => {
    expect(sortShowsBy([c, b, a], 'rating').map((s) => s.title)).toEqual(['Alpha', 'Bravo', 'Charlie']);
    expect(sortShowsBy([b, c, a], 'watched').map((s) => s.title)).toEqual(['Alpha', 'Charlie', 'Bravo']);
  });
});

describe('links', () => {
  it("a film points at its topics, its book and what its comments link to", async () => {
    const { refsOf } = await import('../src/db/model');
    const s = show('Echo', { topics: ['topic-1'], book: 'book-1', links: ['page-1'] });
    expect(refsOf(s).sort()).toEqual(['book-1', 'page-1', 'topic-1']);
  });
});
