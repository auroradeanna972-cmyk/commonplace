// Search: every title, other name and typed word, on the device, offline.

import { useEffect, useRef, useState } from 'preact/hooks';
import { dayTitle, shortDate, type BoardItem, type TopicItem } from '../../db/model';
import { noteTitle } from '../../boards/boards';
import { refHref } from '../../pages/refNode';
import { kindLabel } from '../../pages/titles';
import { search, type Searchable } from '../../search/search';
import { useLive } from '../context';
import { href } from '../router';

export function SearchScreen({ q }: { q: string }) {
  const [query, setQuery] = useState(q);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  const items = useLive(async (s) => {
    const all = await s.all();
    // Notes are found by their writing and say which board they're on.
    const boards = all.filter((i): i is BoardItem => i.kind === 'board' && !i.deleted);
    const onBoards = new Map<string, { board: BoardItem; style: string }[]>();
    for (const b of boards) for (const c of b.cards) onBoards.set(c.item, [...(onBoards.get(c.item) ?? []), { board: b, style: c.style }]);
    const boardName = (b: BoardItem) => b.title.trim() || 'Untitled board';
    const places: Searchable[] = [];
    for (const b of boards) places.push({ id: b.id, kind: 'board', title: boardName(b), aliases: [], text: '', updated: b.updated, day: null, label: `Board · ${b.cards.length === 1 ? '1 card' : `${b.cards.length} cards`}` });
    for (const n of all) {
      if (n.kind !== 'note' || n.deleted || !n.text.trim()) continue;
      const on = onBoards.get(n.id);
      if (!on) continue;
      const what = on[0].style === 'node' ? 'Idea' : on[0].style === 'text' ? 'Text' : 'Sticky';
      const where = on.length === 1 ? boardName(on[0].board) : `${boardName(on[0].board)} and ${on.length - 1} more`;
      places.push({ id: n.id, kind: 'note', title: noteTitle(n.text), aliases: [], text: n.text, updated: n.updated, day: null, label: `${what} · on ${where}` });
    }
    return all
      .filter((i) => i.kind === 'page' || i.kind === 'topic' || i.kind === 'book' || i.kind === 'show')
      .map((i): Searchable => {
        if (i.kind === 'page') return { id: i.id, kind: 'page', title: i.day ? dayTitle(i.day) : i.title.trim() || 'Untitled', aliases: [], text: i.text, updated: i.updated, day: i.day };
        if (i.kind === 'book')
          return { id: i.id, kind: 'book', title: i.title.trim() || 'Untitled', aliases: i.authors, text: [i.categories.join(' '), i.publisher, i.isbn, i.text].filter(Boolean).join(' · '), updated: i.updated, day: null };
        if (i.kind === 'show')
          return { id: i.id, kind: 'show', format: i.format, title: i.title.trim() || 'Untitled', aliases: [], text: [i.feelings.join(' '), i.recommendedBy, i.text].filter(Boolean).join(' · '), updated: i.updated, day: null };
        const t = i as TopicItem;
        return { id: t.id, kind: 'topic', title: t.title.trim() || 'Untitled', aliases: t.aliases, text: t.text, updated: t.updated, day: null };
      })
      .concat(places);
  }, []);

  const hits = items ? search(query, items) : [];

  return (
    <div class="page-wrap">
      <header class="screen-head">
        <h1>Search</h1>
      </header>
      <div class="search topic-find">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <circle cx="11" cy="11" r="7" />
          <path d="M16.5 16.5 21 21" />
        </svg>
        <input
          ref={input}
          type="search"
          value={query}
          placeholder="Search pages, topics, books, films and boards"
          aria-label="Search"
          onInput={(e) => {
            const v = (e.target as HTMLInputElement).value;
            setQuery(v);
            history.replaceState(null, '', href({ name: 'search', q: v }));
          }}
        />
      </div>

      {query.trim() ? (
        <section class="card" aria-live="polite">
          <h2>{hits.length ? `${hits.length} ${hits.length === 1 ? 'result' : 'results'}` : 'Nothing found'}</h2>
          {!hits.length && <p class="caption">Every word has to appear somewhere in a page's title or text. Handwriting isn't searchable yet, only its page's title and topics.</p>}
          <ul class="hit-list">
            {hits.map((h) => (
              <li key={h.item.id}>
                <a href={refHref(h.item.id)}>
                  <span class="hit-title">
                    {h.item.title}
                    <span class="suggest-kind">{h.item.label ?? kindLabel(h.item as Parameters<typeof kindLabel>[0])}</span>
                  </span>
                  {h.snippet.length > 0 && (
                    <span class="hit-snippet">
                      {h.snippet.map((part, i) => (part.mark ? <mark key={i}>{part.text}</mark> : <span key={i}>{part.text}</span>))}
                    </span>
                  )}
                  <span class="caption">Edited {shortDate(h.item.updated)}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <div class="card empty">
          <h2>Search everything</h2>
          <p>Titles, other names and every typed word, on this device, with or without a connection. For jumping straight to a page or topic, Ctrl K is quicker.</p>
        </div>
      )}
    </div>
  );
}
