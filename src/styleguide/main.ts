// Style guide: every token and the first shared pieces, built from src/theme/tokens.ts.

import '../theme/base.css';
import './styleguide.css';
import { applyTokens, color, covers, font, inkColours, radius, space, sticky } from '../theme/tokens';
import { contrast } from '../theme/contrast';

applyTokens();

const cap = (s: string) => s[0].toUpperCase() + s.slice(1).replace(/[A-Z]/g, (m) => ' ' + m.toLowerCase());

function swatch(name: string, hex: string, note = ''): string {
  return `<div class="sw"><i style="background:${hex}"></i><div><b>${cap(name)}</b><code>${hex}${note ? ' · ' + note : ''}</code></div></div>`;
}

/** Five stars, filled to the half star. Always shown with the words beside it. */
function stars(value: number, id: string): string {
  const star = 'M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z';
  const out = [1, 2, 3, 4, 5]
    .map((n) => {
      const fill = value >= n ? 1 : value >= n - 0.5 ? 0.5 : 0;
      const cid = `${id}-${n}`;
      return `<svg viewBox="0 0 24 24" aria-hidden="true">
        <defs><clipPath id="${cid}"><rect width="${24 * fill}" height="24"/></clipPath></defs>
        <path d="${star}" fill="${color.starFill}" clip-path="url(#${cid})"/>
        <path d="${star}" fill="none" stroke="${color.starLine}" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
    })
    .join('');
  const words = `${Math.floor(value)}${value % 1 ? '½' : ''} out of 5`;
  return `<span class="stars" role="img" aria-label="${words} stars">${out}</span> <span class="label" style="color:var(--color-ink-soft)">${words}</span>`;
}

const neutrals = (['background', 'surface', 'surfaceSunken', 'border', 'borderStrong', 'ink', 'inkSoft', 'muted'] as const)
  .map((k) => swatch(k, color[k], k === 'muted' ? `${contrast(color.muted, color.background).toFixed(1)}:1` : ''))
  .join('');
const accent = (['accent', 'accentStrong', 'accentTint'] as const).map((k) => swatch(k, color[k])).join('');
const paperShelf = (['paperLine', 'paperGrid', 'paperDot', 'paperMargin', 'shelfBack', 'shelfBoard', 'shelfEdge', 'starFill'] as const)
  .map((k) => swatch(k, color[k]))
  .join('');
const inks = Object.entries(inkColours).map(([k, v]) => swatch(k, v)).join('');

const typeScale = (['title', 'heading', 'subheading', 'body', 'label', 'caption'] as const)
  .map((k) => {
    const f = font[k];
    const sample = { title: 'Commonplace', heading: 'Psychology', subheading: 'Chapter 3 · Emotions', body: 'Notes that link themselves: a book, a film and a page about grief, all in one place.', label: 'Mentioned in 4 notes', caption: 'Edited 2 Dec 2026' }[k];
    return `<div class="type-row"><span class="caption">${cap(k)} · ${f.size}/${f.line} · ${f.weight}</span>
      <span style="font-size:${f.size}px;line-height:${f.line}px;font-weight:${f.weight}">${sample}</span></div>`;
  })
  .join('');

const books = [
  ['Thinking, Fast and Slow', 'violet', 150],
  ['The Body Keeps the Score', 'sage', 132],
  ['Sapiens', 'apricot', 120],
  ['Atomic Habits', 'rose', 140],
  ['Quiet', 'sky', 112],
  ['Educated', 'violet', 146],
  ['The Midnight Library', 'sage', 128],
  ['Braiding Sweetgrass', 'apricot', 156],
] as const;
const spines = books
  .map(([t, c, h], i) => `<div class="spine" style="height:${h}px;width:${30 + (i % 3) * 6}px;background:${covers[c].deep};color:#fff">${t}</div>`)
  .join('');

document.getElementById('app')!.innerHTML = `
<div class="sg">
  <header class="sg-head">
    <div>
      <h1>Commonplace style guide</h1>
      <p>Bright and quiet, so your handwriting, covers and stickers bring the colour. One typeface (Inter), one ${radius.base} px corner radius, a ${space[1]} px spacing grid and very little shadow.</p>
    </div>
    <a class="btn btn-primary" href="./pen-test.html" style="text-decoration:none">Open the pen test</a>
  </header>

  <section>
    <h2>Colour</h2>
    <p class="lead">Neutrals carry every screen. The one accent marks selection, focus and links.</p>
    <div class="sg-grid">${neutrals}${accent}</div>
  </section>

  <section>
    <h2>Content colours</h2>
    <p class="lead">Paper, shelf and stars, then the five pen inks.</p>
    <div class="sg-grid">${paperShelf}</div>
    <div class="sg-grid" style="margin-top:var(--space-3)">${inks}</div>
  </section>

  <section>
    <h2>Type</h2>
    <p class="lead">Inter variable, bundled with the app so it works offline.</p>
    <div class="card">${typeScale}</div>
  </section>

  <section>
    <h2>Controls</h2>
    <p class="lead">Every target is at least 44 px for finger and pen.</p>
    <div class="card" style="display:flex;flex-direction:column;gap:var(--space-4)">
      <div class="sg-row">
        <button class="btn btn-primary">New page</button>
        <button class="btn btn-accent">Save</button>
        <button class="btn">Cancel</button>
        <button class="btn btn-add">+ Add a book</button>
      </div>
      <div class="sg-row">
        <div class="segmented" role="group" aria-label="Sample view switch">
          <button aria-pressed="true">Shelf</button><button aria-pressed="false">List</button><button aria-pressed="false">Covers</button>
        </div>
        <button class="chip" aria-pressed="true">Reading</button>
        <button class="chip" aria-pressed="false">Want to read</button>
        <button class="chip" aria-pressed="false">Finished</button>
      </div>
      <div class="sg-two">
        <label class="field"><span class="label">Title</span><input id="sg-title" value="Inside Out" /></label>
        <div class="field"><span class="label">Jump to anything</span>
          <div class="search"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="${color.muted}" stroke-width="2"/><path d="M16.5 16.5L21 21" stroke="${color.muted}" stroke-width="2" stroke-linecap="round"/></svg><input id="sg-search" placeholder="Politics, Inside Out, grief…" aria-label="Search" /></div>
        </div>
      </div>
    </div>
  </section>

  <section>
    <h2>Topics and links</h2>
    <p class="lead">Topics are tags with many parents, not folders. Links read as words, underlined softly.</p>
    <div class="card">
      <div class="sg-row">
        ${Object.entries(covers)
          .map(([, c], i) => `<span class="chip" style="background:${c.tint};color:${c.deep};border-color:transparent;font-weight:600">${['Psychology', 'Politics', 'Plants', 'Emotions', 'Philosophy'][i]}</span>`)
          .join('')}
        <span class="chip chip-accent">+ Topic</span>
      </div>
      <p style="margin:var(--space-4) 0 0">My therapist recommended <a class="backlink" href="#">Inside Out</a> for the way it shows <a class="backlink" href="#">Emotions</a> working together, which links back to <a class="backlink" href="#">The Body Keeps the Score</a>.</p>
    </div>
  </section>

  <section>
    <h2>Paper</h2>
    <p class="lead">The four notebook papers. Handwriting sits on top as ink strokes.</p>
    <div class="sg-grid" style="grid-template-columns:repeat(auto-fill,minmax(200px,1fr))">
      <div class="paper"><span>Blank</span></div>
      <div class="paper lined"><span>Lined</span></div>
      <div class="paper squared"><span>Squared</span></div>
      <div class="paper dotted"><span>Dotted</span></div>
    </div>
  </section>

  <section>
    <h2>Cards and stickies</h2>
    <div class="sg-two">
      <div class="card notebook">
        <div class="cover" style="background:${covers.violet.cover}"></div>
        <div><h3>Psychology notes</h3><p class="caption" style="margin:2px 0 0">42 pages · lined · edited today</p></div>
      </div>
      <div class="sg-row" style="align-items:stretch">
        ${Object.entries(sticky)
          .map(([k, s], i) => `<div class="sticky" style="background:${s.fill};color:${s.text};flex:1 1 110px;transform:rotate(${[-1.5, 1, -0.5, 1.5][i]}deg)">${['Call Gran Sunday', 'Read ch. 4', 'Basil needs water', 'Film night: Coco'][i]}<div class="caption" style="color:inherit;opacity:.8;margin-top:6px">${cap(k)}</div></div>`)
          .join('')}
      </div>
    </div>
  </section>

  <section>
    <h2>Library and films</h2>
    <p class="lead">The plain shelf in warm cream, and half-star ratings that always say the number.</p>
    <div class="sg-two">
      <div class="shelf"><div class="shelf-books">${spines}</div><div class="shelf-board"></div></div>
      <div class="card film">
        <div class="poster">Inside Out</div>
        <div style="display:flex;flex-direction:column;gap:var(--space-2)">
          <h3>Inside Out <span class="caption">2015 · film</span></h3>
          <div>${stars(4.5, 's1')}</div>
          <div class="sg-row" style="gap:var(--space-2)"><span class="chip">Moved</span><span class="chip">Comforted</span></div>
          <p class="caption" style="margin:0">Recommended by my therapist · Psychology, Emotions</p>
        </div>
      </div>
    </div>
  </section>

  <section>
    <div class="pentest">
      <div><h2 style="color:inherit">Next: the pen test</h2><p>Open it in Edge on the Surface and write with the pen. Copy the results back into the chat.</p></div>
      <a class="btn" href="./pen-test.html">Open the pen test</a>
    </div>
  </section>
</div>`;
