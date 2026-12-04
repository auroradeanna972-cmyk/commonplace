// A collection's saved views as tabs, and the bar that changes the open one:
// its layout, filters, sorts, grouping, name.

import { useState } from 'preact/hooks';
import type { CollectionItem, CollectionView, FilterOp, ViewFilter, ViewLayout } from '../db/model';
import { newId } from '../lib/id';
import { StarPicker } from '../library/Stars';
import { NAME_ID, parseNumber, recordName } from './collections';
import { Popover, TextInput } from './cells';
import { dateProps, filterWords, groupable, LAYOUT_LABELS, LAYOUTS, needsValue, newView, OP_LABELS, opsFor } from './views';
import { useLive } from '../app/context';

export function ViewTabs({ views, current, onPick, onAdd }: { views: CollectionView[]; current: string; onPick: (id: string) => void; onAdd: (layout: ViewLayout) => void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <div class="view-tabs" role="group" aria-label="Views">
      {views.map((v) => (
        <button key={v.id} type="button" class="view-tab" aria-pressed={v.id === current} onClick={() => onPick(v.id)}>
          {v.name}
        </button>
      ))}
      <button type="button" class="view-tab view-tab-add" aria-expanded={!!anchor} onClick={(e) => setAnchor(anchor ? null : (e.currentTarget as HTMLElement))}>
        + View
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} label="New view">
          <p class="label">A new view, as a…</p>
          <div class="choice-list">
            {LAYOUTS.map((l) => (
              <button
                key={l}
                type="button"
                class="chip"
                onClick={() => {
                  setAnchor(null);
                  onAdd(l);
                }}
              >
                {LAYOUT_LABELS[l]}
              </button>
            ))}
          </div>
          <p class="caption">Each view keeps its own filters, order and groups. The records are the same in all of them.</p>
        </Popover>
      )}
    </div>
  );
}

type Open = 'filter' | 'sort' | 'group' | 'view';

export function ViewBar({ col, view, views, save, remove, shown, total, titleOf }: { col: CollectionItem; view: CollectionView; views: CollectionView[]; save: (v: CollectionView) => void; remove: () => void; shown: number; total: number; titleOf: (id: string) => string | undefined }) {
  const [open, setOpen] = useState<{ what: Open; anchor: HTMLElement } | null>(null);
  const toggle = (what: Open) => (e: Event) => setOpen(open?.what === what ? null : { what, anchor: e.currentTarget as HTMLElement });
  const byId = new Map(col.props.map((p) => [p.id, p]));
  const group = view.group ? byId.get(view.group) : undefined;
  const sorts = view.sort.filter((s) => byId.has(s.prop));
  const setLayout = (layout: ViewLayout) => {
    // A board needs groups: start it on the first property it can group by.
    const g = layout === 'board' && !group ? (groupable(col.props)[0]?.id ?? null) : view.group;
    // A calendar needs dates: start it on the first date property.
    const date = layout === 'calendar' && !(view.date && byId.get(view.date)) ? (dateProps(col.props)[0]?.id ?? null) : (view.date ?? null);
    save({ ...view, layout, group: g, date });
  };

  return (
    <div class="view-bar">
      <div class="segmented" role="group" aria-label="Layout">
        {LAYOUTS.map((l) => (
          <button key={l} type="button" aria-pressed={view.layout === l} onClick={() => setLayout(l)}>
            {LAYOUT_LABELS[l]}
          </button>
        ))}
      </div>
      <button type="button" class="btn btn-small" aria-expanded={open?.what === 'filter'} onClick={toggle('filter')}>
        Filter{view.filters.length ? ` · ${view.filters.length}` : ''}
      </button>
      <button type="button" class="btn btn-small" aria-expanded={open?.what === 'sort'} onClick={toggle('sort')}>
        {sorts.length ? `Sorted by ${byId.get(sorts[0].prop)!.name}${sorts.length > 1 ? ` +${sorts.length - 1}` : ''}` : 'Sort'}
      </button>
      {view.layout === 'calendar' ? (
        dateProps(col.props).length > 1 && (
          <select class="btn btn-small" aria-label="Dates from" value={view.date ?? ''} onChange={(e) => save({ ...view, date: (e.target as HTMLSelectElement).value })}>
            {dateProps(col.props).map((p) => (
              <option key={p.id} value={p.id}>
                By {p.name}
              </option>
            ))}
          </select>
        )
      ) : (
        <button type="button" class="btn btn-small" aria-expanded={open?.what === 'group'} onClick={toggle('group')}>
          {group ? `Grouped by ${group.name}` : 'Group'}
        </button>
      )}
      <button type="button" class="btn btn-small" aria-expanded={open?.what === 'view'} onClick={toggle('view')}>
        View…
      </button>
      {view.filters.length > 0 && (
        <p class="caption view-count">
          {shown} of {total} shown: {view.filters.map((f) => filterWords(f, byId.get(f.prop), titleOf)).join('; ')}
        </p>
      )}

      {open && (
        <Popover anchor={open.anchor} onClose={() => setOpen(null)} label={open.what === 'filter' ? 'Filters' : open.what === 'sort' ? 'Sort' : open.what === 'group' ? 'Group' : 'This view'}>
          {open.what === 'filter' && <Filters col={col} view={view} save={save} />}
          {open.what === 'sort' && <Sorts col={col} view={view} save={save} />}
          {open.what === 'group' && (
            <>
              <p class="label">Group records by</p>
              <div class="choice-list">
                <button type="button" class="chip" aria-pressed={!group} disabled={view.layout === 'board'} onClick={() => save({ ...view, group: null })}>
                  Nothing
                </button>
                {groupable(col.props).map((p) => (
                  <button key={p.id} type="button" class="chip" aria-pressed={group?.id === p.id} onClick={() => save({ ...view, group: p.id })}>
                    {p.name}
                  </button>
                ))}
              </div>
              {!groupable(col.props).length && <p class="caption">Add a choice, several-choices or tick-box property to group by.</p>}
              {view.layout === 'board' && <p class="caption">A board always has groups: one column for each.</p>}
            </>
          )}
          {open.what === 'view' && (
            <ViewMenu
              view={view}
              canDelete={views.length > 1}
              save={save}
              remove={() => {
                setOpen(null);
                remove();
              }}
            />
          )}
        </Popover>
      )}
    </div>
  );
}

function ViewMenu({ view, canDelete, save, remove }: { view: CollectionView; canDelete: boolean; save: (v: CollectionView) => void; remove: () => void }) {
  const [asking, setAsking] = useState(false);
  return (
    <div class="prop-editor">
      <label class="label" for="view-name">
        View name
      </label>
      <TextInput id="view-name" value={view.name} label="View name" onCommit={(n) => save({ ...view, name: n.trim() || LAYOUT_LABELS[view.layout] })} />
      {canDelete &&
        (asking ? (
          <div class="ask">
            <p>Delete the {view.name} view? The records stay.</p>
            <button type="button" class="btn btn-small btn-primary" onClick={remove}>
              Delete
            </button>
            <button type="button" class="btn btn-small" onClick={() => setAsking(false)}>
              Keep it
            </button>
          </div>
        ) : (
          <button type="button" class="btn btn-small" onClick={() => setAsking(true)}>
            Delete view
          </button>
        ))}
    </div>
  );
}

function Filters({ col, view, save }: { col: CollectionItem; view: CollectionView; save: (v: CollectionView) => void }) {
  const byId = new Map(col.props.map((p) => [p.id, p]));
  const put = (f: ViewFilter) => save({ ...view, filters: view.filters.map((x) => (x.id === f.id ? f : x)) });
  const add = () => {
    const p = col.props[1] ?? col.props[0];
    save({ ...view, filters: [...view.filters, { id: newId(), prop: p.id, op: opsFor(p.type)[0], value: null }] });
  };
  return (
    <div class="prop-editor">
      <p class="label">Show records where</p>
      {!view.filters.length && <p class="caption">Every record shows. Add a filter to see only some.</p>}
      {view.filters.map((f) => {
        const prop = byId.get(f.prop);
        return (
          <div class="filter-row" key={f.id}>
            <select
              class="cell-input"
              aria-label="Property"
              value={f.prop}
              onChange={(e) => {
                const p = byId.get((e.target as HTMLSelectElement).value)!;
                put({ ...f, prop: p.id, op: opsFor(p.type)[0], value: null });
              }}
            >
              {!prop && <option value={f.prop}>A deleted property</option>}
              {col.props.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {prop && (
              <select class="cell-input" aria-label="Rule" value={f.op} onChange={(e) => put({ ...f, op: (e.target as HTMLSelectElement).value as FilterOp })}>
                {opsFor(prop.type).map((o) => (
                  <option key={o} value={o}>
                    {OP_LABELS[o]}
                  </option>
                ))}
              </select>
            )}
            {prop && needsValue(f.op) && <FilterValue filter={f} prop={prop} put={put} />}
            <button type="button" class="btn btn-small" aria-label={`Remove the filter ${filterWords(f, prop)}`} onClick={() => save({ ...view, filters: view.filters.filter((x) => x.id !== f.id) })}>
              Remove
            </button>
          </div>
        );
      })}
      <button type="button" class="btn btn-small btn-add" onClick={add}>
        + Add a filter
      </button>
    </div>
  );
}

function FilterValue({ filter, prop, put }: { filter: ViewFilter; prop: CollectionItem['props'][number]; put: (f: ViewFilter) => void }) {
  const set = (value: ViewFilter['value']) => put({ ...filter, value });
  const v = filter.value;
  switch (prop.type) {
    case 'select':
    case 'multi':
      return (
        <select class="cell-input" aria-label="Choice" value={typeof v === 'string' ? v : ''} onChange={(e) => set((e.target as HTMLSelectElement).value || null)}>
          <option value="">Choose…</option>
          {(prop.options ?? []).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      );
    case 'date':
      return <input class="cell-input" type="date" aria-label="Date" value={typeof v === 'string' ? v : ''} onChange={(e) => set((e.target as HTMLInputElement).value || null)} />;
    case 'rating':
      return <StarPicker compact label="Stars" rating={typeof v === 'number' ? v : null} onChange={set} />;
    case 'number':
      return <TextInput value={v === null ? '' : String(v)} label="Number" inputMode="decimal" onCommit={(t) => set(parseNumber(t))} />;
    case 'link':
      return prop.target ? <LinkValue target={prop.target} value={typeof v === 'string' ? v : ''} set={set} /> : null;
    default:
      return <TextInput value={typeof v === 'string' ? v : ''} label="Text" placeholder="Words" onCommit={(t) => set(t.trim() || null)} />;
  }
}

function LinkValue({ target, value, set }: { target: string; value: string; set: (v: string | null) => void }) {
  const records = useLive(async (s) => (await s.all('record')).filter((r) => r.collection === target).sort((a, b) => recordName(a).localeCompare(recordName(b), 'en-GB')), [target]);
  return (
    <select class="cell-input" aria-label="Record" value={value} onChange={(e) => set((e.target as HTMLSelectElement).value || null)}>
      <option value="">Choose…</option>
      {(records ?? []).map((r) => (
        <option key={r.id} value={r.id}>
          {recordName(r)}
        </option>
      ))}
    </select>
  );
}

function Sorts({ col, view, save }: { col: CollectionItem; view: CollectionView; save: (v: CollectionView) => void }) {
  const byId = new Map(col.props.map((p) => [p.id, p]));
  const sorts = view.sort.filter((s) => byId.has(s.prop));
  const put = (i: number, s: CollectionView['sort'][number]) => save({ ...view, sort: sorts.map((x, j) => (j === i ? s : x)) });
  const unused = col.props.filter((p) => !sorts.some((s) => s.prop === p.id));
  return (
    <div class="prop-editor">
      <p class="label">Order records by</p>
      {!sorts.length && <p class="caption">In the order they were added. Add a sort to change it; a second sort settles ties.</p>}
      {sorts.map((s, i) => {
        const p = byId.get(s.prop)!;
        const words = p.type === 'number' || p.type === 'rating' ? ['Lowest first', 'Highest first'] : p.type === 'date' ? ['Oldest first', 'Newest first'] : p.type === 'select' ? ['In your order', 'Reversed'] : p.type === 'check' ? ['Ticked first', 'Ticked last'] : ['A to Z', 'Z to A'];
        return (
          <div class="filter-row" key={s.prop}>
            <select class="cell-input" aria-label="Property" value={s.prop} onChange={(e) => put(i, { ...s, prop: (e.target as HTMLSelectElement).value })}>
              {[p, ...unused].map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <select class="cell-input" aria-label="Direction" value={s.desc ? '1' : '0'} onChange={(e) => put(i, { ...s, desc: (e.target as HTMLSelectElement).value === '1' })}>
              <option value="0">{words[0]}</option>
              <option value="1">{words[1]}</option>
            </select>
            <button type="button" class="btn btn-small" aria-label={`Stop sorting by ${p.name}`} onClick={() => save({ ...view, sort: sorts.filter((_, j) => j !== i) })}>
              Remove
            </button>
          </div>
        );
      })}
      {unused.length > 0 && (
        <button type="button" class="btn btn-small btn-add" onClick={() => save({ ...view, sort: [...sorts, { prop: (unused.find((p) => p.id !== NAME_ID) ?? unused[0]).id, desc: false }] })}>
          + Add a sort
        </button>
      )}
    </div>
  );
}

export { newView };
