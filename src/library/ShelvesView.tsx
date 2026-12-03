// The shelves view: each book a lit block in its cover's colour, like neon on a dark
// wall; now and then a few lie flat in a short stack. In your own order, spines can be dragged (or moved with Alt and the arrow keys).

import { useEffect, useRef, useState } from 'preact/hooks';
import { useStore } from '../app/context';
import type { BookItem, CoverItem } from '../db/model';
import { covers as coverColours } from '../theme/tokens';
import { plainCover } from './library';
import { arrangeShelves, decorationsFor, flatSize, moveInOrder, neonColours, placings, spineAuthor, spineSize, type Arrange, type Decoration } from './shelves';

export function Shelves({ books, covers, arrange, decorations }: { books: BookItem[]; covers: Map<string, CoverItem> | null; arrange: Arrange; decorations: boolean }) {
  const store = useStore();
  const colourOf = (b: BookItem) => {
    const c = covers?.get(b.id);
    return c && !c.deleted && c.colour ? c.colour : coverColours[plainCover(b.id)].deep;
  };
  const shelves = arrangeShelves(books, arrange, colourOf);
  const own = arrange === 'own';
  const [said, setSaid] = useState('');

  const move = async (list: BookItem[], from: number, to: number) => {
    const updates = moveInOrder(list, from, to);
    for (const u of updates) await store.update<'book'>(u.id, { order: u.order });
    if (updates.length) setSaid(`Moved “${list[from].title.trim() || 'Untitled'}” to place ${Math.min(Math.max(to, 0), list.length - 1) + 1} of ${list.length}.`);
  };

  return (
    <div class="shelves">
      {own && <p class="caption shelf-help">Drag a book to move it (on the phone, hold it first). With a keyboard: Alt and the arrow keys.</p>}
      {shelves.map((shelf) => (
        <ShelfRow key={shelf.key} shelfKey={shelf.key} label={shelf.label} books={shelf.books} colourOf={colourOf} own={own} decorations={decorations} move={move} />
      ))}
      <p class="sr-only" role="status">
        {said}
      </p>
    </div>
  );
}

interface Drag {
  id: string;
  from: number;
  pointer: number;
  startX: number;
  startY: number;
  touch: boolean;
  live: boolean;
  target: number | null; // insert before this book (books.length = at the end)
}

function ShelfRow({
  shelfKey,
  label,
  books,
  colourOf,
  own,
  decorations,
  move,
}: {
  shelfKey: string;
  label: string;
  books: BookItem[];
  colourOf: (b: BookItem) => string;
  own: boolean;
  decorations: boolean;
  move: (list: BookItem[], from: number, to: number) => Promise<void>;
}) {
  const row = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const holdTimer = useRef(0);
  const justDragged = useRef(false);
  const decos = decorations ? decorationsFor(shelfKey, books.length) : new Map<number, Decoration>();

  const set = (d: Drag | null) => {
    dragRef.current = d;
    setDrag(d);
  };

  // While dragging with a finger, the page mustn't scroll.
  useEffect(() => {
    const stop = (e: TouchEvent) => {
      if (dragRef.current?.live) e.preventDefault();
    };
    window.addEventListener('touchmove', stop, { passive: false });
    return () => window.removeEventListener('touchmove', stop);
  }, []);

  /** Which book the pointer is in front of, from the spines' places on screen. */
  const targetAt = (x: number, y: number): number => {
    const slots = [...(row.current?.querySelectorAll<HTMLElement>('.spine-slot') ?? [])];
    let best = books.length;
    let bestD = Infinity;
    slots.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      const cx = r.left + r.width / 2;
      const d = dy * 4 + Math.abs(x - cx);
      if (d < bestD) {
        bestD = d;
        best = x < cx ? i : i + 1;
      }
    });
    return best;
  };

  const finish = (e: PointerEvent) => {
    window.clearTimeout(holdTimer.current);
    const cur = dragRef.current;
    const d = cur?.live ? { ...cur, target: targetAt(e.clientX, e.clientY) } : cur; // where it was let go
    set(null);
    if (!d?.live || d.target === null) return;
    justDragged.current = true;
    window.setTimeout(() => (justDragged.current = false), 50);
    const to = d.target > d.from ? d.target - 1 : d.target;
    if (to !== d.from) void move(books, d.from, to);
  };

  const pointer = (b: BookItem, i: number) =>
    own
      ? {
          onPointerDown: (e: PointerEvent) => {
            if (e.button !== 0) return;
            const touch = e.pointerType === 'touch';
            const d: Drag = { id: b.id, from: i, pointer: e.pointerId, startX: e.clientX, startY: e.clientY, touch, live: false, target: null };
            set(d);
            if (touch) {
              holdTimer.current = window.setTimeout(() => {
                const cur = dragRef.current;
                if (cur?.id === b.id) {
                  navigator.vibrate?.(20);
                  set({ ...cur, live: true, target: i });
                }
              }, 350);
            }
          },
          onPointerMove: (e: PointerEvent) => {
            const d = dragRef.current;
            if (!d || d.pointer !== e.pointerId) return;
            const far = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
            if (!d.live) {
              if (d.touch) {
                if (far > 8) {
                  window.clearTimeout(holdTimer.current); // it's a scroll, not a hold
                  set(null);
                }
                return;
              }
              if (far < 6) return;
              try {
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              } catch {
                /* the pointer has already gone */
              }
              set({ ...d, live: true, target: targetAt(e.clientX, e.clientY) });
              return;
            }
            const target = targetAt(e.clientX, e.clientY);
            if (target !== d.target) set({ ...d, target });
          },
          onPointerUp: finish,
          onPointerCancel: () => {
            window.clearTimeout(holdTimer.current);
            set(null);
          },
          onContextMenu: (e: Event) => e.preventDefault(), // a long press would open the link menu
          onKeyDown: (e: KeyboardEvent) => {
            if (!e.altKey) return;
            const step = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : 0;
            if (!step) return;
            e.preventDefault();
            const to = i + step;
            if (to >= 0 && to < books.length) {
              void move(books, i, to).then(() => {
                // Keep the keyboard on the moved book.
                window.setTimeout(() => row.current?.querySelectorAll<HTMLElement>('.spine')[to]?.focus(), 30);
              });
            }
          },
        }
      : {};

  /** One book: standing (a spine) or lying flat in a stack, lit in its cover's neon. */
  const bookEl = (b: BookItem, i: number, flat: boolean) => {
    const size = spineSize(b);
    const { length, thickness } = flatSize(size);
    const { neon, text } = neonColours(colourOf(b));
    const lifted = drag?.live && drag.id === b.id;
    const before = drag?.live && drag.target === i && drag.from !== i && drag.from !== i - 1;
    const after = drag?.live && i === books.length - 1 && drag.target === books.length && drag.from !== i;
    const title = b.title.trim() || 'Untitled';
    const along = (flat ? length : size.height) - 20; // room along the spine, inside its padding
    const room = Math.min(along * 0.6, Math.max(along * 0.45, along - title.length * 6.6 - 8)); // more when the title is short
    const surname = spineAuthor(b.authors[0] ?? '', room); // "Gibson, PsyD" when it fits
    const Tag = flat ? 'div' : 'li';
    return (
      <Tag key={b.id} class={`spine-slot${flat ? ' flat-slot' : ''}${before ? ' drop-before' : ''}${after ? ' drop-after' : ''}`}>
        <a
          class={`spine${flat ? ' flat' : ''}${lifted ? ' lifted' : ''}`}
          href={`#/book/${encodeURIComponent(b.id)}`}
          style={{ width: `${flat ? length : size.width}px`, height: `${flat ? thickness : size.height}px`, '--neon': neon, '--neon-text': text }}
          title={[title, b.authors.join(', ')].filter(Boolean).join(' · ')}
          aria-label={`${title}${b.authors.length ? `, ${b.authors.join(', ')}` : ''}`}
          draggable={false}
          onClick={(e) => justDragged.current && e.preventDefault()}
          {...pointer(b, i)}
        >
          <span class="spine-title">{title}</span>
          {surname && (flat ? length >= 90 : size.width >= 34) && <span class="spine-author">{surname}</span>}
        </a>
      </Tag>
    );
  };

  const placed = placings(
    shelfKey,
    books.map((b) => b.id),
    (i) => flatSize(spineSize(books[i])).thickness,
  );

  return (
    <section class="bookcase" aria-label={`${label}, ${books.length} ${books.length === 1 ? 'book' : 'books'}`}>
      <h2 class="shelf-label">
        {label} <span class="chip-count">{books.length}</span>
      </h2>
      <ol ref={row} class={`shelf-row${own ? ' own' : ''}`}>
        {placed.map((pl) => {
          const last = pl.kind === 'stand' ? pl.index : pl.indexes[pl.indexes.length - 1];
          return [
            pl.kind === 'stand' ? (
              bookEl(books[pl.index], pl.index, false)
            ) : (
              <li key={`s${pl.indexes[0]}`} class="stack">
                {pl.indexes.map((i) => bookEl(books[i], i, true))}
              </li>
            ),
            decos.has(last) ? (
              <li key={`d${last}`} class="deco" aria-hidden="true">
                <Deco kind={decos.get(last)!} />
              </li>
            ) : null,
          ];
        })}
      </ol>
    </section>
  );
}

/** Small neon signs to stand between the books: glowing outlines, each in its own colour. */
function Deco({ kind }: { kind: Decoration }) {
  const line = { fill: 'none', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } as const;
  switch (kind) {
    case 'mushrooms':
      return (
        <svg class="neon-sign" viewBox="0 0 48 64" width="40" height="54" style={{ '--sign': '#FF6FB1' }} stroke="#FF6FB1">
          <path {...line} d="M3 40 C3 25 26 25 26 40 Z" />
          <path {...line} d="M11 40 V61 H17 V40" />
          <path {...line} d="M25 50 C25 39 44 39 44 50 Z" />
          <path {...line} d="M32 50 V61 H37 V50" />
          <circle {...line} cx="11" cy="34" r="1.6" />
          <circle {...line} cx="18" cy="32" r="1.8" />
        </svg>
      );
    case 'crystals':
      return (
        <svg class="neon-sign" viewBox="0 0 48 64" width="40" height="54" style={{ '--sign': '#C59BFF' }} stroke="#C59BFF">
          <path {...line} d="M12 62 L10 32 L16 20 L22 32 L21 62 Z" />
          <path {...line} d="M21 62 L20 26 L27 8 L34 26 L31 62 Z" />
          <path {...line} d="M31 62 L32 40 L37 31 L42 40 L39 62 Z" />
          <path {...line} d="M27 8 V62" />
        </svg>
      );
    case 'plant':
      return (
        <svg class="neon-sign" viewBox="0 0 48 72" width="40" height="60" style={{ '--sign': '#5CF2A6' }} stroke="#5CF2A6">
          <path {...line} d="M24 44 C14 38 9 28 11 18 C19 22 22 32 24 44 Z" />
          <path {...line} d="M24 44 C30 34 34 24 41 22 C41 32 33 41 24 44 Z" />
          <path {...line} d="M24 44 C22 31 24 17 28 9 C32 19 30 33 24 44 Z" />
          <path {...line} d="M13 48 H35 L32 70 H16 Z" />
        </svg>
      );
    case 'candle':
      return (
        <svg class="neon-sign" viewBox="0 0 40 72" width="34" height="60" style={{ '--sign': '#FFC266' }} stroke="#FFC266">
          <path {...line} d="M20 9 C26 17 24 25 20 25 C16 25 14 17 20 9 Z" />
          <path {...line} d="M20 25 V30" />
          <path {...line} d="M12 30 H28 V66 H12 Z" />
          <path {...line} d="M7 69 H33" />
        </svg>
      );
    case 'fairy':
      return (
        <svg class="neon-sign" viewBox="0 0 48 72" width="40" height="60" style={{ '--sign': '#6FE6FF' }} stroke="#6FE6FF">
          <ellipse {...line} cx="14" cy="29" rx="9" ry="14" transform="rotate(-20 14 29)" />
          <ellipse {...line} cx="34" cy="29" rx="9" ry="14" transform="rotate(20 34 29)" />
          <circle {...line} cx="24" cy="17" r="5.5" />
          <path {...line} d="M24 24 L34 56 H14 Z" />
          <path {...line} d="M21 56 V68 M27 56 V68" />
          <path {...line} d="M41 7 L41 13 M38 10 L44 10" />
        </svg>
      );
  }
}
