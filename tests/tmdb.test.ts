import { describe, expect, it } from 'vitest';
import { availabilityLines, fieldsFromTmdb, keyLooksRight, parseDetails, parseSearch, providerNames, sureShow } from '../src/media/tmdb';

// Made-up answers, shaped like TMDB's.
const search = {
  results: [
    { media_type: 'movie', id: 11, title: 'The Paper Lantern', release_date: '2019-05-02', poster_path: '/a.jpg' },
    { media_type: 'person', id: 12, name: 'Someone' },
    { media_type: 'tv', id: 13, name: 'The Paper Lantern', first_air_date: '2022-01-10', poster_path: null },
    { media_type: 'movie', id: 14, title: 'Paper Lanterns Again', release_date: '' },
  ],
};

describe('search', () => {
  it('keeps films and series only, with their year', () => {
    const found = parseSearch(search);
    expect(found.map((f) => [f.key, f.format, f.title, f.year, f.poster])).toEqual([
      ['movie:11', 'film', 'The Paper Lantern', 2019, '/a.jpg'],
      ['tv:13', 'series', 'The Paper Lantern', 2022, null],
      ['movie:14', 'film', 'Paper Lanterns Again', null, null],
    ]);
  });
  it('copes with an empty or odd answer', () => {
    expect(parseSearch({})).toEqual([]);
    expect(parseSearch(null)).toEqual([]);
  });
  it('picks a sure match for a title added offline', () => {
    const found = parseSearch(search);
    expect(sureShow(found, 'paper lantern', 'series', null)?.key).toBe('tv:13');
    expect(sureShow(found, 'The Paper Lantern', null, null)).toBeNull(); // a film and a series: can't tell
    expect(sureShow(found, 'The Paper Lantern', null, 2019)?.key).toBe('movie:11');
    expect(sureShow(found, 'Lantern', 'film', null)).toBeNull();
  });
});

describe('details', () => {
  const film = {
    title: 'The Paper Lantern',
    release_date: '2019-05-02',
    runtime: 104,
    genres: [{ name: 'Drama' }, { name: 'Comedy' }],
    poster_path: '/a.jpg',
    credits: { cast: [{ name: 'Ada Bright' }, { name: 'Ben Low' }] },
    'watch/providers': {
      results: {
        GB: {
          link: 'https://example.org/watch',
          flatrate: [{ provider_name: 'Netflix' }, { provider_name: 'Netflix Standard with Ads' }],
          rent: [{ provider_name: 'Apple TV Store' }],
          buy: [{ provider_name: 'Apple TV Store' }, { provider_name: 'Rakuten TV' }],
        },
        US: { flatrate: [{ provider_name: 'Elsewhere' }] },
      },
    },
  };
  it('reads a film, with UK places only', () => {
    const d = parseDetails(film, 'movie', '2026-12-04');
    expect(d).toMatchObject({ title: 'The Paper Lantern', year: 2019, runtime: 104, genres: ['Drama', 'Comedy'], cast: ['Ada Bright', 'Ben Low'], seasons: null });
    expect(d.available).toEqual({ link: 'https://example.org/watch', stream: ['Netflix'], free: [], rent: ['Apple TV Store'], buy: ['Apple TV Store', 'Rakuten TV'], checked: '2026-12-04' });
    expect(availabilityLines(d.available!)).toEqual(['Streaming: Netflix', 'Rent or buy: Apple TV Store, Rakuten TV']);
  });
  it('reads a series: episode length and seasons', () => {
    const d = parseDetails({ name: 'Harbour Lights', first_air_date: '2010-02-02', episode_run_time: [0, 45], number_of_seasons: 3 }, 'tv', '2026-12-04');
    expect(d).toMatchObject({ title: 'Harbour Lights', year: 2010, runtime: 45, seasons: 3 });
    expect(d.available?.stream).toEqual([]);
    expect(availabilityLines(d.available!)).toEqual([]);
  });
  it('names each service once', () => {
    expect(providerNames([{ provider_name: 'BBC iPlayer' }, { provider_name: 'Netflix' }, { provider_name: 'Netflix with Ads' }])).toEqual(['BBC iPlayer', 'Netflix']);
  });
  it('fills only your empty title and year, and always brings facts up to date', () => {
    const d = parseDetails(film, 'movie', '2026-12-04');
    const f = fieldsFromTmdb({ title: 'paper lantern', year: 2018 }, { id: 11, type: 'movie', format: 'film' }, d);
    expect(f.title).toBeUndefined();
    expect(f.year).toBeUndefined();
    expect(f).toMatchObject({ tmdb: { id: 11, type: 'movie' }, genres: ['Drama', 'Comedy'], runtime: 104, lookup: null });
    expect(fieldsFromTmdb({ title: '', year: null }, { id: 11, type: 'movie', format: 'film' }, d)).toMatchObject({ title: 'The Paper Lantern', year: 2019 });
  });
});

it('checks a key looks like the short API key', () => {
  expect(keyLooksRight('0123456789abcdef0123456789ABCDEF')).toBe(true);
  expect(keyLooksRight('eyJhbGciOiJIUzI1NiJ9.long.token')).toBe(false);
});
