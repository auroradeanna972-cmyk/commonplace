// A page's title and text, saved as you type. A day page is only created once
// something is written on it.

import { useEffect, useRef, useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { shortDate, type PageItem, type PageSize, type Paper } from '../db/model';
import { SHEET } from '../notebooks/notebooks';
import { PageEditor, type EditorChange } from './Editor';
import { snippetAround } from './links';
import { onFlush } from './flush';
import { CAPTURED } from '../capture/capture';
import { refHref } from './refNode';
import { titleEntry, titleFor } from './titles';
import { createTopic, TopicChips, TopicPicker } from '../topics/TopicPicker';

const SAVE_AFTER_MS = 400;

export function openRef(id: string): void {
  location.hash = refHref(id);
}

interface Props {
  page: PageItem | undefined;
  day?: string; // for a day page not written yet
  autofocus?: boolean;
  /** Notebook pages: drawn as paper at a real size. */
  sheet?: { paper: Paper; size: PageSize };
  titlePlaceholder?: string;
  /** A recipe's name is typed on its recipe card instead. */
  hideTitle?: boolean;
}

export function PageBody({ page, day, autofocus, sheet, titlePlaceholder, hideTitle }: Props) {
  const store = useStore();
  const id = useRef(page?.id);
  const creating = useRef<Promise<string> | null>(null);
  const pending = useRef<{ change?: EditorChange; title?: string; topics?: string[] }>({});
  const timer = useRef<number | undefined>(undefined);
  const [title, setTitle] = useState(page?.title ?? '');
  const [topics, setTopics] = useState<string[]>(page?.topics ?? []);
  const topicsRef = useRef(topics);
  topicsRef.current = topics;
  const [saved, setSaved] = useState<number | null>(page?.updated ?? null);
  // A newer copy from another device (via sync) replaces the text when nothing is being typed here.
  const [fresh, setFresh] = useState<{ doc: unknown; n: number }>({ doc: page?.doc ?? null, n: 0 });

  if (!id.current && page) id.current = page.id;

  const flush = async () => {
    window.clearTimeout(timer.current);
    const { change, title: t, topics: tp } = pending.current;
    pending.current = {};
    if (!change && t === undefined && !tp) return;
    const fields: Partial<PageItem> = {};
    if (change) Object.assign(fields, { doc: change.doc, text: change.text, links: change.links });
    if (t !== undefined) fields.title = t;
    if (tp) fields.topics = tp;
    if (!id.current) {
      if (!creating.current) {
        creating.current = store
          .create('page', { title: '', day: day ?? null, doc: null, text: '', topics: [], links: [], ...fields })
          .then((p) => p.id);
        id.current = await creating.current;
        setSaved(Date.now());
        return;
      }
      id.current = await creating.current;
    }
    const after = await store.update<'page'>(id.current, fields);
    setSaved(after.updated);
  };

  const setPageTopics = (next: string[]) => {
    setTopics(next);
    queue({ topics: next });
  };

  const queue = (part: { change?: EditorChange; title?: string; topics?: string[] }) => {
    pending.current = { ...pending.current, ...part };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), SAVE_AFTER_MS);
  };

  useEffect(() => {
    const onHide = () => void flush();
    const off = onFlush(flush);
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onHide);
      off();
      void flush();
    };
  }, []);

  useEffect(
    () =>
      store.subscribe((items) => {
        const it = items.find((i): i is PageItem => i.kind === 'page' && (i.id === id.current || (!id.current && !!day && i.day === day)));
        if (!it || it.deleted) return;
        void store.outbox().then((box) => {
          if (box.some((e) => e.id === it.id)) return; // saved here, not from elsewhere
          const p = pending.current;
          if (p.change || p.title !== undefined || p.topics) return; // typing here wins
          id.current = it.id;
          setTitle(it.title);
          setTopics(it.topics);
          setSaved(it.updated);
          setFresh((f) => ({ doc: it.doc, n: f.n + 1 }));
        });
      }),
    [],
  );

  // Quick capture added to this page (after saving what was typed): start again from what was saved.
  useEffect(() => {
    const onCaptured = (e: Event) => {
      const { day: d, page: it } = (e as CustomEvent<{ day: string; page: PageItem }>).detail;
      if (it.id !== id.current && !(!id.current && day === d)) return;
      id.current = it.id;
      setSaved(it.updated);
      setFresh((f) => ({ doc: it.doc, n: f.n + 1 }));
    };
    window.addEventListener(CAPTURED, onCaptured);
    return () => window.removeEventListener(CAPTURED, onCaptured);
  }, []);

  const createPage = async (t: string) => (await store.create('page', { title: t, day: null, doc: null, text: '', topics: [], links: [] })).id;

  return (
    <article
      class={sheet ? `sheet paper paper-${sheet.paper} size-${sheet.size}` : 'sheet'}
      style={sheet ? { width: `${SHEET[sheet.size].width}px`, minHeight: SHEET[sheet.size].height ? `${SHEET[sheet.size].height}px` : undefined } : undefined}
    >
      {!day && !page?.day && !hideTitle && (
        <input
          class="title-input"
          value={title}
          placeholder={titlePlaceholder ?? 'Untitled'}
          aria-label="Page title"
          onInput={(e) => {
            const t = (e.target as HTMLInputElement).value;
            setTitle(t);
            queue({ title: t });
          }}
        />
      )}
      <div class="topic-row" aria-label="Topics">
        <TopicChips ids={topics} onRemove={(rid) => setPageTopics(topics.filter((x) => x !== rid))} removeLabel="Remove topic" />
        <TopicPicker label="+ Topic" exclude={topics} onPick={(tid) => setPageTopics([...topics, tid])} create={(t) => createTopic(store, t)} />
      </div>
      <PageEditor
        key={fresh.n}
        doc={(fresh.doc ?? null) as PageItem['doc']}
        label="Page text"
        placeholder={day ? 'Write anything. Type [[ to link a page, # for a topic, @ for a book, a film or a quote.' : 'Start writing. Type [[ to link a page, # for a topic, @ for a book, a film or a quote.'}
        autofocus={autofocus && fresh.n === 0}
        onChange={(change) => {
          // A topic typed with # in the text joins the page's topics.
          const added = change.links.filter((l) => titleEntry(l)?.kind === 'topic' && !topicsRef.current.includes(l));
          if (added.length) {
            const next = [...topicsRef.current, ...added];
            setTopics(next);
            queue({ change, topics: next });
          } else queue({ change });
        }}
        createTopic={(t) => createTopic(store, t)}
        createPage={createPage}
        open={(target) => {
          void flush();
          openRef(target);
        }}
      />
      <p class="caption saved" aria-live="polite">
        {saved ? `Saved on this device · ${shortDate(saved)}` : 'Nothing written yet'}
      </p>
    </article>
  );
}

/** Everything that links to this page or topic. */
export function MentionedIn({ id, hide }: { id: string | undefined; hide?: string[] }) {
  const store = useStore();
  const label = useLive(async (s) => (id ? ((await s.get(id)) ?? null) : null), [id]);
  const all = useLive((s) => (id ? s.referencedBy(id) : Promise.resolve([])), [id, store]);
  const items = hide?.length ? all?.filter((i) => !hide.includes(i.id)) : all; // shown in their own card above
  const name = label ? titleFor(label) : '';
  return (
    <section class="card mentioned" aria-labelledby="mentioned-h">
      <h2 id="mentioned-h">Mentioned in</h2>
      {!items?.length ? (
        <p class="caption">Nothing links here yet. Type [[ on any page to link to this one.</p>
      ) : (
        <ul class="mention-list">
          {items
            .slice()
            .sort((a, b) => b.updated - a.updated)
            .map((it) => (
              <li key={it.id}>
                <a href={refHref(it.id)}>{titleFor(it)}</a>
                {'text' in it && it.text && it.text.trim() !== titleFor(it) && <p class="caption">{snippetAround(it.text, name)}</p>}
              </li>
            ))}
        </ul>
      )}
    </section>
  );
}
