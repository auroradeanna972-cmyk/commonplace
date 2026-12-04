// "Put on a board" from a page, book, film or topic: pick a board (or start one) and the
// thing goes on it as a card, beside what's there, then the board opens with it picked out.

import { useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { go } from '../app/router';
import { besideAll, FOCUS_KEY, newBoard, newCard, thingSize, type ThingKind } from './boards';

export function PutOnBoard({ id, kind }: { id: string; kind: Exclude<ThingKind, 'picture' | 'quote'> }) {
  const store = useStore();
  const [open, setOpen] = useState(false);
  const boards = useLive(async (s) => (open ? (await s.all('board')).sort((a, b) => b.updated - a.updated) : []), [open]);

  const put = async (boardId: string | null) => {
    const board = boardId ? await store.get<'board'>(boardId) : await store.create('board', newBoard(''));
    if (!board) return;
    if (!board.cards.some((c) => c.item === id)) {
      const size = thingSize(kind);
      const { cx, cy } = besideAll(board, size);
      await store.update<'board'>(board.id, { cards: [...board.cards, newCard(board.cards, id, cx, cy, 'thing', 'butter', size)] });
    }
    sessionStorage.setItem(FOCUS_KEY, id);
    go({ name: 'board', id: board.id });
  };

  if (!open)
    return (
      <div class="put-on-board">
        <button type="button" class="btn" onClick={() => setOpen(true)}>
          Put on a board
        </button>
      </div>
    );
  return (
    <section class="card put-on-board" aria-label="Put on a board">
      <h2>Put on a board</h2>
      <ul class="put-list">
        {(boards ?? []).map((b) => {
          const there = b.cards.some((c) => c.item === id);
          return (
            <li key={b.id}>
              <button type="button" class="btn" onClick={() => void put(b.id)}>
                {b.title.trim() || 'Untitled board'}
                {there && <span class="caption"> · already there</span>}
              </button>
            </li>
          );
        })}
        <li>
          <button type="button" class="btn btn-primary" onClick={() => void put(null)}>
            New board
          </button>
        </li>
      </ul>
      <div class="button-row">
        <button type="button" class="btn" onClick={() => setOpen(false)}>
          Not now
        </button>
      </div>
    </section>
  );
}
