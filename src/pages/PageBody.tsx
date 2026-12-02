// A page's title and text, saved as you type. A day page is only created once
// something is written on it.

import { useEffect, useRef, useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { shortDate, type PageItem } from '../db/model';
import { PageEditor, type EditorChange } from './Editor';
import { snippetAround } from './links';
import { refHref } from './refNode';
import { titleFor } from './titles';

const SAVE_AFTER_MS = 400;

export function openRef(id: string): void {
  location.hash = refHref(id);
}

interface Props {
  page: PageItem | undefined;
  day?: string; // for a day page not written yet
  autofocus?: boolean;
}

export function PageBody({ page, day, autofocus }: Props) {
  const store = useStore();
  const id = useRef(page?.id);
  const creating = useRef<Promise<string> | null>(null);
  const pending = useRef<{ change?: EditorChange; title?: string }>({});
  const timer = useRef<number | undefined>(undefined);
  const [title, setTitle] = useState(page?.title ?? '');
  const [saved, setSaved] = useState<number | null>(page?.updated ?? null);

  if (!id.current && page) id.current = page.id;

  const flush = async () => {
    window.clearTimeout(timer.current);
    const { change, title: t } = pending.current;
    pending.current = {};
    if (!change && t === undefined) return;
    const fields: Partial<PageItem> = {};
    if (change) Object.assign(fields, { doc: change.doc, text: change.text, links: change.links });
    if (t !== undefined) fields.title = t;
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

  const queue = (part: { change?: EditorChange; title?: string }) => {
    pending.current = { ...pending.current, ...part };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), SAVE_AFTER_MS);
  };

  useEffect(() => {
    const onHide = () => void flush();
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onHide);
      void flush();
    };
  }, []);

  const createPage = async (t: string) => (await store.create('page', { title: t, day: null, doc: null, text: '', topics: [], links: [] })).id;

  return (
    <article class="sheet">
      {!day && !page?.day && (
        <input
          class="title-input"
          value={title}
          placeholder="Untitled"
          aria-label="Page title"
          onInput={(e) => {
            const t = (e.target as HTMLInputElement).value;
            setTitle(t);
            queue({ title: t });
          }}
        />
      )}
      <PageEditor
        doc={page?.doc ?? null}
        label="Page text"
        placeholder={day ? 'Write anything. Type [[ to link to a page.' : 'Start writing. Type [[ to link to another page.'}
        autofocus={autofocus}
        onChange={(change) => queue({ change })}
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
export function MentionedIn({ id }: { id: string | undefined }) {
  const store = useStore();
  const label = useLive(async (s) => (id ? ((await s.get(id)) ?? null) : null), [id]);
  const items = useLive((s) => (id ? s.referencedBy(id) : Promise.resolve([])), [id, store]);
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
                {'text' in it && it.text && <p class="caption">{snippetAround(it.text, name)}</p>}
              </li>
            ))}
        </ul>
      )}
    </section>
  );
}
