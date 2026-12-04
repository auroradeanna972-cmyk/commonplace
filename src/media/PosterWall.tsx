// The poster wall: posters lit like the Library's neon shelves, each framed in a glow
// taken from its own poster, on the same dark wall.

import type { CoverItem, ShowItem } from '../db/model';
import { ratingWords } from '../library/library';
import { neonColours } from '../library/shelves';
import { watchStateLabel } from './media';
import { upTo } from './seasons';

export function PosterWall({ shows, covers }: { shows: ShowItem[]; covers: Map<string, CoverItem> | undefined }) {
  return (
    <div class="poster-wall">
      <ul class="poster-grid" aria-label="Films and series">
        {shows.map((s) => {
          const cover = covers?.get(s.id);
          const has = !!cover && !cover.deleted && !!cover.data;
          const { neon, text } = neonColours(has ? cover!.colour : '');
          const title = s.title.trim() || 'Untitled';
          const far = s.format === 'series' && s.state !== 'watched' ? upTo(s) : null;
          const label = [title, s.year, watchStateLabel(s.state), far, s.rating !== null ? ratingWords(s.rating) : ''].filter(Boolean).join(', ');
          return (
            <li key={s.id}>
              <a class="neon-poster" href={`#/show/${encodeURIComponent(s.id)}`} style={{ '--neon': neon, '--neon-text': text }} aria-label={label}>
                <span class="neon-frame">
                  {has ? (
                    <img src={cover!.data} alt="" loading="lazy" />
                  ) : (
                    <span class="neon-blank" aria-hidden="true">
                      {title}
                    </span>
                  )}
                </span>
                <span class="neon-title" aria-hidden="true">
                  {title}
                </span>
                <span class="neon-meta" aria-hidden="true">
                  {[s.rating !== null ? `${'★'.repeat(Math.floor(s.rating))}${s.rating % 1 ? '½' : ''}` : '', far ?? (s.state === 'watched' ? '' : watchStateLabel(s.state))].filter(Boolean).join(' · ')}
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
