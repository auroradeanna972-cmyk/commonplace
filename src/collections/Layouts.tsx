// The other ways to see a collection: a list, a gallery of cards, and a board with a
// column per group, where cards can be dragged (or moved with Move to…) between columns.

import { useEffect, useRef, useState } from 'preact/hooks';
import type { CollectionProp, RecordItem } from '../db/model';
import { Popover } from './cells';
import { recordName } from './collections';
import { dayKey } from '../db/model';
import { covers as coverColours } from '../theme/tokens';
import { plainCover } from '../library/library';
import { neonColours, spineSize } from '../library/shelves';
import { monthGrid, monthTitle, previewValues, recordsByDay, shiftMonth, type Group } from './views';

type TitleOf = (id: string) => string | undefined;
/** A record's first photo, as a picture's data address. */
export type PhotoOf = (r: RecordItem) => string | undefined;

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

export function ListLayout({ records, props, titleOf, skip, photoOf }: { records: RecordItem[]; props: CollectionProp[]; titleOf: TitleOf; skip: string | null; photoOf: PhotoOf }) {
  return (
    <ul class="rec-list">
      {records.map((r) => (
        <li key={r.id}>
          <a href={recordHref(r.id)}>
            {photoOf(r) && <img class="rec-thumb" src={photoOf(r)} alt="" />}
            <span class="rec-text">
              <span class="rec-name">{recordName(r)}</span>
              <Values r={r} props={props} titleOf={titleOf} skip={skip} />
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

export function GalleryLayout({ records, props, titleOf, skip, photoOf }: { records: RecordItem[]; props: CollectionProp[]; titleOf: TitleOf; skip: string | null; photoOf: PhotoOf }) {
  return (
    <ul class="rec-gallery">
      {records.map((r) => (
        <li key={r.id}>
          <a href={recordHref(r.id)}>
            {photoOf(r) ? (
              <img class="rec-photo" src={photoOf(r)} alt="" />
            ) : (
              <span class="rec-band" aria-hidden="true">
                {recordName(r).slice(0, 1).toLocaleUpperCase('en-GB')}
              </span>
            )}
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
export function BoardLayout({ groups, prop, props, titleOf, photoOf, onMove, onAdd }: { groups: Group[]; prop: CollectionProp; props: CollectionProp[]; titleOf: TitleOf; photoOf: PhotoOf; onMove: (r: RecordItem, from: string, to: string) => void; onAdd: (key: string) => void }) {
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
                  {photoOf(r) && <img class="kcard-photo" src={photoOf(r)} alt="" draggable={false} />}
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

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** A month with records on their dates. Tap a day to see its records and add one on that day. */
export function CalendarLayout({ records, dateProp, photoOf, onAdd }: { records: RecordItem[]; dateProp: CollectionProp; photoOf: PhotoOf; onAdd: (day: string) => void }) {
  const today = dayKey();
  const { days, undated } = recordsByDay(records, dateProp.id);
  // Open on this month, or the latest month with something in it if this one is empty and nothing is to come.
  const [month, setMonth] = useState(() => {
    const now = today.slice(0, 7);
    const dated = [...days.keys()].sort();
    if (!dated.length || dated.some((d) => d.slice(0, 7) >= now)) return now;
    return dated[dated.length - 1].slice(0, 7);
  });
  const [picked, setPicked] = useState<string | null>(null);
  const grid = monthGrid(month);
  const inMonth = [...days.entries()].filter(([d]) => d.startsWith(month)).reduce((n, [, rs]) => n + rs.length, 0);
  const pickedRecords = picked ? (days.get(picked) ?? []) : [];

  return (
    <div class="cal">
      <div class="cal-head">
        <button type="button" class="btn btn-small" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>
          ‹
        </button>
        <h3 aria-live="polite">
          {monthTitle(month)} <span class="caption">{inMonth === 1 ? '1 record' : `${inMonth} records`}</span>
        </h3>
        <button type="button" class="btn btn-small" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}>
          ›
        </button>
        {month !== today.slice(0, 7) && (
          <button type="button" class="btn btn-small" onClick={() => setMonth(today.slice(0, 7))}>
            This month
          </button>
        )}
      </div>
      <table class="cal-grid">
        <caption class="sr-only">
          {monthTitle(month)}, by {dateProp.name}
        </caption>
        <thead>
          <tr>
            {WEEKDAYS.map((d) => (
              <th key={d} scope="col">
                {d}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.map((week, i) => (
            <tr key={i}>
              {week.map((day, j) => {
                if (!day) return <td key={j} class="cal-off" />;
                const rs = days.get(day) ?? [];
                const n = Number(day.slice(8));
                return (
                  <td key={day} class={`${day === today ? 'cal-today' : ''}${picked === day ? ' cal-picked' : ''}`}>
                    <button type="button" class="cal-day" aria-pressed={picked === day} aria-label={`${n} ${monthTitle(month)}${rs.length ? `, ${rs.length === 1 ? '1 record' : `${rs.length} records`}` : ''}`} onClick={() => setPicked(picked === day ? null : day)}>
                      {n}
                    </button>
                    <ul class="cal-recs">
                      {rs.slice(0, 3).map((r) => (
                        <li key={r.id}>
                          <a href={recordHref(r.id)} tabIndex={-1}>
                            {photoOf(r) && <img src={photoOf(r)} alt="" />}
                            {recordName(r)}
                          </a>
                        </li>
                      ))}
                      {rs.length > 3 && <li class="caption">+{rs.length - 3} more</li>}
                    </ul>
                    {rs.length > 0 && <span class="cal-dots" aria-hidden="true">{rs.length}</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {picked && (
        <section class="card cal-day-card" aria-label={`On ${Number(picked.slice(8))} ${monthTitle(month)}`}>
          <h3>
            {Number(picked.slice(8))} {monthTitle(month)}
          </h3>
          {pickedRecords.length ? (
            <ul class="cal-day-list">
              {pickedRecords.map((r) => (
                <li key={r.id}>
                  <a href={recordHref(r.id)}>{recordName(r)}</a>
                </li>
              ))}
            </ul>
          ) : (
            <p class="caption">Nothing on this day.</p>
          )}
          <button type="button" class="btn btn-small btn-add" onClick={() => onAdd(picked)}>
            + New on this day
          </button>
        </section>
      )}
      {undated.length > 0 && (
        <details class="cal-undated">
          <summary>
            No {dateProp.name.toLocaleLowerCase('en-GB')}: {undated.length === 1 ? '1 record' : `${undated.length} records`}
          </summary>
          <ul class="cal-day-list">
            {undated.map((r) => (
              <li key={r.id}>
                <a href={recordHref(r.id)}>{recordName(r)}</a>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** Records as lit spines on dark shelves, like the Library's; one shelf per group. */
export function ShelfLayout({ shelves, props, titleOf, skip = null }: { shelves: { key: string; label: string; records: RecordItem[] }[]; props: CollectionProp[]; titleOf: TitleOf; skip?: string | null }) {
  return (
    <div class="shelves rec-shelves">
      {shelves.map((sh) => (
        <section key={sh.key} class="bookcase" aria-label={`${sh.label}, ${sh.records.length === 1 ? '1 record' : `${sh.records.length} records`}`}>
          <h2 class="shelf-label">
            {sh.label} <span class="chip-count">{sh.records.length}</span>
          </h2>
          <ol class="shelf-row">
            {sh.records.map((r) => {
              const size = spineSize({ id: r.id, pages: null });
              const { neon, text } = neonColours(coverColours[plainCover(r.id)].deep);
              const sub = previewValues(r, props, titleOf, skip, 1)[0]?.text ?? '';
              return (
                <li key={r.id} class="spine-slot">
                  <a class="spine" href={recordHref(r.id)} style={{ width: `${size.width + 6}px`, height: `${size.height}px`, '--neon': neon, '--neon-text': text }} aria-label={sub ? `${recordName(r)}, ${sub}` : recordName(r)}>
                    <span class="spine-title">{recordName(r)}</span>
                    {sub && size.width >= 30 && <span class="spine-author">{sub}</span>}
                  </a>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
