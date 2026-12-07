// A chart or a collection's view, live in a page: put in with [[ and kept up to date as
// records change. The page keeps only which chart or view it is (and its name at the
// time, so it still reads somewhere without the app).

import { Node, mergeAttributes } from '@tiptap/core';

export interface EmbedOptions {
  /** Draws the live chart or view into an element and returns how to stop. Left out where pages are shown as plain HTML. */
  draw: ((dom: HTMLElement, ref: string) => () => void) | null;
}

export const EmbedBlock = Node.create<EmbedOptions>({
  name: 'liveEmbed',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addOptions() {
    return { draw: null };
  },

  addAttributes() {
    return {
      ref: { default: null, parseHTML: (el) => el.getAttribute('data-embed') },
      label: { default: '', parseHTML: (el) => el.textContent ?? '' },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-embed]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-embed': node.attrs.ref, class: 'live-embed-plain' }), ['p', node.attrs.label || 'A chart or view']];
  },

  renderText({ node }) {
    return node.attrs.label || '';
  },

  addNodeView() {
    const draw = this.options.draw;
    return ({ node }) => {
      let current = node;
      const dom = document.createElement('div');
      dom.className = 'live-embed-block';
      dom.contentEditable = 'false';
      let stop = draw ? draw(dom, current.attrs.ref) : () => undefined;
      if (!draw) dom.textContent = current.attrs.label;
      return {
        dom,
        update: (next) => {
          if (next.type !== current.type) return false;
          if (next.attrs.ref !== current.attrs.ref && draw) {
            stop();
            stop = draw(dom, next.attrs.ref);
          }
          current = next;
          return true;
        },
        // Taps on its links and chart are the block's own, not the editor's (dragging still moves it).
        stopEvent: (e: Event) => !e.type.startsWith('drag') && e.type !== 'mousedown',
        ignoreMutation: () => true,
        destroy: () => stop(),
      };
    };
  },
});
