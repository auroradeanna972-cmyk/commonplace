// A recipe's nutrition as a UK label: per serving and per 100 g. Under it, each
// ingredient's match and weight, which you can change, and what couldn't be counted.

import { useState } from 'preact/hooks';
import type { Ingredient, PageItem } from '../db/model';
import type { Store } from '../db/store';
import { useLive, useStore } from '../app/context';
import { FoodPicker } from './FoodPicker';
import { ingredientText } from './recipes';
import { gapWords, LABEL_ROWS, labelValue, nutritionOf, OFF_CREDIT, ownFood, readValue, UK_CREDIT, ukFood, weightText, type Food, type Line } from './nutrition';
import { UK_FOODS } from './ukFoods';

const UK = UK_FOODS.map(ukFood);

let queue: Promise<void> = Promise.resolve();

/**
 * Changes one ingredient line of a recipe page (its food or weight). One at a time: leaving
 * a weight box by tapping another line's button sends two changes at once.
 */
function setIngredient(store: Store, pageId: string, id: string, change: Partial<Ingredient>): Promise<void> {
  queue = queue
    .then(async () => {
      const p = await store.get<'page'>(pageId);
      if (!p?.recipe) return;
      const groups = p.recipe.groups.map((g) => ({ ...g, items: g.items.map((i) => (i.id === id ? { ...i, ...change } : i)) }));
      await store.update<'page'>(pageId, { recipe: { ...p.recipe, groups } });
    })
    .catch(() => undefined);
  return queue;
}

export function NutritionCard({ page }: { page: PageItem }) {
  const store = useStore();
  const mine = useLive((s) => s.all('food'), []);
  const [checking, setChecking] = useState(false);
  const r = page.recipe!;
  if (!mine) return null;
  const own = mine.map(ownFood);
  const fromOff = new Set(mine.filter((f) => f.from === 'openfoodfacts').map((f) => f.id));
  const foods: Food[] = [...own, ...UK];
  const n = nutritionOf(r, foods);
  const anyLines = n.lines.length > 0;
  const usesOff = n.lines.some((l) => l.status === 'counted' && !!l.food && fromOff.has(l.food.id));
  const set = (id: string, change: Partial<Ingredient>) => void setIngredient(store, page.id, id, change);

  if (!anyLines) return null;
  return (
    <section class="recipe-nutrition" aria-label="Nutrition">
      <div class="card-head">
        <h3>Nutrition</h3>
        <button class="btn btn-small" aria-expanded={checking} onClick={() => setChecking(!checking)}>
          {checking ? 'Done checking' : 'Check ingredients'}
        </button>
      </div>
      {n.per100 ? (
        <>
          <table class="nutrition-label">
            <thead>
              <tr>
                <th scope="col">
                  <span class="sr-only">Nutrient</span>
                </th>
                {n.perServing && <th scope="col">Per serving</th>}
                <th scope="col">Per 100 g</th>
              </tr>
            </thead>
            <tbody>
              {LABEL_ROWS.map((row) => (
                <tr key={row.key} class={row.sub ? 'sub' : undefined}>
                  <th scope="row">{row.label}</th>
                  {n.perServing && <td>{labelValue(n.perServing, row.key)}</td>}
                  <td>{labelValue(n.per100!, row.key)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p class="caption">
            {n.missing.length || n.gaps.length ? 'About: ' : ''}worked out from the ingredients as weighed before cooking ({weightText(n.grams)} in all{r.serves ? `, ${r.serves} ${r.makes.trim() || 'servings'}` : ''}).
            {!r.serves && ' Add how many it serves to see a serving.'}
          </p>
        </>
      ) : (
        <p class="caption">None of the ingredients could be matched to a food yet. Check ingredients to choose them.</p>
      )}
      {!!n.missing.length && (
        <p class="caption">
          Not counted yet: {n.missing.map((l) => l.ing.name).join(', ')}.{' '}
          {!checking && (
            <button class="link-btn" onClick={() => setChecking(true)}>
              Check ingredients
            </button>
          )}
        </p>
      )}
      {n.gaps.map((g) => (
        <p key={g.food} class="caption">
          {g.own ? 'Its pack values don’t give' : 'The UK food tables don’t give'} {gapWords(g.what)} for {g.food.toLowerCase()}, so that isn’t included.
        </p>
      ))}

      {checking && (
        <ul class="nutrition-lines">
          {n.lines.map((l) => (
            <LineRow key={l.ing.id} line={l} foods={foods} set={(c) => set(l.ing.id, c)} />
          ))}
        </ul>
      )}
      <p class="caption nutrition-credit">
        {UK_CREDIT}
        {usesOff && ` ${OFF_CREDIT}`}
      </p>
    </section>
  );
}

function statusWords(l: Line): string {
  switch (l.status) {
    case 'counted':
      return `${l.food!.name}${l.auto ? '' : ' (your choice)'} · ${weightText(l.grams!)}`;
    case 'no-food':
      return 'No food matched yet';
    case 'no-weight':
      return `${l.food!.name} · how much does this weigh?`;
    case 'no-amount':
      return 'No amount, so left out (to taste)';
    case 'left-out':
      return 'Left out';
  }
}

function LineRow({ line, foods, set }: { line: Line; foods: Food[]; set: (c: Partial<Ingredient>) => void }) {
  const [picking, setPicking] = useState(false);
  const [grams, setGrams] = useState(line.ing.grams != null ? String(line.ing.grams) : '');
  const needsWeight = line.status === 'no-weight';
  return (
    <li class={`nutrition-line status-${line.status}`}>
      <div class="nutrition-line-head">
        <span class="nutrition-line-text">{ingredientText(line.ing)}</span>
        <span class="caption">{statusWords(line)}</span>
      </div>
      {line.status !== 'no-amount' && (
        <div class="recipe-inline">
          <button type="button" class="btn btn-small" onClick={() => setPicking(!picking)} aria-expanded={picking}>
            {line.food ? 'Change food' : 'Choose food'}
          </button>
          {line.status !== 'left-out' && line.food && (
            <label class="nutrition-grams">
              <span class="label">Weighs</span>
              <input
                class="field short-field"
                inputMode="decimal"
                value={grams}
                placeholder={line.grams !== null ? String(Math.round(line.grams)) : needsWeight ? 'g' : ''}
                aria-label={`What ${line.ing.name} weighs, in grams`}
                onInput={(e) => setGrams((e.target as HTMLInputElement).value)}
                onBlur={(e) => set({ grams: readValue((e.target as HTMLInputElement).value) })}
              />
              <span>g</span>
            </label>
          )}
          {line.status === 'left-out' ? (
            <button type="button" class="btn btn-small" onClick={() => set({ food: null })}>
              Count it again
            </button>
          ) : (
            <button type="button" class="btn btn-small" onClick={() => set({ food: 'none' })}>
              Leave out
            </button>
          )}
          {line.ing.food && line.ing.food !== 'none' && (
            <button type="button" class="link-btn" onClick={() => set({ food: null })}>
              Back to the guess
            </button>
          )}
        </div>
      )}
      {picking && (
        <FoodPicker
          foods={foods}
          start={line.ing.name}
          onPick={(id) => {
            setPicking(false);
            set({ food: id });
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </li>
  );
}
