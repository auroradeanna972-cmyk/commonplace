// Stars for a book's rating: shown in lists, and tapped on the book's page
// (tap a star for that many, tap it again for a half).

import { ratingWords, tapStar } from './library';

const PATH = 'M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3-4.6-4.4 6.3-.9z';

function Star({ fill, size }: { fill: 'full' | 'half' | 'none'; size: number }) {
  return (
    <span class={`star star-${fill}`} style={{ width: `${size}px`, height: `${size}px` }} aria-hidden="true">
      <svg viewBox="0 0 24 24" width={size} height={size}>
        <path d={PATH} class="star-off" />
      </svg>
      <svg viewBox="0 0 24 24" width={size} height={size} class="star-on">
        <path d={PATH} />
      </svg>
    </span>
  );
}

function fillFor(rating: number | null, n: number): 'full' | 'half' | 'none' {
  if (rating === null || rating < n - 0.5) return 'none';
  return rating >= n ? 'full' : 'half';
}

/** A rating to look at. Nothing is shown for no rating unless `always`. */
export function Stars({ rating, size = 16, always = false }: { rating: number | null; size?: number; always?: boolean }) {
  if (rating === null && !always) return null;
  return (
    <span class="stars" role="img" aria-label={ratingWords(rating)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} fill={fillFor(rating, n)} size={size} />
      ))}
    </span>
  );
}

/** Tap a star to rate; tap the same star again for a half. */
export function StarPicker({ rating, onChange, compact = false, label = 'Rating' }: { rating: number | null; onChange: (r: number | null) => void; compact?: boolean; label?: string }) {
  return (
    <div class={`star-picker${compact ? ' compact' : ''}`}>
      <div class="stars" role="group" aria-label={`${label}: ${ratingWords(rating)}`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" class="star-button" aria-label={`${n} ${n === 1 ? 'star' : 'stars'}${rating === n ? ' (tap again for a half)' : ''}`} onClick={() => onChange(tapStar(rating, n))}>
            <Star fill={fillFor(rating, n)} size={compact ? 20 : 28} />
          </button>
        ))}
      </div>
      {!compact && <span class="caption">{ratingWords(rating)}</span>}
      {rating !== null && !compact && (
        <button type="button" class="btn btn-small" onClick={() => onChange(null)}>
          Clear
        </button>
      )}
    </div>
  );
}
