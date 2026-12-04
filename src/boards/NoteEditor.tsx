// Typing in a board note, on the board or from a page (the same note either way).

import { useEffect, useRef } from 'preact/hooks';
import { useStore } from '../app/context';
import type { NoteItem } from '../db/model';
import { PageEditor, type EditorChange } from '../pages/Editor';
import { openRef } from '../pages/PageBody';
import { createTopic } from '../topics/TopicPicker';

/** Typing in a note; saved a moment after you stop, and when you're done. */
export function NoteEditor({ note, placeholder }: { note: NoteItem; placeholder?: string }) {
  const store = useStore();
  const pending = useRef<Partial<NoteItem> | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const flush = () => {
    window.clearTimeout(timer.current);
    const fields = pending.current;
    pending.current = null;
    if (fields) void store.update<'note'>(note.id, fields);
  };
  useEffect(() => () => flush(), []);
  return (
    <PageEditor
      key={note.id}
      doc={note.doc}
      label="Note"
      placeholder={placeholder ?? 'Write… [[ links a page, # a topic, @ a book or film'}
      autofocus
      onChange={(c: EditorChange) => {
        pending.current = { doc: c.doc, text: c.text, links: c.links };
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(flush, 400);
      }}
      createPage={async (t) => (await store.create('page', { title: t, day: null, doc: null, text: '', topics: [], links: [] })).id}
      createTopic={(t) => createTopic(store, t)}
      open={(target) => {
        flush();
        openRef(target);
      }}
    />
  );
}
