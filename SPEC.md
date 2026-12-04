# Commonplace: a digital commonplace book (the "Second Brain" app)

Plan, 27 Nov 2026. Nothing is built yet. Decisions are in section 9; anything marked **(to confirm)** still needs your go-ahead.

## 1. What it is, and what Notion gets wrong for you

A single personal notebook for everything: typed notes, handwriting, sketches, whiteboards, mind maps, sticky notes, scrapbooks, recipes, books and your own databases. Used on the Surface Go 3 (pen and keyboard) and on the phone (Galaxy Z Flip 7).

Notion feels like "a random assortment of pages" because every page is a box in a tree, and a note can only live in one box. This app works the other way round:

- **Everything is a note first, filed later (or never).** Capture goes to Today. You can drag it into a notebook, a board or a book later, or leave it where it is and let links find it.
- **A note can appear in more than one place.** The same sticky note can sit on a whiteboard and in a notebook page. Edit it once, it changes everywhere.
- **Every item shows where else it appears.** Every page, book, recipe and record has a "Mentioned in" panel (backlinks). This is the knowledge tree you described for books, but it works for everything.
- **Free placement when you want it, flowing text when you don't.** Any page can be a flowing document or a free canvas where text, ink, photos and stickies go anywhere.

## 2. Principles

- **Organic, not rigid.** No forced hierarchy. Notebooks, tags and links are all optional and can be mixed.
- **Pen is first class on the Surface.** Handwriting feels immediate (pressure, low lag, palm rejection, the pen's eraser end works).
- **Capture in seconds on the phone.** Typed note, photo, or scan a book's barcode.
- **Works offline on both devices.** Everything is stored on the device first and syncs when online.
- **British English and metric throughout.** A4/A5 page sizes, 5 mm squares, grams, millilitres, °C (with fan), dates as 27 Nov 2026.
- **Private.** Only you can read your data. No analytics, no AI sending your notes anywhere.
- **One theme file.** Colours, type, spacing and radius live as named tokens, like the health app.

## 3. Platform and stack

**Decided 27 Nov 2026: one web app, offline-first, wrapped as an installed app on each device** (chosen for the best offline use).

- **Surface Go 3:** a small Windows app (Tauri) around the web app, using Edge's engine (WebView2), so pen support is the same as Edge: pressure, tilt, the eraser end, the barrel button, and low-latency drawing (`desynchronized` canvas plus the Ink API that Windows uses to cut pen lag). Notes are kept in a real database file on the Surface, not in browser storage. Until the wrapper exists, the same app runs installed from Edge (with persistent storage requested).
- **Phone:** an Android WebView app like Hearthbook, with the pages bundled inside, so it works with no signal (and can add a home-screen or cover-screen quick-capture widget later).
- **Offline-first:** everything is saved on the device first; searching, writing, drawing and every section work offline. Sync sends queued changes when online. Only lookups (book covers, film posters, where to watch) need a connection; items added offline fill in later.
- **Safety net:** an automatic weekly backup file of all notes to a folder you choose, as well as the JSON export.
- **Why not native:** a native Android app would not run on the Surface, and a native Windows app would not run on the phone. Flutter or similar could do both, but its Windows pen support is weaker than Chromium's, and you already have a working web + Android + Supabase setup to copy.
- **Storage:** IndexedDB on each device (photos as compressed WebP blobs, not localStorage, so there's room for scrapbooks and albums).
- **Sync (decided):** Supabase, the same account as Hearthbook (a new table and a private storage bucket, under your existing free project). Last change wins per item, stamped by the server clock, as in Hearthbook. Free tier: 500 MB of notes and 1 GB of photos (about 5,000 photos at 1600 px).
- **Build tools:** TypeScript with Vite, so Node.js LTS gets installed on the PC (Hearthbook is one hand-written file, which won't scale to this). The Windows wrapper (Tauri) also needs the Rust toolchain and Microsoft's C++ build tools; those are installed when the wrapper is built, not at the start. The Android wrapper uses the existing Android Studio and Gradle setup.
- **Open-source pieces (all MIT or similar, checked before use):** perfect-freehand (smooth pressure strokes), a rich-text editor (TipTap/ProseMirror), Chart.js or similar for charts, and Open Library for book lookups (no API key).
- **Not used:** tldraw (needs a paid or watermarked licence). The canvas is our own.

## 4. Data model (every view is a view over the same data)

Each record has id, created, updated, deleted (kept as a marker so sync can pass on deletions) and source.

- **Notebook:** name, cover (colour or image), default paper, default page size, style (standard, scrapbook, photo album, recipe book, journal).
- **Page:** title, notebook (optional), mode (flow or canvas), paper (blank, lined, squared, dotted), size (A4, A5 or endless), template, tags, date.
- **Block:** the content unit. Kinds: text, heading, checklist, quote, image, ink, sticky note, mind-map node, embedded view (a database table or chart), link card (to a book, page or record). On a canvas each placement has x, y, width, rotation and layer.
- **Placement:** a block's position on a page or board. A block can have several placements (this is how one note lives in two places).
- **Ink stroke:** points with pressure and tilt, tool (pen, pencil, highlighter), colour, width. Stored as vectors, so they stay sharp at any zoom.
- **Link:** from a block to a page, book, record or tag. Created automatically when you type `[[` or `@`, or drag a book onto a page.
- **Tag.**
- **Collection (database):** name, properties (text, number, date, select, multi-select, checkbox, rating, URL, link to another collection, file), and views.
- **Record:** a row in a collection. Also has its own page for notes.
- **View:** table, board, gallery, list, calendar or shelf; filters, sort, group.
- **Chart:** built from a view: bar, line, pie or scatter; field and summary (count, sum, average).
- **Template:** a saved page or record layout with placeholders.
- **Attachment:** photo or file, stored on the device and in the private bucket.

Books and recipes are built-in collections, so they get tables, filters, charts and backlinks for free.

## 5. Navigation

- **Surface (landscape):** left rail: Today, Notebooks, Library, Boards, Collections, Search, Knowledge map. Right panel (toggle): "Mentioned in", outline, page settings.
- **Phone:** bottom bar: Today, Notebooks, Library, Search, and a central + for quick capture (note, photo, book by barcode).

## 6. Sections

### Today (inbox and journal)

- One page per day, created when you first write in it. Quick capture lands here.
- A gentle prompt card if you want one (like the journal you shared), but no streaks or guilt.
- Drag anything from Today into a notebook, board or book.

### Notebooks

- Shown as covers on a shelf.
- Page views: blank, lined, squared (5 mm), dotted. A4, A5 or endless. Pages can mix typed text and handwriting.
- Pen tools: pen, pencil, highlighter, eraser (the pen's back end erases), lasso to select, move, resize or recolour strokes; shapes snap when you hold at the end of a stroke.
- Notebook styles:
  - **Standard:** pages in order with a page strip.
  - **Scrapbook:** canvas pages with photos, stickers, washi-tape strips, cut-out frames, handwriting.
  - **Photo album:** layouts of 1, 2, 4 or 6 photos with caption, date and place.
  - **Recipe book:** each page uses the Recipe template (below).

### Recipe template

- Title, photo(s), source or place (a book, a website, "Nan's", a restaurant), tags.
- Serving size and servings, with a scaler (change 4 to 6 and amounts update).
- Ingredients in metric (g, ml, tsp, tbsp; no cups), grouped (for the sauce, for the topping).
- Method as numbered steps, oven in °C with fan and gas mark.
- Nutrition per serving and per 100 g, in UK label order: energy (kJ / kcal), fat, saturates, carbohydrate, sugars, fibre, protein, salt.
- Recipes form a collection: filter by tag, ingredient or time; link a recipe to a cookbook in the Library.

### Boards (whiteboards and mind maps)

- Endless canvas with pen, text boxes, sticky notes (colours, sizes), shapes, arrows, images and frames.
- Mind-map mode: tap a node and press Enter for a sibling or Tab for a child; tidy layout on demand; any node can link to a page, book or record.
- Drag any existing note or book onto a board (it is the same note, not a copy).

### Library (your first section idea)

- **Shelves view:** books as spines on wooden shelves, like your images, coloured from each cover, with optional decorations (mushrooms, crystals, a fairy) between groups. A covers view and a list view as well.
- **Reading states:** Wish list, To be read, Planned, Reading, Read, Did not finish. Shelves can be arranged by state, category, author, colour or your own order.
- **Wish list and Read list by category:** categories are your own (fantasy, witchcraft, history…), a book can have several.
- **Add a book:** search by title, author or ISBN, or scan the barcode with the phone camera; details and cover from Open Library; edit anything.
- **Covers:** your own cover always wins. Add one from a photo (the phone's camera or a scan of your copy), a picture file, pasting, or dragging an image onto the book on the Surface. Without one, the cover comes from Open Library. Covers are kept on the device (compressed), synced, work offline, and set each spine's colour.
- **Bringing your Notion books across:** the Notion import (phase 8, or earlier for the Library if you want) reads the book database's export: titles, authors, states and notes, plus covers. Covers uploaded to Notion come out as files in the export; covers that were web links come out as the link and are downloaded once and kept. To check on one real exported book page (structure only) before building it.
- **Filter and sort:** author, title, ISBN, reading state, category, rating, date finished.
- **Book page:** details, your rating, dates started and finished, notes, quotes (with page number), and reading sessions if you want them.
- **The knowledge tree:** mention a book anywhere (`@The Book Thief`) or drag it onto a page or board. The book's page then lists every note, notebook page, board and topic that refers to it, and the Knowledge map shows the book with everything linked to it. Quotes can be pulled into other notes and keep their link back to the book.
- Charts for free (books read per month, by category, pages per year).

### Films and TV

The problem: forgetting whether you've watched something and whether you liked it.

- **"Have I seen it?" first.** One search box (also in the phone's quick search) answers straight away: "Watched 14 Mar 2025 · 4½ stars", "Want to watch", or "Not in your list", with Add right there. Made for scrolling Netflix and wondering.
- **States:** Want to watch, Watching, Watched, Stopped watching. Rewatches are kept as extra dates.
- **Stars:** 0.5 to 5 in half stars (tap a star, tap it again for a half), shown as "4½" wherever the title appears. (Changed 2 Dec 2026 from the four one-tap verdicts.)
- **How you felt:** feeling chips, as many as fit: comforting, funny, moving, thought-provoking, uplifting, tense, sad, scary, nostalgic, romantic, plus your own words.
- **Comments:** your own notes, as long as you like, with `[[links]]` and @mentions like any note.
- **Topics:** link a film or series to any topic (Inside Out to Psychology and Emotions), so it shows on the topic's page beside its notes and books, and on the knowledge map.
- **Recommended by:** who suggested it (your therapist, a friend, a podcast), optional, searchable.
- **Series:** seasons as ticks (and episodes only if you want them), "up to S2 E5", and stars per season as well as overall.
- **Each watch:** date, where (cinema, at home, a service), who with (optional).
- **Lookup:** title search fills in the poster, year, genre, runtime, cast and where to watch in the UK, from The Movie Database (TMDB). It needs a free personal API key and shows TMDB's credit. **(to confirm)**
- **Views:** poster wall, list, and by year watched. Filter by film or series, state, stars, feeling, topic, who recommended it, genre, year, service.
- **Links:** like books, films and series can be mentioned anywhere and have "Mentioned in". A film adapted from a book links to the book in the Library (The Book Thief film and the novel), and to topics.
- **Filling in the past:** import Netflix's viewing history download and a Letterboxd export (CSV), so years of watching arrive at once, ready to rate.
- Charts for free: films and episodes per month, stars by genre.
- **Where it lives (decided 3 Dec 2026):** called **Media**. On the Surface it has its own place in the rail (film icon); on the phone it's a third view in Topics (A to Z · Contents · Media), so the bottom bar stays as it is. The phone's app shortcut ("Have I seen it?") opens it.
- **Built in slices 4a to 4f (planned 3 Dec 2026):** 4a films and series with states, stars, feelings, recommended by, watches and comments, and "Have I seen it?"; 4b TMDB lookup and posters (your own free key pasted into Settings on each device, never in the repo; TMDB's and JustWatch's credit shown); 4c seasons and episodes; 4d poster wall (neon frames on the dark wall, like the shelves), list and by year, with filters; 4e mentions, topics and the book a film was adapted from; 4f Netflix and Letterboxd import, and charts. 4a built 3 Dec 2026. 4b built 4 Dec 2026: TMDB results appear under "Not in your list" (Want to watch / Seen it on each), "Look up poster and details" on a title, genre, length, seasons, cast and UK where to watch (streaming, free, rent or buy, with the date checked and Check again); posters kept like book covers (cover:<id>, your own picture wins); titles added offline are looked up later only on a sure match. The key lives in Settings → Film and series lookups, on each device only. 4c built 4 Dec 2026: a Seasons card on each series (seasons from TMDB, or how many you type), a tick per season, Episodes opens a grid of episode ticks (names from TMDB when online, not kept; ticking them all finishes the season), stars per season, "Up to S2 E5" on the card, in the list and in the Have I seen it answer; the first tick moves Want to watch to Watching. 4d built 4 Dec 2026: Posters (the default; lit posters on the neon wall, each framed in a glow from its poster, three across on the phone), List, and By year watched (a title watched in two years is in both, undated watches last); Both / Films / Series, state chips with counts, More filters (stars, feeling, recommended by, genre, year it came out, service = where you watched it or where it streams now) and Sort by; choices are remembered on the device. 4e built 4 Dec 2026: @ in any note finds books and films (and offers New film (Want to watch)); each film or series has Topics and Adapted from (a book in your Library, or a new Wish list book); topic pages get a Films and series card and book pages an On screen card (those films are left out of Mentioned in there, so nothing shows twice); Media has a Topic filter. 4f built 4 Dec 2026: Media → Bring in from Netflix or Letterboxd (also Settings → Tools) reads Netflix's NetflixViewingHistory.csv, or ViewingActivity.csv in the full download's ZIP (you choose your profile; trailers left out), and a Letterboxd export ZIP or its diary, watched, ratings and watchlist files, on the device only. Netflix films go to Watched and series to Watching with each episode as a dated watch and a tick (numbered in the order first watched, so check the seasons); Letterboxd brings dated watches, rewatches, stars and the watchlist. Titles already in Media (same title, film or series, and year when both have one) only gain watches they don't have and stars where there were none; a preview shows what's new before adding, and new titles are looked up on TMDB (sure matches only) when a key is set. On a series' page episode watches are summed up in one line, and "seen twice" counts only whole watches. Your watching (from Media) charts films and episodes each year or month, a summary, your average stars by genre (at least two rated titles) and where you watched; counts only, no goals.

### Collections (your own databases)

- Make a collection from scratch or a template (films, places, plants, crystals, study topics).
- Table, board, gallery, list, calendar and shelf views; filters; groups.
- Charts and graphs from any view, which can be placed on any page or board and stay live.

### Topics (not folders)

Your Notion commonplace book is a tree (Science › Social science › Politics & International Relations), so finding a topic means remembering the one path you filed it under. Here a topic never has only one place:

- **A topic is a page that can have several parents.** Politics & International Relations can sit under Social science and under Chapter 1 at the same time. There is no single path to remember.
- **Jump to anything by typing** (Ctrl+K on the Surface, search on the phone). Type "pol" and you get Politics & International Relations, Political Theory and Party Politics, each showing every place it sits, for example "Science › Social science" and "Chapter 1". Topics can have other names too (IR, international relations), and those match as well.
- **Topics A to Z:** every topic in one alphabetical list, with how many notes, books and boards each has, plus recently visited topics.
- **The contents page:** your chapters with their own names ("For Queen and Country innit", "Brain box McGhee") stay as the commonplace book's contents page. You arrange it by hand, but it is a view, not where things are stored, so moving a topic between chapters never breaks a link.
- **Notes join topics loosely:** a note on liberalism can belong to Political ideology and to Philosophy. Its topics show at the top of the note and you can add one by typing #.
- **Topics on the knowledge map:** topics show as labelled areas, so zoomed out you see the big areas (Politics, Classics, Religion), and zoomed in you see their pages, books and notes.
- **Bringing Notion across:** Notion's export (Markdown and CSV) keeps your page tree. The import turns each page into a topic with its parent, so the current structure arrives intact and can then gain more parents.

### Knowledge map

- A graph of topics, pages, books, records and tags with their links, focused on one item and spreading out (like Obsidian's), filterable by type and tag. Topics are drawn as labelled areas holding their pages.

### Search

- Everything typed, every title, tag, book field and record field. Handwriting is searched by page title and tags only at first; handwriting-to-text on the device is a later research item (Windows has a recogniser, but browsers don't expose it yet).

## 7. Design

Decided 27 Nov 2026: **bright, modern, sleek.** The app itself stays quiet and light; the personality comes from your writing, photos, stickers and book covers.

- Light neutral background, white surfaces, thin borders, very little shadow.
- One clean sans-serif for the interface; paper pages stay white or soft cream for writing on.
- One accent colour for selection and buttons; notebook covers, sticky notes and book spines bring the colour.
- One corner radius, one spacing grid, all values as named tokens in one theme file.
- A first clickable example is being made to try the feel before the style guide.

## 8. Build phases (one thin slice at a time, committed after each)

0. **Style guide and pen test:** a test page on the Surface measuring pen lag, pressure and palm rejection, plus the style-guide screen. Wait for your approval.
   - Pen test on the Surface (2 Dec 2026, Edge over home Wi-Fi): the line stays under the tip, resting a hand leaves no marks, pressure changes the width, curves are smooth and the eraser end rubs out. So the notebooks use browser ink; Windows' own ink isn't needed. Two things to remember: the low-latency canvas showed a black square on the Surface, so it stays off there; and anything needing a secure page (stroke ids, clipboard) needs a fallback while pages are served over plain http. Lag and pressure numbers weren't captured (the copied summary came from this PC), so check them once the notebooks exist.
1. **Foundations:** app shell, local database, Today, typed pages with `[[links]]` and "Mentioned in", Topics (several parents, jump search, A to Z, contents page), tags, search, JSON export and weekly backup, Supabase sync.
2. **Notebooks and pen** (first section, your choice 27 Nov 2026): notebooks, paper types and sizes, pen tools, mixed typed and handwritten pages.
3. **Library:** shelves, states, categories, Open Library lookup, barcode scan, book pages, quotes, book backlinks.
4. **Films and TV:** "Have I seen it?", states, stars, feelings, comments, topics, recommended by, seasons, watch history, TMDB lookup, Netflix and Letterboxd import.
5. **Boards:** canvas, sticky notes, mind maps, the same note in several places.
6. **Collections and charts.**
7. **Templates:** recipe, scrapbook, photo album, your own templates.
8. **Knowledge map**, Notion import, phone quick-capture widget, the Android and Windows wrappers, polish.

## 9. Decisions (27 Nov 2026)

1. Platform: one offline-first web app, wrapped as an app on the Surface (Tauri) and the phone (Android WebView). Node.js gets installed on the PC.
2. Sync: Hearthbook's Supabase project (new private table and photo bucket).
3. Design: bright, modern, sleek; the Library keeps the plain shelf look in warm cream.
4. Build order: Notebooks and pen first after the foundations, then Library, then Films and TV.
5. Name: **Commonplace**.

Decided 2 Dec 2026 (phase 1 plan):

6. Home: the app is hosted on GitHub Pages (https), so the Surface and phone can install it from the browser and use it offline before the wrappers exist. The code is public; notes never leave the devices and the private Supabase table. Ask before each first push. Live since 2 Dec 2026 at https://auroradeanna972-cmyk.github.io/commonplace/ (repo auroradeanna972-cmyk/commonplace, public; every push to main is built, tested and published by `.github/workflows/pages.yml`). Commits use the GitHub no-reply address, never the work email.
7. Topics and tags are one thing: `#` adds a topic, and a topic with no parents works as a tag.
8. Phase 1 slices: 1a shell and local store, 1b pages, Today and `[[links]]`, 1c topics, 1d search, export and weekly backup, 1e sync.
9. Interface code: Preact (small, MIT) with TSX; the editor is TipTap (MIT). The offline service worker is our own (a short build step lists the files to keep).
10. Sync (built 2 Dec 2026): one private table `commonplace_items` (setup SQL in `supabase/commonplace-sync-setup.sql`, run once in the Supabase SQL Editor), one row per page, topic or contents list, stamped by the server clock. Each run pulls what changed since last time, then sends what waits in the outbox; an item with changes still waiting here is not overwritten by the pull, so the change that reaches the server last wins. Sign in with email and password in Settings (publishable key only, protected by row level security). Runs on opening, a few seconds after a change, when back online and when the app comes back into view. An open page takes in a newer copy from another device unless you are typing on it. Known limit: two devices that both start the same day page before syncing get two pages for that day (the earlier one shows).
11. Phase 2 slices (2 Dec 2026): 2a notebooks and paper, 2b pen, 2c lasso and shapes, 2d phone drawing, zoom and finishing. 2a built 2 Dec 2026: a notebook item (name, cover colour, default paper and size); a notebook page is an ordinary page with notebook, order, paper and size, so links, topics, search and sync work as before. Pages keep their own order number (fractional, so two devices adding pages never lose one). Sheets are laid out at real size (A4 794 x 1123 px, A5 559 x 794, endless at A4 width) and shrunk to fit, so text and, later, ink sit in the same place on every device; lined paper is ruled every 8 mm (32 px) with text on the lines, squares and dots every 5 mm. Notebook pages stay off the Pages list on Today. The store now saves changes one at a time, so two quick changes to one page cannot undo each other. 2b built 2 Dec 2026: handwriting is an ink item per page (id ink:<page id>), kept apart from the text so writing on one device and typing on another never overwrite each other; strokes are vectors in page px (x, y and pressure, rounded to 0.1 px and 0.01). Pen and pencil are drawn with perfect-freehand (MIT), the highlighter as a flat translucent band under the writing. Six ink colours (black, navy, blue, pink, green, orange), three widths, a stroke eraser (also the pen's back end or barrel button), undo and redo for what you did since opening the page. The pen always writes; "Write with finger or mouse" lets a finger or the mouse write too (remembered per device). While the pen is near, a resting hand is ignored and the page doesn't scroll under it. Endless pages grow below the lowest stroke. Deleting a page or notebook deletes its handwriting. Edge on the Surface turns pen writing on any typing area into text, and touch-action without "handwriting" didn't stop it reliably, so notebook text, title and inputs start locked (not editable), unlock with a tap from a finger, mouse or touchpad, and lock again when you tap away or the pen comes near (checked on the Surface 2 Dec 2026: pen gives only ink). The app reloads once when a new version takes over, and Settings shows the build time as its version. 2c built 2 Dec 2026: shapes and the lasso. Hold the pen still for about half a second at the end of a stroke and a rough line, rectangle, circle or oval, or arrow becomes a neat one (marks under 24 px and anything not clearly a shape stay as written). The Lasso tool: draw a loop round some writing (strokes with at least half their points inside are chosen); then drag inside the dashed box to move it, drag the corner handle to resize it evenly (line widths scale too), tap a colour to recolour it, Delete (or the Delete key) to remove it, Done (or Escape) to let go. A selection can be moved with the pen, a finger or the mouse even with Write off; while something is selected a finger on the sheet doesn't scroll it. Each move, resize, recolour or delete is one undo step, and changed strokes keep their ids and place, so sync treats them as edits. 2d built 2 Dec 2026: phone drawing and finishing. A Write switch for the finger ("Finger writes" / "Finger scrolls") in the toolbar, and floating by the sheet on the phone and narrow windows. Zoom from fit up to 4 times: two fingers on the phone (pinch to zoom, move both to pan; a stroke a finger had started is dropped), Ctrl and the wheel or a touchpad pinch on the Surface, and − / % / + buttons (tap the % to go back to fit). The sheet scrolls sideways when zoomed in; zoom starts at fit on each page; the writing is redrawn sharp once you let go. The page strip shows small previews: the writing as plain lines and faint bars where text is. Busy pages stay smooth: each finished stroke's outline is worked out once and kept, and drawing while you write, erase or move happens at most once a frame. Fixed at the same time: undo was lost a few seconds after writing, when the page's own save came back from the store or the server; the layer now only takes in strokes that actually differ.
12. Phase 3 (Library) slices, agreed 2 Dec 2026: 3a books, lists and book pages; 3b Open Library lookup and covers; 3c barcode scan on the phone; 3d the shelves view; 3e `@` book mentions and quotes; 3f charts and the Notion book import (in this phase, your choice; needs one real exported book page, structure only, first). Your choices the same day: ratings are 5 stars with halves; covers are kept as small copies (about 400 px tall, roughly 25 KB) synced like notes, so no storage bucket is needed yet. 3a built 2 Dec 2026: a book item (title, authors, ISBN, pages, year, publisher, reading state, your own categories, rating, dates started and finished, your notes). States: Reading, Planned, To be read, Wish list, Read, Did not finish; starting to read fills in today as the start date and finishing fills in the finish date, only when empty, and nothing is ever cleared for you. Stars: tap a star for that many, tap it again for a half. Categories are your own words, tidied (single spaces, capital first letter) and matched without minding capitals, reusing how you spelt one before. ISBNs are checked (10 or 13 digits, check digit) with a gentle note, never refused. The Library shows covers or a list, with chips for each state (with counts), filters for category, author and rating, and sorting by title (ignoring The, A, An), author (by surname, keeping Le Guin and van Gogh together), rating, date finished or recently added; your choices are remembered on each device. Until 3b, each book has a plain cover in one of the notebook colours with its title. Books can be linked with [[ and show in search and Ctrl K as "Book". The phone's bottom bar now has the Library in place of Settings; Settings is a cog on Today on the phone. 3b built 3 Dec 2026: Add a book searches Open Library as you type (title, author or ISBN; free, no account or key; only what you type is sent) and shows each result with its cover, author and year; tapping one adds the book with its ISBN, pages, year and publisher, and its cover follows a moment later. Open Library's lower-case titles are given capitals. "Type it in myself" keeps the plain form. Covers are their own synced item (cover:<book id>): shrunk to at most 400 px tall and 300 px wide, saved as WebP (quality stepped down until under about 65 KB; about 15 KB in practice), with a spine colour taken from the most common clear colour (white paper and black text count for little), ready for the shelves in 3d. Your edition's cover (by ISBN) is preferred, then the work's. Your own cover (Add or Change cover, which offers the camera on the phone; paste a picture anywhere on the page that isn't a text box; or drop one on the cover) always wins over Open Library's, and can be removed. A book's page has "Look up details", which fills in only what's empty, never what you typed. A book typed in while offline is marked to look up and filled in when the connection comes back, only if a result is clearly the same book (same title, ignoring capitals and The, and the same author surname); otherwise it is left as typed. Deleting a book deletes its cover. 3c built 3 Dec 2026: "Scan barcodes" in the Library opens the back camera and reads the barcode on the back of a book (EAN-13; only 978 and 979 codes, which are books, are taken). Where the browser has its own barcode reader (Chrome on Android) it is used; otherwise the app reads the picture itself, measuring bar edges between pixels so small, blurred, shadowed, upside-down and sideways barcodes still read, and it must see the same code twice running before acting. Everything is read on the device. Each book shows its cover, author and year with Add or Skip, and the camera stays on for the next, so a pile can be added at once; all go to the state you choose. A book already in the Library (by ISBN, either form) says so with a link instead. Offline, a scanned book is added with its ISBN and an optional title, and filled in when back online; an ISBN Open Library doesn't know is added with its title. Without a camera (or if it's not allowed), a photo of the barcode or the typed ISBN does the same. The phone buzzes briefly on each read. 3d built 3 Dec 2026: the Library has a Shelves view (beside Covers and List, and the filters still apply): each book is a spine in its cover's colour (a plain book uses its notebook colour), thicker for longer books, a little taller or shorter by chance but always the same, with the title (and the surname on wider spines) in white or ink, whichever reads better. Spines stand on the plain warm-cream shelves from the style guide; a long shelf wraps onto more boards. Arrange by reading state (a shelf each), category (a shelf each; a book stands on each of its categories, then No category), author (a shelf per surname letter), colour (one rainbow shelf, creams and greys last) or your own order. In your own order a book is dragged to its place (on the phone, hold it first; a line shows where it will go), or moved with Alt and the arrow keys; only the moved book changes, so it syncs lightly. Decorations (on by default, can be turned off): mushrooms, crystals, a plant, a candle and a fairy, one after each shelf's last book and about one every nine books on long shelves, always in the same places. Tap a spine to open the book. 3e built 3 Dec 2026: type @ in any note (after a space or at the start of a line) to mention a book, found by its title or an author; the mention shows as @Title, always the book's current title, and the note appears under the book's "Mentioned in". "New book" adds a book you mention that isn't in the Library yet to the Wish list. A book's page has Quotes: the words, the page as printed ("p. 42", "pp. 120–121", "xii"; tidied however it's typed) and your thoughts, kept in the order they come in the book (front matter first, quotes without a page last); add several in a row, edit or delete. The same @ finds quotes by their words (or their book's title) and pulls one into the note as a quote block with "— Book, p. 42"; it shows the quote's latest words if you edit it later, keeps its own copy if the quote is deleted, links the note to the book, and the cursor carries on below it. Deleting a book deletes its quotes; notes keep their copies. (A CSS comment with an @ in it made the dev server drop the rules after it, so CSS comments avoid @.) 3f, part one (the Notion book import), built 3 Dec 2026: "Bring books from Notion" (in Settings, and on the Library when it is empty and at its foot) reads the CSV files from a Notion export (Markdown & CSV), read on the device and not kept. Several databases can be picked at once; when both a database's plain file and its "_all" file are picked, "_all" (every column) is used. Each database's reading state is guessed from its name (Complete is Read, Currently reading is Reading, and so on) and can be changed. Columns: Name is the title; Author, Author (1), Copy of Author and the like are the authors in that order, one name per cell (so "Name, PhD" stays whole), without repeats; Finished (kept only for Read and Did not finish); Page Count; Publisher; Score /5 counted from its stars (or a number such as 4.5 or 8/10); Tags as categories; Fiction/Non-Fiction as a category Fiction or Non-fiction (can be turned off); Series, a new line on every book page. Other columns are listed as not brought across. Spellings are kept as in Notion. A preview lists every book; one already in the Library (same title, ignoring capitals and The, and the same first author surname, ignoring PhD and the like) or in an earlier list is left alone. Imported books are marked as from Notion, and are looked up on Open Library afterwards (on by default) to fill in only empty covers, ISBNs and pages, using only clear matches. Notion page notes, covers and subpages need an export with subpages and come later; the reading charts are part two. 3f part two, built 3 Dec 2026: "Your reading" (from the Library's header) has a chip for All time and for each year with a book finished in it. It counts only books marked Read with a finished date (and says how many read books have no date). A summary gives books read, pages (from the books with a page count, saying how many) and the average stars (from the rated books). Charts: books finished each year (or each month of a chosen year, gaps shown as nothing), pages each year (all time), your stars from 5 down to 1 (half stars only when used), fiction against non-fiction (from those categories, as one bar with a written key; the second part is striped so it never relies on colour), and the categories and authors you read most (top eight). Reading now lists each current book with how long ago you started it. Every chart has its numbers written on it and a description for screen readers; the charts use the one accent colour and are drawn by the app, with no chart library. Counts only: no goals, targets or streaks. Notion book notes, built 3 Dec 2026 (your choice: a notebook): a book's page has "Notes for this book in Notion? Bring them across". Pick every .md file from the book page's Notion export (Markdown & CSV with subpages); they are read on the device and not kept. The book's own page is found by its title (or as the page the others hang from); its column lines are skipped (the CSV import has them), its picture file is left out (the cover is added by hand), and the rest is added to Your notes after anything already there. Each subpage becomes a page in a new notebook named after the book (blank paper, endless size), in the order the book's page lists them, then any others A to Z. Notion's Markdown becomes notes: headings, paragraphs (line breaks kept), bullets nested by indent, numbered and tick lists, quotes, code, dividers, bold, italic, strikethrough and links (including bare web addresses); links between the exported pages become [[links]], so Mentioned in works; link text with [brackets] and file names with (brackets) are read; callout tags are dropped; web pictures become links, as notes can't show pictures yet. A preview lists the pages first. The pages and the notebook are marked as from Notion. Checked on the real folder on this PC for structure only (no text left as Markdown, all 16 listed pages in order); tests use made-up pages. Neon shelves, decided and built 3 Dec 2026 (your choice, after your Notion library; they replace the cream shelves): the Shelves view is a dark wall (#14121C) with dark boards and a faintly lit front edge. Each book is a lit acrylic block: dark glass tinted with its cover's colour, a thin neon border in that colour with a soft glow, and its title in a pale tint of the colour with a glow. The neon is the cover's hue made bright enough for at least 3:1 on the wall; titles reach at least 7:1. Greys, creams, black and white covers become a cool white neon. About one place in ten, two or three books lie flat in a short stack (never first on a shelf, never taller than the shelf), titles read across; stacks sit at the same places whatever the books, so moving a book can stand it up or lay it down. Decorations are neon line signs (pink mushrooms, violet crystals, green plant, amber candle, cyan fairy). The wall glows a little (your request the same day): a soft violet haze from the top and pink from the bottom, light rising towards each board, and each book casting a wide, faint halo of its own colour on the wall. No flicker or animation. Dragging, Alt and arrow keys and tapping work as before; with Windows high contrast the glow is dropped for plain borders. The cream shelf colours stay for quotes. A spine shows the surname, with letters after the name ("Spivey, PhD", "Hill, Jr.", whether written with a comma or not) when they fit beside the title (your request the same day); otherwise the surname alone.

Still to decide later: the TMDB key for Films and TV (when that phase starts).
