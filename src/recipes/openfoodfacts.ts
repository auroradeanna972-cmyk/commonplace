// Looking a pack up by its barcode on Open Food Facts (free, no key; its data is under the
// Open Database Licence). Only the barcode number is sent.

import type { Nutrients } from '../db/model';
import { fillEnergy } from './nutrition';

export interface Product {
  barcode: string;
  name: string;
  brand: string;
  per100: Nutrients;
}

const KEYS: [keyof Nutrients, string][] = [
  ['kj', 'energy-kj_100g'],
  ['kcal', 'energy-kcal_100g'],
  ['fat', 'fat_100g'],
  ['sat', 'saturated-fat_100g'],
  ['carb', 'carbohydrates_100g'],
  ['sugar', 'sugars_100g'],
  ['fibre', 'fiber_100g'],
  ['protein', 'proteins_100g'],
  ['salt', 'salt_100g'],
];

const round = (k: keyof Nutrients, v: number) => (k === 'kj' || k === 'kcal' ? Math.round(v) : Math.round(v * 100) / 100);

/** A product from Open Food Facts' answer, or null if it isn't there or has no nutrition. */
export function productFrom(barcode: string, json: unknown): Product | null {
  const j = json as { status?: number; product?: { product_name_en?: string; product_name?: string; brands?: string; nutriments?: Record<string, unknown> } };
  const p = j?.product;
  if (!p || j.status === 0 || !p.nutriments) return null;
  const per100 = {} as Nutrients;
  for (const [k, from] of KEYS) {
    const v = Number(p.nutriments[from]);
    per100[k] = p.nutriments[from] !== undefined && p.nutriments[from] !== '' && Number.isFinite(v) && v >= 0 ? round(k, v) : null;
  }
  if (Object.values(per100).every((v) => v === null)) return null;
  return { barcode, name: (p.product_name_en || p.product_name || '').trim(), brand: (p.brands ?? '').split(',')[0].trim(), per100: fillEnergy(per100) };
}

export class ProductLookupError extends Error {}

export async function lookUpProduct(barcode: string): Promise<Product | null> {
  if (!navigator.onLine) throw new ProductLookupError('No connection');
  const fields = ['product_name', 'product_name_en', 'brands', 'nutriments'].join(',');
  let res: Response;
  try {
    res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${fields}`);
  } catch {
    throw new ProductLookupError('No connection');
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new ProductLookupError('Open Food Facts is not answering just now');
  return productFrom(barcode, await res.json());
}
