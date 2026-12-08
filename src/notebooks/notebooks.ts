// Notebooks: page order, paper and sizes. Pure, so it's tested without a browser.
// A page keeps its own `order` number (not a list on the notebook), so two devices
// adding pages at once never lose one.

import type { CoverColour, NotebookItem, NotebookStyle, PageItem, PageSize, Paper } from '../db/model';

export const STYLES: { key: NotebookStyle; label: string }[] = [
  { key: 'standard', label: 'Notebook' },
  { key: 'recipe', label: 'Recipe book' },
  { key: 'scrapbook', label: 'Scrapbook' },
  { key: 'album', label: 'Photo album' },
];

export const PAPERS: { key: Paper; label: string }[] = [
  { key: 'lined', label: 'Lined' },
  { key: 'squared', label: 'Squared' },
  { key: 'dotted', label: 'Dotted' },
  { key: 'blank', label: 'Blank' },
];

export const SIZES: { key: PageSize; label: string }[] = [
  { key: 'a4', label: 'A4' },
  { key: 'a5', label: 'A5' },
  { key: 'endless', label: 'Endless' },
];

export const COVERS: { key: CoverColour; label: string }[] = [
  { key: 'violet', label: 'Violet' },
  { key: 'apricot', label: 'Apricot' },
  { key: 'sage', label: 'Sage' },
  { key: 'rose', label: 'Rose' },
  { key: 'sky', label: 'Sky' },
];

/** Paper at 96 px per inch: 1 mm = 3.78 px. Every device lays a page out at this size, then scales it to fit. */
export const MM = 96 / 25.4;
export const SHEET: Record<PageSize, { width: number; height: number | null }> = {
  a4: { width: Math.round(210 * MM), height: Math.round(297 * MM) }, // 794 × 1123
  a5: { width: Math.round(148 * MM), height: Math.round(210 * MM) }, // 559 × 794
  endless: { width: Math.round(210 * MM), height: null }, // A4 width, grows as you fill it
};

/** The notebook's pages in order (ties by when they were made). */
export function pagesIn(pages: PageItem[], notebookId: string): PageItem[] {
  return pages
    .filter((p) => p.notebook === notebookId && !p.deleted)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.created - b.created);
}

/** A position between two neighbours (either may be missing). */
export function orderBetween(before?: number, after?: number): number {
  if (before === undefined && after === undefined) return 1;
  if (before === undefined) return after! - 1;
  if (after === undefined) return before + 1;
  return (before + after) / 2;
}

/** The order for a page moved to position `to` in `pages` (already in order). */
export function orderForMove(pages: PageItem[], from: number, to: number): number {
  const rest = pages.filter((_, i) => i !== from);
  return orderBetween(rest[to - 1]?.order, rest[to]?.order);
}

/** The order for a new page at the end. */
export function orderAtEnd(pages: PageItem[]): number {
  return orderBetween(pages[pages.length - 1]?.order);
}

export function paperOf(page: PageItem, notebook: NotebookItem | undefined): Paper {
  return page.paper ?? notebook?.paper ?? 'lined';
}

export function sizeOf(page: PageItem, notebook: NotebookItem | undefined): PageSize {
  return page.size ?? notebook?.size ?? 'a4';
}

/** "Untitled" pages in a notebook are named by their place: "Page 3". */
export function pageLabel(page: PageItem, index: number): string {
  return page.title.trim() || `Page ${index + 1}`;
}

export function pageCount(n: number): string {
  return n === 0 ? 'No pages yet' : n === 1 ? '1 page' : `${n} pages`;
}

/** The notebooks kept for a book, oldest first. */
export function notebooksFor<T extends { book?: string | null; created: number; deleted: boolean }>(notebooks: T[], bookId: string): T[] {
  return notebooks.filter((n) => n.book === bookId && !n.deleted).sort((a, b) => a.created - b.created);
}
