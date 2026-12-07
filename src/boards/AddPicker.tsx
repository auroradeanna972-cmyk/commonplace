// Putting something of yours on a board: search your pages, books, films and series,
// topics and quotes, or add a picture.

import { useEffect, useRef, useState } from 'preact/hooks';
import { matchTitles } from '../pages/links';
import { allQuotes, kindLabel, linkables, titleEntry } from '../pages/titles';
import { matchQuotes, pageLabel, quoteSnippet } from '../library/quotes';
import type { ThingKind } from './boards';
import { embedChoices, matchEmbeds } from '../collections/embeds';
import { chartItems, wholeCollections } from '../pages/titles';

interface Result {
  id: string;
  kind: ThingKind;
  title: string;
  label: string;
}

export function AddPicker({ onPick, onPicture, onMap, onClose }: { onPick: (id: string, kind: ThingKind) => void; onPicture: (file: File) => void; onMap: () => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    setTimeout(() => input.current?.focus());
    return () => back?.focus?.();
  }, []);

  const bookTitle = (id: string) => titleEntry(id)?.title ?? '';
  const results: Result[] = [
    ...matchTitles(q, linkables(), q.trim() ? 10 : 8).map((r) => ({ id: r.id, kind: r.kind as ThingKind, title: r.title, label: kindLabel(r) })),
    ...(q.trim()
      ? matchQuotes(q, allQuotes(), bookTitle, 4).map((x) => ({
          id: x.id,
          kind: 'quote' as const,
          title: `“${quoteSnippet(x.text)}”`,
          label: ['Quote', bookTitle(x.book), x.page ? pageLabel(x.page) : ''].filter(Boolean).join(' · '),
        }))
      : []),
    ...matchEmbeds(q, embedChoices(chartItems(), wholeCollections())).map((e) => ({ id: e.ref, kind: 'embed' as const, title: e.title, label: `${e.label} · shows live` })),
  ];

  const chose = (f: File | undefined) => {
    if (f && f.type.startsWith('image/')) onPicture(f);
  };

  return (
    <div class="jump-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div class="jump board-add" role="dialog" aria-modal="true" aria-label="Add to the board">
        <input
          ref={input}
          class="jump-input"
          value={q}
          placeholder="Find a page, book, film, quote, chart…"
          aria-label="Find something to add"
          onInput={(e) => {
            setQ((e.target as HTMLInputElement).value);
            setSel(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation(); // just the picker, not what's picked on the board
              onClose();
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              setSel((s) => Math.min(s + 1, results.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setSel((s) => Math.max(s - 1, 0));
            } else if (e.key === 'Enter' && results[sel]) onPick(results[sel].id, results[sel].kind);
          }}
        />
        <ul class="jump-list" role="listbox" aria-label="Things to add">
          {results.map((r, i) => (
            <li key={r.id}>
              <button type="button" role="option" aria-selected={i === sel} class="jump-item" onMouseEnter={() => setSel(i)} onClick={() => onPick(r.id, r.kind)}>
                <span class="jump-title">
                  {r.title}
                  <span class="suggest-kind">{r.label}</span>
                </span>
              </button>
            </li>
          ))}
          {!results.length && <li class="caption jump-none">Nothing called that yet.</li>}
        </ul>
        <div class="board-add-pictures">
          <button type="button" class="btn" onClick={() => file.current?.click()}>
            Add a picture
          </button>
          <button type="button" class="btn phone-only" onClick={() => camera.current?.click()}>
            Take a photo
          </button>
          <button type="button" class="btn" onClick={onMap}>
            Start a mind map
          </button>
          <span class="caption">Or paste a picture, or drop one on the board.</span>
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => chose((e.target as HTMLInputElement).files?.[0])} />
          <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => chose((e.target as HTMLInputElement).files?.[0])} />
        </div>
      </div>
    </div>
  );
}
