// Jump to anything by typing (Ctrl+K). Topics show every place they sit.

import { useEffect, useRef, useState } from 'preact/hooks';
import { useStore } from '../app/context';
import { CONTENTS_ID, type Chapter } from '../db/model';
import { matchTitles } from '../pages/links';
import { refHref } from '../pages/refNode';
import { boardEntries, collectionEntries, kindLabel, linkables } from '../pages/titles';
import { indexTopics, placesOf, type TopicIndex } from './places';

export const OPEN_JUMP = 'commonplace:jump';

export function openJump(): void {
  window.dispatchEvent(new Event(OPEN_JUMP));
}

export function Jump() {
  const store = useStore();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const [index, setIndex] = useState<TopicIndex>(new Map());
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const back = useRef<HTMLElement | null>(null);

  const show = async () => {
    back.current = document.activeElement as HTMLElement | null;
    const topics = await store.all('topic');
    setIndex(indexTopics(topics));
    setChapters((await store.get<'contents'>(CONTENTS_ID))?.chapters ?? []);
    setQ('');
    setSel(0);
    setOpen(true);
    setTimeout(() => input.current?.focus());
  };
  const hide = () => {
    setOpen(false);
    back.current?.focus?.();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        void show();
      }
    };
    const onOpen = () => void show();
    window.addEventListener('keydown', onKey);
    window.addEventListener(OPEN_JUMP, onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(OPEN_JUMP, onOpen);
    };
  }, []);

  if (!open) return null;

  const results = matchTitles(q, [...linkables(), ...boardEntries(), ...collectionEntries()], 10);
  const pick = (id: string) => {
    setOpen(false);
    location.hash = refHref(id);
  };

  return (
    <div class="jump-backdrop" onMouseDown={(e) => e.target === e.currentTarget && hide()}>
      <div class="jump" role="dialog" aria-modal="true" aria-label="Jump to">
        <input
          ref={input}
          class="jump-input"
          value={q}
          placeholder="Jump to a topic, page, day or board"
          aria-label="Jump to"
          onInput={(e) => {
            setQ((e.target as HTMLInputElement).value);
            setSel(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') hide();
            else if (e.key === 'ArrowDown') {
              e.preventDefault();
              setSel((s) => Math.min(s + 1, results.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setSel((s) => Math.max(s - 1, 0));
            } else if (e.key === 'Enter' && results[sel]) pick(results[sel].id);
          }}
        />
        <ul class="jump-list" role="listbox">
          {results.map((r, i) => {
            const places = r.kind === 'topic' ? placesOf(r.id, index, chapters) : [];
            return (
              <li key={r.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={i === sel}
                  class="jump-item"
                  onMouseEnter={() => setSel(i)}
                  onClick={() => pick(r.id)}
                >
                  <span class="jump-title">
                    {r.title}
                    <span class="suggest-kind">{kindLabel(r)}</span>
                  </span>
                  {places.map((p) => (
                    <span class="caption" key={p}>
                      {p}
                    </span>
                  ))}
                </button>
              </li>
            );
          })}
          {!results.length && <li class="suggest-empty">Nothing by that name yet.</li>}
        </ul>
      </div>
    </div>
  );
}
