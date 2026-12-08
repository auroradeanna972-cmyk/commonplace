// Collections: the list of your collections, one collection's table, and one record.

import { useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { go, type Route } from '../app/router';
import { newId } from '../lib/id';
import { TopicsTabs } from '../topics/TopicsHome';
import { countLine, newCollection, STARTERS, type Starter } from './collections';
import { CollectionPage } from './CollectionPage';
import { RecordPage } from './RecordPage';
import './collections.css';
import { useTemplates } from '../templates/TemplateParts';
import { collectionFrom } from '../templates/templates';
import type { TemplateItem } from '../db/model';

export function CollectionsScreen({ route }: { route: Extract<Route, { name: 'collections' | 'collection' | 'record' }> }) {
  if (route.name === 'collection') return <CollectionPage key={route.id} id={route.id} />;
  if (route.name === 'record') return <RecordPage key={route.id} id={route.id} />;
  return <CollectionList />;
}

function CollectionList() {
  const store = useStore();
  const [choosing, setChoosing] = useState(false);
  const data = useLive(async (s) => {
    const cols = (await s.all('collection')).sort((a, b) => a.title.localeCompare(b.title, 'en-GB'));
    const counts = new Map<string, number>();
    for (const r of await s.all('record')) counts.set(r.collection, (counts.get(r.collection) ?? 0) + 1);
    return { cols, counts };
  }, []);

  const layouts = useTemplates('collection');
  const fromLayout = async (t: TemplateItem) => {
    const c = await store.create('collection', collectionFrom(t, t.name.replace(/ layout$/i, '')));
    go({ name: 'collection', id: c.id });
  };

  const make = async (starter: Starter | null) => {
    const c = await store.create('collection', newCollection(starter, newId));
    go({ name: 'collection', id: c.id });
  };

  return (
    <div class="page-wrap">
      <header class="screen-head day-head">
        <h1>Collections</h1>
        <button class="btn btn-primary" type="button" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
          + New collection
        </button>
        <TopicsTabs current="collections" />
      </header>

      {(choosing || (data && !data.cols.length)) && (
        <section class="card" aria-labelledby="start-h">
          <h2 id="start-h">{data?.cols.length ? 'Start a collection' : 'Your first collection'}</h2>
          <p class="caption">A collection is a table of your own: each record has its own properties and a page of notes. Start from nothing, or from one of these and change it as you go.</p>
          <ul class="starter-list">
            <li>
              <button type="button" class="starter" onClick={() => make(null)}>
                <span class="coll-dot" style={{ background: 'var(--color-border-strong)' }} aria-hidden="true" />
                <span class="starter-name">From scratch</span>
                <span class="caption">A name and one text property</span>
              </button>
            </li>
            {STARTERS.map((s) => (
              <li key={s.key}>
                <button type="button" class="starter" onClick={() => make(s)}>
                  <span class="coll-dot" style={{ background: `var(--cover-${s.colour})` }} aria-hidden="true" />
                  <span class="starter-name">{s.title}</span>
                  <span class="caption">{s.blurb}</span>
                </button>
              </li>
            ))}
          </ul>
          {!!layouts?.length && (
            <>
              <h3 class="starter-head">Your templates</h3>
              <ul class="starter-list">
                {layouts.map((t) => (
                  <li key={t.id}>
                    <button type="button" class="starter" onClick={() => fromLayout(t)}>
                      <span class="coll-dot" style={{ background: `var(--cover-${t.colour ?? 'sage'})` }} aria-hidden="true" />
                      <span class="starter-name">{t.name}</span>
                      <span class="caption">{t.props.slice(1).map((p) => p.name).join(', ') || 'A name only'}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {!!data?.cols.length && (
        <ul class="coll-tiles" aria-label="Your collections">
          {data.cols.map((c) => (
            <li key={c.id}>
              <a href={`#/collection/${encodeURIComponent(c.id)}`} style={{ '--coll': `var(--cover-${c.colour})`, '--coll-tint': `var(--cover-${c.colour}-tint)` }}>
                <span class="coll-band" aria-hidden="true" />
                <span class="coll-tile-name">{c.title.trim() || 'Untitled collection'}</span>
                <span class="caption">
                  {countLine(data.counts.get(c.id) ?? 0)} · {c.props.length === 1 ? '1 property' : `${c.props.length} properties`}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
