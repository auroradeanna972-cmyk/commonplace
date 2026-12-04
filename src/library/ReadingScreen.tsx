// "Your reading": plain charts from your own books. Counts only; no goals or targets.

import { useEffect, useState } from 'preact/hooks';
import { useLive } from '../app/context';
import { setSection } from '../app/router';
import { bookSource } from '../collections/charts';
import { ChartsCard } from '../collections/ChartView';
import { dayKey } from '../db/model';
import {
  averageStars,
  describeBars,
  fictionSplit,
  finishedBooks,
  finishedOverTime,
  pagesByYear,
  readingNow,
  starSpread,
  starsText,
  topAuthors,
  topCategories,
  yearsRead,
  type Bar,
  type Span,
} from './stats';

const n = (x: number, one: string, many: string) => `${x.toLocaleString('en-GB')} ${x === 1 ? one : many}`;

export function ReadingScreen() {
  const books = useLive((s) => s.all('book'), []);
  const [span, setSpan] = useState<Span>(null);

  useEffect(() => {
    setSection('library');
    return () => setSection(null);
  }, []);

  if (!books) return null;
  const years = yearsRead(books);
  const done = finishedBooks(books, span);
  const over = finishedOverTime(books, span);
  const pages = pagesByYear(books, span);
  const pageTotal = pages.reduce((t, p) => t + p.pages, 0);
  const withPages = pages.reduce((t, p) => t + p.withPages, 0);
  const avg = averageStars(books, span);
  const stars = starSpread(books, span).filter((s) => s.stars % 1 === 0 || s.count > 0).reverse();
  const split = fictionSplit(books, span);
  const cats = topCategories(books, span);
  const authors = topAuthors(books, span);
  const now = readingNow(books, dayKey());
  const when = span === null ? 'all time' : String(span);

  return (
    <div class="page-wrap reading-wrap">
      <p class="label">
        <a class="back-link" href="#/library">
          ‹ Library
        </a>
      </p>
      <header class="screen-head">
        <h1>Your reading</h1>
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

      {!done.length ? (
        <section class="card empty">
          <h2>Nothing to chart yet</h2>
          <p>Charts come from books marked Read with the date you finished them. Set a finished date on a book’s page and it appears here.</p>
        </section>
      ) : (
        <>
          <section class="card reading-summary" aria-label={`Summary, ${when}`}>
            <p class="big-number">{n(done.length, 'book read', 'books read')}</p>
            {withPages > 0 && (
              <p>
                {n(pageTotal, 'page', 'pages')}
                <span class="caption"> · from the {n(withPages, 'book', 'books')} with a page count</span>
              </p>
            )}
            {avg && (
              <p>
                Average {avg.average.toLocaleString('en-GB')} {avg.average === 1 ? 'star' : 'stars'}
                <span class="caption"> · from {n(avg.rated, 'rated book', 'rated books')}</span>
              </p>
            )}
            {(() => {
              const undated = books.filter((b) => b.state === 'read' && !b.finished).length;
              return undated > 0 && span === null ? <p class="caption">{n(undated, 'book read has', 'books read have')} no finished date, so {undated === 1 ? 'it isn’t' : 'they aren’t'} counted.</p> : null;
            })()}
          </section>

          <section class="card">
            <h2>{span === null ? 'Books finished each year' : `Books finished each month in ${span}`}</h2>
            <Columns bars={over} unit={['book', 'books']} />
          </section>

          {span === null && withPages > 0 && pages.length > 1 && (
            <section class="card">
              <h2>Pages each year</h2>
              <Columns bars={pages.map((p) => ({ label: String(p.year), name: String(p.year), value: p.pages }))} unit={['page', 'pages']} short />
              <p class="caption">Only books with a page count are added up; {pages.filter((p) => p.withPages < p.books).length ? 'some books in these years have none.' : 'every book here has one.'}</p>
            </section>
          )}

          {avg && (
            <section class="card">
              <h2>Your stars</h2>
              <Rows rows={stars.map((s) => ({ name: `${starsText(s.stars)} ★`, spoken: `${starsText(s.stars)} stars`, count: s.count }))} />
            </section>
          )}

          {split.fiction + split.nonFiction > 0 && (
            <section class="card">
              <h2>Fiction and non-fiction</h2>
              <Split parts={[
                { name: 'Fiction', count: split.fiction, cls: 'part-a' },
                { name: 'Non-fiction', count: split.nonFiction, cls: 'part-b' },
                { name: 'Not tagged', count: split.neither, cls: 'part-c' },
              ]} />
            </section>
          )}

          {cats.length > 0 && (
            <section class="card">
              <h2>Categories you read most</h2>
              <Rows rows={cats.map((c) => ({ name: c.name, count: c.count }))} />
            </section>
          )}

          {authors.length > 0 && (
            <section class="card">
              <h2>Authors you read most</h2>
              <Rows rows={authors.map((a) => ({ name: a.name, count: a.count }))} />
            </section>
          )}
        </>
      )}

      {now.length > 0 && (
        <section class="card">
          <h2>Reading now</h2>
          <ul class="link-list">
            {now.map(({ book, started }) => (
              <li key={book.id}>
                <a href={`#/book/${encodeURIComponent(book.id)}`}>{book.title || 'Untitled'}</a>
                <span class="caption">{started}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ChartsCard sourceId="books" sourceFor={() => bookSource(books)} intro="Make a chart of your own from your books: count them by author, category or stars, by month finished, or add up their pages." />
    </div>
  );
}

/** Upright bars with their numbers on top; the whole chart is described in words. */
export function Columns({ bars, unit, short = false }: { bars: Bar[]; unit: [string, string]; short?: boolean }) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  const show = (v: number) => (short && v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v));
  return (
    <figure class="columns" role="img" aria-label={describeBars(bars, unit)}>
      {bars.map((b) => (
        <div key={b.label} class="column" aria-hidden="true">
          <span class="column-value">{b.value ? show(b.value) : ''}</span>
          <span class="column-track">
            <span class="column-bar" style={{ height: `${(b.value / max) * 100}%` }} />
          </span>
          <span class="column-label">{b.label}</span>
        </div>
      ))}
    </figure>
  );
}

/** Rows of name, bar and count, for categories, authors and stars. */
export function Rows({ rows, unit = ['book', 'books'], max: top }: { rows: { name: string; spoken?: string; count: number; shown?: string }[]; unit?: [string, string]; max?: number }) {
  const max = top ?? Math.max(1, ...rows.map((r) => r.count));
  return (
    <ul class="bar-rows">
      {rows.map((r) => (
        <li key={r.name} aria-label={r.shown ? (r.spoken ?? `${r.name}: ${r.shown}`) : `${r.spoken ?? r.name}: ${n(r.count, unit[0], unit[1])}`}>
          <span class="bar-name" aria-hidden="true">
            {r.name}
          </span>
          <span class="bar-track" aria-hidden="true">
            <span class="bar-fill" style={{ width: `${(r.count / max) * 100}%` }} />
          </span>
          <span class="bar-count" aria-hidden="true">
            {r.shown ?? r.count}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** One bar split into parts, with a written key. */
function Split({ parts }: { parts: { name: string; count: number; cls: string }[] }) {
  const shown = parts.filter((p) => p.count > 0);
  const total = shown.reduce((t, p) => t + p.count, 0);
  const pct = (c: number) => Math.round((c / total) * 100);
  return (
    <figure class="split">
      <div class="split-bar" aria-hidden="true">
        {shown.map((p) => (
          <span key={p.name} class={`split-part ${p.cls}`} style={{ flexGrow: p.count }} />
        ))}
      </div>
      <figcaption>
        <ul class="split-key">
          {shown.map((p) => (
            <li key={p.name}>
              <span class={`split-swatch ${p.cls}`} aria-hidden="true" />
              {p.name}: {n(p.count, 'book', 'books')} ({pct(p.count)}%)
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
