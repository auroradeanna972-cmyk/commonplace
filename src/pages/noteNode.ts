// A board note shown in a page: the same note, not a copy. It shows the note's latest
// writing and the board it sits on; tapping it opens it to write in, right there.
// (Its words are kept too, so it still reads if the note is removed everywhere else.)

import { Node, mergeAttributes } from '@tiptap/core';
import { boardsWith, noteEntry, onTitles } from './titles';

export const EDIT_NOTE = 'commonplace:edit-note';

/** Opens the note editor for a note (the dialog lives in the app shell). */
export function editNote(id: string): void {
  window.dispatchEvent(new CustomEvent(EDIT_NOTE, { detail: id }));
}

function words(attrs: Record<string, string>) {
  const n = noteEntry(attrs.id);
  const on = boardsWith(attrs.id);
  return {
    text: n ? n.text : attrs.text,
    where: on.length === 0 ? 'Not on a board now' : on.length === 1 ? `On ${on[0].title}` : `On ${on[0].title} and ${on.length - 1} more`,
    onBoard: on.length > 0,
  };
}

export const NoteBlock = Node.create({
  name: 'boardNote',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      id: { default: null, parseHTML: (el) => el.getAttribute('data-note') },
      text: { default: '', parseHTML: (el) => el.textContent ?? '' },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-note]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const w = words(node.attrs);
    return ['div', mergeAttributes(HTMLAttributes, { 'data-note': node.attrs.id, class: 'note-block' }), ...w.text.split('\n').map((l) => ['p', l])];
  },

  renderText({ node }) {
    return words(node.attrs).text;
  },

  addNodeView() {
    return ({ node }) => {
      let current = node;
      const dom = document.createElement('div');
      dom.className = 'note-block';
      dom.contentEditable = 'false';
      const body = document.createElement('button');
      body.type = 'button';
      body.className = 'note-block-text';
      const foot = document.createElement('div');
      foot.className = 'note-block-foot caption';
      const where = document.createElement('a');
      foot.append(where);
      dom.append(body, foot);
      const paint = () => {
        const w = words(current.attrs);
        body.replaceChildren(...(w.text.trim() ? w.text.split('\n') : ['Empty note']).map((l) => {
          const p = document.createElement('p');
          p.textContent = l;
          return p;
        }));
        body.setAttribute('aria-label', `Note: ${w.text.trim().slice(0, 80) || 'empty'}. Tap to write in it.`);
        where.textContent = w.onBoard ? `${w.where} ›` : w.where;
        if (w.onBoard) where.href = `#/note/${encodeURIComponent(current.attrs.id ?? '')}`;
        else where.removeAttribute('href');
      };
      paint();
      const off = onTitles(paint);
      body.addEventListener('click', (e) => {
        e.preventDefault();
        if (current.attrs.id) editNote(current.attrs.id);
      });
      return {
        dom,
        update: (next) => {
          if (next.type !== current.type) return false;
          current = next;
          paint();
          return true;
        },
        // Taps on the note and its board link are the block's own, not the editor's.
        stopEvent: (e: Event) => e.target instanceof globalThis.Node && (body.contains(e.target) || where.contains(e.target)) && !e.type.startsWith('drag'),
        ignoreMutation: () => true,
        destroy: off,
      };
    };
  },
});
