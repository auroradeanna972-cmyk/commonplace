// A page or note's document as HTML, for showing it without an editor (stickies on a
// board show their text this way until you tap in).

import { generateHTML } from '@tiptap/core';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import StarterKit from '@tiptap/starter-kit';
import { QuoteNode } from './quoteNode';
import { RefNode } from './refNode';
import { NoteBlock } from './noteNode';
import { EmbedBlock } from './embedNode';
import { PictureBlock } from './pictureNode';

const none = async () => '';
const extensions = [
  StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: { openOnClick: false } }),
  TaskList,
  TaskItem.configure({ nested: true }),
  RefNode.configure({ createPage: none, createTopic: none, createBook: none, createShow: none, open: () => undefined }),
  QuoteNode.configure({ open: () => undefined }),
  NoteBlock,
  EmbedBlock,
  PictureBlock,
];

export function docHtml(doc: unknown): string {
  if (!doc || typeof doc !== 'object') return '';
  try {
    return generateHTML(doc as Parameters<typeof generateHTML>[0], extensions);
  } catch {
    return '';
  }
}
