// One topic: its name and other names, every place it sits (parents and chapters),
// sub-topics, your own notes on it, and every page that mentions it.

import { useEffect, useRef, useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { go } from '../app/router';
import { CONTENTS_ID, type ContentsItem, type TopicItem } from '../db/model';
import { PageEditor, type EditorChange } from '../pages/Editor';
import { MentionedIn, openRef } from '../pages/PageBody';
import { PutOnBoard } from '../boards/PutOnBoard';
import { OnTheMap } from '../map/OnTheMap';
import { ShowsCard, useLinkedShows } from '../media/ShowsCard';
import { indexTopics, placesOf, wouldLoop } from './places';
import { createTopic, TopicChips, TopicPicker } from './TopicPicker';

const RECENT_KEY = 'recentTopics';

export async function noteVisit(store: ReturnType<typeof useStore>, id: string) {
  const recent = (await store.getMeta<string[]>(RECENT_KEY)) ?? [];
  await store.setMeta(RECENT_KEY, [id, ...recent.filter((r) => r !== id)].slice(0, 8));
}

export function recentTopics(store: ReturnType<typeof useStore>) {
  return store.getMeta<string[]>(RECENT_KEY).then((r) => r ?? []);
}

export function TopicPage({ id }: { id: string }) {
  const store = useStore();
  const data = useLive(async (s) => {
    const topics = await s.all('topic');
    const contents = await s.get<'contents'>(CONTENTS_ID);
    return { topic: await s.get<'topic'>(id), topics, chapters: contents?.chapters ?? [] };
  }, [id]);
  useEffect(() => void noteVisit(store, id), [id]);

  if (!data) return null;
  const { topic } = data;
  if (!topic || topic.kind !== 'topic' || topic.deleted) {
    return (
      <div class="page-wrap">
        <div class="card empty">
          <h2>{topic?.deleted ? 'This topic was deleted' : 'Topic not found'}</h2>
          <p>
            <a href="#/topics">All topics</a>
          </p>
        </div>
      </div>
    );
  }
  return <TopicView key={id} topic={topic} topics={data.topics} chapters={data.chapters} />;
}

function TopicView({ topic, topics, chapters }: { topic: TopicItem; topics: TopicItem[]; chapters: ContentsItem['chapters'] }) {
  const store = useStore();
  const linked = useLinkedShows(topic.id, 'topic');
  const index = indexTopics(topics);
  const places = placesOf(topic.id, index, chapters);
  const children = topics.filter((t) => t.parents.includes(topic.id)).sort((a, b) => a.title.localeCompare(b.title, 'en-GB'));
  const [title, setTitle] = useState(topic.title);
  const [alias, setAlias] = useState('');
  const [confirming, setConfirming] = useState(false);
  const pending = useRef<Partial<TopicItem>>({});
  const timer = useRef<number | undefined>(undefined);

  const flush = async () => {
    window.clearTimeout(timer.current);
    const fields = pending.current;
    pending.current = {};
    if (Object.keys(fields).length) await store.update<'topic'>(topic.id, fields);
  };
  const queue = (fields: Partial<TopicItem>) => {
    pending.current = { ...pending.current, ...fields };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 400);
  };
  useEffect(() => () => void flush(), []);

  const save = (fields: Partial<TopicItem>) => void store.update<'topic'>(topic.id, fields);
  const loopReason = (child: string, parent: string) =>
    wouldLoop(child, parent, index) ? 'That would put a topic inside itself.' : null;

  return (
    <div class="page-wrap">
      <header class="screen-head">
        <p class="label">
          <a href="#/topics">Topics</a>
        </p>
        <input
          class="title-input"
          value={title}
          placeholder="Name this topic"
          aria-label="Topic name"
          autoFocus={!topic.title}
          onInput={(e) => {
            const t = (e.target as HTMLInputElement).value;
            setTitle(t);
            queue({ title: t });
          }}
        />
        {places.length > 0 ? (
          <ul class="places" aria-label="Where this topic sits">
            {places.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        ) : (
          <p class="caption">A top-level topic. Add a parent to file it under something, as many as you like.</p>
        )}
      </header>

      <section class="card topic-facts">
        <div class="fact-row">
          <span class="label">Under</span>
          <div class="chip-row">
            <TopicChips ids={topic.parents} onRemove={(p) => save({ parents: topic.parents.filter((x) => x !== p) })} removeLabel="Take out of" />
            <TopicPicker
              label="+ Parent"
              exclude={[topic.id, ...topic.parents]}
              create={(t) => createTopic(store, t)}
              refuse={(p) => loopReason(topic.id, p)}
              onPick={(p) => save({ parents: [...topic.parents, p] })}
            />
          </div>
        </div>
        <div class="fact-row">
          <span class="label">Sub-topics</span>
          <div class="chip-row">
            <TopicChips
              ids={children.map((c) => c.id)}
              onRemove={(c) => void store.update<'topic'>(c, { parents: topics.find((t) => t.id === c)!.parents.filter((x) => x !== topic.id) })}
              removeLabel="Take out"
            />
            <TopicPicker
              label="+ Sub-topic"
              exclude={[topic.id, ...children.map((c) => c.id)]}
              create={(t) => createTopic(store, t, [topic.id])}
              refuse={(c) => loopReason(c, topic.id)}
              onPick={(c) => {
                const child = topics.find((t) => t.id === c);
                if (child && !child.parents.includes(topic.id)) void store.update<'topic'>(c, { parents: [...child.parents, topic.id] });
              }}
            />
          </div>
        </div>
        <div class="fact-row">
          <span class="label">Other names</span>
          <div class="chip-row">
            {topic.aliases.map((a) => (
              <span class="topic-chip plain" key={a}>
                <span>{a}</span>
                <button type="button" aria-label={`Remove ${a}`} onClick={() => save({ aliases: topic.aliases.filter((x) => x !== a) })}>
                  ×
                </button>
              </span>
            ))}
            <form
              class="alias-form"
              onSubmit={(e) => {
                e.preventDefault();
                const a = alias.trim();
                if (a && !topic.aliases.includes(a)) save({ aliases: [...topic.aliases, a] });
                setAlias('');
              }}
            >
              <input class="picker-input" value={alias} placeholder="e.g. IR" aria-label="Add another name" onInput={(e) => setAlias((e.target as HTMLInputElement).value)} />
            </form>
          </div>
        </div>
      </section>

      <article class="sheet">
        <h2 class="sheet-heading">Notes on this topic</h2>
        <PageEditor
          doc={topic.doc}
          label="Notes on this topic"
          placeholder="What it's about, or a summary. Type [[ to link a page, # for a topic, @ for a book, a film or a quote."
          onChange={(c: EditorChange) => queue({ doc: c.doc, text: c.text, links: c.links })}
          createPage={async (t) => (await store.create('page', { title: t, day: null, doc: null, text: '', topics: [topic.id], links: [] })).id}
          createTopic={(t) => createTopic(store, t)}
          open={(target) => {
            void flush();
            openRef(target);
          }}
        />
      </article>

      <ShowsCard title="Films and series" data={linked} />

      <MentionedIn id={topic.id} hide={linked?.shows.map((s) => s.id)} />
      <PutOnBoard id={topic.id} kind="topic" />
      <OnTheMap id={topic.id} />

      <div class="danger-row">
        {confirming ? (
          <>
            <span>Delete this topic? Pages keep their text; sub-topics stay, just not under this one.</span>
            <button
              class="btn btn-primary"
              onClick={async () => {
                for (const c of children) await store.update<'topic'>(c.id, { parents: c.parents.filter((x) => x !== topic.id) });
                await store.remove(topic.id);
                go({ name: 'topics' });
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
            Delete topic
          </button>
        )}
      </div>
    </div>
  );
}
