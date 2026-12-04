// A card showing something of yours on a board: a page, book, film or series, topic,
// quote or picture. It's the thing itself, not a copy, so it always shows the latest
// title, cover and words.

import { useEffect, useRef } from 'preact/hooks';
import { useLive } from '../app/context';
import { dayTitle, type BoardCard, type Item } from '../db/model';
import { coverId } from '../library/covers';
import { plainCover } from '../library/library';
import { pageLabel } from '../library/quotes';
import { Stars } from '../library/Stars';
import { showLine } from '../media/media';
import { titleEntry } from '../pages/titles';

interface Loaded {
  item: Item | undefined;
  cover?: string;
  count?: number;
}

/** What to call a thing in captions and for screen readers. */
export function thingLabel(item: Item | undefined): string {
  if (!item || item.deleted) return 'Removed';
  if (item.kind === 'show') return item.format === 'series' ? 'Series' : 'Film';
  if (item.kind === 'page') return item.day ? 'Day' : 'Page';
  return item.kind.charAt(0).toUpperCase() + item.kind.slice(1);
}

/** A thing's name, for its card and the tools bar. */
export function thingName(item: Item | undefined): string {
  if (!item || item.deleted) return 'Removed';
  if (item.kind === 'page') return item.day ? dayTitle(item.day) : item.title.trim() || 'Untitled';
  if (item.kind === 'book' || item.kind === 'show' || item.kind === 'topic') return item.title.trim() || 'Untitled';
  if (item.kind === 'quote') return item.text.trim().slice(0, 60) || 'Quote';
  if (item.kind === 'picture') return 'Picture';
  return 'Untitled';
}

export function ThingCard({ card, selected, onHeight }: { card: BoardCard; selected: boolean; onHeight: (h: number) => void }) {
  const data = useLive<Loaded>(
    async (s) => {
      const item = await s.get(card.item);
      if (item && (item.kind === 'book' || item.kind === 'show')) {
        const c = await s.get<'cover'>(coverId(item.id));
        return { item, cover: c && !c.deleted ? c.data : undefined };
      }
      if (item?.kind === 'topic') return { item, count: (await s.referencedBy(item.id)).filter((i) => !i.deleted).length };
      return { item };
    },
    [card.item],
  );
  const el = useRef<HTMLDivElement>(null);
  const report = useRef(onHeight);
  report.current = onHeight;
  useEffect(() => {
    const ro = new ResizeObserver(() => el.current && report.current(el.current.offsetHeight));
    ro.observe(el.current!);
    return () => ro.disconnect();
  }, []);

  const item = data?.item;
  const gone = data && (!item || item.deleted);
  const picture = item?.kind === 'picture';
  const label = gone ? 'Removed: this was deleted' : `${thingLabel(item)}: ${thingName(item)}`;
  return (
    <div
      ref={el}
      class={`board-card thing${picture ? ' picture' : ''}${gone ? ' gone' : ''}${selected ? ' selected' : ''}`}
      data-card={card.id}
      style={{ left: `${card.x}px`, top: `${card.y}px`, width: `${card.w}px`, [picture ? 'height' : 'minHeight']: `${card.h}px`, zIndex: card.z }}
      role="group"
      aria-label={data ? label : 'Loading'}
    >
      {data && <ThingBody data={data} />}
      {selected && <span class="card-resize" title="Drag to resize" aria-hidden="true" />}
    </div>
  );
}

function ThingBody({ data }: { data: Loaded }) {
  const { item } = data;
  if (!item || item.deleted)
    return (
      <div class="thing-gone">
        <span class="thing-kind">Removed</span>
        <p>This was deleted from Commonplace. Remove the card when you like.</p>
      </div>
    );
  if (item.kind === 'picture') return <img class="thing-picture" src={item.data} alt="" draggable={false} />;
  if (item.kind === 'book' || item.kind === 'show') {
    const sub = item.kind === 'book' ? item.authors.join(', ') : showLine(item);
    return (
      <div class="thing-cover-row">
        {data.cover ? (
          <img class="thing-cover" src={data.cover} alt="" draggable={false} />
        ) : (
          <span class="thing-cover plain" style={{ '--c': `var(--cover-${plainCover(item.id)})` }} aria-hidden="true" />
        )}
        <div class="thing-text">
          <span class="thing-kind">{thingLabel(item)}</span>
          <strong class="thing-title">{thingName(item)}</strong>
          {sub && <span class="thing-sub">{sub}</span>}
          {item.rating !== null && <Stars rating={item.rating} size={14} />}
        </div>
      </div>
    );
  }
  if (item.kind === 'topic')
    return (
      <div class="thing-text">
        <strong class="thing-title"># {thingName(item)}</strong>
        {data.count !== undefined && <span class="thing-sub">{data.count === 1 ? '1 thing' : `${data.count.toLocaleString('en-GB')} things`}</span>}
      </div>
    );
  if (item.kind === 'quote') {
    const book = titleEntry(item.book);
    const page = item.page ? pageLabel(item.page) : '';
    return (
      <figure class="book-quote thing-quote">
        <blockquote>{item.text}</blockquote>
        <figcaption>— {[book && !book.deleted ? book.title : 'A book', page].filter(Boolean).join(', ')}</figcaption>
      </figure>
    );
  }
  if (item.kind === 'page') {
    const words = item.text.replace(/\s+/g, ' ').trim();
    return (
      <div class="thing-text">
        <span class="thing-kind">{thingLabel(item)}</span>
        <strong class="thing-title">{thingName(item)}</strong>
        {words && <span class="thing-snippet">{words.length > 180 ? `${words.slice(0, 177).trimEnd()}…` : words}</span>}
      </div>
    );
  }
  return null;
}
