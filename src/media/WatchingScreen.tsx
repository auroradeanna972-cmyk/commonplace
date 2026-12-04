// "Your watching": plain charts from your own watches. Counts only; no goals or targets.

import { useEffect, useState } from 'preact/hooks';
import { useLive } from '../app/context';
import { setSection } from '../app/router';
import { filmSource } from '../collections/charts';
import { ChartsCard } from '../collections/ChartView';
import { Columns, Rows } from '../library/ReadingScreen';
import type { Span } from '../library/stats';
import { averageRating, starsByGenre, topPlaces, watchedOverTime, watchSummary, yearsWatched } from './watchStats';

const n = (x: number, one: string, many: string) => `${x.toLocaleString('en-GB')} ${x === 1 ? one : many}`;

export function WatchingScreen() {
  const shows = useLive((s) => s.all('show'), []);
  const [span, setSpan] = useState<Span>(null);

  useEffect(() => {
    setSection('media');
    return () => setSection(null);
  }, []);

  if (!shows) return null;
  const years = yearsWatched(shows);
  const sum = watchSummary(shows, span);
  const films = watchedOverTime(shows, span, 'film');
  const episodes = watchedOverTime(shows, span, 'episode');
  const avg = averageRating(shows, span);
  const genres = starsByGenre(shows, span);
  const places = topPlaces(shows, span);
  const when = span === null ? 'all time' : String(span);
  const undated = shows.filter((s) => s.watches.some((w) => !w.day)).length;
  const each = span === null ? 'each year' : `each month in ${span}`;

  return (
    <div class="page-wrap reading-wrap watching-wrap">
      <p class="label">
        <a class="back-link" href="#/media">
          ‹ Media
        </a>
      </p>
      <header class="screen-head">
        <h1>Your watching</h1>
      </header>

      {years.length > 0 && (
        <div class="chip-row" role="group" aria-label="Which years">
          <button type="button" class="chip" aria-pressed={span === null} onClick={() => setSpan(null)}>
            All time
          </button>
          {years.map((y) => (
            <button key={y} type="button" class="chip" aria-pressed={span === y} onClick={() => setSpan(y)}>
              {y}
            </button>
          ))}
        </div>
      )}

      {!years.length ? (
        <section class="card empty">
          <h2>Nothing to chart yet</h2>
          <p>Charts come from watches with a date. Add a watch on a film’s page, or bring in your history from Netflix or Letterboxd.</p>
          <div class="button-row">
            <a class="btn" href="#/media-import">
              Bring in from Netflix or Letterboxd
            </a>
          </div>
        </section>
      ) : (
        <>
          <section class="card reading-summary" aria-label={`Summary, ${when}`}>
            <p class="big-number">{n(sum.films, 'film', 'films')}</p>
            {sum.filmWatches > sum.films && <p>{n(sum.filmWatches, 'film watch', 'film watches')}, counting rewatches</p>}
            {sum.series > 0 && (
              <p>
                {n(sum.series, 'series', 'series')}
                {sum.episodes > 0 && <span class="caption"> · {n(sum.episodes, 'episode watched', 'episodes watched')}</span>}
              </p>
            )}
            {avg && (
              <p>
                Average {avg.average.toLocaleString('en-GB')} {avg.average === 1 ? 'star' : 'stars'}
                <span class="caption"> · from {n(avg.rated, 'rated title', 'rated titles')}</span>
              </p>
            )}
            {span === null && undated > 0 && <p class="caption">{n(undated, 'title has', 'titles have')} a watch with no date, which isn’t counted here.</p>}
          </section>

          {films.some((b) => b.value) && (
            <section class="card">
              <h2>Films watched {each}</h2>
              <Columns bars={films} unit={['film', 'films']} />
            </section>
          )}

          {episodes.some((b) => b.value) && (
            <section class="card">
              <h2>Episodes watched {each}</h2>
              <Columns bars={episodes} unit={['episode', 'episodes']} short />
              <p class="caption">Counts the episodes brought in from Netflix; seasons you tick yourself have no dates, so they aren’t charted.</p>
            </section>
          )}

          {genres.length > 0 && (
            <section class="card">
              <h2>Your stars by genre</h2>
              <Rows max={5} rows={genres.map((g) => ({ name: g.genre, count: g.average, shown: `${g.average.toLocaleString('en-GB')} ★`, spoken: `${g.genre}, average ${g.average.toLocaleString('en-GB')} stars from ${n(g.count, 'title', 'titles')}` }))} />
              <p class="caption">Your average stars for each genre with at least two rated titles. Genres come from TMDB, so titles without a lookup aren’t counted.</p>
            </section>
          )}

          {places.length > 0 && (
            <section class="card">
              <h2>Where you watched</h2>
              <Rows unit={['time', 'times']} rows={places.map((p) => ({ name: p.name, count: p.count }))} />
              <p class="caption">Each film watch counts once; a series counts once a day.</p>
            </section>
          )}
        </>
      )}

      <ChartsCard sourceId="films" sourceFor={() => filmSource(shows)} intro="Make a chart of your own from your films and series: count them by genre, feeling or stars, by month last watched, or average your stars by year released." />
    </div>
  );
}
