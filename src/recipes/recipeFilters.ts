// Finding a recipe among all of them: by topic, by what's in it, by how long it takes,
// or by the cookbook it came from. Kept apart from the screen so it can be tested.

import type { PageItem } from '../db/model';
import { wordsOf } from './nutrition';
import { minutesText, totalMinutes } from './recipes';

export type RecipePage = PageItem & { recipe: NonNullable<PageItem['recipe']> };

export interface RecipeFilter {
  /** A topic id, or null for any. */
  topic: string | null;
  /** Ingredients to look for, separated by commas: "courgette, feta". Every one must be in it. */
  ingredient: string;
  /** Only recipes that take this long or less (prep and cook together); null for any. */
  maxMins: number | null;
}

export const NO_FILTER: RecipeFilter = { topic: null, ingredient: '', maxMins: null };

/** The time choices: "Under 15 min" and so on. */
export const TIME_CHOICES = [15, 30, 45, 60, 90];

/** Pages that are recipes and haven't been deleted. */
export function recipePages(pages: PageItem[]): RecipePage[] {
  return pages.filter((p): p is RecipePage => !p.deleted && !!p.recipe);
}

/** Each word of each ingredient asked for must be in one of the recipe's ingredient lines. */
export function hasIngredients(page: RecipePage, query: string): boolean {
  const wanted = query
    .split(/[,;]+/)
    .map((q) => wordsOf(q))
    .filter((ws) => ws.length);
  if (!wanted.length) return true;
  const lines = page.recipe.groups.flatMap((g) => g.items.map((i) => new Set(wordsOf(`${i.name} ${i.note}`))));
  return wanted.every((ws) => lines.some((line) => ws.every((w) => line.has(w))));
}

export function matchesFilter(page: RecipePage, f: RecipeFilter): boolean {
  if (f.topic && !page.topics.includes(f.topic)) return false;
  if (f.maxMins !== null) {
    const mins = totalMinutes(page.recipe);
    if (mins === null || mins > f.maxMins) return false;
  }
  return hasIngredients(page, f.ingredient);
}

const byTitle = (a: RecipePage, b: RecipePage) => (a.title.trim() || 'Untitled').localeCompare(b.title.trim() || 'Untitled', 'en-GB', { sensitivity: 'base' });

/** The recipes that match, by name. */
export function filterRecipes(pages: PageItem[], f: RecipeFilter): RecipePage[] {
  return recipePages(pages)
    .filter((p) => matchesFilter(p, f))
    .sort(byTitle);
}

/** Recipes taken from a cookbook in the Library, by name. */
export function recipesFromBook(pages: PageItem[], bookId: string): RecipePage[] {
  return recipePages(pages)
    .filter((p) => p.recipe.book === bookId)
    .sort(byTitle);
}

/** Topics used on recipes, most used first, for the topic filter. */
export function recipeTopics(recipes: RecipePage[]): { id: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const r of recipes) for (const t of r.topics) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count);
}

/** What the filter is showing, in words: "3 recipes with courgette, under 30 min". */
export function filterWords(count: number, f: RecipeFilter, topicName?: string): string {
  const parts = [count === 1 ? '1 recipe' : `${count} recipes`];
  if (topicName) parts[0] += ` in ${topicName}`;
  if (f.ingredient.trim()) parts[0] += ` with ${f.ingredient.trim()}`;
  if (f.maxMins !== null) parts.push(`under ${minutesText(f.maxMins)}`);
  return parts.join(', ');
}
