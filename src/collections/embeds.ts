// Live charts and views, put into pages and onto boards. A chart is found by its id;
// a view isn't an item of its own, so it's 'view:<collection id>:<view id>'.
// Pure, so it's tested with made-up collections and charts.

import type { ChartItem, CollectionItem, CollectionProp } from '../db/model';
import { fold, words } from '../search/search';
import { BOOK_FIELDS, BOOKS, chartTitle, FILM_FIELDS, FILMS } from './charts';
import { viewsOf } from './views';

export type Embed = { kind: 'chart'; id: string } | { kind: 'view'; collection: string; view: string };

export function viewRef(collection: string, view: string): string {
  return `view:${collection}:${view}`;
}

export function isViewRef(ref: string): boolean {
  return ref.startsWith('view:');
}

/** What a reference points at: a view ('view:<collection>:<view>') or a chart (anything else). */
export function parseEmbed(ref: string): Embed {
  if (isViewRef(ref)) {
    const [, collection = '', view = ''] = ref.split(':');
    return { kind: 'view', collection, view };
  }
  return { kind: 'chart', id: ref };
}

/** A chart's source: its name and fields (for its title), or null when its collection has gone. */
export function sourceInfo(source: string, collection: (id: string) => CollectionItem | undefined): { name: string; fields: CollectionProp[] } | null {
  if (source === BOOKS) return { name: 'Books', fields: BOOK_FIELDS };
  if (source === FILMS) return { name: 'Films and series', fields: FILM_FIELDS };
  const col = collection(source);
  if (!col || col.deleted) return null;
  return { name: col.title.trim() || 'Untitled collection', fields: col.props.filter((p) => p.type !== 'photo' && p.type !== 'url') };
}

export interface EmbedChoice {
  ref: string;
  kind: 'chart' | 'view';
  title: string; // "Places by Type", "Places · Favourites"
  label: string; // "Chart · Places", "View · Table"
  updated: number;
}

const LAYOUT_WORDS: Record<string, string> = { table: 'table', list: 'list', gallery: 'gallery', board: 'board', calendar: 'calendar', shelf: 'shelf' };

/** Every chart and view that can be put in a page or on a board, newest first. */
export function embedChoices(charts: ChartItem[], collections: CollectionItem[]): EmbedChoice[] {
  const byId = new Map(collections.map((c) => [c.id, c]));
  const out: EmbedChoice[] = [];
  for (const c of charts) {
    if (c.deleted) continue;
    const src = sourceInfo(c.source, (id) => byId.get(id));
    if (!src) continue;
    out.push({ ref: c.id, kind: 'chart', title: chartTitle(c, src), label: `Chart · ${src.name}`, updated: c.updated });
  }
  for (const col of collections) {
    if (col.deleted) continue;
    const name = col.title.trim() || 'Untitled collection';
    for (const v of viewsOf(col)) out.push({ ref: viewRef(col.id, v.id), kind: 'view', title: `${name} · ${v.name}`, label: `View · ${LAYOUT_WORDS[v.layout] ?? 'table'}`, updated: col.updated });
  }
  return out.sort((a, b) => b.updated - a.updated);
}

/** Charts and views whose title or label has every typed word (ignoring capitals and accents). */
export function matchEmbeds(query: string, choices: EmbedChoice[], max = 4): EmbedChoice[] {
  const ws = words(query.replace(/\]+$/, ''));
  if (!ws.length) return [];
  return choices.filter((c) => ws.every((w) => fold(`${c.title} ${c.label} ${c.kind}`).includes(w))).slice(0, max);
}

/** Where opening an embed goes: a chart to its collection (or Your reading or Your watching), a view to its collection. */
export function embedHref(embed: Embed, chartSource: (id: string) => string | undefined): string | null {
  if (embed.kind === 'view') return `#/collection/${encodeURIComponent(embed.collection)}`;
  const source = chartSource(embed.id);
  if (!source) return null;
  if (source === BOOKS) return '#/reading';
  if (source === FILMS) return '#/watching';
  return `#/collection/${encodeURIComponent(source)}`;
}
