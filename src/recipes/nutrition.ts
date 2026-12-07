// A recipe's nutrition, the way a UK label shows it: per serving and per 100 g, in the
// label's order. Each ingredient line is matched to a food (from the UK food tables, or
// one of your own from a pack) and weighed; what can't be is listed rather than guessed.
// Pure, so it's tested without a browser.

import type { FoodItem, Ingredient, Nutrients, Recipe } from '../db/model';

export interface UkFood {
  id: string; // 'uk:<CoFID code>'
  name: string;
  also: string[]; // other names it's called in recipes
  each?: number; // grams in one, for counts ("2 eggs")
  perMl?: number; // grams per ml, for ml, tsp and tbsp (1 when left out)
  per100: Nutrients;
}

/** Anything a line can be matched to: a UK food or one of your own. */
export interface Food {
  id: string;
  name: string;
  also: string[];
  each?: number | null;
  perMl?: number;
  per100: Nutrients;
  own: boolean;
}

export const NUTRIENTS: (keyof Nutrients)[] = ['kj', 'kcal', 'fat', 'sat', 'carb', 'sugar', 'fibre', 'protein', 'salt'];

/** The UK label's rows, in order. */
export const LABEL_ROWS: { key: keyof Nutrients | 'energy'; label: string; sub?: boolean }[] = [
  { key: 'energy', label: 'Energy' },
  { key: 'fat', label: 'Fat' },
  { key: 'sat', label: 'of which saturates', sub: true },
  { key: 'carb', label: 'Carbohydrate' },
  { key: 'sugar', label: 'of which sugars', sub: true },
  { key: 'fibre', label: 'Fibre' },
  { key: 'protein', label: 'Protein' },
  { key: 'salt', label: 'Salt' },
];

export function emptyNutrients(): Nutrients {
  return { kj: null, kcal: null, fat: null, sat: null, carb: null, sugar: null, fibre: null, protein: null, salt: null };
}

export function ownFood(f: FoodItem): Food {
  return { id: f.id, name: f.brand.trim() ? `${f.name.trim()} (${f.brand.trim()})` : f.name.trim(), also: [f.name.trim()], each: f.each ?? null, per100: f.per100, own: true };
}

export function ukFood(f: UkFood): Food {
  return { ...f, own: false };
}

// ---- matching a line to a food ----

/** Little words that never tell foods apart. A line may have any other words too ("finely chopped"). */
const SKIP = new Set(['a', 'an', 'the', 'of', 'and', 'or', 'x']);

/** A word's plain form, so "tomatoes" finds "tomato" and "cherries" finds "cherry". */
export function stem(w: string): string {
  let s = w;
  if (s.endsWith('ies') && s.length > 4) s = s.slice(0, -3) + 'i';
  else if (s.endsWith('oes') && s.length > 4) s = s.slice(0, -2);
  else if (s.endsWith('s') && !s.endsWith('ss') && s.length > 3) s = s.slice(0, -1);
  if (s.endsWith('y') && s.length > 3) s = s.slice(0, -1) + 'i';
  return s;
}

export function wordsOf(text: string): string[] {
  return text
    .toLocaleLowerCase('en-GB')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['’]/g, '')
    .split(/[^a-z]+/)
    .filter((w) => w && !SKIP.has(w))
    .map(stem);
}

/**
 * The food a line most likely is: every word of one of its names must be in the line,
 * and the longest such name wins ("self-raising flour" over "flour"). Your own foods win a tie.
 */
export function matchFood(name: string, foods: Food[]): Food | null {
  const have = new Set(wordsOf(name));
  let best: Food | null = null;
  let bestScore = 0;
  for (const f of foods) {
    for (const n of [f.name, ...f.also]) {
      const ws = wordsOf(n);
      if (!ws.length || !ws.every((w) => have.has(w))) continue;
      const score = ws.length * 2 + (f.own ? 1 : 0);
      if (score > bestScore) {
        best = f;
        bestScore = score;
      }
    }
  }
  return best;
}

// ---- weighing a line ----

const ML: Partial<Record<Ingredient['unit'], number>> = { ml: 1, l: 1000, tsp: 5, tbsp: 15 };

/** What a line weighs as written, in grams, or null when it can't be told. */
export function gramsOf(ing: Ingredient, food: Food | null): number | null {
  if (ing.grams !== undefined && ing.grams !== null) return ing.grams;
  if (ing.amount === null) return null;
  const amount = ing.to ? (ing.amount + ing.to) / 2 : ing.amount;
  switch (ing.unit) {
    case 'g':
      return amount;
    case 'kg':
      return amount * 1000;
    case 'pinch':
      return amount * 0.3;
    case 'ml':
    case 'l':
    case 'tsp':
    case 'tbsp':
      return amount * ML[ing.unit]! * (food?.perMl ?? 1);
    default: {
      // A count: "1 x 400 g tin of tomatoes" says its own weight; otherwise one of the food.
      const said = /(\d+(?:\.\d+)?)\s*(g|kg|ml)\b/i.exec(ing.name);
      if (said) return amount * Number(said[1]) * (said[2].toLowerCase() === 'kg' ? 1000 : 1);
      return food?.each ? amount * food.each : null;
    }
  }
}

// ---- the whole recipe ----

export type LineStatus = 'counted' | 'no-food' | 'no-weight' | 'no-amount' | 'left-out';

export interface Line {
  ing: Ingredient;
  food: Food | null;
  auto: boolean; // matched by its name, not chosen
  grams: number | null;
  status: LineStatus;
}

export interface Nutrition {
  lines: Line[];
  total: Nutrients;
  grams: number; // what the counted ingredients weigh, before cooking
  perServing: Nutrients | null;
  per100: Nutrients | null;
  /** Lines that couldn't be counted (no food, or no weight). */
  missing: Line[];
  /** Values the food tables don't give for a counted line that matters (5 g or more). */
  gaps: { food: string; own: boolean; what: (keyof Nutrients)[] }[];
}

export function linesOf(r: Recipe, foods: Food[]): Line[] {
  const byId = new Map(foods.map((f) => [f.id, f]));
  return r.groups.flatMap((g) =>
    g.items.map((ing): Line => {
      if (ing.food === 'none') return { ing, food: null, auto: false, grams: null, status: 'left-out' };
      const chosen = ing.food ? (byId.get(ing.food) ?? null) : null;
      const food = chosen ?? matchFood(ing.name, foods);
      const grams = gramsOf(ing, food);
      // No amount ("salt and pepper") is to taste: left out without asking.
      const status: LineStatus = ing.amount === null && ing.grams == null ? 'no-amount' : !food ? 'no-food' : grams !== null ? 'counted' : 'no-weight';
      return { ing, food, auto: !chosen, grams, status };
    }),
  );
}

function scale(n: Nutrients, k: number): Nutrients {
  const out = emptyNutrients();
  for (const key of NUTRIENTS) out[key] = n[key] === null ? null : n[key]! * k;
  return out;
}

export function nutritionOf(r: Recipe, foods: Food[]): Nutrition {
  const lines = linesOf(r, foods);
  const total = emptyNutrients();
  const gaps: Nutrition['gaps'] = [];
  let grams = 0;
  for (const l of lines) {
    if (l.status !== 'counted' || !l.food || l.grams === null) continue;
    grams += l.grams;
    const what: (keyof Nutrients)[] = [];
    for (const key of NUTRIENTS) {
      const v = l.food.per100[key];
      if (v === null) {
        if (l.grams >= 5) what.push(key);
        continue;
      }
      total[key] = (total[key] ?? 0) + (v * l.grams) / 100;
    }
    if (what.length) gaps.push({ food: l.food.name, own: l.food.own, what });
  }
  const counted = lines.some((l) => l.status === 'counted');
  return {
    lines,
    total,
    grams,
    perServing: counted && r.serves ? scale(total, 1 / r.serves) : null,
    per100: counted && grams > 0 ? scale(total, 100 / grams) : null,
    missing: lines.filter((l) => l.status === 'no-food' || l.status === 'no-weight'),
    gaps,
  };
}

// ---- showing it ----

/** A label value: "1,234 kJ / 295 kcal" for energy, grams to a sensible point otherwise. */
export function labelValue(n: Nutrients, key: keyof Nutrients | 'energy'): string {
  if (key === 'energy') {
    if (n.kj === null && n.kcal === null) return '–';
    const kj = n.kj === null ? '–' : Math.round(n.kj).toLocaleString('en-GB');
    const kcal = n.kcal === null ? '–' : Math.round(n.kcal).toLocaleString('en-GB');
    return `${kj} kJ / ${kcal} kcal`;
  }
  const v = n[key];
  if (v === null) return '–';
  if (key === 'salt' && v < 1) return `${(Math.round(v * 100) / 100).toFixed(2)} g`;
  if (v < 0.05) return '0 g';
  return v < 100 ? `${(Math.round(v * 10) / 10).toFixed(1)} g` : `${Math.round(v)} g`;
}

/** Grams, briefly: "about 1.2 kg" or "450 g". */
export function weightText(g: number): string {
  return g >= 1000 ? `${Math.round(g / 100) / 10} kg` : `${Math.round(g)} g`;
}

const WORDS: Record<keyof Nutrients, string> = { kj: 'energy', kcal: 'energy', fat: 'fat', sat: 'saturates', carb: 'carbohydrate', sugar: 'sugars', fibre: 'fibre', protein: 'protein', salt: 'salt' };

/** "energy and sugars": what the tables don't give, in the label's words. */
export function gapWords(what: (keyof Nutrients)[]): string {
  const ws = [...new Set(what.map((k) => WORDS[k]))];
  return ws.length > 1 ? `${ws.slice(0, -1).join(', ')} and ${ws[ws.length - 1]}` : ws[0] ?? '';
}

/** Per-100 g values typed from a pack: blank is "not given", not 0. */
export function readValue(text: string): number | null {
  const t = text.trim().replace(',', '.').replace(/^<\s*/, '');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** kJ from kcal or kcal from kJ when a pack gives only one (1 kcal = 4.184 kJ). */
export function fillEnergy(n: Nutrients): Nutrients {
  if (n.kj === null && n.kcal !== null) return { ...n, kj: Math.round(n.kcal * 4.184) };
  if (n.kcal === null && n.kj !== null) return { ...n, kcal: Math.round(n.kj / 4.184) };
  return n;
}

/** Foods whose names start with every typed word ("chick pe" finds chickpeas), your own first. */
export function searchFoods(query: string, foods: Food[], max = 8): Food[] {
  const qs = wordsOf(query);
  if (!qs.length) return [];
  const hits: { f: Food; score: number }[] = [];
  for (const f of foods) {
    let best = -1;
    for (const [i, n] of [f.name, ...f.also].entries()) {
      const ws = wordsOf(n);
      if (qs.every((q) => ws.some((w) => w.startsWith(q)))) best = Math.max(best, (i === 0 ? 2 : 1) + (ws.length === qs.length ? 1 : 0));
    }
    if (best >= 0) hits.push({ f, score: best + (f.own ? 3 : 0) });
  }
  return hits
    .sort((a, b) => b.score - a.score || a.f.name.localeCompare(b.f.name))
    .slice(0, max)
    .map((h) => h.f);
}

export const UK_CREDIT = "UK food values: McCance and Widdowson's Composition of Foods Integrated Dataset 2021 (Public Health England), Open Government Licence v3.0.";
export const OFF_CREDIT = 'Product values: Open Food Facts, Open Database Licence.';
