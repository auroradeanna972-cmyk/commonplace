// The contents page: your chapters with their own names, arranged by hand.
// It's a view, not where topics are stored, so moving one never breaks a link.

import { useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { CONTENTS_ID, type Chapter } from '../db/model';
import { newId } from '../lib/id';
import { TopicsTabs } from './TopicsHome';
import { createTopic, TopicChips, TopicPicker } from './TopicPicker';
import { titleEntry } from '../pages/titles';

function move<T>(list: T[], from: number, by: number): T[] {
  const to = from + by;
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export function ContentsPage() {
  const store = useStore();
  const data = useLive(async (s) => ({ contents: await s.get<'contents'>(CONTENTS_ID), topics: await s.all('topic') }), []);
  const [removing, setRemoving] = useState<string | null>(null);
  if (!data) return null;
  const chapters = data.contents?.chapters ?? [];
  const listed = new Set(chapters.flatMap((c) => c.topics));
  const loose = data.topics.filter((t) => !t.parents.length && !listed.has(t.id)).sort((a, b) => a.title.localeCompare(b.title, 'en-GB'));

  const save = async (next: Chapter[]) => {
    if (data.contents) await store.update<'contents'>(CONTENTS_ID, { chapters: next });
    else await store.create('contents', { id: CONTENTS_ID, chapters: next });
  };
  const change = (i: number, c: Partial<Chapter>) => void save(chapters.map((ch, j) => (j === i ? { ...ch, ...c } : ch)));

  return (
    <div class="page-wrap">
      <header class="screen-head day-head">
        <h1>Contents</h1>
        <TopicsTabs current="contents" />
      </header>
      <p class="lead-text">Your chapters, in your order. A topic can be in a chapter and under other topics at the same time.</p>

      {chapters.map((ch, i) => (
        <section class="card chapter" key={ch.id}>
          <div class="chapter-head">
            <input
              class="chapter-name"
              value={ch.name}
              placeholder="Chapter name"
              aria-label="Chapter name"
              onChange={(e) => change(i, { name: (e.target as HTMLInputElement).value })}
            />
            <div class="chapter-tools">
              <button class="btn icon-btn" aria-label={`Move ${ch.name || 'chapter'} up`} disabled={i === 0} onClick={() => void save(move(chapters, i, -1))}>
                ↑
              </button>
              <button class="btn icon-btn" aria-label={`Move ${ch.name || 'chapter'} down`} disabled={i === chapters.length - 1} onClick={() => void save(move(chapters, i, 1))}>
                ↓
              </button>
              {removing === ch.id ? (
                <button class="btn btn-primary" onClick={() => void save(chapters.filter((c) => c.id !== ch.id)).then(() => setRemoving(null))}>
                  Remove chapter
                </button>
              ) : (
                <button class="btn" onClick={() => setRemoving(ch.id)}>
                  Remove
                </button>
              )}
            </div>
          </div>
          {removing === ch.id && <p class="caption">Its topics stay; only the chapter goes.</p>}
          <ol class="chapter-topics">
            {ch.topics
              .filter((t) => titleEntry(t) && !titleEntry(t)!.deleted)
              .map((tid, j, list) => (
                <li key={tid}>
                  <TopicChips ids={[tid]} />
                  <span class="row-tools">
                    <button class="mini" aria-label="Move up" disabled={j === 0} onClick={() => change(i, { topics: move(list, j, -1) })}>
                      ↑
                    </button>
                    <button class="mini" aria-label="Move down" disabled={j === list.length - 1} onClick={() => change(i, { topics: move(list, j, 1) })}>
                      ↓
                    </button>
                    <button class="mini" aria-label="Take out of this chapter" onClick={() => change(i, { topics: ch.topics.filter((x) => x !== tid) })}>
                      ×
                    </button>
                  </span>
                </li>
              ))}
          </ol>
          <TopicPicker label="+ Topic" exclude={ch.topics} create={(t) => createTopic(store, t)} onPick={(tid) => change(i, { topics: [...ch.topics, tid] })} />
        </section>
      ))}

      <button class="btn btn-add" onClick={() => void save([...chapters, { id: newId(), name: '', topics: [] }])}>
        + Chapter
      </button>

      {loose.length > 0 && (
        <section class="card">
          <h2>Top-level topics not in a chapter</h2>
          <div class="chip-row">
            <TopicChips ids={loose.map((t) => t.id)} />
          </div>
        </section>
      )}
    </div>
  );
}
