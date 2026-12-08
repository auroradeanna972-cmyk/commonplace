// What the app stores. Every section is a view over these items.
// Every item has created / updated stamps and a deleted marker (kept so sync can
// pass deletions on), plus `refs`: every id it points at, for "Mentioned in".

export type Kind = 'food' | 'page' | 'topic' | 'contents' | 'notebook' | 'ink' | 'book' | 'cover' | 'quote' | 'show' | 'board' | 'note' | 'picture' | 'collection' | 'record' | 'chart' | 'template';

export type Paper = 'blank' | 'lined' | 'squared' | 'dotted';
export type PageSize = 'a4' | 'a5' | 'endless';
export type NotebookStyle = 'standard' | 'recipe' | 'scrapbook' | 'album';
export type CoverColour = 'violet' | 'apricot' | 'sage' | 'rose' | 'sky';

export interface Base {
  id: string;
  kind: Kind;
  created: number; // ms since 1970, UTC
  updated: number;
  deleted: boolean;
  source: string; // 'app', 'import:notion', ...
  refs: string[]; // derived on save: links + topics + parents
}

/** A typed page. Today's page is a page with a `day`. */
export interface PageItem extends Base {
  kind: 'page';
  title: string;
  day: string | null; // 'YYYY-MM-DD' for a day page
  doc: unknown | null; // editor document (JSON)
  text: string; // plain text, for search
  topics: string[]; // topic ids
  links: string[]; // ids linked from the text
  // Notebook pages only (left out on older pages and loose pages):
  notebook?: string | null; // notebook id
  order?: number; // position in the notebook; any number, smaller comes first
  paper?: Paper | null; // null = the notebook's default
  size?: PageSize | null; // null = the notebook's default
  recipe?: Recipe; // a page in a recipe book (left out on other pages)
  scrap?: Scrap; // a page in a scrapbook (left out on other pages)
  album?: Album; // a page in a photo album (left out on other pages)
}

/** A scrapbook page's paper. */
export type ScrapPaper = 'white' | 'cream' | 'kraft' | 'charcoal';
export type ScrapPattern = 'plain' | 'dotted' | 'squared';
export type ScrapFrame = 'plain' | 'instant' | 'rounded' | 'circle' | 'torn' | 'stamp';
export type TapePattern = 'plain' | 'stripes' | 'dots' | 'grid' | 'gingham';
export type WordStyle = 'plain' | 'heading' | 'typewriter' | 'tag';

/**
 * One thing placed on a scrapbook page, in page px (A4 is 794 wide): its centre, size, turn (degrees) and layer.
 * A photo points at a picture item (null = an empty frame to fill).
 */
export interface ScrapPiece {
  id: string;
  type: 'photo' | 'sticker' | 'tape' | 'words';
  cx: number;
  cy: number;
  w: number;
  h: number;
  rot: number;
  z: number;
  picture?: string | null; // photo
  frame?: ScrapFrame; // photo
  caption?: string; // photo, under an instant frame
  sticker?: string; // sticker: its key
  colour?: string; // sticker, tape and words: a scrapbook colour key
  pattern?: TapePattern; // tape
  words?: string; // words
  style?: WordStyle; // words
  size?: number; // words: text size, page px
}

/** How many photos a photo album page shows. */
export type AlbumLayout = 1 | 2 | 4 | 6;

/** One spot on a photo album page: a picture item (null = empty), its caption, and whether it fills the spot or shows whole. */
export interface AlbumPhoto {
  id: string;
  picture: string | null;
  caption: string;
  fit: 'fill' | 'whole';
}

/**
 * A photo album page. Its photos fill the layout's spots in order; any past the layout are kept (not shown)
 * until the layout grows again or they're moved to a new page. Date is 'YYYY-MM-DD' or ''.
 */
export interface Album {
  layout: AlbumLayout;
  paper: ScrapPaper;
  date: string;
  place: string;
  photos: AlbumPhoto[];
}

export interface Scrap {
  paper: ScrapPaper;
  pattern: ScrapPattern;
  pieces: ScrapPiece[];
}

/** How an ingredient is measured: metric only, no cups. '' is a count ("2 eggs"). */
export type RecipeUnit = 'g' | 'kg' | 'ml' | 'l' | 'tsp' | 'tbsp' | 'pinch' | '';

export interface Ingredient {
  id: string;
  amount: number | null; // null: no amount ("salt and pepper")
  to?: number | null; // the top of a range ("2–3 cloves")
  unit: RecipeUnit;
  name: string;
  note: string; // after a comma: "sifted"
  // For nutrition (left out = worked out from the name and amount):
  food?: string | null; // 'uk:<CoFID code>', a food item's id, or 'none' to leave it out
  grams?: number | null; // what the line weighs as written, when you've said
}

/** Nutrition per 100 g, as on a UK label (null where it isn't known). */
export interface Nutrients {
  kj: number | null;
  kcal: number | null;
  fat: number | null;
  sat: number | null;
  carb: number | null;
  sugar: number | null;
  fibre: number | null;
  protein: number | null;
  salt: number | null;
}

/** A food of your own for recipes' nutrition: typed from a pack, or found by its barcode on Open Food Facts. */
export interface FoodItem extends Base {
  kind: 'food';
  name: string;
  brand: string;
  barcode: string | null;
  per100: Nutrients;
  from: 'pack' | 'openfoodfacts';
  each?: number | null; // grams in one ("1 bar")
}

/** Ingredients under a heading ("For the sauce"); the first group's title is often empty. */
export interface IngredientGroup {
  id: string;
  title: string;
  items: Ingredient[];
}

export interface RecipeStep {
  id: string;
  text: string;
}

/** A recipe: the page's title is its name, its topics its tags and its text the notes. */
export interface Recipe {
  serves: number | null;
  makes: string; // '' = "Serves 4"; otherwise what it makes: "Makes 12 biscuits"
  prepMins: number | null;
  cookMins: number | null;
  ovenC: number | null;
  ovenFan: boolean; // the temperature typed is a fan oven's
  book: string | null; // a cookbook in your Library
  bookPage: string;
  url: string;
  from: string; // anywhere else: "Nan's", a restaurant
  photos: string[]; // picture ids, the first is the main one
  groups: IngredientGroup[];
  steps: RecipeStep[];
}

/** A notebook: a cover, default paper and size. Its pages point at it. */
export interface NotebookItem extends Base {
  kind: 'notebook';
  title: string;
  cover: CoverColour;
  paper: Paper;
  size: PageSize;
  book?: string | null; // the book in your Library this notebook is for (left out on other notebooks)
  style?: NotebookStyle; // left out = standard

}

export type InkTool = 'pen' | 'pencil' | 'highlighter';

/** One stroke of handwriting, as vectors in page px (A4 is 794 wide on every device). */
export interface InkStroke {
  id: string;
  tool: InkTool;
  colour: string; // an ink colour name from the theme ('navy', 'pink', ...)
  width: number; // base width, page px
  pts: number[]; // x, y, pressure, x, y, pressure, ...
}

/** A page's handwriting, kept apart from its text so writing and typing on two devices don't overwrite each other. Id: 'ink:<page id>'. */
export interface InkItem extends Base {
  kind: 'ink';
  page: string;
  strokes: InkStroke[];
}

/** A topic: a page that can sit under several parents, with other names. */
export interface TopicItem extends Base {
  kind: 'topic';
  title: string;
  aliases: string[];
  parents: string[]; // topic ids
  doc: unknown | null;
  text: string;
  links: string[];
}

export interface Chapter {
  id: string;
  name: string;
  topics: string[]; // topic ids in your order
}

/** The contents page: your chapters, arranged by hand. One item, id 'contents'. */
export interface ContentsItem extends Base {
  kind: 'contents';
  chapters: Chapter[];
}

export type ReadingState = 'wish' | 'tbr' | 'planned' | 'reading' | 'read' | 'dnf';

/** A book in the Library, with your own notes on it. */
export interface BookItem extends Base {
  kind: 'book';
  title: string;
  authors: string[];
  isbn: string; // digits (and X), '' when not known
  pages: number | null;
  year: number | null;
  publisher: string;
  state: ReadingState;
  categories: string[]; // your own words: fantasy, witchcraft, history…
  rating: number | null; // ½ to 5, in halves
  started: string | null; // 'YYYY-MM-DD'
  finished: string | null;
  doc: unknown | null; // your notes (editor document)
  text: string;
  links: string[];
  lookup?: 'pending' | null; // added offline: details to fill in from Open Library when back online
  order?: number | null; // your own order on the shelves
  series?: string; // the series it belongs to, in your words ('' or missing when none)
}

/** A book's cover or a film's poster, kept apart so editing never resends the picture. Id: 'cover:<book or show id>'. */
export interface CoverItem extends Base {
  kind: 'cover';
  book: string; // the book's or the film's id
  data: string; // a small WebP (or JPEG) picture as a data: address, about 400 px tall
  colour: string; // the spine colour, '#rrggbb'
  from: 'openlibrary' | 'tmdb' | 'own';
}

/** A passage from a book, with its page. It can be pulled into any note and stays linked to the book. */
export interface QuoteItem extends Base {
  kind: 'quote';
  book: string;
  text: string;
  page: string; // as printed: '42', 'xii', '120-121', or ''
  note: string; // your thoughts on it, optional
}

export type WatchState = 'want' | 'watching' | 'watched' | 'stopped';
export type ShowFormat = 'film' | 'series';

/** One time you watched something. Rewatches are more of these. */
export interface Watch {
  id: string;
  day: string | null; // 'YYYY-MM-DD', or null when you don't know when
  where: string; // 'Cinema', 'At home', 'Netflix'… in your words
  with: string; // who with, optional
  // An episode of a series (imported from Netflix); left out for a whole watch.
  season?: number | null;
  episode?: number | null;
}

/** A film or a series in Media, with how you felt about it. */
export interface ShowItem extends Base {
  kind: 'show';
  title: string;
  format: ShowFormat;
  year: number | null;
  state: WatchState;
  rating: number | null; // ½ to 5, in halves
  feelings: string[]; // 'comforting', 'funny'… and your own words
  recommendedBy: string; // who suggested it, optional
  watches: Watch[];
  doc: unknown | null; // your comments (editor document)
  text: string;
  links: string[];
  topics?: string[]; // topic ids
  book?: string | null; // the book in your Library it was adapted from
  // Filled in from TMDB (left out until looked up):
  tmdb?: { id: number; type: 'movie' | 'tv' } | null;
  genres?: string[];
  runtime?: number | null; // minutes (a typical episode for a series)
  seasons?: number | null;
  cast?: string[];
  available?: ShowAvailability | null; // where to watch in the UK when last checked
  seasonList?: SeasonInfo[]; // a series' seasons (from TMDB, or the ones you add)
  seasonMarks?: SeasonMark[]; // what you've watched of each season, and your stars for it
  lookup?: 'pending' | null; // added offline: details to fill in when back online
}

/** A season of a series. Season 0 is TMDB's "Specials". */
export interface SeasonInfo {
  number: number;
  name: string;
  episodes: number | null; // how many, when known
  year: number | null;
}

/** Your progress through a season: all of it, or the episodes you've ticked. */
export interface SeasonMark {
  season: number;
  done: boolean;
  episodes: number[]; // episode numbers watched (when not done as a whole)
  rating: number | null; // ½ to 5
}

export interface ShowAvailability {
  link: string;
  stream: string[];
  free: string[];
  rent: string[];
  buy: string[];
  checked: string; // 'YYYY-MM-DD'
}

export type StickyColour = 'butter' | 'peach' | 'pink' | 'lilac' | 'sky' | 'mint';
/** sticky, text and node show a note's writing (node: in a mind map); thing shows something of yours (a page, book, film, topic, quote or picture). */
export type CardStyle = 'sticky' | 'text' | 'thing' | 'node';

/** Where a note sits on a board, in board px (the board is endless; 0, 0 is where it started). Colour and style belong to the place, not the note. */
export interface BoardCard {
  id: string;
  item: string; // the note's id, or the page, book, film, topic, quote or picture it shows
  x: number;
  y: number;
  w: number;
  h: number;
  z: number; // stacking order, higher is on top
  style: CardStyle;
  colour: StickyColour;
  // Mind maps (left out on other cards):
  parent?: string | null; // the card above it in a mind map
  folded?: boolean; // its branch is hidden
}

/** An arrow joining two cards; it follows them when they move. */
export interface BoardArrow {
  id: string;
  from: string; // card id
  to: string; // card id
}

/** A labelled area. Moving it carries the notes and writing inside it. */
export interface BoardFrame {
  id: string;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A board: an endless canvas of cards, with arrows and frames. Its handwriting is an ink item, 'ink:<board id>'. */
export interface BoardItem extends Base {
  kind: 'board';
  title: string;
  cards: BoardCard[];
  arrows?: BoardArrow[];
  frames?: BoardFrame[];
}

/** A note on its own: a sticky or text box's writing, so the same note can sit in several places. */
export interface NoteItem extends Base {
  kind: 'note';
  doc: unknown | null;
  text: string;
  links: string[];
}

/** A picture placed on a board, or a record's photo: a shrunk copy, synced like covers. It belongs to that board or record. */
export interface PictureItem extends Base {
  kind: 'picture';
  board: string; // the board (or record) it belongs to
  data: string; // WebP (or JPEG) as a data: address, at most 1200 px on its longest side
  w: number; // its size in px, for its shape
  h: number;
}

export type PropType = 'text' | 'number' | 'date' | 'select' | 'multi' | 'check' | 'rating' | 'url' | 'link' | 'photo';

/** A property (a column) of a collection. The first is always the record's name (id 'name', text). */
export interface CollectionProp {
  id: string;
  name: string;
  type: PropType;
  options?: string[]; // select and multi-select: the choices, in your order
  target?: string | null; // link: the collection its records link to
}

export type ViewLayout = 'table' | 'list' | 'gallery' | 'board' | 'calendar' | 'shelf';
export type FilterOp = 'contains' | 'is' | 'isNot' | 'has' | 'hasNot' | 'eq' | 'gt' | 'lt' | 'before' | 'after' | 'checked' | 'unchecked' | 'empty' | 'notEmpty';

/** One rule a record must meet to show in a view. */
export interface ViewFilter {
  id: string;
  prop: string;
  op: FilterOp;
  value: string | number | null; // what to compare with (text, a choice, a number, a date or a record id)
}

export interface ViewSort {
  prop: string;
  desc: boolean;
}

/** A saved way of looking at a collection: its layout, which records show, their order and grouping. */
export interface CollectionView {
  id: string;
  name: string;
  layout: ViewLayout;
  filters: ViewFilter[];
  sort: ViewSort[];
  group: string | null; // a choice, several-choices or tick-box property
  date?: string | null; // calendar: the date property records sit on
}

/** A collection: a table of your own, such as Places or Plants. Its records point at it. */
export interface CollectionItem extends Base {
  kind: 'collection';
  title: string;
  colour: CoverColour;
  props: CollectionProp[];
  views?: CollectionView[]; // left out until you make or change a view (then "All", a table, is the first)
}

/** One value of a record: text, url and date ('YYYY-MM-DD') are strings; select and photo (a picture item's id) are strings; multi and link are string arrays; rating is ½ to 5. */
export type RecordValue = string | number | boolean | string[] | null;

/** A record in a collection: its name, its property values (by property id) and your notes on it. */
export interface RecordItem extends Base {
  kind: 'record';
  collection: string;
  title: string; // the name property's value
  values: Record<string, RecordValue>;
  doc: unknown | null;
  text: string;
  links: string[];
  related: string[]; // every record its link properties point at (kept in step with values)
  order?: number; // the order rows were added in; smaller comes first
}

export type ChartType = 'bar' | 'line' | 'ring' | 'scatter';
export type ChartSummary = 'count' | 'sum' | 'average';

/** A chart of your own, drawn from a collection (through one of its views) or from your books or films. */
export interface ChartItem extends Base {
  kind: 'chart';
  title: string; // '' = worded from what it shows
  source: string; // what it draws from: a collection's id, or 'books' / 'films' (charts use Base.source for this; they're never imported)
  view: string | null; // a collection's view whose filters it uses (null = every record)
  type: ChartType;
  x: string; // the field it groups by (bar, line, ring) or plots across (scatter)
  step: 'month' | 'year'; // how a date field is grouped
  summary: ChartSummary; // scatter ignores it
  y: string | null; // the number added up or averaged; plotted up on a scatter
}

/**
 * One of your own templates: a page (its title, text, topics, paper and size; its handwriting is an ink item
 * 'ink:<template id>', like a page's) or a collection's layout (properties and views, no records).
 * The page fields have a page's names, so the page editor saves straight into it. Words in {{double braces}}
 * are filled in when it's used. It points at nothing, so it never shows in "Mentioned in".
 */
export interface TemplateItem extends Base {
  kind: 'template';
  name: string;
  makes: 'page' | 'collection';
  title: string;
  doc: unknown | null;
  text: string;
  topics: string[];
  links: string[];
  paper: Paper | null; // null = the notebook's own
  size: PageSize | null;
  colour: CoverColour | null;
  props: CollectionProp[];
  views: CollectionView[];
  scrap?: Scrap; // a scrapbook page template (photos left as empty frames)
  album?: Album; // a photo album page template (photos taken out)
}

export type Item = FoodItem | PageItem | TopicItem | ContentsItem | NotebookItem | InkItem | BookItem | CoverItem | QuoteItem | ShowItem | BoardItem | NoteItem | PictureItem | CollectionItem | RecordItem | ChartItem | TemplateItem;
export type ItemOf<K extends Kind> = Extract<Item, { kind: K }>;

/** Fields a caller provides when creating an item. */
export type Draft<K extends Kind> = Omit<ItemOf<K>, keyof Base> & Partial<Pick<Base, 'id' | 'source'>>;

export const CONTENTS_ID = 'contents';

/** Every id an item points at, without repeats or itself. */
export function refsOf(item: Item): string[] {
  const out = new Set<string>();
  if (item.kind === 'page') {
    item.links.forEach((r) => out.add(r));
    item.topics.forEach((r) => out.add(r));
    if (item.notebook) out.add(item.notebook);
    if (item.recipe?.book) out.add(item.recipe.book);
  } else if (item.kind === 'topic') {
    item.links.forEach((r) => out.add(r));
    item.parents.forEach((r) => out.add(r));
  } else if (item.kind === 'book' || item.kind === 'show') {
    item.links.forEach((r) => out.add(r));
    if (item.kind === 'show') {
      item.topics?.forEach((r) => out.add(r));
      if (item.book) out.add(item.book);
    }
  } else if (item.kind === 'note') {
    item.links.forEach((r) => out.add(r));
  } else if (item.kind === 'record') {
    // Notes' links and the records it links to in link properties (not its collection, which lists it anyway).
    item.links.forEach((r) => out.add(r));
    item.related.forEach((r) => out.add(r));
  } else if (item.kind === 'board') {
    item.cards.forEach((c) => out.add(c.item));
  } else if (item.kind === 'contents') {
    item.chapters.forEach((c) => c.topics.forEach((r) => out.add(r)));
  }
  out.delete(item.id);
  return [...out];
}

/** Local date as 'YYYY-MM-DD' (the phone's or Surface's own time zone). */
export function dayKey(d: Date = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** '2026-12-02' → 'Wednesday 2 Dec 2026'. */
export function dayTitle(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return `${WEEKDAYS[date.getDay()]} ${d} ${MONTHS[m - 1]} ${y}`;
}

/** A timestamp as '2 Dec 2026'. */
export function shortDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}
