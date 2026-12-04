// Search every title, other name and typed word, on the device. Every word typed
// must appear (in any order); titles count for more than text.

export interface Searchable {
  id: string;
  kind: 'page' | 'topic' | 'book' | 'show' | 'board' | 'note' | 'collection' | 'record';
  format?: 'film' | 'series';
  /** For notes: what it is and where it sits, e.g. "Idea · on Garden plans". */
  label?: string;
  title: string;
  aliases: string[];
  text: string;
  updated: number;
  day: string | null;
}

export interface Hit {
  item: Searchable;
  score: number;
  /** A short piece of the text around the first match, split so matches can be marked. */
  snippet: { text: string; mark: boolean }[];
}

export function fold(s: string): string {
  return s
    .toLocaleLowerCase('en-GB')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, 'and');
}

export function words(query: string): string[] {
  return [...new Set(fold(query).split(/[^\p{L}\p{N}']+/u).filter(Boolean))];
}

/**
 * Splits text into marked and unmarked runs for every word. Works on the original
 * text, so accents and capitals show as written.
 */
export function markWords(text: string, ws: string[]): { text: string; mark: boolean }[] {
  if (!ws.length || !text) return [{ text, mark: false }];
  const folded = [...text].map((ch) => fold(ch));
  // Map each folded character back to its original index (folding can lengthen '&').
  let flat = '';
  const back: number[] = [];
  folded.forEach((f, i) => {
    for (let k = 0; k < f.length; k++) back.push(i);
    flat += f;
  });
  const marks = new Array(text.length).fill(false);
  const chars = [...text];
  for (const w of ws) {
    let at = flat.indexOf(w);
    while (at >= 0) {
      for (let k = at; k < at + w.length; k++) marks[back[k]] = true;
      at = flat.indexOf(w, at + w.length);
    }
  }
  const out: { text: string; mark: boolean }[] = [];
  chars.forEach((ch, i) => {
    const last = out[out.length - 1];
    if (last && last.mark === marks[i]) last.text += ch;
    else out.push({ text: ch, mark: marks[i] });
  });
  return out;
}

function snippetFor(text: string, ws: string[], width = 160): { text: string; mark: boolean }[] {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (!flat) return [];
  const f = fold(flat);
  const first = Math.min(...ws.map((w) => f.indexOf(w)).filter((i) => i >= 0));
  if (!Number.isFinite(first)) return markWords(flat.length > width ? flat.slice(0, width) + '…' : flat, ws);
  const start = Math.max(0, first - 50);
  const end = Math.min(flat.length, start + width);
  const piece = (start > 0 ? '…' : '') + flat.slice(start, end) + (end < flat.length ? '…' : '');
  return markWords(piece, ws);
}

export function search(query: string, items: Searchable[], limit = 50): Hit[] {
  const ws = words(query);
  if (!ws.length) return [];
  const hits: Hit[] = [];
  for (const item of items) {
    const title = fold([item.title, ...item.aliases].join(' '));
    const text = fold(item.text);
    let score = 0;
    let all = true;
    for (const w of ws) {
      const inTitle = title.includes(w);
      const inText = text.includes(w);
      if (!inTitle && !inText) {
        all = false;
        break;
      }
      if (inTitle) score += new RegExp(`(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u').test(title) ? 10 : 6;
      if (inText) score += Math.min(5, text.split(w).length - 1);
    }
    if (!all) continue;
    if (fold(item.title).trim() === fold(query).trim()) score += 20;
    hits.push({ item, score, snippet: snippetFor(item.text, ws) });
  }
  return hits.sort((a, b) => b.score - a.score || b.item.updated - a.item.updated).slice(0, limit);
}
