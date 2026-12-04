// Writing in a board note from a page: the same note, so the board shows it too.

import { useEffect, useState } from 'preact/hooks';
import { useLive } from '../app/context';
import { EDIT_NOTE } from '../pages/noteNode';
import { boardsWith } from '../pages/titles';
import { NoteEditor } from './NoteEditor';

export function NoteDialog() {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    const open = (e: Event) => setId((e as CustomEvent<string>).detail);
    window.addEventListener(EDIT_NOTE, open);
    return () => window.removeEventListener(EDIT_NOTE, open);
  }, []);
  const note = useLive(async (s) => (id ? ((await s.get<'note'>(id)) ?? null) : null), [id]);
  if (!id || note === undefined) return null;
  const close = () => setId(null);
  const on = boardsWith(id);
  return (
    <div class="jump-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div
        class="jump note-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Note"
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !document.querySelector('.suggest')) {
            e.stopPropagation();
            close();
          }
        }}
      >
        {note && !note.deleted ? (
          <>
            <p class="caption">
              {on.length ? (
                <>
                  On {on.map((b, i) => (
                    <span key={b.id}>
                      {i > 0 && (i === on.length - 1 ? ' and ' : ', ')}
                      <a href={`#/board/${encodeURIComponent(b.id)}`} onClick={close}>
                        {b.title}
                      </a>
                    </span>
                  ))}
                  . Writing here changes it there too.
                </>
              ) : (
                'This note isn’t on a board now. Writing here still keeps it.'
              )}
            </p>
            <div class="note-dialog-body">
              <NoteEditor key={note.id} note={note} />
            </div>
          </>
        ) : (
          <p>This note was deleted. The words kept in the page stay as they are.</p>
        )}
        <div class="button-row">
          {note && !note.deleted && on.length > 0 && (
            <a class="btn" href={`#/note/${encodeURIComponent(id)}`} onClick={close}>
              Open on board
            </a>
          )}
          <button type="button" class="btn btn-primary" onClick={close}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
