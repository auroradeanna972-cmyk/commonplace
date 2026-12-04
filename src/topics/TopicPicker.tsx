// Topic chips (with remove) and a picker to add one, by typing.

import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Store } from '../db/store';
import { hasExactTitle, matchTitles } from '../pages/links';
import { linkables, titleEntry } from '../pages/titles';

export async function createTopic(store: Store, title: string, parents: string[] = []): Promise<string> {
  const t = await store.create('topic', { title: title.trim(), aliases: [], parents, doc: null, text: '', links: [] });
  return t.id;
}

export function TopicChips({ ids, onRemove, removeLabel = 'Remove' }: { ids: string[]; onRemove?: (id: string) => void; removeLabel?: string }) {
  return (
    <>
      {ids.map((id) => {
        const e = titleEntry(id);
        if (!e || e.deleted) return null;
        return (
          <span class="topic-chip" key={id}>
            <a href={`#/topic/${encodeURIComponent(id)}`}>{e.title}</a>
            {onRemove && (
              <button type="button" aria-label={`${removeLabel} ${e.title}`} onClick={() => onRemove(id)}>
                ×
              </button>
            )}
          </span>
        );
      })}
    </>
  );
}

interface PickerProps {
  label: string; // button text, e.g. "+ Topic"
  exclude: string[];
  onPick: (id: string) => void;
  create: (title: string) => Promise<string>;
  /** Refuse some choices (a loop), with a reason. */
  refuse?: (id: string) => string | null;
  /** What it picks: topics (the default), or books in the Library. */
  kind?: 'topic' | 'book';
}

export function TopicPicker({ label, exclude, onPick, create, refuse, kind = 'topic' }: PickerProps) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const [why, setWhy] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  if (!open) {
    return (
      <button
        type="button"
        class="chip chip-accent"
        onClick={() => {
          setOpen(true);
          setQ('');
          setWhy('');
        }}
      >
        {label}
      </button>
    );
  }

  const topics = linkables().filter((e) => e.kind === kind && !exclude.includes(e.id));
  const found = matchTitles(q, topics, 6);
  const canCreate = q.trim() && !hasExactTitle(q, linkables().filter((e) => e.kind === kind));
  const options: { id?: string; title: string }[] = [...found.map((f) => ({ id: f.id, title: f.title })), ...(canCreate ? [{ title: q.trim() }] : [])];

  const choose = async (o: { id?: string; title: string }) => {
    const id = o.id ?? (await create(o.title));
    const reason = refuse?.(id);
    if (reason) {
      setWhy(reason);
      return;
    }
    onPick(id);
    setOpen(false);
  };

  return (
    <div class="picker">
      <input
        ref={input}
        class="picker-input"
        value={q}
        placeholder={kind === 'book' ? 'Type a book title' : 'Type a topic'}
        aria-label={label.replace('+', '').trim()}
        onInput={(e) => {
          setQ((e.target as HTMLInputElement).value);
          setSel(0);
          setWhy('');
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setSel((s) => Math.min(s + 1, options.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setSel((s) => Math.max(s - 1, 0));
          } else if (e.key === 'Enter' && options[sel]) {
            e.preventDefault();
            void choose(options[sel]);
          } else if (e.key === 'Escape') setOpen(false);
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      <div class="picker-list" role="listbox">
        {options.map((o, i) => (
          <button
            type="button"
            role="option"
            aria-selected={i === sel}
            class="suggest-item"
            key={o.id ?? 'new'}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => void choose(o)}
          >
            <span>{o.id ? o.title : kind === 'book' ? `New book (Wish list): ${o.title}` : `New topic: ${o.title}`}</span>
          </button>
        ))}
        {!options.length && <p class="suggest-empty">{kind === 'book' ? 'Type to find a book in your Library' : 'Type to find or make a topic'}</p>}
        {why && <p class="suggest-empty">{why}</p>}
      </div>
    </div>
  );
}
