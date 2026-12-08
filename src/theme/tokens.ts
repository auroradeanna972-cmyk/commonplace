// Commonplace design tokens: the one place every colour, size and spacing lives.
// Bright, modern and quiet; the colour comes from your content (stickies, covers, ink).
// `applyTokens()` turns these into CSS variables (`--color-ink`, `--space-4`, ...).
// The contrast test (tests/contrast.test.ts) checks every text pair listed in TEXT_PAIRS.

export const color = {
  // App neutrals
  background: '#F5F6F8', // every screen
  surface: '#FFFFFF', // cards, panels
  surfaceSunken: '#F1F2F4', // segmented controls, chip backgrounds
  border: '#E3E5EA', // thin card borders
  borderStrong: '#C9CCD4', // dashed "add" outlines
  ink: '#191C22', // main text, primary buttons
  inkSoft: '#3A3F4B', // secondary text
  muted: '#596070', // labels, captions (passes 4.5:1 on background and surface)
  onInk: '#FFFFFF', // text on primary buttons

  // The one accent: selection, focus, links
  accent: '#4B44D6',
  accentStrong: '#3730A3', // accent text on tints
  accentTint: '#EEEDFC',

  // Paper (notebooks)
  paper: '#FFFFFF',
  paperLine: '#E4E8F0',
  paperGrid: '#E8EBF1',
  paperDot: '#C9CEDA',
  paperMargin: '#F5C2D3',

  // Library shelf (warm, plain)
  shelfBack: '#FBF5EC',
  shelfBorder: '#EBDDC8',
  shelfBoard: '#E6C99F',
  shelfEdge: '#C9A574',

  // Library shelves (neon: lit books on a dark wall; the colour comes from each cover)
  neonWall: '#14121C',
  neonBoard: '#2A2638',
  neonEdge: '#6E6889',
  neonLabel: '#ECEAF6',

  // Stars (always shown with words, never colour alone)
  starFill: '#E9A41A',
  starLine: '#B97700',
} as const;

// Sticky notes: fill and the text that sits on it
export const sticky = {
  butter: { fill: '#FFF1A8', text: '#3B3200' },
  pink: { fill: '#FFD9E6', text: '#4A1028' },
  mint: { fill: '#CFF5E1', text: '#0F3D2A' },
  sky: { fill: '#D6E8FF', text: '#12305A' },
  peach: { fill: '#FFDCC2', text: '#4A2208' },
  lilac: { fill: '#E6DDFF', text: '#2E1F66' },
} as const;

// Pen inks
export const inkColours = {
  black: '#191C22',
  navy: '#23305E',
  blue: '#2F6BD8',
  pink: '#E86A9A',
  green: '#3FB58A',
  orange: '#F29E6C',
} as const;

// Notebook covers and their tag chips (tint fill + deep text)
export const covers = {
  violet: { cover: '#7C6CF2', tint: '#F1EEFE', deep: '#4A3AB8' },
  apricot: { cover: '#F29E6C', tint: '#FEF0E4', deep: '#8A3D12' },
  sage: { cover: '#3FB58A', tint: '#E6F6EE', deep: '#176B47' },
  rose: { cover: '#E86A9A', tint: '#FCE9F1', deep: '#9B2557' },
  sky: { cover: '#4C9BE8', tint: '#E7F1FC', deep: '#1F5FA8' },
} as const;

/** Scrapbook papers, and the colours of stickers, tape and words on them. */
export const scrapPapers = {
  white: '#FFFFFF',
  cream: '#FBF6EA',
  kraft: '#D8BE96',
  charcoal: '#2E3036',
} as const;

export const scrapColours = {
  violet: '#7C6CF2',
  rose: '#E86A9A',
  apricot: '#F29E6C',
  sun: '#F2C14E',
  sage: '#3FB58A',
  sky: '#4C9BE8',
  navy: '#23305E',
  paper: '#FFFFFF',
} as const;

export const font = {
  family: "'Inter Variable', Inter, system-ui, sans-serif",
  // size / line-height / weight
  title: { size: 34, line: 40, weight: 700 },
  heading: { size: 22, line: 28, weight: 700 },
  subheading: { size: 17, line: 24, weight: 600 },
  body: { size: 15, line: 24, weight: 400 },
  label: { size: 13, line: 18, weight: 600 },
  caption: { size: 12, line: 16, weight: 500 },
} as const;

export const radius = { base: 12, pill: 999 } as const; // one radius; pills for chips
export const space = [0, 4, 8, 12, 16, 20, 24, 32, 40, 48] as const; // 4 px grid
export const shadow = {
  low: '0 1px 2px rgba(25, 28, 34, 0.06)',
  float: '0 6px 20px rgba(25, 28, 34, 0.08)', // floating toolbars only
} as const;
export const touchTarget = 44; // px, minimum

/** Text-on-background pairs the contrast test checks (4.5:1 unless `large`). */
export const TEXT_PAIRS: { name: string; fg: string; bg: string; large?: boolean }[] = [
  { name: 'ink on background', fg: color.ink, bg: color.background },
  { name: 'inkSoft on surface', fg: color.inkSoft, bg: color.surface },
  { name: 'muted on background', fg: color.muted, bg: color.background },
  { name: 'muted on surface', fg: color.muted, bg: color.surface },
  { name: 'muted on sunken', fg: color.muted, bg: color.surfaceSunken },
  { name: 'onInk on ink', fg: color.onInk, bg: color.ink },
  { name: 'onInk on accent', fg: color.onInk, bg: color.accent },
  { name: 'accent on surface', fg: color.accent, bg: color.surface },
  { name: 'accentStrong on accentTint', fg: color.accentStrong, bg: color.accentTint },
  { name: 'ink on shelfBack', fg: color.ink, bg: color.shelfBack },
  { name: 'neonLabel on neonWall', fg: color.neonLabel, bg: color.neonWall },
  ...Object.entries(sticky).map(([k, s]) => ({ name: `sticky ${k}`, fg: s.text, bg: s.fill })),
  ...Object.entries(covers).map(([k, c]) => ({ name: `cover chip ${k}`, fg: c.deep, bg: c.tint })),
];

function kebab(s: string): string {
  return s.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
}

/** All tokens as CSS custom properties. */
export function cssVariables(): Record<string, string> {
  const v: Record<string, string> = {};
  for (const [k, val] of Object.entries(color)) v[`--color-${kebab(k)}`] = val;
  for (const [k, s] of Object.entries(sticky)) {
    v[`--sticky-${k}`] = s.fill;
    v[`--sticky-${k}-text`] = s.text;
  }
  for (const [k, val] of Object.entries(inkColours)) v[`--ink-${k}`] = val;
  for (const [k, c] of Object.entries(covers)) {
    v[`--cover-${k}`] = c.cover;
    v[`--cover-${k}-tint`] = c.tint;
    v[`--cover-${k}-deep`] = c.deep;
  }
  for (const [k, val] of Object.entries(scrapPapers)) v[`--scrap-${k}`] = val;
  for (const [k, val] of Object.entries(scrapColours)) v[`--scrap-c-${k}`] = val;
  v['--font-family'] = font.family;
  for (const [k, f] of Object.entries(font)) {
    if (typeof f === 'string') continue;
    v[`--font-${k}-size`] = `${f.size}px`;
    v[`--font-${k}-line`] = `${f.line}px`;
    v[`--font-${k}-weight`] = String(f.weight);
  }
  v['--radius'] = `${radius.base}px`;
  v['--radius-pill'] = `${radius.pill}px`;
  space.forEach((s, i) => (v[`--space-${i}`] = `${s}px`));
  v['--shadow-low'] = shadow.low;
  v['--shadow-float'] = shadow.float;
  v['--touch'] = `${touchTarget}px`;
  return v;
}

export function applyTokens(root: HTMLElement = document.documentElement): void {
  for (const [k, val] of Object.entries(cssVariables())) root.style.setProperty(k, val);
}
