// On a cookbook's page in the Library: the recipes you've taken from it, with their page numbers.

import { useLive } from '../app/context';
import { recipesFromBook, type RecipePage } from './recipeFilters';

/** The recipes from a book (for its page, and to leave them out of its "Mentioned in"). */
export function useBookRecipes(bookId: string): RecipePage[] | undefined {
  return useLive(async (s) => recipesFromBook(await s.all('page'), bookId), [bookId]);
}

export function BookRecipes({ recipes }: { recipes: RecipePage[] | undefined }) {
  if (!recipes?.length) return null;
  return (
    <section class="card book-recipes" aria-labelledby="book-recipes-h">
      <div class="card-head">
        <h2 id="book-recipes-h">Recipes from this book</h2>
        <a class="link-btn" href="#/recipes">
          All recipes
        </a>
      </div>
      <ul>
        {recipes.map((r) => (
          <li key={r.id}>
            <a href={`#/page/${encodeURIComponent(r.id)}`}>
              <span>{r.title.trim() || 'Untitled recipe'}</span>
              {r.recipe.bookPage.trim() && <span class="caption">Page {r.recipe.bookPage.trim()}</span>}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
