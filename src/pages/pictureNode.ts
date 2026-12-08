// A photo on a page (from quick capture): which picture it is and its caption. The page
// keeps only the picture's id; the photo itself is its own item, belonging to the page.

import { Node, mergeAttributes } from '@tiptap/core';

export interface PictureAttrs {
  picture: string | null;
  caption: string;
}

export interface PictureActions {
  setCaption: (caption: string) => void;
  remove: () => void;
}

export interface PictureOptions {
  /** Draws the photo into an element and returns how to redraw and stop. Left out where pages are shown as plain HTML. */
  draw: ((dom: HTMLElement, attrs: PictureAttrs, actions: PictureActions) => { update: (attrs: PictureAttrs) => void; stop: () => void }) | null;
  /** After a photo is taken off a page. */
  removed: (picture: string) => void;
}

export const PictureBlock = Node.create<PictureOptions>({
  name: 'pagePicture',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addOptions() {
    return { draw: null, removed: () => undefined };
  },

  addAttributes() {
    return {
      picture: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-picture'),
      },
      caption: {
        default: '',
        parseHTML: (el) => el.querySelector('figcaption')?.textContent ?? '',
      },
    };
  },

  parseHTML() {
    return [{ tag: 'figure[data-picture]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'figure',
      mergeAttributes(HTMLAttributes, {
        'data-picture': node.attrs.picture,
        class: 'page-picture-plain',
      }),
      ['figcaption', node.attrs.caption || 'A photo'],
    ];
  },

  renderText({ node }) {
    return node.attrs.caption || '';
  },

  addNodeView() {
    const { draw, removed } = this.options;
    return ({ node, getPos, editor }) => {
      let current = node;
      const dom = document.createElement('div');
      dom.className = 'page-picture';
      dom.contentEditable = 'false';
      const at = () => (typeof getPos === 'function' ? getPos() : undefined);
      const actions: PictureActions = {
        setCaption: (caption) => {
          const pos = at();
          if (pos === undefined) return;
          editor.view.dispatch(
            editor.state.tr.setNodeMarkup(pos, undefined, {
              ...current.attrs,
              caption,
            }),
          );
        },
        remove: () => {
          const pos = at();
          if (pos === undefined) return;
          const picture = current.attrs.picture as string | null;
          editor.view.dispatch(editor.state.tr.delete(pos, pos + current.nodeSize));
          if (picture) removed(picture);
        },
      };
      const drawn = draw ? draw(dom, current.attrs as PictureAttrs, actions) : null;
      if (!drawn) dom.textContent = current.attrs.caption || 'A photo';
      return {
        dom,
        update: (next) => {
          if (next.type !== current.type) return false;
          current = next;
          drawn?.update(next.attrs as PictureAttrs);
          return true;
        },
        // Its buttons and caption box are the block's own, not the editor's (dragging still moves it).
        stopEvent: (e: Event) => {
          if (e.type.startsWith('drag')) return false;
          if (e.target instanceof HTMLElement && e.target.closest('input, textarea, button, a')) return true;
          return e.type !== 'mousedown';
        },
        ignoreMutation: () => true,
        destroy: () => drawn?.stop(),
      };
    };
  },
});
