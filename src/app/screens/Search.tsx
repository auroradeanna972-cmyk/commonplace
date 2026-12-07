// Search: every title, other name and typed word, on the device, offline.

import { useEffect, useRef, useState } from 'preact/hooks';
import { dayTitle, shortDate, type BoardItem, type CollectionItem, type TopicItem } from '../../db/model';
import { countLine, NAME_ID, recordName, showValue } from '../../collections/collections';
import { noteTitle } from '../../boards/boards';
import { refHref } from '../../pages/refNode';
import { kindLabel } from '../../pages/titles';
import { search, type Searchable } from '../../search/search';
import { recipeText } from '../../recipes/recipes';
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
    // Collections by name; records by name, values and notes, saying which collection they're in.
    const cols = new Map(all.filter((i): i is CollectionItem => i.kind === 'collection' && !i.deleted).map((c) => [c.id, c]));
    const recs = all.filter((i) => i.kind === 'record' && !i.deleted && cols.has(i.collection));
    const names = new Map(recs.map((r) => [r.id, r.kind === 'record' ? recordName(r) : '']));
    for (const c of cols.values()) {
      const n = recs.filter((r) => r.kind === 'record' && r.collection === c.id).length;
      places.push({ id: c.id, kind: 'collection', title: c.title.trim() || 'Untitled collection', aliases: [], text: '', updated: c.updated, day: null, label: `Collection · ${countLine(n)}` });
    }
    for (const r of recs) {
      if (r.kind !== 'record') continue;
      const c = cols.get(r.collection)!;
      const vals = c.props.filter((p) => p.id !== NAME_ID && p.type !== 'photo').map((p) => showValue(p, r.values[p.id], (id) => names.get(id))).filter(Boolean);
      places.push({ id: r.id, kind: 'record', title: recordName(r), aliases: [], text: [vals.join(' · '), r.text].filter(Boolean).join(' · '), updated: r.updated, day: null, label: c.title.trim() || 'Collection' });
    }
    return all
      .filter((i) => i.kind === 'page' || i.kind === 'topic' || i.kind === 'book' || i.kind === 'show')
      .map((i): Searchable => {
        if (i.kind === 'page') return { id: i.id, kind: 'page', title: i.day ? dayTitle(i.day) : i.title.trim() || 'Untitled', aliases: [], text: i.recipe ? `${recipeText(i.recipe)}
${i.text}` : i.text, updated: i.updated, day: i.day, ...(i.recipe ? { label: 'Recipe' } : {}) };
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
          placeholder="Search pages, topics, books, films, boards and collections"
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
