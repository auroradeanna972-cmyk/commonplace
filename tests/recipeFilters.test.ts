import { describe, expect, it } from 'vitest';
import type { PageItem } from '../src/db/model';
import { emptyRecipe, parseIngredients } from '../src/recipes/recipes';
import { filterRecipes, filterWords, hasIngredients, NO_FILTER, recipePages, recipesFromBook, recipeTopics, type RecipePage } from '../src/recipes/recipeFilters';

// Made-up sample recipes only.
let n = 0;
function recipe(title: string, ingredients: string, opts: { topics?: string[]; prep?: number; cook?: number; book?: string } = {}): PageItem {
  const r = emptyRecipe();
  r.groups = [{ id: 'g', title: '', items: parseIngredients(ingredients) }];
  r.prepMins = opts.prep ?? null;
  r.cookMins = opts.cook ?? null;
  r.book = opts.book ?? null;
  return { id: `p${++n}`, kind: 'page', created: 0, updated: 0, deleted: false, source: 'app', refs: [], title, day: null, doc: null, text: '', topics: opts.topics ?? [], links: [], recipe: r };
}

const plain: PageItem = { ...recipe('Plain page', ''), recipe: undefined };
const soup = recipe('Courgette soup', '2 courgettes\n1 onion, chopped\n500 ml stock', { topics: ['t-soup'], prep: 10, cook: 20 });
const tart = recipe('Feta tart', '1 sheet puff pastry\n200 g feta\n1 courgette, sliced', { topics: ['t-bake'], prep: 15, cook: 35, book: 'b1' });
const salad = recipe('Bean salad', '400 g tin butter beans\n1 red onion', { topics: ['t-soup', 't-quick'] });
const gone = { ...recipe('Old one', '1 courgette', { book: 'b1' }), deleted: true };
const all = [plain, soup, tart, salad, gone];

describe('recipe filters', () => {
  it('keeps only recipe pages that are not deleted', () => {
    expect(recipePages(all).map((p) => p.title)).toEqual(['Courgette soup', 'Feta tart', 'Bean salad']);
  });

  it('sorts by name with no filter', () => {
    expect(filterRecipes(all, NO_FILTER).map((p) => p.title)).toEqual(['Bean salad', 'Courgette soup', 'Feta tart']);
  });

  it('finds an ingredient by its plain form', () => {
    expect(filterRecipes(all, { ...NO_FILTER, ingredient: 'courgette' }).map((p) => p.title)).toEqual(['Courgette soup', 'Feta tart']);
    expect(filterRecipes(all, { ...NO_FILTER, ingredient: 'Onions' }).map((p) => p.title)).toEqual(['Bean salad', 'Courgette soup']);
  });

  it('needs every ingredient asked for, and all of each one\'s words in one line', () => {
    expect(filterRecipes(all, { ...NO_FILTER, ingredient: 'courgette, feta' }).map((p) => p.title)).toEqual(['Feta tart']);
    expect(hasIngredients(salad as RecipePage, 'red onion')).toBe(true);
    expect(hasIngredients(soup as RecipePage, 'red onion')).toBe(false);
    expect(hasIngredients(soup as RecipePage, ' , ')).toBe(true);
  });

  it('filters by topic', () => {
    expect(filterRecipes(all, { ...NO_FILTER, topic: 't-soup' }).map((p) => p.title)).toEqual(['Bean salad', 'Courgette soup']);
  });

  it('filters by total time, leaving out recipes with no time', () => {
    expect(filterRecipes(all, { ...NO_FILTER, maxMins: 30 }).map((p) => p.title)).toEqual(['Courgette soup']);
    expect(filterRecipes(all, { ...NO_FILTER, maxMins: 60 }).map((p) => p.title)).toEqual(['Courgette soup', 'Feta tart']);
  });

  it('lists a cookbook\'s recipes', () => {
    expect(recipesFromBook(all, 'b1').map((p) => p.title)).toEqual(['Feta tart']);
  });

  it('counts topics, most used first', () => {
    expect(recipeTopics(recipePages(all))[0]).toEqual({ id: 't-soup', count: 2 });
  });

  it('says what it shows', () => {
    expect(filterWords(2, { topic: null, ingredient: ' courgette ', maxMins: 30 }, 'Soups')).toBe('2 recipes in Soups with courgette, under 30 min');
    expect(filterWords(1, NO_FILTER)).toBe('1 recipe');
  });
});
