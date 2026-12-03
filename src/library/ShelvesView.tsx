// The shelves view: each book a spine in its cover's colour, standing on plain warm
// shelves. In your own order, spines can be dragged (or moved with Alt and the arrow keys).

import { useEffect, useRef, useState } from 'preact/hooks';
import { useStore } from '../app/context';
import type { BookItem, CoverItem } from '../db/model';
import { covers as coverColours } from '../theme/tokens';
import { plainCover } from './library';
import { arrangeShelves, decorationsFor, moveInOrder, spineSize, textOn, type Arrange, type Decoration } from './shelves';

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

  return (
    <section class="bookcase" aria-label={`${label}, ${books.length} ${books.length === 1 ? 'book' : 'books'}`}>
      <h2 class="shelf-label">
        {label} <span class="chip-count">{books.length}</span>
      </h2>
      <ol ref={row} class={`shelf-row${own ? ' own' : ''}`}>
        {books.map((b, i) => {
          const { width, height } = spineSize(b);
          const bg = colourOf(b);
          const lifted = drag?.live && drag.id === b.id;
          const before = drag?.live && drag.target === i && drag.from !== i && drag.from !== i - 1;
          const after = drag?.live && i === books.length - 1 && drag.target === books.length && drag.from !== i;
          const title = b.title.trim() || 'Untitled';
          const surname = b.authors[0]?.trim().split(/\s+/).pop() ?? '';
          return [
            <li key={b.id} class={`spine-slot${before ? ' drop-before' : ''}${after ? ' drop-after' : ''}`}>
              <a
                class={`spine band-${(width + height) % 3}${lifted ? ' lifted' : ''}`}
                href={`#/book/${encodeURIComponent(b.id)}`}
                style={{ width: `${width}px`, height: `${height}px`, background: bg, color: textOn(bg) }}
                title={[title, b.authors.join(', ')].filter(Boolean).join(' · ')}
                aria-label={`${title}${b.authors.length ? `, ${b.authors.join(', ')}` : ''}`}
                draggable={false}
                onClick={(e) => justDragged.current && e.preventDefault()}
                {...pointer(b, i)}
              >
                <span class="spine-title">{title}</span>
                {surname && width >= 34 && <span class="spine-author">{surname}</span>}
              </a>
            </li>,
            decos.has(i) ? (
              <li key={`d${i}`} class="deco" aria-hidden="true">
                <Deco kind={decos.get(i)!} />
              </li>
            ) : null,
          ];
        })}
      </ol>
    </section>
  );
}

/** Small flat drawings to stand on the shelves. */
function Deco({ kind }: { kind: Decoration }) {
  switch (kind) {
    case 'mushrooms':
      return (
        <svg viewBox="0 0 48 64" width="40" height="54">
          <rect x="10" y="38" width="7" height="26" rx="3" fill="#F3E6CF" />
          <path d="M1 40 C1 24 26 24 26 40 Z" fill="#C8553D" />
          <circle cx="8" cy="33" r="2" fill="#FBF5EC" />
          <circle cx="17" cy="31" r="2.4" fill="#FBF5EC" />
          <rect x="31" y="48" width="6" height="16" rx="3" fill="#F3E6CF" />
          <path d="M24 50 C24 38 44 38 44 50 Z" fill="#D97A55" />
          <circle cx="34" cy="44" r="1.8" fill="#FBF5EC" />
        </svg>
      );
    case 'crystals':
      return (
        <svg viewBox="0 0 48 64" width="40" height="54">
          <path d="M14 64 L10 30 L17 16 L23 30 L21 64 Z" fill="#9C86D9" />
          <path d="M20 64 L19 24 L27 6 L34 24 L31 64 Z" fill="#B9A4E8" />
          <path d="M30 64 L31 38 L37 28 L42 38 L39 64 Z" fill="#D6CBF3" />
          <path d="M27 6 L27 64" stroke="#FFFFFF" stroke-opacity="0.45" stroke-width="1.5" />
        </svg>
      );
    case 'plant':
      return (
        <svg viewBox="0 0 48 72" width="40" height="60">
          <path d="M24 46 C14 40 8 28 10 18 C18 22 22 32 24 46 Z" fill="#5E9C76" />
          <path d="M24 46 C30 36 34 24 42 22 C42 32 34 42 24 46 Z" fill="#7DB592" />
          <path d="M24 46 C22 32 24 16 28 8 C32 18 30 34 24 46 Z" fill="#4E8A66" />
          <path d="M12 46 H36 L33 72 H15 Z" fill="#C9774E" />
          <rect x="10" y="44" width="28" height="6" rx="2" fill="#B8673F" />
        </svg>
      );
    case 'candle':
      return (
        <svg viewBox="0 0 40 72" width="34" height="60">
          <path d="M20 10 C26 18 24 26 20 26 C16 26 14 18 20 10 Z" fill="#F2B33D" />
          <path d="M20 17 C22 21 21 24 20 24 C19 24 18 21 20 17 Z" fill="#FBE3A0" />
          <rect x="19.3" y="25" width="1.4" height="5" fill="#5B4636" />
          <rect x="11" y="30" width="18" height="38" rx="3" fill="#F6EBD7" stroke="#E2CFAE" />
          <rect x="6" y="66" width="28" height="6" rx="3" fill="#C9A574" />
        </svg>
      );
    case 'fairy':
      return (
        <svg viewBox="0 0 48 72" width="40" height="60">
          <ellipse cx="14" cy="28" rx="11" ry="15" fill="#CFE6F5" fill-opacity="0.85" transform="rotate(-20 14 28)" />
          <ellipse cx="34" cy="28" rx="11" ry="15" fill="#CFE6F5" fill-opacity="0.85" transform="rotate(20 34 28)" />
          <circle cx="24" cy="18" r="6" fill="#F1D3B8" />
          <path d="M18 15 C18 8 30 8 30 15 C28 12 20 12 18 15 Z" fill="#8A5A3C" />
          <path d="M24 24 L35 58 H13 Z" fill="#E79AB8" />
          <rect x="20" y="58" width="2.5" height="12" fill="#F1D3B8" />
          <rect x="25.5" y="58" width="2.5" height="12" fill="#F1D3B8" />
          <circle cx="40" cy="10" r="1.6" fill="#F2B33D" />
          <circle cx="8" cy="8" r="1.2" fill="#F2B33D" />
        </svg>
      );
  }
}
