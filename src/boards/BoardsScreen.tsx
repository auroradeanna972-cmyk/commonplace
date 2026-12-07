// Boards: the list of boards, one board, and following a link to a note (which opens
// the board it sits on, with the note picked out).

import { useEffect, useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { go, type Route } from '../app/router';
import { Icon } from '../app/icons';
import type { BoardItem } from '../db/model';
import { Board } from './Board';
import { allBoxes, bounds, boardLine, FOCUS_KEY, newBoard } from './boards';
import './boards.css';

export function BoardsScreen({ route }: { route: Extract<Route, { name: 'boards' | 'board' | 'note' }> }) {
  if (route.name === 'board') return <Board key={route.id} id={route.id} />;
  if (route.name === 'note') return <ToNote id={route.id} />;
  return <BoardList />;
}

/** On the phone, Notebooks and Boards share the Notebooks tab. */
export function NotebookTabs({ current }: { current: 'notebooks' | 'boards' | 'recipes' }) {
  return (
    <div class="segmented phone-only" role="group" aria-label="Notebooks, recipes or boards">
      <a href="#/notebooks" class="seg-link" aria-pressed={current === 'notebooks'}>
        <Icon name="notebooks" size={16} />
        Notebooks
      </a>
      <a href="#/recipes" class="seg-link" aria-pressed={current === 'recipes'}>
        <Icon name="recipes" size={16} />
        Recipes
      </a>
      <a href="#/boards" class="seg-link" aria-pressed={current === 'boards'}>
        <Icon name="boards" size={16} />
        Boards
      </a>
    </div>
  );
}

function ToNote({ id }: { id: string }) {
  const store = useStore();
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    void (async () => {
      const board = (await store.referencedBy(id)).find((i): i is BoardItem => i.kind === 'board');
      if (!board) return setMissing(true);
      sessionStorage.setItem(FOCUS_KEY, id);
      go({ name: 'board', id: board.id }, true);
    })();
  }, [id]);
  return missing ? (
    <div class="page-wrap">
      <div class="card empty">
        <h2>This note isn’t on a board</h2>
        <p>It may have been removed. <a href="#/boards">Go to Boards</a></p>
      </div>
    </div>
  ) : null;
}

function BoardList() {
  const store = useStore();
  const boards = useLive(async (s) => (await s.all('board')).sort((a, b) => b.updated - a.updated), []);
  const make = async () => {
    const b = await store.create('board', newBoard(''));
    go({ name: 'board', id: b.id });
  };

  return (
    <div class="page-wrap">
      <header class="screen-head day-head">
        <h1>Boards</h1>
        <button class="btn btn-primary" type="button" onClick={make}>
          + New board
        </button>
        <NotebookTabs current="boards" />
      </header>

      {boards && !boards.length && (
        <div class="card empty">
          <h2>No boards yet</h2>
          <p>A board is an endless space for sticky notes and text: plan something, gather ideas, sort them by moving them about. Pens, arrows and mind maps come next.</p>
        </div>
      )}

      {!!boards?.length && (
        <ul class="board-tiles" aria-label="Your boards">
          {boards.map((b) => (
            <li key={b.id}>
              <a href={`#/board/${encodeURIComponent(b.id)}`}>
                <Preview board={b} />
                <span class="board-tile-name">{b.title.trim() || 'Untitled board'}</span>
                <span class="caption">{boardLine(b)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A small picture of where the notes sit. */
function Preview({ board }: { board: BoardItem }) {
  const b = bounds(allBoxes(board.cards, board.frames));
  if (!b) return <span class="board-preview" aria-hidden="true" />;
  const pad = Math.max(b.w, b.h) * 0.08 + 20;
  return (
    <svg class="board-preview" viewBox={`${b.x - pad} ${b.y - pad} ${b.w + pad * 2} ${b.h + pad * 2}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {(board.frames ?? []).map((f) => (
        <rect key={f.id} x={f.x} y={f.y} width={f.w} height={f.h} rx={10} fill="rgba(255,255,255,0.6)" stroke="var(--color-border-strong)" stroke-width={Math.max(2, (b.w + b.h) / 300)} />
      ))}
      {board.cards
        .slice()
        .sort((x, y) => x.z - y.z)
        .map((c) =>
          c.style === 'node' ? (
            <rect key={c.id} x={c.x} y={c.y} width={c.w} height={c.h} rx={c.h / 2} fill={c.parent ? `var(--sticky-${c.colour})` : 'var(--color-surface)'} stroke="var(--color-border-strong)" stroke-width={Math.max(2, (b.w + b.h) / 400)} />
          ) : c.style === 'thing' ? (
            <rect key={c.id} x={c.x} y={c.y} width={c.w} height={c.h} rx={8} fill="var(--color-surface)" stroke="var(--color-border-strong)" stroke-width={Math.max(2, (b.w + b.h) / 400)} />
          ) : c.style === 'sticky' ? (
            <rect key={c.id} x={c.x} y={c.y} width={c.w} height={c.h} rx={6} fill={`var(--sticky-${c.colour})`} stroke="rgba(0,0,0,0.08)" />
          ) : (
            <rect key={c.id} x={c.x} y={c.y + c.h * 0.35} width={c.w * 0.8} height={Math.max(8, c.h * 0.3)} rx={4} fill="var(--color-border)" />
          ),
        )}
    </svg>
  );
}
