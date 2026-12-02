// Where a topic sits: every path through its parents, plus the chapters that list it.
// A topic can have several parents, so there's never one path to remember.

import type { Chapter } from '../db/model';

export interface TopicNode {
  id: string;
  title: string;
  parents: string[];
}

export type TopicIndex = Map<string, TopicNode>;

export function indexTopics(topics: TopicNode[]): TopicIndex {
  return new Map(topics.map((t) => [t.id, t]));
}

/**
 * Every route from a top-level topic down to this topic's parent, as titles,
 * e.g. [['Science', 'Social science'], ['Chapter 1']]. Loops are cut off.
 */
export function pathsTo(id: string, index: TopicIndex, limit = 8): string[][] {
  const out: string[][] = [];
  const walk = (cur: string, trail: string[], seen: Set<string>) => {
    if (out.length >= limit) return;
    const node = index.get(cur);
    const parents = (node?.parents ?? []).filter((p) => index.has(p) && !seen.has(p));
    if (!parents.length) {
      if (trail.length) out.push([...trail].reverse());
      return;
    }
    for (const p of parents) walk(p, [...trail, index.get(p)!.title], new Set(seen).add(p));
  };
  walk(id, [], new Set([id]));
  return out;
}

/** Each place a topic sits, as text: "Science › Social science", "Chapter: Brain box". */
export function placesOf(id: string, index: TopicIndex, chapters: Chapter[] = []): string[] {
  const paths = pathsTo(id, index).map((p) => p.join(' › '));
  const inChapters = chapters.filter((c) => c.topics.includes(id)).map((c) => `Chapter: ${c.name}`);
  return [...paths, ...inChapters];
}

/** Whether making `parent` a parent of `child` would loop back on itself. */
export function wouldLoop(child: string, parent: string, index: TopicIndex): boolean {
  if (child === parent) return true;
  const stack = [parent];
  const seen = new Set<string>();
  while (stack.length) {
    const cur = stack.pop()!;
    if (cur === child) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    stack.push(...(index.get(cur)?.parents ?? []));
  }
  return false;
}

/** Topics listed directly under this one. */
export function childrenOf(id: string, topics: TopicNode[]): TopicNode[] {
  return topics.filter((t) => t.parents.includes(id)).sort((a, b) => a.title.localeCompare(b.title, 'en-GB'));
}

export interface TopicCount {
  pages: number;
  topics: number; // sub-topics
}

/** How many pages and sub-topics point at each topic. */
export function countUses(topicIds: Set<string>, items: { kind: string; refs: string[] }[]): Map<string, TopicCount> {
  const counts = new Map<string, TopicCount>();
  for (const id of topicIds) counts.set(id, { pages: 0, topics: 0 });
  for (const item of items) {
    for (const r of item.refs) {
      const c = counts.get(r);
      if (!c) continue;
      if (item.kind === 'page') c.pages++;
      else if (item.kind === 'topic') c.topics++;
    }
  }
  return counts;
}

/** Group titles under their first letter for A to Z ('#' for numbers and symbols). */
export function byLetter<T extends { title: string }>(items: T[]): [string, T[]][] {
  const groups = new Map<string, T[]>();
  const sorted = [...items].sort((a, b) => a.title.localeCompare(b.title, 'en-GB', { sensitivity: 'base' }));
  for (const item of sorted) {
    const first = item.title
      .trim()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .charAt(0)
      .toLocaleUpperCase('en-GB');
    const key = /[A-Z]/.test(first) ? first : '#';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }
  return [...groups.entries()].sort(([a], [b]) => (a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b)));
}
