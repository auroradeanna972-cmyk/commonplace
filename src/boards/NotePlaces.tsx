// "Also on…" for a note on a board: where else it sits (other boards, pages), and putting
// it on another board or today's page. It's the same note everywhere, never a copy.

import { useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { dayKey, dayTitle, type BoardCard, type BoardItem, type PageItem } from '../db/model';
import { linksIn } from '../pages/links';
import { cardForOtherBoard, newBoard, withNoteBlock } from './boards';

export function NotePlaces({ card, boardId, onDone }: { card: BoardCard; boardId: string; onDone: () => void }) {
  const store = useStore();
  const [choosing, setChoosing] = useState(false);
  const [said, setSaid] = useState('');
  const where = useLive(async (s) => {
    const refs = await s.referencedBy(card.item);
    return {
      boards: refs.filter((i): i is BoardItem => i.kind === 'board' && i.id !== boardId),
      pages: refs.filter((i): i is PageItem => i.kind === 'page'),
    };
  }, [card.item, boardId]);
  const all = useLive(async (s) => (choosing ? (await s.all('board')).sort((a, b) => b.updated - a.updated) : []), [choosing]);
  const today = dayKey();
  const onToday = !!where?.pages.some((p) => p.day === today);

  const putOn = async (id: string | null) => {
    const board = id ? await store.get<'board'>(id) : await store.create('board', newBoard(''));
    if (!board) return;
    if (!board.cards.some((c) => c.item === card.item)) await store.update<'board'>(board.id, { cards: [...board.cards, cardForOtherBoard(board, card)] });
    setChoosing(false);
    setSaid(`Now also on ${board.title.trim() || 'Untitled board'}.`);
  };

  const addToToday = async () => {
    const note = await store.get<'note'>(card.item);
    if (!note) return;
    const page = (await store.dayPage(today)) ?? (await store.create('page', { title: '', day: today, doc: null, text: '', topics: [], links: [] }));
    const doc = withNoteBlock(page.doc, note.id, note.text);
    await store.update<'page'>(page.id, { doc, text: [page.text.trim(), note.text.trim()].filter(Boolean).join('\n'), links: linksIn(doc) });
    setSaid(`Added to today’s page (${dayTitle(today)}).`);
  };

  const name = (b: BoardItem) => b.title.trim() || 'Untitled board';
  const pageName = (p: PageItem) => (p.day ? dayTitle(p.day) : p.title.trim() || 'Untitled');

  if (choosing)
    return (
      <>
        <span>Put it on</span>
        {(all ?? [])
          .filter((b) => b.id !== boardId)
          .map((b) => {
            const there = b.cards.some((c) => c.item === card.item);
            return (
              <button key={b.id} type="button" class="btn" disabled={there} onClick={() => void putOn(b.id)}>
                {name(b)}
                {there && <span class="caption"> · already there</span>}
              </button>
            );
          })}
        <button type="button" class="btn" onClick={() => void putOn(null)}>
          New board
        </button>
        <button type="button" class="btn" onClick={() => setChoosing(false)}>
          Back
        </button>
      </>
    );

  const places = [...(where?.boards ?? []).map((b) => ({ id: b.id, label: name(b), href: `#/board/${encodeURIComponent(b.id)}` })), ...(where?.pages ?? []).map((p) => ({ id: p.id, label: pageName(p), href: p.day ? `#/day/${p.day}` : `#/page/${encodeURIComponent(p.id)}` }))];
  return (
    <>
      <span class="places-line" aria-live="polite">
        {said ||
          (places.length ? (
            <>
              Also on{' '}
              {places.map((p, i) => (
                <span key={p.id}>
                  {i > 0 && (i === places.length - 1 ? ' and ' : ', ')}
                  <a href={p.href}>{p.label}</a>
                </span>
              ))}
            </>
          ) : (
            'Only on this board. It’s the same note wherever you put it.'
          ))}
      </span>
      <button type="button" class="btn" onClick={() => setChoosing(true)}>
        Put on another board
      </button>
      <button type="button" class="btn" disabled={onToday} onClick={() => void addToToday()}>
        {onToday ? 'On today’s page' : 'Add to Today'}
      </button>
      <button type="button" class="btn btn-primary" onClick={onDone}>
        Done
      </button>
    </>
  );
}
