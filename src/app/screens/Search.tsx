// Search: every title, other name and typed word, on the device, offline.

import { useEffect, useRef, useState } from 'preact/hooks';
import { dayTitle, shortDate } from '../../db/model';
import { refHref } from '../../pages/refNode';
import { search, type Searchable } from '../../search/search';
import { useLive } from '../context';
import { href } from '../router';

export function SearchScreen({ q }: { q: string }) {
  const [query, setQuery] = useState(q);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  const items = useLive(async (s) => {
    const all = await s.all();
    return all
      .filter((i) => i.kind === 'page' || i.kind === 'topic')
      .map(
        (i): Searchable =>
          i.kind === 'page'
            ? { id: i.id, kind: 'page', title: i.day ? dayTitle(i.day) : i.title.trim() || 'Untitled', aliases: [], text: i.text, updated: i.updated, day: i.day }
            : { id: i.id, kind: 'topic', title: i.title.trim() || 'Untitled', aliases: i.aliases, text: i.text, updated: i.updated, day: null },
      );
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
          placeholder="Search every page and topic"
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
                    <span class="suggest-kind">{h.item.kind === 'topic' ? 'Topic' : h.item.day ? 'Day' : 'Page'}</span>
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
