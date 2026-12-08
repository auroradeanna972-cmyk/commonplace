// The typed-page editor (TipTap): headings, lists, checklists, quotes, [[links]],
// # topics and @ books (and quotes from them).
// It reports changes; saving is up to the screen that holds it.

import { Editor } from '@tiptap/core';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import { Placeholder } from '@tiptap/extensions';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useRef } from 'preact/hooks';
import { linksIn } from './links';
import { RefNode } from './refNode';
import { QuoteNode } from './quoteNode';
import { NoteBlock } from './noteNode';
import { EmbedBlock } from './embedNode';
import { PictureBlock } from './pictureNode';
import { render } from 'preact';
import { LiveEmbed } from '../collections/LiveEmbed';
import { StoreContext, useStore } from '../app/context';
import { newBook } from '../library/library';
import { newShow } from '../media/media';
import { drawPagePicture, forgetPagePicture } from '../capture/PagePicture';

export interface EditorChange {
  doc: unknown;
  text: string;
  links: string[];
}

interface Props {
  doc: unknown | null;
  placeholder: string;
  onChange: (change: EditorChange) => void;
  createPage: (title: string) => Promise<string>;
  createTopic: (title: string) => Promise<string>;
  open: (id: string) => void;
  autofocus?: boolean;
  label: string;
}

/** The editor living in each `.editor` element, so the ink layer can pause typing while the pen is near. */
const editors = new WeakMap<Element, Editor>();

export function editorIn(el: Element): Editor | undefined {
  return editors.get(el);
}

/** Give each page its own `key` so a different page gets a fresh editor. */
export function PageEditor(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const store = useStore();
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    const editor = new Editor({
      element: host.current!,
      content: (props.doc as object | null) ?? '',
      autofocus: props.autofocus ? 'end' : false,
      // On a notebook sheet whose text is locked for the pen, start locked too.
      editable: (host.current!.closest('.ink-host') as HTMLElement | null)?.dataset.typing !== 'off',
      editorProps: { attributes: { class: 'prose', 'aria-label': props.label, spellcheck: 'true', lang: 'en-GB' } },
      extensions: [
        StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: { openOnClick: false, autolink: true } }),
        TaskList,
        TaskItem.configure({ nested: true }),
        Placeholder.configure({ placeholder: props.placeholder }),
        RefNode.configure({
          createPage: (t) => latest.current.createPage(t),
          createTopic: (t) => latest.current.createTopic(t),
          createBook: async (t) => (await store.create('book', newBook(t, [], 'wish'))).id,
          createShow: async (t) => (await store.create('show', newShow(t))).id,
          open: (id) => latest.current.open(id),
        }),
        QuoteNode.configure({ open: (id) => latest.current.open(id) }),
        NoteBlock,
        EmbedBlock.configure({
          draw: (dom, ref) => {
            render(
              <StoreContext.Provider value={store}>
                <LiveEmbed refId={ref} place="page" />
              </StoreContext.Provider>,
              dom,
            );
            return () => render(null, dom);
          },
        }),
        PictureBlock.configure({ draw: drawPagePicture(store), removed: forgetPagePicture(store) }),
      ],
      onUpdate: ({ editor }) => {
        const doc = editor.getJSON();
        latest.current.onChange({ doc, text: editor.getText({ blockSeparator: '\n' }), links: linksIn(doc) });
      },
    });
    editors.set(host.current!, editor);
    return () => {
      editors.delete(host.current!);
      editor.destroy();
    };
  }, []);

  return <div class="editor" ref={host} />;
}
