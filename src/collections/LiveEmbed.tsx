// A chart or a view shown live in a page or on a board: the same chart or records, not a
// copy, so it changes as your records do. Its link opens it where it lives.

import { useLive } from '../app/context';
import { go } from '../app/router';
import type { ChartItem, CollectionItem, CoverColour, RecordItem } from '../db/model';
import { chartItem, chartItems, wholeCollections } from '../pages/titles';
import { bookSource, chartTitle, collectionSource, filmSource, BOOKS, FILMS, type ChartSource } from './charts';
import { ChartFigure } from './ChartView';
import { byOrder, countLine, recordName } from './collections';
import { embedChoices, embedHref, parseEmbed } from './embeds';
import { applyView, previewValues, viewsOf } from './views';
import './charts.css';

const VIEW_KEY = 'collectionView:';

/** Opens a chart where it lives, or a view in its collection (showing that view). */
export function openEmbed(ref: string): void {
  const e = parseEmbed(ref);
  if (e.kind === 'view') localStorage.setItem(VIEW_KEY + e.collection, e.view);
  const href = embedHref(e, (id) => chartItem(id)?.source);
  if (href) location.hash = href;
}

type Loaded =
  | { kind: 'gone'; what: 'chart' | 'view' }
  | { kind: 'chart'; chart: ChartItem; source: ChartSource; where: string; colour?: CoverColour }
  | { kind: 'view'; col: CollectionItem; name: string; records: RecordItem[]; total: number; titleOf: (id: string) => string | undefined };

/** How many records a view shows before "and N more". */
const SHOWN = { page: 8, card: 5 };

export function LiveEmbed({ refId, place }: { refId: string; place: 'page' | 'card' }) {
  const embed = parseEmbed(refId);
  const data = useLive<Loaded>(
    async (s) => {
      if (embed.kind === 'chart') {
        const chart = await s.get<'chart'>(embed.id);
        if (!chart || chart.kind !== 'chart' || chart.deleted) return { kind: 'gone', what: 'chart' };
        if (chart.source === BOOKS) return { kind: 'chart', chart, source: bookSource(await s.all('book')), where: 'Your reading' };
        if (chart.source === FILMS) return { kind: 'chart', chart, source: filmSource(await s.all('show')), where: 'Your watching' };
        const col = await s.get<'collection'>(chart.source);
        if (!col || col.kind !== 'collection' || col.deleted) return { kind: 'gone', what: 'chart' };
        const all = await s.all('record');
        const names = new Map(all.map((r) => [r.id, recordName(r)]));
        return { kind: 'chart', chart, source: collectionSource(col, all, chart.view, (id) => names.get(id)), where: col.title.trim() || 'Untitled collection', colour: col.colour };
      }
      const col = await s.get<'collection'>(embed.collection);
      const view = col?.kind === 'collection' ? viewsOf(col).find((v) => v.id === embed.view) : undefined;
      if (!col || col.kind !== 'collection' || col.deleted || !view) return { kind: 'gone', what: 'view' };
      const all = await s.all('record');
      const names = new Map(all.map((r) => [r.id, recordName(r)]));
      const titleOf = (id: string) => names.get(id);
      const shown = applyView(byOrder(all.filter((r) => r.collection === col.id)), view, col.props, titleOf);
      const name = col.title.trim() || 'Untitled collection';
      return { kind: 'view', col, name: view.name === 'All' ? name : `${name} · ${view.name}`, records: shown, total: shown.length, titleOf };
    },
    [refId],
  );

  if (!data) return <div class="live-embed loading" aria-busy="true" />;
  if (data.kind === 'gone')
    return (
      <div class="live-embed gone">
        <p class="caption">{data.what === 'chart' ? 'This chart was deleted.' : 'This view was removed from its collection.'}</p>
      </div>
    );

  const open = (e: MouseEvent) => {
    e.preventDefault();
    openEmbed(refId);
  };
  const colour = (c: string) => ({ '--coll': `var(--cover-${c})`, '--coll-tint': `var(--cover-${c}-tint)`, '--coll-deep': `var(--cover-${c}-deep)` });

  if (data.kind === 'chart') {
    const title = chartTitle(data.chart, data.source);
    return (
      <section class="live-embed charts-card" style={data.colour ? colour(data.colour) : undefined} aria-label={`Chart: ${title}`}>
        <header class="live-head">
          <span class="live-kind">Chart</span>
          <h3>{title}</h3>
        </header>
        <ChartFigure chart={data.chart} source={data.source} />
        <a class="live-open" href={embedHref(parseEmbed(refId), (id) => (id === data.chart.id ? data.chart.source : undefined)) ?? '#'} onClick={open}>
          Open in {data.where} ›
        </a>
      </section>
    );
  }

  const max = SHOWN[place];
  const more = data.total - max;
  return (
    <section class="live-embed" style={colour(data.col.colour)} aria-label={`View: ${data.name}`}>
      <header class="live-head">
        <span class="live-kind">View</span>
        <h3>{data.name}</h3>
        <span class="caption">{countLine(data.total)}</span>
      </header>
      {data.total ? (
        <ul class="live-records">
          {data.records.slice(0, max).map((r) => {
            const vals = previewValues(r, data.col.props, data.titleOf, null, 2);
            return (
              <li key={r.id}>
                <a
                  href={`#/record/${encodeURIComponent(r.id)}`}
                  onClick={(e) => {
                    e.preventDefault();
                    go({ name: 'record', id: r.id });
                  }}
                >
                  {recordName(r)}
                </a>
                {vals.length > 0 && <span class="caption">{vals.map((v) => v.text).join(' · ')}</span>}
              </li>
            );
          })}
        </ul>
      ) : (
        <p class="caption">No records in this view yet.</p>
      )}
      <a class="live-open" href={`#/collection/${encodeURIComponent(data.col.id)}`} onClick={open}>
        {more > 0 ? `${countLine(more)} more · ` : ''}Open in {data.col.title.trim() || 'its collection'} ›
      </a>
    </section>
  );
}

/** A chart's or view's name now (for board tools and labels), or undefined once it's gone. */
export function embedTitle(ref: string): string | undefined {
  return embedChoices(chartItems(), wholeCollections()).find((c) => c.ref === ref)?.title;
}
