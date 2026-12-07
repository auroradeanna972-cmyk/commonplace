// Recipes: reading ingredient lines as you type them, scaling amounts, oven temperatures
// and times. Pure, so it's tested without a browser. Metric only: no cups.

import type { Ingredient, IngredientGroup, Recipe, RecipeStep, RecipeUnit } from '../db/model';
import { newId } from '../lib/id';

export function emptyRecipe(): Recipe {
  return { serves: null, makes: '', prepMins: null, cookMins: null, ovenC: null, ovenFan: false, book: null, bookPage: '', url: '', from: '', photos: [], groups: [{ id: newId(), title: '', items: [] }], steps: [] };
}

/** Nothing typed into it yet (a new recipe opens ready to fill in). */
export function isEmptyRecipe(r: Recipe): boolean {
  return !r.groups.some((g) => g.items.length) && !r.steps.length && r.serves === null && !r.photos.length;
}

// ---- reading what's typed ----

const UNIT_WORDS: [RegExp, RecipeUnit][] = [
  [/^(g|gr|grams?|gms?)$/i, 'g'],
  [/^(kg|kgs|kilos?|kilograms?)$/i, 'kg'],
  [/^(ml|mls|millilit(re|er)s?)$/i, 'ml'],
  [/^(l|ltrs?|lit(re|er)s?)$/i, 'l'],
  [/^(tsps?|teaspoons?|teaspoonfuls?)$/i, 'tsp'],
  [/^(tbsps?|tbs|tbls?|tablespoons?|tablespoonfuls?)$/i, 'tbsp'],
  [/^(pinch|pinches)$/i, 'pinch'],
];

const FRACTIONS: Record<string, number> = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };

/** A number as written: 2, 1.5, ½, 1½, 1 ½, 1/2, 1 1/2. */
function readNumber(s: string): number | null {
  const t = s.trim();
  let m = /^(\d+)?\s*([¼½¾⅓⅔⅛])$/.exec(t);
  if (m) return (m[1] ? Number(m[1]) : 0) + FRACTIONS[m[2]];
  m = /^(?:(\d+)\s+)?(\d+)\/(\d+)$/.exec(t);
  if (m) return Number(m[3]) ? (m[1] ? Number(m[1]) : 0) + Number(m[2]) / Number(m[3]) : null;
  m = /^\d+(?:\.\d+)?$/.exec(t);
  return m ? Number(t) : null;
}

const NUM = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d*\s?[¼½¾⅓⅔⅛]|\d+(?:\.\d+)?)`;
const START = new RegExp(String.raw`^(${NUM})(?:\s*[-–]\s*(${NUM}))?\s*`);

/** One line of an ingredient list: "200 g plain flour, sifted", "2–3 cloves garlic", "Salt". */
export function parseIngredient(line: string): Ingredient | null {
  const text = line.replace(/^\s*(?:[-•*·]|\d+[.)](?=\s))\s*/, '').trim();
  if (!text) return null;
  let amount: number | null = null;
  let to: number | null = null;
  let unit: RecipeUnit = '';
  let rest = text;
  const m = START.exec(text);
  if (m && readNumber(m[1]) !== null) {
    amount = readNumber(m[1]);
    to = m[2] ? readNumber(m[2]) : null;
    rest = text.slice(m[0].length);
    // A unit straight after ("200g", "2 tbsp"); any other word is the start of the name ("2 eggs").
    const w = /^([a-zA-Z]+)\.?(?=\s|,|$)\s*/.exec(rest);
    const known = w ? UNIT_WORDS.find(([re]) => re.test(w[1]))?.[1] : undefined;
    if (w && known) {
      unit = known;
      rest = rest.slice(w[0].length);
    }
    rest = rest.replace(/^of\s+/i, '');
  }
  const comma = rest.indexOf(',');
  const name = (comma >= 0 ? rest.slice(0, comma) : rest).trim();
  const note = comma >= 0 ? rest.slice(comma + 1).trim() : '';
  return { id: newId(), amount, to: to !== null && amount !== null && to > amount ? to : null, unit, name: name || text, note };
}

/** Ingredient lines typed in a box, one per line. Keeps the ids of lines that didn't change. */
export function parseIngredients(text: string, before: Ingredient[] = []): Ingredient[] {
  // A line typed the same as before keeps its id and any food or weight chosen for it.
  const old = new Map(before.map((i) => [ingredientText(i), i]));
  return text
    .split('\n')
    .map(parseIngredient)
    .filter((i): i is Ingredient => !!i)
    .map((i) => {
      const was = old.get(ingredientText(i));
      return was ? { ...i, id: was.id, ...(was.food !== undefined ? { food: was.food } : {}), ...(was.grams !== undefined ? { grams: was.grams } : {}) } : i;
    });
}

/** Method steps typed in a box, one per line (numbers typed at the start are dropped). */
export function parseSteps(text: string, before: RecipeStep[] = []): RecipeStep[] {
  const old = new Map(before.map((s) => [s.text, s.id]));
  return text
    .split('\n')
    .map((l) => l.replace(/^\s*(?:step\s*\d+[:.)]?|\d+[.):]|[-•*])\s*/i, '').trim())
    .filter(Boolean)
    .map((t) => ({ id: old.get(t) ?? newId(), text: t }));
}

// ---- showing amounts ----

const NICE: [number, string][] = [
  [0, ''],
  [1 / 8, '⅛'],
  [1 / 4, '¼'],
  [1 / 3, '⅓'],
  [1 / 2, '½'],
  [2 / 3, '⅔'],
  [3 / 4, '¾'],
  [1, ''],
];

/** Spoons and counts in kitchen fractions: 1½, ¾, ⅓. */
function fraction(v: number): string {
  let whole = Math.floor(v);
  const part = v - whole;
  let best = NICE[0];
  for (const n of NICE) if (Math.abs(part - n[0]) < Math.abs(part - best[0])) best = n;
  if (best[0] === 1) whole += 1;
  if (whole === 0 && !best[1]) return v > 0 ? '⅛' : '0';
  return `${whole || ''}${best[1]}`;
}

/** Grams and millilitres rounded the way you'd weigh them. */
function metric(v: number): string {
  if (v < 10) return String(Math.round(v * 2) / 2);
  if (v < 100) return String(Math.round(v));
  if (v < 1000) return String(Math.round(v / 5) * 5);
  return String(Math.round(v / 10) * 10);
}

function bigMetric(v: number): string {
  return String(Math.round(v * 100) / 100);
}

/** An amount at a scale, with its unit moved up or down where it reads better (1,200 g → 1.2 kg). */
export function amountText(amount: number, unit: RecipeUnit, factor = 1, to: number | null = null): string {
  let a = amount * factor;
  let b = to !== null ? to * factor : null;
  let u = unit;
  if (u === 'g' && a >= 1000) [a, b, u] = [a / 1000, b !== null ? b / 1000 : null, 'kg'];
  else if (u === 'ml' && a >= 1000) [a, b, u] = [a / 1000, b !== null ? b / 1000 : null, 'l'];
  else if (u === 'kg' && a < 1) [a, b, u] = [a * 1000, b !== null ? b * 1000 : null, 'g'];
  else if (u === 'l' && a < 1) [a, b, u] = [a * 1000, b !== null ? b * 1000 : null, 'ml'];
  const show = (v: number) => (u === 'g' || u === 'ml' ? metric(v) : u === 'kg' || u === 'l' ? bigMetric(v) : fraction(v));
  const n = b !== null ? `${show(a)}–${show(b)}` : show(a);
  if (!u) return n;
  if (u === 'pinch') return `${n} ${a > 1 ? 'pinches' : 'pinch'}`;
  return `${n} ${u}`;
}

/** An ingredient as one line, at a scale: "300 g plain flour, sifted". */
export function ingredientText(i: Ingredient, factor = 1): string {
  const amt = i.amount !== null ? amountText(i.amount, i.unit, factor, i.to ?? null) + ' ' : '';
  return `${amt}${i.name}${i.note ? `, ${i.note}` : ''}`;
}

export function groupsText(groups: IngredientGroup[]): string[] {
  return groups.map((g) => g.items.map((i) => ingredientText(i)).join('\n'));
}

// ---- serving, times and the oven ----

export function servesText(r: Pick<Recipe, 'serves' | 'makes'>, serves = r.serves): string {
  if (serves === null) return '';
  return r.makes.trim() ? `Makes ${serves} ${r.makes.trim()}` : `Serves ${serves}`;
}

/** How much to scale by to make `want` instead of what the recipe makes. */
export function scaleFactor(serves: number | null, want: number | null): number {
  return serves && want && want > 0 ? want / serves : 1;
}

export function minutesText(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (!h) return `${m} min`;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}

/** "Prep 15 min · Cook 1 hr · Total 1 hr 15 min" (the total only when both are known). */
export function timesText(r: Pick<Recipe, 'prepMins' | 'cookMins'>): string {
  const parts: string[] = [];
  if (r.prepMins) parts.push(`Prep ${minutesText(r.prepMins)}`);
  if (r.cookMins) parts.push(`Cook ${minutesText(r.cookMins)}`);
  if (r.prepMins && r.cookMins) parts.push(`Total ${minutesText(r.prepMins + r.cookMins)}`);
  return parts.join(' · ');
}

export function totalMinutes(r: Pick<Recipe, 'prepMins' | 'cookMins'>): number | null {
  return r.prepMins || r.cookMins ? (r.prepMins ?? 0) + (r.cookMins ?? 0) : null;
}

/** UK gas marks by conventional °C. */
const GAS: [number, string][] = [
  [110, '¼'],
  [120, '½'],
  [140, '1'],
  [150, '2'],
  [165, '3'],
  [180, '4'],
  [190, '5'],
  [200, '6'],
  [220, '7'],
  [230, '8'],
  [240, '9'],
];

export function gasMark(conventionalC: number): string | null {
  if (conventionalC < 100 || conventionalC > 250) return null;
  let best = GAS[0];
  for (const g of GAS) if (Math.abs(conventionalC - g[0]) < Math.abs(conventionalC - best[0])) best = g;
  return best[1];
}

/** "200 °C · fan 180 °C · gas mark 6" (a fan oven runs about 20 °C lower). */
export function ovenText(c: number, fan: boolean): string {
  const conventional = fan ? c + 20 : c;
  const gas = gasMark(conventional);
  return [`${conventional} °C`, `fan ${conventional - 20} °C`, gas ? `gas mark ${gas}` : ''].filter(Boolean).join(' · ');
}

/** An oven temperature mentioned in a step ("Heat the oven to 180C fan"), shown the three ways. */
export function ovenInStep(text: string): string | null {
  const m = /(\d{2,3})\s*(?:°|º|degrees)?\s*C\b(?:\s*\(?\s*(fan))?/i.exec(text);
  if (!m) return null;
  const c = Number(m[1]);
  if (c < 90 || c > 260) return null;
  const before = text.slice(Math.max(0, m.index - 6), m.index);
  return ovenText(c, !!m[2] || /fan\s*$/i.test(before));
}

/** Words to search a recipe by: its ingredients, method and where it's from. */
export function recipeText(r: Recipe): string {
  return [...r.groups.flatMap((g) => [g.title, ...g.items.map((i) => ingredientText(i))]), ...r.steps.map((s) => s.text), r.from, r.bookPage ? `page ${r.bookPage}` : '']
    .filter(Boolean)
    .join('\n');
}

/** "1 recipe", "3 recipes". */
export function recipeCount(n: number): string {
  return n === 0 ? 'No recipes yet' : n === 1 ? '1 recipe' : `${n} recipes`;
}
