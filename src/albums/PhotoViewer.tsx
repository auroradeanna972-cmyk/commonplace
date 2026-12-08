// Seeing an album's photos full screen, one at a time: swipe, the arrow keys or the buttons
// go through them; Escape or Close goes back.

import { useEffect, useRef, useState } from 'preact/hooks';
import { useLive } from '../app/context';

export interface ViewerPhoto {
  id: string;
  page: string;
  picture: string;
  caption: string;
  line: string; // the page's date and place
  data?: string; // already loaded
}

export function PhotoViewer({ photos, start, onClose, label = 'Album photos' }: { photos: ViewerPhoto[]; start: number; onClose: () => void; label?: string }) {
  const [at, setAt] = useState(Math.min(start, photos.length - 1));
  const close = useRef<HTMLButtonElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const p = photos[Math.min(at, photos.length - 1)];
  const loaded = useLive(async (s) => {
    if (!p || p.data) return null;
    const it = await s.get<'picture'>(p.picture);
    return it && it.kind === 'picture' && !it.deleted ? it.data : null;
  }, [p?.picture, p?.data]);
  const data = p?.data ?? loaded ?? undefined;
  const go = (step: number) => setAt((n) => Math.min(photos.length - 1, Math.max(0, n + step)));

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
      back?.focus?.();
    };
  }, []);

  if (!p) return null;
  return (
    <div
      class="photo-viewer"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onPointerDown={(e) => (swipe.current = { x: e.clientX, y: e.clientY })}
      onPointerUp={(e) => {
        const s = swipe.current;
        swipe.current = null;
        if (!s) return;
        const dx = e.clientX - s.x;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - s.y)) go(dx < 0 ? 1 : -1);
      }}
    >
      <div class="photo-viewer-top">
        <span aria-live="polite">
          {at + 1} of {photos.length}
        </span>
        <button ref={close} type="button" class="btn" onClick={onClose}>
          Close
        </button>
      </div>
      <div class="photo-viewer-frame">
        <button type="button" class="photo-viewer-step" aria-label="Previous photo" disabled={at === 0} onClick={() => go(-1)}>
          ‹
        </button>
        {data ? <img src={data} alt={p.caption || `Photo ${at + 1}`} draggable={false} /> : <span class="photo-viewer-wait">Loading…</span>}
        <button type="button" class="photo-viewer-step" aria-label="Next photo" disabled={at === photos.length - 1} onClick={() => go(1)}>
          ›
        </button>
      </div>
      <div class="photo-viewer-words">
        {p.caption && <p class="photo-viewer-caption">{p.caption}</p>}
        {p.line && <p class="photo-viewer-line">{p.line}</p>}
      </div>
    </div>
  );
}
