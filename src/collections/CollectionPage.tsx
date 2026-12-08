// One collection: its name and colour, and its records as a table you can type
// straight into. Each column's heading opens its settings.

import { useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { go } from '../app/router';
import type { CollectionItem, CollectionProp, CollectionView, PropType, RecordItem, RecordValue, ViewLayout } from '../db/model';
import { newId } from '../lib/id';
import { byOrder, changeOption, COLLECTION_COLOURS, convertValue, countLine, isEmpty, NAME_ID, newProp, newRecord, optionsAfter, PROP_TYPES, recordName, relatedOf, setValue, TYPE_LABELS } from './collections';
import { Popover, removePhotos, saveValue, TextInput, ValueCell } from './cells';
import { BoardLayout, CalendarLayout, GalleryLayout, ListLayout, ShelfLayout } from './Layouts';
import { ViewBar, ViewTabs } from './ViewBar';
import { SaveCollectionTemplate } from '../templates/TemplateParts';
import { ChartsCard } from './ChartView';
import { collectionSource } from './charts';
import { applyView, dateProps, groupable, groupRecords, moveValue, newView, putView, startValues, viewsOf } from './views';

const VIEW_KEY = 'collectionView:';

export function CollectionPage({ id }: { id: string }) {
  const data = useLive(async (s) => {
    const col = await s.get<'collection'>(id);
    const all = await s.all('record');
    const cols = await s.all('collection');
    const records = byOrder(all.filter((r) => r.collection === id));
    // The pictures for photo properties (only this collection's).
    const pics = new Map<string, string>();
    if (col && col.kind === 'collection')
      for (const p of col.props)
        if (p.type === 'photo')
          for (const r of records) {
            const v = r.values[p.id];
            if (typeof v === 'string' && !pics.has(v)) {
              const pic = await s.get<'picture'>(v);
              if (pic && pic.kind === 'picture' && !pic.deleted) pics.set(v, pic.data);
            }
          }
    return { col, records, names: new Map(all.map((r) => [r.id, recordName(r)])), cols, pics };
  }, [id]);
  if (!data) return null;
  const { col } = data;
  if (!col || col.kind !== 'collection' || col.deleted) {
    return (
      <div class="page-wrap">
        <div class="card empty">
          <h2>{col?.deleted ? 'This collection was deleted' : 'Collection not found'}</h2>
          <p>
            <a href="#/collections">All collections</a>
          </p>
        </div>
      </div>
    );
  }
  return <CollectionScreen col={col} records={data.records} names={data.names} cols={data.cols} pics={data.pics} />;
}

function CollectionScreen({ col, records, names, cols, pics }: { col: CollectionItem; records: RecordItem[]; names: Map<string, string>; cols: CollectionItem[]; pics: Map<string, string> }) {
  const store = useStore();
  const [editing, setEditing] = useState<{ prop: string; anchor: HTMLElement } | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const saveProps = (props: CollectionProp[]) => void store.update<'collection'>(col.id, { props });
  const putProp = (p: CollectionProp) => saveProps(col.props.map((x) => (x.id === p.id ? p : x)));

  const views = viewsOf(col);
  const [viewId, setViewId] = useState(() => localStorage.getItem(VIEW_KEY + col.id) ?? views[0].id);
  const view = views.find((v) => v.id === viewId) ?? views[0];
  const pickView = (vid: string) => {
    setViewId(vid);
    localStorage.setItem(VIEW_KEY + col.id, vid);
  };
  const saveView = (v: CollectionView) => void store.update<'collection'>(col.id, { views: putView(views, v) });
  const addView = (layout: ViewLayout) => {
    const v = newView(newId(), layout, undefined, layout === 'board' ? (groupable(col.props)[0]?.id ?? null) : null);
    void store.update<'collection'>(col.id, { views: putView(views, v) });
    pickView(v.id);
  };
  const removeView = () => {
    const rest = views.filter((v) => v.id !== view.id);
    void store.update<'collection'>(col.id, { views: rest });
    pickView(rest[0].id);
  };
  const titleOf = (rid: string) => names.get(rid);
  const shown = applyView(records, view, col.props, titleOf);
  const groupProp = view.group ? groupable(col.props).find((p) => p.id === view.group) : undefined;
  const groups = groupProp ? groupRecords(shown, groupProp) : null;

  /** A new record, with what the view (and the group it's added in) asks for. */
  const photoProps = col.props.filter((p) => p.type === 'photo');
  const photoOf = (r: RecordItem) => {
    for (const p of photoProps) {
      const v = r.values[p.id];
      if (typeof v === 'string' && pics.has(v)) return pics.get(v);
    }
    return undefined;
  };
  const dateProp = view.layout === 'calendar' ? (dateProps(col.props).find((p) => p.id === view.date) ?? dateProps(col.props)[0]) : undefined;

  const addRecord = async (key?: string, extra: Record<string, RecordValue> = {}) => {
    const order = records.reduce((m, r) => Math.max(m, r.order ?? r.created), 0) + 1;
    const values = { ...startValues(view, col.props, groupProp && key !== undefined ? { prop: groupProp, key } : undefined), ...extra };
    const r = await store.create('record', { ...newRecord(col.id, '', order), values, related: relatedOf(col.props, values) });
    if (view.layout === 'table') setFresh(r.id);
    else go({ name: 'record', id: r.id });
  };
  const moveRecord = (r: RecordItem, from: string, to: string) => {
    if (groupProp) void saveValue(store, col.props, r.id, groupProp.id, moveValue(groupProp, r.values[groupProp.id], from, to));
  };
  const addProp = (anchor: HTMLElement) => {
    const p = newProp('text', newId(), 'Property');
    saveProps([...col.props, p]);
    setEditing({ prop: p.id, anchor });
  };
  const prop = editing ? col.props.find((p) => p.id === editing.prop) : undefined;
  const colour = { '--coll': `var(--cover-${col.colour})`, '--coll-tint': `var(--cover-${col.colour}-tint)`, '--coll-deep': `var(--cover-${col.colour}-deep)` };

  return (
    <div class="page-wrap coll-page coll-wide" style={colour}>
      <header class="screen-head">
        <p class="label">
          <a href="#/collections">Collections</a>
        </p>
        <TextInput class="title-input" value={col.title} label="Collection name" placeholder="Name this collection" autoFocus={!col.title} onCommit={(t) => void store.update<'collection'>(col.id, { title: t })} />
        <div class="coll-head-row">
          <span class="caption">{countLine(records.length)}</span>
          <div class="colour-row" role="group" aria-label="Colour">
            {COLLECTION_COLOURS.map((c) => (
              <button key={c} type="button" class="colour-dot" style={{ background: `var(--cover-${c})` }} aria-label={c} aria-pressed={col.colour === c} onClick={() => void store.update<'collection'>(col.id, { colour: c })} />
            ))}
          </div>
        </div>
      </header>

      <ViewTabs views={views} current={view.id} onPick={pickView} onAdd={addView} />
      <ViewBar col={col} view={view} views={views} save={saveView} remove={removeView} shown={shown.length} total={records.length} titleOf={titleOf} />

      {view.layout === 'board' ? (
        groupProp ? (
          <BoardLayout groups={groups!} prop={groupProp} props={col.props} titleOf={titleOf} photoOf={photoOf} onMove={moveRecord} onAdd={(key) => void addRecord(key)} />
        ) : (
          <div class="card empty">
            <h2>Nothing to make columns from yet</h2>
            <p>A board has a column for each choice. Add a choice or tick-box property (+ Property in the Table layout), then group by it.</p>
          </div>
        )
      ) : view.layout === 'calendar' ? (
        dateProp ? (
          <CalendarLayout records={shown} dateProp={dateProp} photoOf={photoOf} onAdd={(day) => void addRecord(undefined, { [dateProp.id]: day })} />
        ) : (
          <div class="card empty">
            <h2>No dates to put on a calendar yet</h2>
            <p>A calendar places records on a date property. Add one (+ Property in the Table layout, type Date), then come back.</p>
          </div>
        )
      ) : view.layout === 'shelf' ? (
        <>
          <ShelfLayout shelves={(groups ? groups.filter((g) => g.records.length) : [{ key: 'all', label: col.title.trim() || 'Untitled collection', records: shown }]).map((g) => ({ key: g.key, label: g.label, records: g.records }))} props={col.props} titleOf={titleOf} skip={groups ? (groupProp?.id ?? null) : null} />
          <button type="button" class="btn btn-add coll-add" onClick={() => void addRecord()}>
            + New record
          </button>
        </>
      ) : (
        <>
          {(groups ? groups.filter((g) => g.records.length) : [{ key: 'all', label: '', records: shown }]).map((g) => (
            <section key={g.key} class="rec-group" aria-label={g.label || undefined}>
              {groups && (
                <h3 class="group-head">
                  {g.label} <span class="caption">{g.records.length}</span>
                </h3>
              )}
              {view.layout === 'table' ? (
                <Table col={col} records={g.records} names={names} fresh={fresh} editing={editing?.prop ?? null} onHead={(p, anchor) => setEditing(editing?.prop === p ? null : { prop: p, anchor })} onAddProp={addProp} putProp={putProp} />
              ) : view.layout === 'list' ? (
                <ListLayout records={g.records} props={col.props} titleOf={titleOf} skip={groupProp?.id ?? null} photoOf={photoOf} />
              ) : (
                <GalleryLayout records={g.records} props={col.props} titleOf={titleOf} skip={groupProp?.id ?? null} photoOf={photoOf} />
              )}
            </section>
          ))}
          {!shown.length && records.length > 0 && <p class="caption">No records match this view’s filters.</p>}
          <button type="button" class="btn btn-add coll-add" onClick={() => void addRecord()}>
            + New record
          </button>
        </>
      )}

      <ChartsCard sourceId={col.id} sourceFor={(v) => collectionSource(col, records, v, titleOf)} views={views.map((v) => ({ id: v.id, name: v.name }))} currentView={view.id} />

      {editing && prop && (
        <Popover anchor={editing.anchor} onClose={() => setEditing(null)} label={`${prop.name} property`}>
          <PropEditor key={prop.id} col={col} prop={prop} records={records} cols={cols} saveProps={saveProps} close={() => setEditing(null)} />
        </Popover>
      )}

      <SaveCollectionTemplate collection={col} />

      <div class="danger-row">
        {confirming ? (
          <>
            <span>Delete this collection, its charts and its {countLine(records.length)}? Links to them from pages will show as deleted.</span>
            <button
              class="btn btn-primary"
              onClick={async () => {
                await removePhotos(store, col.props, records);
                for (const r of records) await store.remove(r.id);
                for (const c of await store.all('chart')) if (c.source === col.id) await store.remove(c.id);
                await store.remove(col.id);
                go({ name: 'collections' });
              }}
            >
              Delete
            </button>
            <button class="btn" onClick={() => setConfirming(false)}>
              Keep it
            </button>
          </>
        ) : (
          <button class="btn" onClick={() => setConfirming(true)}>
            Delete collection
          </button>
        )}
      </div>
    </div>
  );
}

/** The table: type straight into cells; each heading opens its property's settings. */
function Table({ col, records, names, fresh, editing, onHead, onAddProp, putProp }: { col: CollectionItem; records: RecordItem[]; names: Map<string, string>; fresh: string | null; editing: string | null; onHead: (prop: string, anchor: HTMLElement) => void; onAddProp: (anchor: HTMLElement) => void; putProp: (p: CollectionProp) => void }) {
  const store = useStore();
  return (
    <div class="coll-table-wrap">
      <table class="coll-table">
        <thead>
          <tr>
            {col.props.map((p) => (
              <th key={p.id} scope="col" class={`th-${p.type}${p.id === NAME_ID ? ' th-name' : ''}`}>
                <button type="button" class="th-button" aria-expanded={editing === p.id} aria-label={`${p.name}, ${TYPE_LABELS[p.type]}. Change this property`} onClick={(e) => onHead(p.id, e.currentTarget as HTMLElement)}>
                  {p.name}
                </button>
              </th>
            ))}
            <th class="th-add">
              <button type="button" class="th-button" onClick={(e) => onAddProp(e.currentTarget as HTMLElement)}>
                + Property
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          {records.map((r) => (
            <tr key={r.id}>
              {col.props.map((p) =>
                p.id === NAME_ID ? (
                  <th key={p.id} scope="row" class="td-name">
                    <span class="name-cell">
                      <TextInput value={r.title} label={p.name} placeholder="Untitled" autoFocus={fresh === r.id} onCommit={(t) => void saveValue(store, col.props, r.id, NAME_ID, t)} />
                      <a class="row-open" href={`#/record/${encodeURIComponent(r.id)}`} aria-label={`Open ${recordName(r)}`}>
                        Open
                      </a>
                    </span>
                  </th>
                ) : (
                  <td key={p.id} class={`td-${p.type}`}>
                    <ValueCell prop={p} props={col.props} record={r} names={names} onProp={putProp} label={`${p.name} for ${recordName(r)}`} />
                  </td>
                ),
              )}
              <td />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A property's name, type, choices or linked collection, its place, and deleting it. */
function PropEditor({ col, prop, records, cols, saveProps, close }: { col: CollectionItem; prop: CollectionProp; records: RecordItem[]; cols: CollectionItem[]; saveProps: (p: CollectionProp[]) => void; close: () => void }) {
  const store = useStore();
  const [ask, setAsk] = useState<null | { kind: 'delete' } | { kind: 'type'; to: PropType; lost: number } | { kind: 'option'; option: string; used: number }>(null);
  const [typed, setTyped] = useState('');
  const isName = prop.id === NAME_ID;
  const at = col.props.findIndex((p) => p.id === prop.id);
  const used = records.filter((r) => !isEmpty(r.values[prop.id])).length;
  const put = (p: CollectionProp) => saveProps(col.props.map((x) => (x.id === p.id ? p : x)));

  const changeType = async (to: PropType) => {
    if (prop.type === 'photo') await removePhotos(store, col.props, records, prop.id);
    const converted = records.map((r) => ({ r, v: convertValue(prop.type, to, r.values[prop.id]) }));
    const next: CollectionProp = { id: prop.id, name: prop.name, type: to };
    if (to === 'select' || to === 'multi') next.options = optionsAfter({ ...prop, type: to }, converted.map((c) => c.v));
    if (to === 'link') next.target = null;
    const props = col.props.map((x) => (x.id === prop.id ? next : x));
    saveProps(props);
    for (const { r, v } of converted) if (!isEmpty(r.values[prop.id]) || v !== null) await store.update<'record'>(r.id, setValue(props, r, prop.id, v));
    setAsk(null);
  };
  const tryType = (to: PropType) => {
    const lost = records.filter((r) => !isEmpty(r.values[prop.id]) && convertValue(prop.type, to, r.values[prop.id]) === null).length;
    if (lost) setAsk({ kind: 'type', to, lost });
    else void changeType(to);
  };
  const option = async (from: string, to: string | null) => {
    const name = to?.trim() ?? null;
    if (name === from) return;
    const options = (prop.options ?? []).filter((o) => o !== from || name);
    const renamed = name ? [...new Set(options.map((o) => (o === from ? name : o)))] : options;
    put({ ...prop, options: renamed });
    for (const c of changeOption(prop, records, from, name)) await store.update<'record'>(c.id, { values: c.values });
    setAsk(null);
  };
  const move = (by: number) => {
    const props = col.props.slice();
    const [p] = props.splice(at, 1);
    props.splice(at + by, 0, p);
    saveProps(props);
  };
  const remove = async () => {
    await removePhotos(store, col.props, records, prop.id);
    const props = col.props.filter((p) => p.id !== prop.id);
    saveProps(props);
    for (const r of records) if (prop.id in r.values) await store.update<'record'>(r.id, setValue(props, r, prop.id, null));
    close();
  };

  return (
    <div class="prop-editor">
      <label class="label" for="prop-name">
        Property name
      </label>
      <TextInput id="prop-name" value={prop.name} label="Property name" autoFocus onCommit={(n) => put({ ...prop, name: n.trim() || TYPE_LABELS[prop.type] })} />
      {isName ? (
        <p class="caption">The first property is each record’s name. It can be renamed but stays text.</p>
      ) : (
        <>
          <label class="label" for="prop-type">
            Type
          </label>
          <select id="prop-type" class="cell-input" value={prop.type} onChange={(e) => tryType((e.target as HTMLSelectElement).value as PropType)}>
            {PROP_TYPES.map((t) => (
              <option key={t} value={t}>
                {TYPE_LABELS[t]}
              </option>
            ))}
          </select>
          {ask?.kind === 'type' && (
            <div class="ask">
              <p>
                {ask.lost === 1 ? '1 value' : `${ask.lost} values`} can’t be kept as {TYPE_LABELS[ask.to].toLocaleLowerCase('en-GB')}. Change it anyway?
              </p>
              <button type="button" class="btn btn-small btn-primary" onClick={() => void changeType(ask.to)}>
                Change
              </button>
              <button type="button" class="btn btn-small" onClick={() => setAsk(null)}>
                Keep it
              </button>
            </div>
          )}
          {(prop.type === 'select' || prop.type === 'multi') && (
            <>
              <p class="label">Choices</p>
              <ul class="option-list">
                {(prop.options ?? []).map((o) => (
                  <li key={o}>
                    <TextInput lazy value={o} label={`Rename ${o}`} onCommit={(n) => (n.trim() ? void option(o, n) : undefined)} />
                    <button
                      type="button"
                      class="btn btn-small"
                      aria-label={`Remove ${o}`}
                      onClick={() => {
                        const n = records.filter((r) => r.values[prop.id] === o || (Array.isArray(r.values[prop.id]) && (r.values[prop.id] as string[]).includes(o))).length;
                        if (n) setAsk({ kind: 'option', option: o, used: n });
                        else void option(o, null);
                      }}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
              {ask?.kind === 'option' && (
                <div class="ask">
                  <p>
                    Take “{ask.option}” off {countLine(ask.used)} too?
                  </p>
                  <button type="button" class="btn btn-small btn-primary" onClick={() => void option(ask.option, null)}>
                    Remove
                  </button>
                  <button type="button" class="btn btn-small" onClick={() => setAsk(null)}>
                    Keep it
                  </button>
                </div>
              )}
              <form
                class="choice-add"
                onSubmit={(e) => {
                  e.preventDefault();
                  const o = typed.trim();
                  if (o && !(prop.options ?? []).some((x) => x.toLocaleLowerCase('en-GB') === o.toLocaleLowerCase('en-GB'))) put({ ...prop, options: [...(prop.options ?? []), o] });
                  setTyped('');
                }}
              >
                <input class="cell-input" value={typed} placeholder="New choice" aria-label="New choice" onInput={(e) => setTyped((e.target as HTMLInputElement).value)} />
                <button type="submit" class="btn btn-small" disabled={!typed.trim()}>
                  Add
                </button>
              </form>
            </>
          )}
          {prop.type === 'link' && (
            <>
              <label class="label" for="prop-target">
                Links to records in
              </label>
              <select id="prop-target" class="cell-input" value={prop.target ?? ''} onChange={(e) => put({ ...prop, target: (e.target as HTMLSelectElement).value || null })}>
                <option value="">Choose a collection</option>
                {cols.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id === col.id ? `${c.title.trim() || 'Untitled collection'} (this one)` : c.title.trim() || 'Untitled collection'}
                  </option>
                ))}
              </select>
            </>
          )}
          <div class="prop-actions">
            <button type="button" class="btn btn-small" disabled={at <= 1} onClick={() => move(-1)}>
              ← Move left
            </button>
            <button type="button" class="btn btn-small" disabled={at >= col.props.length - 1} onClick={() => move(1)}>
              Move right →
            </button>
          </div>
          {ask?.kind === 'delete' ? (
            <div class="ask">
              <p>{used ? `Delete ${prop.name} and its values in ${countLine(used)}?` : `Delete ${prop.name}?`}</p>
              <button type="button" class="btn btn-small btn-primary" onClick={() => void remove()}>
                Delete
              </button>
              <button type="button" class="btn btn-small" onClick={() => setAsk(null)}>
                Keep it
              </button>
            </div>
          ) : (
            <button type="button" class="btn btn-small" onClick={() => setAsk({ kind: 'delete' })}>
              Delete property
            </button>
          )}
        </>
      )}
    </div>
  );
}
