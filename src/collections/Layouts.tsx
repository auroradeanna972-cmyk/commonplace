// The other ways to see a collection: a list, a gallery of cards, and a board with a
// column per group, where cards can be dragged (or moved with Move to…) between columns.

import { useEffect, useRef, useState } from 'preact/hooks';
import type { CollectionProp, RecordItem } from '../db/model';
import { Popover } from './cells';
import { recordName } from './collections';
import { previewValues, type Group } from './views';

type TitleOf = (id: string) => string | undefined;

const recordHref = (id: string) => `#/record/${encodeURIComponent(id)}`;

function Values({ r, props, titleOf, skip }: { r: RecordItem; props: CollectionProp[]; titleOf: TitleOf; skip: string | null }) {
  const vals = previewValues(r, props, titleOf, skip);
  if (!vals.length) return null;
  return (
    <span class="rec-values">
      {vals.map((v) => (
        <span key={v.prop.id}>
          <span class="sr-only">{v.prop.name}: </span>
          {v.text}
        </span>
      ))}
    </span>
  );
}

export function ListLayout({ records, props, titleOf, skip }: { records: RecordItem[]; props: CollectionProp[]; titleOf: TitleOf; skip: string | null }) {
  return (
    <ul class="rec-list">
      {records.map((r) => (
        <li key={r.id}>
          <a href={recordHref(r.id)}>
            <span class="rec-name">{recordName(r)}</span>
            <Values r={r} props={props} titleOf={titleOf} skip={skip} />
          </a>
        </li>
      ))}
    </ul>
  );
}

export function GalleryLayout({ records, props, titleOf, skip }: { records: RecordItem[]; props: CollectionProp[]; titleOf: TitleOf; skip: string | null }) {
  return (
    <ul class="rec-gallery">
      {records.map((r) => (
        <li key={r.id}>
          <a href={recordHref(r.id)}>
            <span class="rec-band" aria-hidden="true">
              {recordName(r).slice(0, 1).toLocaleUpperCase('en-GB')}
            </span>
            <span class="rec-name">{recordName(r)}</span>
            <Values r={r} props={props} titleOf={titleOf} skip={skip} />
          </a>
        </li>
      ))}
    </ul>
  );
}

interface Drag {
  id: string;
  from: string;
  x: number;
  y: number;
  dx: number;
  dy: number;
  w: number;
  over: string | null;
}

/** A column per group. Drag a card to another column, or use Move to…; + New adds a record to that column. */
export function BoardLayout({ groups, prop, props, titleOf, onMove, onAdd }: { groups: Group[]; prop: CollectionProp; props: CollectionProp[]; titleOf: TitleOf; onMove: (r: RecordItem, from: string, to: string) => void; onAdd: (key: string) => void }) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const [moving, setMoving] = useState<{ r: RecordItem; from: string; anchor: HTMLElement } | null>(null);
  const press = useRef<{ id: string; from: string; x: number; y: number; el: HTMLElement; touch: boolean; held: boolean; timer?: number } | null>(null);
  const dragging = useRef<Drag | null>(null);
  dragging.current = drag;
  const swallowClick = useRef(false);
  const byId = new Map(groups.flatMap((g) => g.records.map((r) => [r.id, r] as const)));

  /** The column under a point; below a short column still counts as that column. */
  const columnAt = (x: number, y: number) => {
    const board = document.querySelector('.kboard');
    const b = board?.getBoundingClientRect();
    if (!board || !b || y < b.top - 40 || y > b.bottom + 40) return null;
    const col = [...board.querySelectorAll<HTMLElement>('.kcol')].find((c) => {
      const r = c.getBoundingClientRect();
      return x >= r.left - 6 && x <= r.right + 6;
    });
    return col?.dataset.key ?? null;
  };

  const start = (p: NonNullable<typeof press.current>, x: number, y: number) => {
    const box = p.el.getBoundingClientRect();
    const d = { id: p.id, from: p.from, x, y, dx: p.x - box.left, dy: p.y - box.top, w: box.width, over: columnAt(x, y) ?? p.from };
    dragging.current = d; // straight away, so a quick drag and drop still counts
    setDrag(d);
  };

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const p = press.current;
      if (!p) return;
      if (!dragging.current) {
        const far = Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6;
        if (p.touch && !p.held) {
          // On a touch screen a card is picked up by holding it; moving first scrolls.
          if (far) {
            window.clearTimeout(p.timer);
            press.current = null;
          }
          return;
        }
        if (far) start(p, e.clientX, e.clientY);
        return;
      }
      const d = { ...dragging.current, x: e.clientX, y: e.clientY, over: columnAt(e.clientX, e.clientY) };
      dragging.current = d;
      setDrag(d);
    };
    const up = (e: PointerEvent) => {
      const p = press.current;
      const d = dragging.current;
      if (p) window.clearTimeout(p.timer);
      press.current = null;
      if (!d) return;
      dragging.current = null;
      swallowClick.current = true;
      setTimeout(() => (swallowClick.current = false), 50);
      setDrag(null);
      const to = e.type === 'pointercancel' ? null : columnAt(e.clientX, e.clientY);
      const r = byIdRef.current.get(d.id);
      if (to !== null && to !== d.from && r) onMoveRef.current(r, d.from, to);
    };
    // While a card is held, the page mustn't scroll under the finger.
    const touch = (e: TouchEvent) => {
      if (dragging.current) e.preventDefault();
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
    document.addEventListener('touchmove', touch, { passive: false });
    return () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
      document.removeEventListener('touchmove', touch);
    };
  }, []);
  const byIdRef = useRef(byId);
  byIdRef.current = byId;
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;

  const dragged = drag ? byId.get(drag.id) : undefined;

  return (
    <div class={`kboard${drag ? ' is-dragging' : ''}`}>
      {groups.map((g) => (
        <section key={g.key} class={`kcol${drag && drag.over === g.key && drag.from !== g.key ? ' drop-here' : ''}`} data-key={g.key} aria-label={`${g.label}, ${g.records.length}`}>
          <h3 class="kcol-head">
            <span>{g.label}</span>
            <span class="caption">{g.records.length}</span>
          </h3>
          <ul class="kcards">
            {g.records.map((r) => (
              <li key={r.id} class={drag?.id === r.id && drag.from === g.key ? 'kcard-ghosted' : ''}>
                <a
                  class="kcard"
                  href={recordHref(r.id)}
                  draggable={false}
                  onClick={(e) => {
                    if (swallowClick.current) e.preventDefault();
                  }}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    const p = { id: r.id, from: g.key, x: e.clientX, y: e.clientY, el: e.currentTarget as HTMLElement, touch: e.pointerType !== 'mouse', held: false, timer: undefined as number | undefined };
                    if (p.touch) {
                      p.timer = window.setTimeout(() => {
                        if (press.current !== p) return;
                        p.held = true;
                        navigator.vibrate?.(10);
                        start(p, p.x, p.y);
                      }, 350);
                    }
                    press.current = p;
                  }}
                  onContextMenu={(e) => {
                    if (press.current?.touch) e.preventDefault();
                  }}
                >
                  <span class="rec-name">{recordName(r)}</span>
                  <Values r={r} props={props} titleOf={titleOf} skip={prop.id} />
                </a>
                <button type="button" class="kmove" aria-label={`Move ${recordName(r)} to another column`} onClick={(e) => setMoving({ r, from: g.key, anchor: e.currentTarget as HTMLElement })}>
                  Move
                </button>
              </li>
            ))}
          </ul>
          <button type="button" class="btn btn-small btn-add kadd" onClick={() => onAdd(g.key)} aria-label={`New record in ${g.label}`}>
            + New
          </button>
        </section>
      ))}

      {drag && dragged && (
        <div class="kcard kcard-flying" style={{ left: `${drag.x - drag.dx}px`, top: `${drag.y - drag.dy}px`, width: `${drag.w}px` }} aria-hidden="true">
          <span class="rec-name">{recordName(dragged)}</span>
        </div>
      )}

      {moving && (
        <Popover anchor={moving.anchor} onClose={() => setMoving(null)} label={`Move ${recordName(moving.r)}`}>
          <p class="label">Move to</p>
          <div class="choice-list">
            {groups.map((g) => (
              <button
                key={g.key}
                type="button"
                class="chip"
                aria-pressed={g.key === moving.from}
                onClick={() => {
                  if (g.key !== moving.from) onMove(moving.r, moving.from, g.key);
                  setMoving(null);
                }}
              >
                {g.label}
              </button>
            ))}
          </div>
        </Popover>
      )}
    </div>
  );
}
