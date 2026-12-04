// One record: its name, every property, your notes on it, and what mentions it.

import { useEffect, useRef, useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { go } from '../app/router';
import type { CollectionItem, CollectionProp, RecordItem } from '../db/model';
import { PageEditor, type EditorChange } from '../pages/Editor';
import { MentionedIn, openRef } from '../pages/PageBody';
import { createTopic } from '../topics/TopicPicker';
import { NAME_ID, recordName } from './collections';
import { saveValue, TextInput, ValueCell } from './cells';

export function RecordPage({ id }: { id: string }) {
  const data = useLive(async (s) => {
    const record = await s.get<'record'>(id);
    const col = record?.kind === 'record' ? await s.get<'collection'>(record.collection) : undefined;
    const all = await s.all('record');
    return { record, col, names: new Map(all.map((r) => [r.id, recordName(r)])) };
  }, [id]);
  if (!data) return null;
  const { record, col } = data;
  if (!record || record.kind !== 'record' || record.deleted || !col || col.deleted) {
    return (
      <div class="page-wrap">
        <div class="card empty">
          <h2>{record?.deleted || col?.deleted ? 'This record was deleted' : 'Record not found'}</h2>
          <p>
            <a href="#/collections">All collections</a>
          </p>
        </div>
      </div>
    );
  }
  return <RecordView record={record} col={col} names={data.names} />;
}

function RecordView({ record, col, names }: { record: RecordItem; col: CollectionItem; names: Map<string, string> }) {
  const store = useStore();
  const [confirming, setConfirming] = useState(false);
  const pending = useRef<Partial<RecordItem>>({});
  const timer = useRef<number | undefined>(undefined);
  const flush = async () => {
    window.clearTimeout(timer.current);
    const fields = pending.current;
    pending.current = {};
    if (Object.keys(fields).length) await store.update<'record'>(record.id, fields);
  };
  const queue = (fields: Partial<RecordItem>) => {
    pending.current = { ...pending.current, ...fields };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 400);
  };
  useEffect(() => () => void flush(), []);

  const name = col.props[0];
  const putProp = (p: CollectionProp) => void store.update<'collection'>(col.id, { props: col.props.map((x) => (x.id === p.id ? p : x)) });
  const colour = { '--coll': `var(--cover-${col.colour})`, '--coll-tint': `var(--cover-${col.colour}-tint)`, '--coll-deep': `var(--cover-${col.colour}-deep)` };

  return (
    <div class="page-wrap coll-page" style={colour}>
      <header class="screen-head">
        <p class="label">
          <a href="#/collections">Collections</a> › <a href={`#/collection/${encodeURIComponent(col.id)}`}>{col.title.trim() || 'Untitled collection'}</a>
        </p>
        <TextInput class="title-input" value={record.title} label={name?.name ?? 'Name'} placeholder="Untitled" autoFocus={!record.title} onCommit={(t) => void saveValue(store, col.props, record.id, NAME_ID, t)} />
      </header>

      {col.props.length > 1 && (
        <section class="card record-facts" aria-label="Properties">
          {col.props.slice(1).map((p) => (
            <div class="fact-row" key={p.id}>
              <span class="label" id={`fact-${p.id}`}>
                {p.name}
              </span>
              <div class={`fact-value td-${p.type}`}>
                <ValueCell prop={p} props={col.props} record={record} names={names} onProp={putProp} label={p.name} />
              </div>
            </div>
          ))}
          <p class="caption">
            Add or change properties from the <a href={`#/collection/${encodeURIComponent(col.id)}`}>collection’s table</a>.
          </p>
        </section>
      )}

      <article class="sheet">
        <h2 class="sheet-heading">Notes</h2>
        <PageEditor
          doc={record.doc}
          label={`Notes on ${recordName(record)}`}
          placeholder="Anything about it. Type [[ to link a page or another record, # for a topic, @ for a book or a film."
          onChange={(c: EditorChange) => queue({ doc: c.doc, text: c.text, links: c.links })}
          createPage={async (t) => (await store.create('page', { title: t, day: null, doc: null, text: '', topics: [], links: [] })).id}
          createTopic={(t) => createTopic(store, t)}
          open={(target) => {
            void flush();
            openRef(target);
          }}
        />
      </article>

      <MentionedIn id={record.id} />

      <div class="danger-row">
        {confirming ? (
          <>
            <span>Delete this record and its notes?</span>
            <button
              class="btn btn-primary"
              onClick={async () => {
                await store.remove(record.id);
                go({ name: 'collection', id: col.id });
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
            Delete record
          </button>
        )}
      </div>
    </div>
  );
}
