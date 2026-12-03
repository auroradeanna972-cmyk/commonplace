// A quote from a book, pulled into a note with @. It shows the quote's latest words,
// its book and page, and links the note to the book (so the note is listed under the
// book's "Mentioned in").

import { Node, mergeAttributes } from '@tiptap/core';
import { pageLabel } from '../library/quotes';
import { onTitles, quoteEntry, titleEntry } from './titles';

export interface QuoteOptions {
  open: (id: string) => void;
}

function words(attrs: Record<string, string>) {
  const q = quoteEntry(attrs.id);
  const live = q && !q.deleted;
  return {
    text: live ? q.text : attrs.text,
    page: live ? q.page : attrs.page,
    book: titleEntry(attrs.book)?.title ?? 'A book',
    gone: !live,
  };
}

export const QuoteNode = Node.create<QuoteOptions>({
  name: 'bookQuote',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addOptions() {
    return { open: () => {} };
  },

  addAttributes() {
    // The words and page are kept too, so the quote still reads if it's removed from the book.
    return {
      id: { default: null, parseHTML: (el) => el.getAttribute('data-quote') },
      book: { default: null, parseHTML: (el) => el.getAttribute('data-book') },
      text: { default: '', parseHTML: (el) => el.querySelector('p')?.textContent ?? '' },
      page: { default: '', parseHTML: (el) => el.getAttribute('data-page') ?? '' },
    };
  },

  parseHTML() {
    return [{ tag: 'figure[data-quote]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const w = words(node.attrs);
    return [
      'figure',
      mergeAttributes(HTMLAttributes, { 'data-quote': node.attrs.id, 'data-book': node.attrs.book, 'data-page': node.attrs.page, class: 'book-quote' }),
      ['blockquote', ['p', w.text]],
      ['figcaption', `${w.book}${w.page ? `, ${pageLabel(w.page)}` : ''}`],
    ];
  },

  renderText({ node }) {
    const w = words(node.attrs);
    return `“${w.text}” (${w.book}${w.page ? `, ${pageLabel(w.page)}` : ''})`;
  },

  addNodeView() {
    return ({ node }) => {
      let current = node;
      const dom = document.createElement('figure');
      dom.className = 'book-quote';
      dom.contentEditable = 'false';
      const quote = document.createElement('blockquote');
      const cap = document.createElement('figcaption');
      const link = document.createElement('a');
      const page = document.createElement('span');
      const gone = document.createElement('span');
      gone.className = 'caption';
      cap.append('— ', link, page, gone);
      dom.append(quote, cap);
      const paint = () => {
        const w = words(current.attrs);
        quote.textContent = w.text;
        link.textContent = w.book;
        link.href = `#/book/${encodeURIComponent(current.attrs.book ?? '')}`;
        page.textContent = w.page ? `, ${pageLabel(w.page)}` : '';
        gone.textContent = w.gone ? ' (no longer in the book’s quotes)' : '';
      };
      paint();
      const off = onTitles(paint);
      link.addEventListener('click', (e) => {
        e.preventDefault();
        this.options.open(current.attrs.book);
      });
      return {
        dom,
        update: (next) => {
          if (next.type !== current.type) return false;
          current = next;
          paint();
          return true;
        },
        destroy: off,
      };
    };
  },
});
