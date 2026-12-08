// The built-in stickers: simple drawings on a 100 × 100 grid, drawn in the chosen colour
// (currentColor) with white and a soft shade for detail. Drawn for this app; they work offline.

export interface Sticker {
  key: string;
  label: string;
  /** The drawing's SVG shapes (inside a 0 0 100 100 view). */
  svg: string;
}

const W = '#ffffff';
const S = 'rgba(25,28,34,0.28)'; // a soft shade

export const STICKERS: Sticker[] = [
  { key: 'star', label: 'Star', svg: `<polygon points="50,6 62,37 95,38 69,59 78,92 50,73 22,92 31,59 5,38 38,37" fill="currentColor"/><polygon points="50,22 57,40 45,40" fill="${W}" opacity=".45"/>` },
  { key: 'heart', label: 'Heart', svg: `<path d="M50 88 C18 66 6 48 10 30 C14 12 38 8 50 28 C62 8 86 12 90 30 C94 48 82 66 50 88Z" fill="currentColor"/><ellipse cx="30" cy="30" rx="8" ry="5" fill="${W}" opacity=".5" transform="rotate(-35 30 30)"/>` },
  {
    key: 'flower',
    label: 'Flower',
    svg: `<g fill="currentColor"><circle cx="50" cy="24" r="17"/><circle cx="76" cy="43" r="17"/><circle cx="66" cy="74" r="17"/><circle cx="34" cy="74" r="17"/><circle cx="24" cy="43" r="17"/></g><circle cx="50" cy="51" r="13" fill="#F2C14E"/><circle cx="46" cy="47" r="4" fill="${W}" opacity=".6"/>`,
  },
  { key: 'leaf', label: 'Leaf', svg: `<path d="M14 86 C14 40 40 14 88 12 C86 60 60 86 14 86Z" fill="currentColor"/><path d="M18 82 C40 60 58 42 78 22" stroke="${W}" stroke-width="4" fill="none" stroke-linecap="round" opacity=".7"/>` },
  {
    key: 'sun',
    label: 'Sun',
    svg: `<g stroke="currentColor" stroke-width="8" stroke-linecap="round"><path d="M50 6v12M50 82v12M6 50h12M82 50h12M19 19l8 8M73 73l8 8M81 19l-8 8M27 73l-8 8"/></g><circle cx="50" cy="50" r="24" fill="currentColor"/><circle cx="42" cy="44" r="6" fill="${W}" opacity=".5"/>`,
  },
  { key: 'moon', label: 'Moon', svg: `<path d="M64 8 C36 12 18 32 18 54 C18 78 38 94 62 92 C76 91 86 84 92 76 C60 80 40 60 44 36 C46 22 54 13 64 8Z" fill="currentColor"/><circle cx="34" cy="56" r="5" fill="${S}"/><circle cx="46" cy="76" r="3.5" fill="${S}"/>` },
  { key: 'cloud', label: 'Cloud', svg: `<path d="M24 76 C10 76 6 60 16 54 C12 38 30 30 40 38 C44 22 70 20 76 38 C92 36 98 56 86 64 C92 74 84 78 78 76Z" fill="currentColor"/><path d="M30 50 C32 44 38 42 42 44" stroke="${W}" stroke-width="4" fill="none" stroke-linecap="round" opacity=".6"/>` },
  {
    key: 'rainbow',
    label: 'Rainbow',
    svg: `<g fill="none" stroke-width="10" stroke-linecap="round"><path d="M10 80 A40 40 0 0 1 90 80" stroke="currentColor"/><path d="M22 80 A28 28 0 0 1 78 80" stroke="#F2C14E"/><path d="M34 80 A16 16 0 0 1 66 80" stroke="#4C9BE8"/></g>`,
  },
  { key: 'sparkle', label: 'Sparkle', svg: `<path d="M50 4 C54 38 62 46 96 50 C62 54 54 62 50 96 C46 62 38 54 4 50 C38 46 46 38 50 4Z" fill="currentColor"/><path d="M82 10 C83 18 85 20 92 21 C85 22 83 24 82 32 C81 24 79 22 72 21 C79 20 81 18 82 10Z" fill="currentColor" opacity=".7"/>` },
  { key: 'arrow', label: 'Arrow', svg: `<path d="M8 42 H58 V22 L94 50 L58 78 V58 H8Z" fill="currentColor"/>` },
  { key: 'curly-arrow', label: 'Curly arrow', svg: `<path d="M12 70 C12 30 50 18 62 40 C72 58 46 70 40 54 C34 38 62 22 84 34" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"/><path d="M70 22 L88 36 L68 46" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>` },
  { key: 'speech', label: 'Speech bubble', svg: `<path d="M14 14 H86 A8 8 0 0 1 94 22 V62 A8 8 0 0 1 86 70 H40 L20 90 L24 70 H14 A8 8 0 0 1 6 62 V22 A8 8 0 0 1 14 14Z" fill="currentColor"/><rect x="18" y="28" width="50" height="7" rx="3.5" fill="${W}" opacity=".7"/><rect x="18" y="44" width="36" height="7" rx="3.5" fill="${W}" opacity=".7"/>` },
  { key: 'thought', label: 'Thought bubble', svg: `<ellipse cx="54" cy="40" rx="40" ry="30" fill="currentColor"/><circle cx="20" cy="78" r="8" fill="currentColor"/><circle cx="8" cy="93" r="5" fill="currentColor"/><circle cx="40" cy="30" r="7" fill="${W}" opacity=".5"/>` },
  { key: 'tag', label: 'Tag', svg: `<path d="M8 30 L30 10 H92 V90 H30 L8 70Z" fill="currentColor"/><circle cx="26" cy="50" r="7" fill="${W}"/><rect x="42" y="38" width="40" height="7" rx="3.5" fill="${W}" opacity=".7"/><rect x="42" y="55" width="28" height="7" rx="3.5" fill="${W}" opacity=".7"/>` },
  { key: 'banner', label: 'Banner', svg: `<path d="M2 34 H18 V70 H2 L10 52Z M98 34 H82 V70 H98 L90 52Z" fill="currentColor" opacity=".75"/><rect x="14" y="26" width="72" height="38" rx="3" fill="currentColor"/><path d="M14 64 L18 70 V64Z M86 64 L82 70 V64Z" fill="${S}"/>` },
  {
    key: 'badge',
    label: 'Badge',
    svg: `<path d="M50 4 L58 14 L71 10 L74 23 L87 26 L83 39 L94 48 L84 57 L88 70 L75 73 L71 86 L58 82 L50 93 L42 82 L29 86 L25 73 L12 70 L16 57 L6 48 L17 39 L13 26 L26 23 L29 10 L42 14Z" fill="currentColor"/><circle cx="50" cy="49" r="26" fill="none" stroke="${W}" stroke-width="4" stroke-dasharray="4 5"/>`,
  },
  { key: 'tick', label: 'Tick', svg: `<path d="M10 54 L38 82 L92 18" fill="none" stroke="currentColor" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>` },
  { key: 'cross', label: 'Cross', svg: `<path d="M18 18 L82 82 M82 18 L18 82" stroke="currentColor" stroke-width="15" stroke-linecap="round"/>` },
  { key: 'exclaim', label: 'Exclamation mark', svg: `<rect x="38" y="6" width="24" height="62" rx="12" fill="currentColor"/><circle cx="50" cy="85" r="11" fill="currentColor"/>` },
  { key: 'note', label: 'Music note', svg: `<path d="M38 72 V18 L86 8 V62" fill="none" stroke="currentColor" stroke-width="8" stroke-linejoin="round"/><ellipse cx="26" cy="76" rx="15" ry="11" fill="currentColor"/><ellipse cx="74" cy="66" rx="15" ry="11" fill="currentColor"/>` },
  {
    key: 'cup',
    label: 'Cup',
    svg: `<path d="M16 34 H74 V64 A20 20 0 0 1 54 84 H36 A20 20 0 0 1 16 64Z" fill="currentColor"/><path d="M74 42 H82 A10 10 0 0 1 82 62 H74" fill="none" stroke="currentColor" stroke-width="7"/><path d="M34 8 C28 16 40 20 34 28 M50 8 C44 16 56 20 50 28" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" opacity=".6"/><rect x="24" y="42" width="8" height="24" rx="4" fill="${W}" opacity=".5"/>`,
  },
  { key: 'book', label: 'Book', svg: `<path d="M8 20 C24 14 38 16 50 24 C62 16 76 14 92 20 V84 C76 78 62 80 50 88 C38 80 24 78 8 84Z" fill="currentColor"/><path d="M50 24 V88" stroke="${S}" stroke-width="4"/><path d="M18 34 C26 31 34 32 40 35 M18 46 C26 43 34 44 40 47 M60 35 C66 32 74 31 82 34" stroke="${W}" stroke-width="3" opacity=".7" fill="none" stroke-linecap="round"/>` },
  { key: 'pencil', label: 'Pencil', svg: `<path d="M70 10 L90 30 L34 86 L10 90 L14 66Z" fill="currentColor"/><path d="M14 66 L34 86 L10 90Z" fill="#F7E0B8"/><path d="M10 90 L13 79 L21 87Z" fill="#2E3036"/><path d="M60 20 L80 40" stroke="${W}" stroke-width="4" opacity=".6"/>` },
  { key: 'envelope', label: 'Envelope', svg: `<rect x="6" y="20" width="88" height="62" rx="6" fill="currentColor"/><path d="M8 24 L50 58 L92 24" fill="none" stroke="${W}" stroke-width="5" stroke-linejoin="round" opacity=".8"/>` },
  { key: 'house', label: 'House', svg: `<path d="M50 8 L94 46 H82 V90 H18 V46 H6Z" fill="currentColor"/><rect x="40" y="58" width="20" height="32" rx="3" fill="${W}" opacity=".75"/><rect x="24" y="52" width="12" height="12" rx="2" fill="${W}" opacity=".6"/>` },
  { key: 'mountains', label: 'Mountains', svg: `<path d="M2 88 L36 30 L58 66 L70 48 L98 88Z" fill="currentColor"/><path d="M36 30 L46 47 L40 44 L34 50 L28 44Z" fill="${W}"/><circle cx="80" cy="20" r="9" fill="#F2C14E"/>` },
  { key: 'wave', label: 'Wave', svg: `<path d="M4 60 C16 40 28 40 40 60 C52 80 64 80 76 60 C84 46 90 44 96 48 V92 H4Z" fill="currentColor"/><path d="M4 44 C16 24 28 24 40 44 C52 64 64 64 76 44 C84 30 90 28 96 32" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" opacity=".55"/>` },
  { key: 'pin', label: 'Map pin', svg: `<path d="M50 96 C36 74 16 58 16 38 A34 34 0 0 1 84 38 C84 58 64 74 50 96Z" fill="currentColor"/><circle cx="50" cy="38" r="13" fill="${W}"/>` },
  { key: 'clip', label: 'Paper clip', svg: `<path d="M38 84 V22 A14 14 0 0 1 66 22 V72 A8 8 0 0 1 50 72 V28" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"/>` },
  { key: 'bow', label: 'Bow', svg: `<path d="M50 46 C36 26 10 20 8 40 C6 58 34 58 50 50Z M50 46 C64 26 90 20 92 40 C94 58 66 58 50 50Z" fill="currentColor"/><path d="M46 52 L32 90 L42 84 L48 92 L50 54Z M54 52 L68 90 L58 84 L52 92 L50 54Z" fill="currentColor" opacity=".8"/><circle cx="50" cy="48" r="8" fill="currentColor"/><circle cx="48" cy="46" r="3" fill="${W}" opacity=".6"/>` },
  { key: 'bolt', label: 'Lightning', svg: `<path d="M58 4 L16 56 H44 L36 96 L84 40 H54Z" fill="currentColor"/>` },
  {
    key: 'smile',
    label: 'Smiley',
    svg: `<circle cx="50" cy="50" r="44" fill="currentColor"/><circle cx="35" cy="40" r="6" fill="#2E3036"/><circle cx="65" cy="40" r="6" fill="#2E3036"/><path d="M30 60 C38 74 62 74 70 60" fill="none" stroke="#2E3036" stroke-width="6" stroke-linecap="round"/>`,
  },
];

const BY_KEY = new Map(STICKERS.map((s) => [s.key, s]));

export function sticker(key: string | undefined): Sticker {
  return BY_KEY.get(key ?? '') ?? STICKERS[0];
}
