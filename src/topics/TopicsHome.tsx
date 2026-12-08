// Topics A to Z, with a find box that shows every place each topic sits,
// recently visited topics, and the way into the Contents page.

import { useState } from 'preact/hooks';
import { Icon } from '../app/icons';
import { useLive, useStore } from '../app/context';
import { go } from '../app/router';
import { CONTENTS_ID, type TopicItem } from '../db/model';
import { matchTitles } from '../pages/links';
import { byLetter, countUses, indexTopics, placesOf } from './places';
import { recentTopics } from './TopicPage';
import { createTopic, TopicChips } from './TopicPicker';

function countLine(c: { pages: number; topics: number } | undefined): string {
  if (!c) return '';
  const parts = [];
  if (c.pages) parts.push(`${c.pages} ${c.pages === 1 ? 'page' : 'pages'}`);
  if (c.topics) parts.push(`${c.topics} ${c.topics === 1 ? 'sub-topic' : 'sub-topics'}`);
  return parts.join(' · ');
}

/** A to Z and Contents; on the phone Media and Collections sit here too (on bigger screens they have their own places in the rail). */
export function TopicsTabs({ current }: { current: 'az' | 'contents' | 'media' | 'collections' }) {
  const away = current === 'media' || current === 'collections';
  return (
    <div class={`segmented topics-tabs${away ? ' phone-only' : ''}`} role="group" aria-label="Topics view">
      <a href="#/topics" class="seg-link" aria-pressed={current === 'az'}>
        A to Z
      </a>
      <a href="#/contents" class="seg-link" aria-pressed={current === 'contents'}>
        Contents
      </a>
      <a href="#/map" class="seg-link">
        <Icon name="map" size={16} />
        Map
      </a>
      <a href="#/media" class="seg-link phone-only" aria-pressed={current === 'media'}>
        <Icon name="films" size={16} />
        Media
      </a>
      <a href="#/collections" class="seg-link phone-only" aria-pressed={current === 'collections'}>
        <Icon name="collections" size={16} />
        Collections
      </a>
    </div>
  );
}

export function TopicsHome() {
  const store = useStore();
  const [q, setQ] = useState('');
  const data = useLive(async (s) => {
    const topics = await s.all('topic');
    const all = await s.all();
    const contents = await s.get<'contents'>(CONTENTS_ID);
    return {
      topics,
      counts: countUses(new Set(topics.map((t) => t.id)), all),
      chapters: contents?.chapters ?? [],
      recent: (await recentTopics(s)).filter((id) => topics.some((t) => t.id === id)),
    };
  }, []);

  const newTopic = async () => go({ name: 'topic', id: await createTopic(store, '') });

  const topics = data?.topics ?? [];
  const index = indexTopics(topics);
  const named = topics.map((t) => ({ ...t, title: t.title.trim() || 'Untitled' }));
  const found = q.trim() ? (matchTitles(q, named.map((t) => ({ ...t, kind: 'topic' as const })), 30) as unknown as TopicItem[]) : null;

  return (
    <div class="page-wrap">
      <header class="screen-head day-head">
        <h1>Topics</h1>
        <TopicsTabs current="az" />
      </header>

      <div class="search topic-find">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <circle cx="11" cy="11" r="7" />
          <path d="M16.5 16.5 21 21" />
        </svg>
        <input value={q} placeholder="Find a topic, e.g. pol" aria-label="Find a topic" onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        <span class="caption kbd">Ctrl K anywhere</span>
      </div>

      {found ? (
        <section class="card">
          <h2>{found.length ? `${found.length} found` : 'No topic by that name'}</h2>
          <TopicRows items={found} index={index} chapters={data!.chapters} counts={data!.counts} />
          {q.trim() && (
            <button class="btn btn-add" onClick={async () => go({ name: 'topic', id: await createTopic(store, q.trim()) })}>
              + New topic: {q.trim()}
            </button>
          )}
        </section>
      ) : (
        <>
          {!!data?.recent.length && (
            <section class="card">
              <h2>Recently visited</h2>
              <div class="chip-row">
                <TopicChips ids={data.recent} />
              </div>
            </section>
          )}
          <section class="card">
            <div class="card-head">
              <h2>A to Z</h2>
              <button class="btn btn-add" onClick={() => void newTopic()}>
                + New topic
              </button>
            </div>
            {!topics.length && (
              <p class="caption">
                No topics yet. Make one here, or type # on any page. A topic can sit under several others, so there's never only one place to look.
              </p>
            )}
            {byLetter(named).map(([letter, items]) => (
              <div class="az-group" key={letter}>
                <h3 class="az-letter">{letter}</h3>
                <TopicRows items={items} index={index} chapters={data!.chapters} counts={data!.counts} />
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  );
}

function TopicRows({
  items,
  index,
  chapters,
  counts,
}: {
  items: TopicItem[];
  index: ReturnType<typeof indexTopics>;
  chapters: { id: string; name: string; topics: string[] }[];
  counts: Map<string, { pages: number; topics: number }>;
}) {
  return (
    <ul class="topic-rows">
      {items.map((t) => {
        const places = placesOf(t.id, index, chapters);
        return (
          <li key={t.id}>
            <a href={`#/topic/${encodeURIComponent(t.id)}`}>{t.title.trim() || 'Untitled'}</a>
            <span class="caption">{countLine(counts.get(t.id))}</span>
            {places.length > 0 && <p class="caption places-line">{places.join('  ·  ')}</p>}
          </li>
        );
      })}
    </ul>
  );
}
