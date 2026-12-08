// Every page's and topic's current title, kept in memory so links always show the
// latest name (renaming a page renames every link to it) and suggestions are instant.

import { dayTitle, type ChartItem, type CollectionItem, type Item, type NoteItem, type QuoteItem } from '../db/model';
import type { Store } from '../db/store';
import type { Linkable } from './links';
import { noteTitle } from '../boards/boards';

export interface TitleEntry extends Linkable {
  deleted: boolean;
  updated: number;
}

const entries = new Map<string, TitleEntry>();
const listeners = new Set<() => void>();

export function titleFor(item: Item): string {
  if (item.kind === 'contents') return 'Contents';
  if (item.kind === 'ink') return 'Handwriting';
  if (item.kind === 'cover') return 'Cover';
  if (item.kind === 'picture') return 'Picture';
  if (item.kind === 'food') return item.name.trim() || 'Food';
  if (item.kind === 'template') return item.name.trim() || 'Template';
  if (item.kind === 'quote') return 'Quote';
  if (item.kind === 'note') return noteTitle(item.text);
  if (item.kind === 'page' && item.day) return dayTitle(item.day);
  return item.title.trim() || 'Untitled';
}

const quotes = new Map<string, QuoteItem>();
/** Boards and notes aren't linkable yet, but links to where they are still need to know them. */
const places = new Map<string, Place>();
type Place = 'board' | 'note' | 'collection' | 'record';
const collections = new Map<string, TitleEntry>();
const collectionItems = new Map<string, CollectionItem>(); // whole, for their views (live embeds)
const charts = new Map<string, ChartItem>();
const boards = new Map<string, TitleEntry>();
const boardItems = new Map<string, Set<string>>();
const notes = new Map<string, NoteItem>();

/** 'board', 'note', 'collection' or 'record' for those ids (their address); anything else is in titleEntry. */
export function placeKind(id: string): Place | undefined {
  return places.get(id);
}

function put(item: Item) {
  if (item.kind === 'chart') {
    if (item.deleted) charts.delete(item.id);
    else charts.set(item.id, item);
    return;
  }
  if (item.kind === 'collection') {
    if (item.deleted) {
      places.delete(item.id);
      collections.delete(item.id);
      collectionItems.delete(item.id);
    } else {
      collectionItems.set(item.id, item);
      places.set(item.id, 'collection');
      collections.set(item.id, { id: item.id, kind: 'collection', title: item.title.trim() || 'Untitled collection', deleted: false, updated: item.updated });
    }
    return;
  }
  if (item.kind === 'record') {
    if (item.deleted) places.delete(item.id);
    else places.set(item.id, 'record');
  }
  if (item.kind === 'quote') {
    quotes.set(item.id, item);
    return;
  }
  if (item.kind === 'board' || item.kind === 'note') {
    if (item.deleted) places.delete(item.id);
    else places.set(item.id, item.kind);
    if (item.kind === 'board') {
      if (item.deleted) {
        boards.delete(item.id);
        boardItems.delete(item.id);
      } else {
        boards.set(item.id, { id: item.id, kind: 'board', title: item.title.trim() || 'Untitled board', deleted: false, updated: item.updated });
        boardItems.set(item.id, new Set(item.cards.map((c) => c.item)));
      }
    } else if (item.deleted) notes.delete(item.id);
    else notes.set(item.id, item);
    return;
  }
  if (item.kind === 'contents' || item.kind === 'notebook' || item.kind === 'ink' || item.kind === 'cover' || item.kind === 'picture' || item.kind === 'food' || item.kind === 'template') return; // not linkable (yet)
  entries.set(item.id, {
    id: item.id,
    kind: item.kind,
    title: titleFor(item),
    aliases: item.kind === 'topic' ? item.aliases : item.kind === 'book' ? item.authors : [],
    day: item.kind === 'page' ? item.day : null,
    ...(item.kind === 'show' ? { format: item.format } : {}),
    ...(item.kind === 'page' && item.recipe ? { recipe: true } : {}),
    ...(item.kind === 'record' ? { collection: item.collection } : {}),
    deleted: item.deleted,
    updated: item.updated,
  });
}

export async function loadTitles(store: Store): Promise<void> {
  (await store.all(undefined, true)).forEach(put);
  store.subscribe((items) => {
    items.forEach(put);
    if (items.some((i) => i.kind !== 'ink')) listeners.forEach((fn) => fn()); // handwriting has no title
  });
}

export function titleEntry(id: string): TitleEntry | undefined {
  return entries.get(id);
}

/** Pages and topics that can be linked to (day pages included, deleted ones not). */
export function linkables(): TitleEntry[] {
  return [...entries.values()].filter((e) => !e.deleted);
}

/** Boards, for Jump to (they aren't linked from pages). */
export function boardEntries(): TitleEntry[] {
  return [...boards.values()];
}

/** Collections, for Jump to. */
export function collectionEntries(): TitleEntry[] {
  return [...collections.values()];
}

/** A collection's name (records say which collection they're in). */
export function collectionTitle(id: string | undefined): string | undefined {
  return id ? collections.get(id)?.title : undefined;
}

/** Charts that haven't been deleted (for live embeds). */
export function chartItems(): ChartItem[] {
  return [...charts.values()];
}

export function chartItem(id: string): ChartItem | undefined {
  return charts.get(id);
}

/** Collections that haven't been deleted, whole (for their views). */
export function wholeCollections(): CollectionItem[] {
  return [...collectionItems.values()];
}

export function collectionItem(id: string): CollectionItem | undefined {
  return collectionItems.get(id);
}

/** A board note's latest writing (for note blocks in pages). */
export function noteEntry(id: string): NoteItem | undefined {
  return notes.get(id);
}

/** The boards a card's item sits on. */
export function boardsWith(id: string): TitleEntry[] {
  return [...boards.values()].filter((b) => boardItems.get(b.id)?.has(id));
}

/** Notes with writing that sit on at least one board. */
export function boardNotes(): NoteItem[] {
  return [...notes.values()].filter((n) => n.text.trim() && boardsWith(n.id).length);
}

/** What to call an entry in lists and suggestions. */
export function kindLabel(e: { kind: Linkable['kind']; day?: string | null; format?: 'film' | 'series'; collection?: string; recipe?: boolean }): string {
  if (e.recipe) return 'Recipe';
  if (e.kind === 'record') return collectionTitle(e.collection) ?? 'Record';
  if (e.kind === 'collection') return 'Collection';
  if (e.kind === 'show') return e.format === 'series' ? 'Series' : 'Film';
  if (e.kind === 'board') return 'Board';
  return e.kind === 'topic' ? 'Topic' : e.kind === 'book' ? 'Book' : e.day ? 'Day' : 'Page';
}

/** A quote, kept up to date like titles (so quotes pulled into notes show their latest words). */
export function quoteEntry(id: string): QuoteItem | undefined {
  return quotes.get(id);
}

/** Every quote that hasn't been deleted. */
export function allQuotes(): QuoteItem[] {
  return [...quotes.values()].filter((q) => !q.deleted);
}

export function onTitles(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
