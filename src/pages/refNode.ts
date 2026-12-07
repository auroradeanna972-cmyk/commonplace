// The `ref` node: a link to a page or topic, typed with [[. It shows the target's
// current title, so renaming a page renames every link to it.

import { Node, mergeAttributes, type Editor, type Range } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import Suggestion, { type SuggestionKeyDownProps, type SuggestionProps } from '@tiptap/suggestion';
import { hasExactTitle, matchTitles } from './links';
import type { NoteItem, QuoteItem } from '../db/model';
import { noteTitle } from '../boards/boards';
import { fold, words as searchWords } from '../search/search';
import { matchQuotes, quoteSnippet } from '../library/quotes';
import { allQuotes, boardNotes, boardsWith, chartItems, kindLabel, linkables, onTitles, placeKind, titleEntry, wholeCollections, type TitleEntry } from './titles';
import { embedChoices, matchEmbeds, type EmbedChoice } from '../collections/embeds';

export type RefChoice =
  | { type: 'existing'; entry: TitleEntry }
  | { type: 'new'; title: string; kind: 'page' | 'topic' | 'book' | 'show' }
  | { type: 'quote'; quote: QuoteItem }
  | { type: 'note'; note: NoteItem }
  | { type: 'embed'; embed: EmbedChoice };

export interface RefOptions {
  /** Make a new page with this title and return its id. */
  createPage: (title: string) => Promise<string>;
  /** Make a new topic with this title and return its id. */
  createTopic: (title: string) => Promise<string>;
  /** Add a book with this title (to the Wish list) and return its id. */
  createBook: (title: string) => Promise<string>;
  /** Add a film with this title (to Want to watch) and return its id. */
  createShow: (title: string) => Promise<string>;
  /** Open a link. */
  open: (id: string) => void;
}

export function refHref(id: string): string {
  const place = placeKind(id);
  if (place) return `#/${place}/${encodeURIComponent(id)}`;
  const e = titleEntry(id);
  if (e?.kind === 'topic') return `#/topic/${encodeURIComponent(id)}`;
  if (e?.kind === 'book') return `#/book/${encodeURIComponent(id)}`;
  if (e?.kind === 'show') return `#/show/${encodeURIComponent(id)}`;
  if (e?.day) return `#/day/${e.day}`;
  return `#/page/${encodeURIComponent(id)}`;
}

function paint(dom: HTMLAnchorElement, id: string, label: string) {
  const e = titleEntry(id);
  dom.textContent = e ? e.title : label;
  dom.href = refHref(id);
  dom.classList.toggle('ref-topic', e?.kind === 'topic');
  dom.classList.toggle('ref-book', e?.kind === 'book');
  dom.classList.toggle('ref-show', e?.kind === 'show');
  dom.classList.toggle('ref-gone', !e || e.deleted);
  dom.title = !e || e.deleted ? 'This page was deleted' : '';
}

const KEY = new PluginKey('refSuggest');
const TOPIC_KEY = new PluginKey('topicSuggest');
const BOOK_KEY = new PluginKey('bookSuggest');

export const RefNode = Node.create<RefOptions>({
  name: 'ref',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addOptions() {
    return { createPage: async () => '', createTopic: async () => '', createBook: async () => '', createShow: async () => '', open: () => {} };
  },

  addAttributes() {
    return {
      id: { default: null, parseHTML: (el) => el.getAttribute('data-ref') },
      label: { default: '', parseHTML: (el) => el.textContent ?? '' },
    };
  },

  parseHTML() {
    return [{ tag: 'a[data-ref]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ['a', mergeAttributes(HTMLAttributes, { 'data-ref': node.attrs.id, class: 'ref', href: refHref(node.attrs.id) }), node.attrs.label];
  },

  renderText({ node }) {
    return titleEntry(node.attrs.id)?.title ?? node.attrs.label;
  },

  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('a');
      dom.className = 'ref';
      dom.contentEditable = 'false';
      let current = node;
      paint(dom, current.attrs.id, current.attrs.label);
      const off = onTitles(() => paint(dom, current.attrs.id, current.attrs.label));
      dom.addEventListener('click', (e) => {
        e.preventDefault();
        this.options.open(current.attrs.id);
      });
      return {
        dom,
        update: (next) => {
          if (next.type !== current.type) return false;
          current = next;
          paint(dom, current.attrs.id, current.attrs.label);
          return true;
        },
        destroy: off,
      };
    };
  },

  addProseMirrorPlugins() {
    const options = this.options;
    const editor = this.editor;
    const suggest = (key: PluginKey, char: string, kind: 'page' | 'topic' | 'book' | null, allowedPrefixes: string[] | null) =>
      Suggestion<RefChoice, RefChoice>({
        pluginKey: key,
        editor,
        char,
        allowSpaces: true,
        allowedPrefixes,
        items: ({ query }) => {
          // @ finds books, films and recipes; # finds topics; [[ finds anything.
          const all = linkables().filter((e) => !kind || e.kind === kind || (kind === 'book' && (e.kind === 'show' || !!e.recipe)));
          const found: RefChoice[] = matchTitles(query, all, 7).map((entry) => ({ type: 'existing', entry: entry as TitleEntry }));
          const title = query.replace(/\]+$/, '').trim();
          if (kind === 'book') {
            // Quotes from your books, by their words or their book's title.
            for (const quote of matchQuotes(title, allQuotes(), (id) => titleEntry(id)?.title ?? '')) found.push({ type: 'quote', quote });
          }
          // [[ in a page also finds notes on your boards (not inside a note itself).
          if (!kind && title && !editor.view.dom.closest('.board-card, .note-dialog')) {
            const ws = searchWords(title);
            boardNotes()
              .filter((n) => ws.every((w) => fold(n.text).includes(w)))
              .sort((a, b) => b.updated - a.updated)
              .slice(0, 4)
              .forEach((note) => found.push({ type: 'note', note }));
            // …and charts and collection views, to show live.
            for (const embed of matchEmbeds(title, embedChoices(chartItems(), wholeCollections()))) found.push({ type: 'embed', embed });
          }
          if (title && !hasExactTitle(title, all)) {
            found.push({ type: 'new', title, kind: kind ?? 'page' });
            if (kind === 'book') found.push({ type: 'new', title, kind: 'show' });
          }
          return found;
        },
        command: ({ editor, range, props }) => void insertRef(editor, range, props, options),
        render: () => suggestionPopup(),
      });
    return [
      // [[ links to any page or topic; # picks a topic (after a space or at a line start).
      suggest(KEY, '[[', null, null),
      suggest(TOPIC_KEY, '#', 'topic', [' ']),
      // @ picks a book, a film or series, a recipe, or a quote from a book (after a space or at a line start).
      suggest(BOOK_KEY, '@', 'book', [' ']),
    ];
  },
});

async function insertRef(editor: Editor, range: Range, choice: RefChoice, options: RefOptions) {
  if (choice.type === 'quote' || choice.type === 'note' || choice.type === 'embed') {
    const block =
      choice.type === 'quote'
        ? { type: 'bookQuote', attrs: { id: choice.quote.id, book: choice.quote.book, text: choice.quote.text, page: choice.quote.page } }
        : choice.type === 'note'
          ? { type: 'boardNote', attrs: { id: choice.note.id, text: choice.note.text } }
          : { type: 'liveEmbed', attrs: { ref: choice.embed.ref, label: choice.embed.title } };
    // Swallow a closing ]] typed out of habit.
    const after = editor.state.doc.textBetween(range.to, Math.min(range.to + 2, editor.state.doc.content.size), '');
    editor
      .chain()
      .focus()
      .insertContentAt({ from: range.from, to: after.startsWith(']]') ? range.to + 2 : range.to }, [block])
      .run();
    // Carry on typing below the quote, not over it.
    const end = editor.state.selection.to;
    const next = editor.state.doc.resolve(end).nodeAfter;
    if (next?.type.name === 'paragraph') editor.chain().focus().setTextSelection(end + 1).run();
    else editor.chain().focus().insertContentAt(end, { type: 'paragraph' }).setTextSelection(end + 1).run();
    return;
  }
  let id: string;
  let label: string;
  if (choice.type === 'existing') {
    id = choice.entry.id;
    label = choice.entry.title;
  } else {
    // Take the typed text out first, so nothing is left behind while the page is made.
    editor.chain().focus().deleteRange(range).run();
    range = { from: range.from, to: range.from };
    id = choice.kind === 'topic' ? await options.createTopic(choice.title) : choice.kind === 'book' ? await options.createBook(choice.title) : choice.kind === 'show' ? await options.createShow(choice.title) : await options.createPage(choice.title);
    label = choice.title;
  }
  // Swallow a closing ]] typed out of habit.
  const after = editor.state.doc.textBetween(range.to, Math.min(range.to + 2, editor.state.doc.content.size), '');
  const to = after.startsWith(']]') ? range.to + 2 : range.to;
  editor
    .chain()
    .focus()
    .insertContentAt({ from: range.from, to }, [
      { type: 'ref', attrs: { id, label } },
      { type: 'text', text: ' ' },
    ])
    .run();
}

/** The list that appears under [[ : arrow keys, Enter or Tab to pick, Escape to close. */
function suggestionPopup() {
  let el: HTMLDivElement | null = null;
  let props: SuggestionProps<RefChoice, RefChoice> | null = null;
  let selected = 0;

  const draw = () => {
    if (!el || !props) return;
    const items = props.items;
    el.innerHTML = '';
    if (!items.length) {
      const p = document.createElement('p');
      p.className = 'suggest-empty';
      p.textContent = 'Type a title to link to';
      el.append(p);
    }
    items.forEach((item, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'suggest-item';
      b.setAttribute('role', 'option');
      b.setAttribute('aria-selected', String(i === selected));
      const name = document.createElement('span');
      const kind = document.createElement('span');
      kind.className = 'suggest-kind';
      if (item.type === 'new') {
        name.textContent = `${item.kind === 'topic' ? 'New topic' : item.kind === 'book' ? 'New book (Wish list)' : item.kind === 'show' ? 'New film (Want to watch)' : 'New page'}: ${item.title}`;
        kind.textContent = '';
      } else if (item.type === 'note') {
        const on = boardsWith(item.note.id);
        name.textContent = noteTitle(item.note.text);
        kind.textContent = `Note · ${on[0]?.title ?? 'Board'}${on.length > 1 ? ` and ${on.length - 1} more` : ''}`;
      } else if (item.type === 'embed') {
        name.textContent = item.embed.title;
        kind.textContent = `${item.embed.label} · shows live`;
      } else if (item.type === 'quote') {
        name.textContent = `“${quoteSnippet(item.quote.text, 60)}”`;
        kind.textContent = `Quote · ${titleEntry(item.quote.book)?.title ?? 'Book'}`;
      } else {
        name.textContent = item.entry.title;
        kind.textContent = kindLabel(item.entry);
      }
      b.append(name, kind);
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => props?.command(item));
      el!.append(b);
    });
    const rect = props.clientRect?.();
    if (rect) {
      const below = rect.bottom + 6;
      const tooLow = below + el.offsetHeight > window.innerHeight - 8;
      el.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - el.offsetWidth - 8))}px`;
      el.style.top = `${tooLow ? Math.max(8, rect.top - el.offsetHeight - 6) : below}px`;
    }
  };

  return {
    onStart(p: SuggestionProps<RefChoice, RefChoice>) {
      props = p;
      selected = 0;
      el = document.createElement('div');
      el.className = 'suggest';
      el.setAttribute('role', 'listbox');
      el.setAttribute('aria-label', 'Link to');
      document.body.append(el);
      draw();
    },
    onUpdate(p: SuggestionProps<RefChoice, RefChoice>) {
      props = p;
      selected = Math.min(selected, Math.max(0, p.items.length - 1));
      draw();
    },
    onKeyDown({ event }: SuggestionKeyDownProps) {
      if (!props) return false;
      const n = props.items.length;
      if (event.key === 'ArrowDown' && n) {
        selected = (selected + 1) % n;
        draw();
        return true;
      }
      if (event.key === 'ArrowUp' && n) {
        selected = (selected - 1 + n) % n;
        draw();
        return true;
      }
      if ((event.key === 'Enter' || event.key === 'Tab') && n) {
        props.command(props.items[selected]);
        return true;
      }
      if (event.key === 'Escape') {
        el?.remove();
        el = null;
        return true;
      }
      return false;
    },
    onExit() {
      el?.remove();
      el = null;
      props = null;
    },
  };
}
