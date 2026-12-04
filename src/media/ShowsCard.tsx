// Films and series linked to a topic, or adapted from a book: a small poster row on
// the topic's or book's page.

import { useLive } from '../app/context';
import type { CoverItem, ShowItem } from '../db/model';
import { Stars } from '../library/Stars';
import { seenAnswer } from './media';
import { Poster } from './TmdbResults';
import './media.css';

/** The films and series that point at this topic or book, A to Z. */
export function useLinkedShows(id: string, how: 'topic' | 'book'): { shows: ShowItem[]; covers: Map<string, CoverItem> } | undefined {
  return useLive(
    async (s) => {
      const shows = (await s.referencedBy(id)).filter((i): i is ShowItem => i.kind === 'show' && (how === 'topic' ? !!i.topics?.includes(id) : i.book === id));
      shows.sort((a, b) => a.title.localeCompare(b.title, 'en-GB'));
      const covers = new Map<string, CoverItem>();
      for (const sh of shows) {
        const c = await s.get<'cover'>(`cover:${sh.id}`);
        if (c) covers.set(sh.id, c);
      }
      return { shows, covers };
    },
    [id, how],
  );
}

export function ShowsCard({ title, data }: { title: string; data: ReturnType<typeof useLinkedShows> }) {
  if (!data?.shows.length) return null;
  return (
    <section class="card linked-shows">
      <h2>{title}</h2>
      <ul class="linked-show-list">
        {data.shows.map((s) => (
          <li key={s.id}>
            <a href={`#/show/${encodeURIComponent(s.id)}`}>
              <Poster show={s} cover={data.covers.get(s.id)} />
              <span class="book-line">
                <span class="book-line-title">{s.title.trim() || 'Untitled'}</span>
                <span class="caption">{seenAnswer(s)}</span>
              </span>
              <Stars rating={s.rating} size={14} />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
