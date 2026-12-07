import { describe, expect, it } from 'vitest';
import {
  amountText,
  emptyRecipe,
  gasMark,
  ingredientText,
  isEmptyRecipe,
  ovenInStep,
  ovenText,
  parseIngredient,
  parseIngredients,
  parseSteps,
  recipeText,
  scaleFactor,
  servesText,
  timesText,
} from '../src/recipes/recipes';

// Made-up sample recipes only.
const p = (line: string) => {
  const i = parseIngredient(line)!;
  return [i.amount, i.to ?? null, i.unit, i.name, i.note];
};

describe('reading ingredient lines', () => {
  it('reads amount, unit, name and note', () => {
    expect(p('200 g plain flour, sifted')).toEqual([200, null, 'g', 'plain flour', 'sifted']);
    expect(p('200g plain flour')).toEqual([200, null, 'g', 'plain flour', '']);
    expect(p('1.5kg potatoes, peeled and halved')).toEqual([1.5, null, 'kg', 'potatoes', 'peeled and halved']);
    expect(p('2 tbsp olive oil')).toEqual([2, null, 'tbsp', 'olive oil', '']);
    expect(p('1 teaspoon of ground cumin')).toEqual([1, null, 'tsp', 'ground cumin', '']);
    expect(p('500 millilitres vegetable stock')).toEqual([500, null, 'ml', 'vegetable stock', '']);
    expect(p('a pinch of salt')).toEqual([null, null, '', 'a pinch of salt', '']);
    expect(p('1 pinch salt')).toEqual([1, null, 'pinch', 'salt', '']);
  });

  it('reads counts, fractions and ranges', () => {
    expect(p('2 eggs')).toEqual([2, null, '', 'eggs', '']);
    expect(p('½ tsp salt')).toEqual([0.5, null, 'tsp', 'salt', '']);
    expect(p('1½ tbsp honey')).toEqual([1.5, null, 'tbsp', 'honey', '']);
    expect(p('1 1/2 tsp baking powder')).toEqual([1.5, null, 'tsp', 'baking powder', '']);
    expect(p('2-3 cloves garlic, crushed')).toEqual([2, 3, '', 'cloves garlic', 'crushed']);
    expect(p('Salt and pepper')).toEqual([null, null, '', 'Salt and pepper', '']);
  });

  it('drops list marks and blank lines, and keeps ids of lines that stay the same', () => {
    const first = parseIngredients('- 100 g butter\n\n• 2 eggs\n');
    expect(first.map((i) => i.name)).toEqual(['butter', 'eggs']);
    const again = parseIngredients('100 g butter\n3 eggs', first);
    expect(again[0].id).toBe(first[0].id);
    expect(again[1].id).not.toBe(first[1].id);
  });

  it('reads method steps, dropping typed numbers', () => {
    expect(parseSteps('1. Heat the oven.\nStep 2: Mix.\n\n3) Bake.').map((s) => s.text)).toEqual(['Heat the oven.', 'Mix.', 'Bake.']);
  });
});

describe('showing and scaling amounts', () => {
  it('rounds the way you would weigh', () => {
    expect(amountText(200, 'g', 1.5)).toBe('300 g');
    expect(amountText(125, 'g', 1.5)).toBe('190 g');
    expect(amountText(7, 'g', 0.5)).toBe('3.5 g');
    expect(amountText(800, 'g', 1.5)).toBe('1.2 kg');
    expect(amountText(1.5, 'kg', 0.5)).toBe('750 g');
    expect(amountText(750, 'ml', 2)).toBe('1.5 l');
  });

  it('keeps spoons and counts in kitchen fractions', () => {
    expect(amountText(1, 'tsp', 1.5)).toBe('1½ tsp');
    expect(amountText(1, 'tbsp', 0.33)).toBe('⅓ tbsp');
    expect(amountText(3, '', 0.5)).toBe('1½');
    expect(amountText(2, '', 1)).toBe('2');
    expect(amountText(1, 'pinch', 2)).toBe('2 pinches');
    expect(amountText(2, '', 1.5, 3)).toBe('3–4½');
  });

  it('writes a whole line back as it was typed', () => {
    const i = parseIngredient('200 g plain flour, sifted')!;
    expect(ingredientText(i)).toBe('200 g plain flour, sifted');
    expect(ingredientText(i, 2)).toBe('400 g plain flour, sifted');
    expect(ingredientText(parseIngredient('Salt')!, 3)).toBe('Salt');
  });

  it('scales from what it serves', () => {
    expect(scaleFactor(4, 6)).toBe(1.5);
    expect(scaleFactor(null, 6)).toBe(1);
    expect(servesText({ serves: 4, makes: '' }, 6)).toBe('Serves 6');
    expect(servesText({ serves: 12, makes: 'biscuits' })).toBe('Makes 12 biscuits');
  });
});

describe('times and the oven', () => {
  it('adds up times', () => {
    expect(timesText({ prepMins: 15, cookMins: 60 })).toBe('Prep 15 min · Cook 1 hr · Total 1 hr 15 min');
    expect(timesText({ prepMins: null, cookMins: 90 })).toBe('Cook 1 hr 30 min');
  });

  it('gives fan and gas mark', () => {
    expect(ovenText(200, false)).toBe('200 °C · fan 180 °C · gas mark 6');
    expect(ovenText(160, true)).toBe('180 °C · fan 160 °C · gas mark 4');
    expect(gasMark(140)).toBe('1');
    expect(gasMark(60)).toBeNull();
  });

  it('spots an oven temperature in a step', () => {
    expect(ovenInStep('Heat the oven to 200C.')).toBe('200 °C · fan 180 °C · gas mark 6');
    expect(ovenInStep('Heat the oven to 180°C fan.')).toBe('200 °C · fan 180 °C · gas mark 6');
    expect(ovenInStep('Heat the oven to fan 180C.')).toBe('200 °C · fan 180 °C · gas mark 6');
    expect(ovenInStep('Chill for 30 min.')).toBeNull();
  });
});

describe('a whole recipe', () => {
  it('knows when nothing is typed yet, and gives words to search by', () => {
    const r = emptyRecipe();
    expect(isEmptyRecipe(r)).toBe(true);
    r.groups[0].items = parseIngredients('2 sample apples');
    r.steps = parseSteps('Slice them.');
    r.from = "A friend's";
    expect(isEmptyRecipe(r)).toBe(false);
    expect(recipeText(r)).toContain('2 sample apples');
    expect(recipeText(r)).toContain("A friend's");
  });
});
