import { describe, expect, it } from 'vitest';
import type { Nutrients } from '../src/db/model';
import { fillEnergy, gapWords, gramsOf, labelValue, matchFood, nutritionOf, readValue, stem, ukFood, type Food } from '../src/recipes/nutrition';
import { emptyRecipe, parseIngredient, parseIngredients } from '../src/recipes/recipes';
import { UK_FOODS } from '../src/recipes/ukFoods';

// Made-up foods with round numbers, so the sums are easy to check.
const n = (kcal: number, fat: number, salt: number | null = 0): Nutrients => ({ kj: Math.round(kcal * 4.184), kcal, fat, sat: fat / 2, carb: 10, sugar: 5, fibre: 1, protein: 2, salt });
const food = (id: string, name: string, also: string[], per100: Nutrients, extra: Partial<Food> = {}): Food => ({ id, name, also, per100, own: false, ...extra });
const foods: Food[] = [
  food('f1', 'Plain flour', ['flour'], n(300, 2), { perMl: 0.5 }),
  food('f2', 'Self-raising flour', ['self raising flour'], n(300, 2)),
  food('f3', 'Egg', ['eggs'], n(100, 10), { each: 50 }),
  food('f4', 'Chopped tomatoes', ['tinned tomatoes'], n(20, 0)),
  food('f5', 'Stock cube', [], { ...n(0, 0), kcal: null, kj: null }, { each: 10 }),
  food('f6', 'Tomato', ['tomatoes'], n(20, 0), { each: 80 }),
];

describe('matching lines to foods', () => {
  it('prefers the longest name that fits', () => {
    expect(matchFood('self-raising flour', foods)?.id).toBe('f2');
    expect(matchFood('plain flour, sifted', foods)?.id).toBe('f1');
    expect(matchFood('flour', foods)?.id).toBe('f1');
    expect(matchFood('large free-range eggs', foods)?.id).toBe('f3');
    expect(matchFood('x 400 g tin chopped tomatoes', foods)?.id).toBe('f4');
    expect(matchFood('ripe tomatoes', foods)?.id).toBe('f6');
    expect(matchFood('dragon fruit', foods)).toBeNull();
  });

  it('lets your own food win a tie', () => {
    const mine = { ...food('mine', 'Flour', [], n(1, 1)), own: true };
    expect(matchFood('flour', [...foods, mine])?.id).toBe('mine');
  });

  it('finds plain word forms', () => {
    expect(stem('tomatoes')).toBe(stem('tomato'));
    expect(stem('cherries')).toBe(stem('cherry'));
    expect(stem('chillies')).toBe(stem('chilli'));
  });

  it('finds everyday ingredients in the UK list', () => {
    const uk = UK_FOODS.map(ukFood);
    const name = (line: string) => matchFood(parseIngredient(line)!.name, uk)?.name;
    expect(name('200 g self-raising flour')).toBe('Self-raising flour');
    expect(name('2 cloves garlic, crushed')).toBe('Garlic');
    expect(name('1 tbsp extra virgin olive oil')).toBe('Olive oil');
    expect(name('500 ml vegetable stock')).toBe('Stock, made from a cube');
    expect(name('1 vegetable stock cube')).toBe('Vegetable stock cube');
    expect(name('100 g cream cheese')).toBe('Cream cheese');
    expect(name('½ tsp ground black pepper')).toBe('Black pepper');
    expect(name('2 red peppers, sliced')).toBe('Red pepper');
    expect(UK_FOODS.length).toBeGreaterThan(200);
    expect(new Set(UK_FOODS.map((f) => f.id)).size).toBe(UK_FOODS.length);
  });
});

describe('weighing lines', () => {
  const g = (line: string, f: Food | null) => gramsOf(parseIngredient(line)!, f);
  it('turns units and counts into grams', () => {
    expect(g('200 g flour', foods[0])).toBe(200);
    expect(g('1.5 kg flour', foods[0])).toBe(1500);
    expect(g('2 tbsp flour', foods[0])).toBe(15); // 30 ml at 0.5 g per ml
    expect(g('100 ml milk', null)).toBe(100);
    expect(g('3 eggs', foods[2])).toBe(150);
    expect(g('2–4 eggs', foods[2])).toBe(150); // the middle of a range
    expect(g('1 x 400 g tin chopped tomatoes', foods[3])).toBe(400);
    expect(g('1 courgette', null)).toBeNull();
    expect(g('Salt', null)).toBeNull();
  });

  it('uses a weight you gave', () => {
    expect(gramsOf({ ...parseIngredient('1 courgette')!, grams: 210 }, null)).toBe(210);
  });
});

describe('a recipe’s nutrition', () => {
  const recipe = () => {
    const r = emptyRecipe();
    r.serves = 2;
    r.groups[0].items = parseIngredients('200 g plain flour\n2 eggs\n1 dragon fruit\nSalt\n1 stock cube');
    return r;
  };

  it('adds up per serving and per 100 g, and says what it left out', () => {
    const out = nutritionOf(recipe(), foods);
    expect(out.grams).toBe(310); // 200 + 100 + 10
    expect(out.total.kcal).toBeCloseTo(700); // 600 + 100, the stock cube's energy isn't known
    expect(out.perServing!.kcal).toBeCloseTo(350);
    expect(out.per100!.fat).toBeCloseTo(((4 + 10) * 100) / 310);
    expect(out.missing.map((l) => l.ing.name)).toEqual(['dragon fruit']);
    expect(out.lines.find((l) => l.ing.name === 'Salt')?.status).toBe('no-amount');
    expect(out.gaps).toEqual([{ food: 'Stock cube', own: false, what: ['kj', 'kcal'] }]);
  });

  it('follows your choices: another food, a weight, or leaving it out', () => {
    const r = recipe();
    const items = r.groups[0].items;
    items[0].food = 'f2';
    items[2].food = 'none';
    items[1].grams = 120;
    const out = nutritionOf(r, foods);
    expect(out.lines[0].food?.id).toBe('f2');
    expect(out.lines[0].auto).toBe(false);
    expect(out.lines[2].status).toBe('left-out');
    expect(out.missing).toEqual([]);
    expect(out.grams).toBe(330);
  });

  it('keeps choices when the line is typed the same again', () => {
    const items = recipe().groups[0].items;
    items[0].food = 'f2';
    items[0].grams = 210;
    const again = parseIngredients('200 g plain flour\n3 eggs', items);
    expect(again[0].food).toBe('f2');
    expect(again[0].grams).toBe(210);
    expect(again[1].food).toBeUndefined();
  });

  it('shows nothing per serving without servings, and nothing at all without a match', () => {
    const r = recipe();
    r.serves = null;
    expect(nutritionOf(r, foods).perServing).toBeNull();
    const none = emptyRecipe();
    none.groups[0].items = parseIngredients('1 dragon fruit');
    expect(nutritionOf(none, foods).per100).toBeNull();
  });
});

describe('the label', () => {
  it('writes values as a UK label does', () => {
    const v = { kj: 1234.4, kcal: 295.2, fat: 12.345, sat: 0.02, carb: 150.4, sugar: 3, fibre: null, protein: 8, salt: 0.456 };
    expect(labelValue(v, 'energy')).toBe('1,234 kJ / 295 kcal');
    expect(labelValue(v, 'fat')).toBe('12.3 g');
    expect(labelValue(v, 'sat')).toBe('0 g');
    expect(labelValue(v, 'carb')).toBe('150 g');
    expect(labelValue(v, 'fibre')).toBe('–');
    expect(labelValue(v, 'salt')).toBe('0.46 g');
  });

  it('reads pack values and fills in the other energy unit', () => {
    expect(readValue(' 12,5 ')).toBe(12.5);
    expect(readValue('<0.5')).toBe(0.5);
    expect(readValue('')).toBeNull();
    expect(readValue('lots')).toBeNull();
    expect(fillEnergy({ ...n(100, 1), kj: null }).kj).toBe(418);
    expect(gapWords(['kj', 'kcal', 'sugar'])).toBe('energy and sugars');
  });
});

import { productFrom } from '../src/recipes/openfoodfacts';
import { productCode } from '../src/library/scanner';

describe('packs from Open Food Facts', () => {
  it('reads a made-up product answer', () => {
    const p = productFrom('5000000000001', {
      status: 1,
      product: { product_name: 'Sample oat drink', brands: 'Sample Co, Other', nutriments: { 'energy-kcal_100g': 45, fat_100g: '1.5', 'saturated-fat_100g': 0.2, carbohydrates_100g: 6.6, sugars_100g: 4, proteins_100g: 1, salt_100g: 0.1 } },
    })!;
    expect(p.name).toBe('Sample oat drink');
    expect(p.brand).toBe('Sample Co');
    expect(p.per100.kj).toBe(188); // filled in from kcal
    expect(p.per100.fat).toBe(1.5);
    expect(p.per100.fibre).toBeNull();
  });

  it('says when there is nothing to use', () => {
    expect(productFrom('1', { status: 0 })).toBeNull();
    expect(productFrom('1', { status: 1, product: { product_name: 'x', nutriments: {} } })).toBeNull();
  });

  it('accepts product barcodes', () => {
    expect(productCode('5000000000001')).toBe(null); // check digit wrong
    expect(productCode('4006381333931')).toBe('4006381333931');
    expect(productCode('036000291452')).toBe('0036000291452'); // UPC-A
    expect(productCode('96385074')).toBe('96385074');
    expect(productCode('abc')).toBeNull();
  });
});
