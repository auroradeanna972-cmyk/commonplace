// Every recipe from every recipe book in one place: find one by topic, by what's in it
// ("has courgette") or by how long it takes, shown as photo cards or a list.

import { useEffect, useState } from 'preact/hooks';
import { useLive } from '../app/context';
import { setSection } from '../app/router';
import { NotebookTabs } from '../boards/BoardsScreen';
import { titleEntry } from '../pages/titles';
import { filterRecipes, filterWords, NO_FILTER, recipePages, recipeTopics, TIME_CHOICES, type RecipeFilter, type RecipePage } from './recipeFilters';
import { minutesText, servesText, totalMinutes } from './recipes';
import './recipes.css';

// Kept while the app is open, so coming back from a recipe finds the same list.
let kept: RecipeFilter = NO_FILTER;
const LAYOUT_KEY = 'commonplace:recipes-layout';

export function RecipesScreen() {
  useEffect(() => {
    setSection('notebooks');
    return () => setSection(null);
  }, []);
  const data = useLive(async (s) => {
    const recipes = recipePages(await s.all('page'));
    const mains = recipes.map((r) => r.recipe.photos[0]).filter(Boolean);
    const pics = await Promise.all(mains.map((id) => s.get<'picture'>(id)));
    const photo = new Map(pics.filter((p) => p && p.kind === 'picture' && !p.deleted).map((p) => [p!.id, p!.data]));
    const books = new Map((await s.all('book')).filter((b) => !b.deleted).map((b) => [b.id, b.title.trim() || 'Untitled']));
    return { recipes, photo, books };
  }, []);
  const [f, setF] = useState<RecipeFilter>(kept);
  const [layout, setLayout] = useState<'cards' | 'list'>(() => (localStorage.getItem(LAYOUT_KEY) === 'list' ? 'list' : 'cards'));
  const set = (next: Partial<RecipeFilter>) => {
    kept = { ...f, ...next };
    setF(kept);
  };
  const choose = (l: 'cards' | 'list') => {
    setLayout(l);
    localStorage.setItem(LAYOUT_KEY, l);
  };

  if (!data) return null;
  const topics = recipeTopics(data.recipes)
    .map((t) => ({ ...t, name: titleEntry(t.id)?.title }))
    .filter((t): t is { id: string; count: number; name: string } => !!t.name);
  // A topic that has since been deleted no longer filters.
  const filter = f.topic && !topics.some((t) => t.id === f.topic) ? { ...f, topic: null } : f;
  const shown = filterRecipes(data.recipes, filter);
  const filtering = filter.topic !== null || filter.maxMins !== null || !!filter.ingredient.trim();

  return (
    <div class="page-wrap recipes-wrap">
      <header class="screen-head day-head">
        <h1>Recipes</h1>
        <NotebookTabs current="recipes" />
      </header>

      {!data.recipes.length ? (
        <div class="card empty">
          <h2>No recipes yet</h2>
          <p>Recipes live in recipe books. Make a notebook with the Recipe book style, then add a recipe to it: they all gather here, to find by topic, by what's in them or by how long they take.</p>
          <p>
            <a href="#/notebooks">Go to Notebooks</a>
          </p>
        </div>
      ) : (
        <>
          <section class="card recipe-filters" aria-label="Find a recipe">
            <label class="recipe-filter-has">
              <span class="label">Has</span>
              <input
                class="field"
                type="search"
                value={f.ingredient}
                placeholder="courgette, feta"
                aria-label="Ingredients it has, separated by commas"
                onInput={(e) => set({ ingredient: (e.target as HTMLInputElement).value })}
              />
            </label>
            <div class="chip-row" role="group" aria-label="How long it takes">
              <button type="button" class="chip" aria-pressed={f.maxMins === null} onClick={() => set({ maxMins: null })}>
                Any time
              </button>
              {TIME_CHOICES.map((m) => (
                <button key={m} type="button" class="chip" aria-pressed={f.maxMins === m} onClick={() => set({ maxMins: f.maxMins === m ? null : m })}>
                  Under {minutesText(m)}
                </button>
              ))}
            </div>
            {!!topics.length && (
              <div class="chip-row" role="group" aria-label="Topic">
                <button type="button" class="chip" aria-pressed={filter.topic === null} onClick={() => set({ topic: null })}>
                  All topics
                </button>
                {topics.map((t) => (
                  <button key={t.id} type="button" class="chip" aria-pressed={filter.topic === t.id} onClick={() => set({ topic: filter.topic === t.id ? null : t.id })}>
                    {t.name} <span class="chip-count">{t.count}</span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <div class="recipes-bar">
            <p class="caption" role="status">
              {filterWords(shown.length, filter, topics.find((t) => t.id === filter.topic)?.name)}
              {filter.maxMins !== null && ' (recipes with no times are left out)'}
            </p>
            <div class="segmented" role="group" aria-label="Show as">
              <button type="button" aria-pressed={layout === 'cards'} onClick={() => choose('cards')}>
                Cards
              </button>
              <button type="button" aria-pressed={layout === 'list'} onClick={() => choose('list')}>
                List
              </button>
            </div>
          </div>

          {!shown.length && (
            <div class="card empty">
              <p>No recipes match all of that.</p>
              {filtering && (
                <button type="button" class="btn" onClick={() => set(NO_FILTER)}>
                  Show all recipes
                </button>
              )}
            </div>
          )}

          {layout === 'cards' ? (
            <ul class="recipe-cards">
              {shown.map((r) => (
                <li key={r.id}>
                  <a class="recipe-tile" href={`#/page/${encodeURIComponent(r.id)}`}>
                    {data.photo.get(r.recipe.photos[0]) ? (
                      <img src={data.photo.get(r.recipe.photos[0])} alt="" loading="lazy" />
                    ) : (
                      <span class="recipe-tile-blank" aria-hidden="true">
                        {(r.title.trim() || '?')[0].toLocaleUpperCase('en-GB')}
                      </span>
                    )}
                    <span class="recipe-tile-name">{r.title.trim() || 'Untitled recipe'}</span>
                    <span class="caption">{detail(r, data.books)}</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <ul class="card recipe-list">
              {shown.map((r) => (
                <li key={r.id}>
                  <a href={`#/page/${encodeURIComponent(r.id)}`}>
                    <span class="recipe-tile-name">{r.title.trim() || 'Untitled recipe'}</span>
                    <span class="caption">{detail(r, data.books, true)}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

/** "30 min · Serves 4", with the cookbook in the list. */
function detail(r: RecipePage, books: Map<string, string>, withBook = false): string {
  const mins = totalMinutes(r.recipe);
  const book = r.recipe.book ? books.get(r.recipe.book) : undefined;
  return [mins ? minutesText(mins) : '', r.recipe.serves ? servesText(r.recipe) : '', withBook && book ? book : ''].filter(Boolean).join(' · ');
}
