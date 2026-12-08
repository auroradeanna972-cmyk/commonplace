// A recipe page's recipe: shown for cooking (with the scaler), or filled in. The page's
// title is the recipe's name and its topics are the recipe's tags; the notes and
// handwriting are the page below.

import { useEffect, useRef, useState } from 'preact/hooks';
import type { PageItem, Recipe } from '../db/model';
import type { Store } from '../db/store';
import { useLive, useStore } from '../app/context';
import { savePicture } from '../boards/pictures';
import { newBook } from '../library/library';
import { titleEntry } from '../pages/titles';
import { TopicChips, TopicPicker } from '../topics/TopicPicker';
import { newId } from '../lib/id';
import {
  amountText,
  groupsText,
  isEmptyRecipe,
  ovenInStep,
  ovenText,
  parseIngredients,
  parseSteps,
  scaleFactor,
  servesText,
  timesText,
} from './recipes';
import { NutritionCard } from './NutritionCard';
import './recipes.css';
import { picturesIn } from '../scrapbook/scrap';
import { picturesInAlbum } from '../albums/album';

/** Removes a page's own photos: a recipe's, a scrapbook or photo album page's (when the page is deleted). */
export async function removeRecipePhotos(store: Store, page: PageItem): Promise<void> {
  for (const id of new Set([...(page.recipe?.photos ?? []), ...picturesIn(page.scrap), ...picturesInAlbum(page.album)])) await store.remove(id);
}

export function RecipeCard({ page }: { page: PageItem }) {
  const recipe = page.recipe!;
  const [editing, setEditing] = useState(() => isEmptyRecipe(recipe) && !page.title.trim());
  useEffect(() => setEditing(isEmptyRecipe(recipe) && !page.title.trim()), [page.id]);
  return editing ? <RecipeForm page={page} onDone={() => setEditing(false)} /> : <RecipeView page={page} onEdit={() => setEditing(true)} />;
}

function usePhotos(ids: string[]) {
  return useLive(async (s) => (await Promise.all(ids.map((id) => s.get<'picture'>(id)))).filter((p) => p && p.kind === 'picture' && !p.deleted).map((p) => p!), [ids.join(',')]) ?? [];
}

function SourceLine({ r }: { r: Recipe }) {
  const book = r.book ? titleEntry(r.book) : undefined;
  const parts: preact.ComponentChildren[] = [];
  if (book && !book.deleted)
    parts.push(
      <span key="b">
        From <a href={`#/book/${encodeURIComponent(r.book!)}`}>{book.title}</a>
        {r.bookPage.trim() ? `, page ${r.bookPage.trim()}` : ''}
      </span>,
    );
  if (r.url.trim()) {
    let host = r.url.trim();
    try {
      host = new URL(r.url.trim()).hostname.replace(/^www\./, '');
    } catch {
      /* not a full address: shown as typed */
    }
    parts.push(
      <a key="u" href={/^https?:\/\//i.test(r.url.trim()) ? r.url.trim() : `https://${r.url.trim()}`} target="_blank" rel="noopener noreferrer">
        {host} ↗
      </a>,
    );
  }
  if (r.from.trim()) parts.push(<span key="f">{parts.length ? '' : 'From '}{r.from.trim()}</span>);
  if (!parts.length) return null;
  return (
    <p class="recipe-source">
      {parts.map((p, i) => (
        <>
          {i > 0 && ' · '}
          {p}
        </>
      ))}
    </p>
  );
}

function RecipeView({ page, onEdit }: { page: PageItem; onEdit: () => void }) {
  const r = page.recipe!;
  const photos = usePhotos(r.photos);
  const [want, setWant] = useState<number | null>(r.serves);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  useEffect(() => {
    setWant(r.serves);
    setTicked(new Set());
  }, [page.id, r.serves]);
  const factor = scaleFactor(r.serves, want);
  const [main, ...more] = photos;
  const times = timesText(r);
  const toggle = (id: string) => {
    const next = new Set(ticked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setTicked(next);
  };

  return (
    <section class="card recipe-card" aria-label={`Recipe: ${page.title.trim() || 'Untitled'}`}>
      <div class={`recipe-top${main ? ' has-photo' : ''}`}>
        {main && (
          <div class="recipe-photos">
            <img class="recipe-photo" src={main.data} alt="" />
            {!!more.length && (
              <div class="recipe-thumbs">
                {more.map((p) => (
                  <img key={p.id} src={p.data} alt="" />
                ))}
              </div>
            )}
          </div>
        )}
        <div class="recipe-head">
          <div class="card-head">
            <h2 class="recipe-title">{page.title.trim() || 'Untitled recipe'}</h2>
            <button class="btn" onClick={onEdit}>
              Edit recipe
            </button>
          </div>
          <SourceLine r={r} />
          {!!page.topics.length && (
            <div class="chip-row" aria-label="Topics">
              <TopicChips ids={page.topics} />
            </div>
          )}
          {(r.serves !== null || times) && <p class="recipe-meta">{[servesText(r), times].filter(Boolean).join(' · ')}</p>}
          {r.ovenC !== null && <p class="recipe-meta">Oven {ovenText(r.ovenC, r.ovenFan)}</p>}
          {r.serves !== null && (
            <div class="recipe-scale" role="group" aria-label="Scale the recipe">
              <span class="label">{r.makes.trim() ? 'Make' : 'Serves'}</span>
              <button class="btn icon-btn" aria-label="Fewer" disabled={(want ?? 1) <= 1} onClick={() => setWant(Math.max(1, (want ?? r.serves!) - 1))}>
                −
              </button>
              <output class="recipe-scale-n" aria-live="polite">
                {want}
              </output>
              <button class="btn icon-btn" aria-label="More" onClick={() => setWant((want ?? r.serves!) + 1)}>
                +
              </button>
              {factor !== 1 && (
                <>
                  <span class="caption">Amounts × {Math.round(factor * 100) / 100}</span>
                  <button class="btn btn-small" onClick={() => setWant(r.serves)}>
                    Back to {r.serves}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <div class="recipe-body">
        <div class="recipe-ingredients">
          <h3>Ingredients</h3>
          {r.groups.every((g) => !g.items.length) && <p class="caption">No ingredients yet.</p>}
          {r.groups
            .filter((g) => g.items.length)
            .map((g) => (
              <div key={g.id}>
                {g.title.trim() && <h4>{g.title.trim()}</h4>}
                <ul>
                  {g.items.map((i) => (
                    <li key={i.id} class={ticked.has(i.id) ? 'ticked' : undefined}>
                      <label>
                        <input type="checkbox" checked={ticked.has(i.id)} onChange={() => toggle(i.id)} />
                        <span>
                          {i.amount !== null && <strong>{amountText(i.amount, i.unit, factor, i.to ?? null)} </strong>}
                          {i.name}
                          {i.note && <span class="caption">, {i.note}</span>}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          {!!ticked.size && <p class="caption">Ticks are only for now: they aren't saved.</p>}
        </div>
        <div class="recipe-method">
          <h3>Method</h3>
          {!r.steps.length && <p class="caption">No steps yet.</p>}
          <ol>
            {r.steps.map((s) => {
              const oven = ovenInStep(s.text);
              return (
                <li key={s.id}>
                  <p>{s.text}</p>
                  {oven && <span class="recipe-oven-chip">{oven}</span>}
                </li>
              );
            })}
          </ol>
        </div>
      </div>
      <NutritionCard page={page} />
    </section>
  );
}

interface Draft {
  title: string;
  r: Recipe;
  groupText: string[];
  stepsText: string;
}

const num = (v: string): number | null => {
  const n = Number(v.replace(',', '.'));
  return v.trim() && Number.isFinite(n) && n >= 0 ? n : null;
};

function RecipeForm({ page, onDone }: { page: PageItem; onDone: () => void }) {
  const store = useStore();
  const [d, setD] = useState<Draft>(() => ({ title: page.title, r: page.recipe!, groupText: groupsText(page.recipe!.groups), stepsText: page.recipe!.steps.map((s) => s.text).join('\n') }));
  const [busy, setBusy] = useState(false);
  const latest = useRef(d);
  latest.current = d;
  const timer = useRef<number | undefined>(undefined);
  const photoInput = useRef<HTMLInputElement>(null);
  const photos = usePhotos(d.r.photos);

  const save = async () => {
    window.clearTimeout(timer.current);
    const cur = latest.current;
    const groups = cur.r.groups.map((g, i) => ({ ...g, title: g.title.trim(), items: parseIngredients(cur.groupText[i] ?? '', g.items) }));
    const recipe: Recipe = { ...cur.r, groups, steps: parseSteps(cur.stepsText, cur.r.steps), makes: cur.r.makes.trim(), bookPage: cur.r.bookPage.trim(), url: cur.r.url.trim(), from: cur.r.from.trim() };
    await store.update<'page'>(page.id, { title: cur.title.trim(), recipe });
  };
  const change = (next: Partial<Draft> | ((d: Draft) => Partial<Draft>)) => {
    setD((prev) => {
      const out = { ...prev, ...(typeof next === 'function' ? next(prev) : next) };
      latest.current = out;
      return out;
    });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save(), 500);
  };
  const setR = (part: Partial<Recipe>) => change((p) => ({ r: { ...p.r, ...part } }));
  useEffect(() => () => void save(), []);

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const ids: string[] = [];
      for (const f of Array.from(files)) ids.push((await savePicture(store, page.id, f)).id);
      setR({ photos: [...latest.current.r.photos, ...ids] });
    } finally {
      setBusy(false);
    }
  };
  const book = d.r.book ? titleEntry(d.r.book) : undefined;
  const input = (e: Event) => (e.target as HTMLInputElement).value;

  return (
    <section class="card recipe-card recipe-form" aria-label="Edit recipe">
      <div class="card-head">
        <h2>{d.title.trim() || 'New recipe'}</h2>
        <button
          class="btn btn-primary"
          onClick={async () => {
            await save();
            onDone();
          }}
        >
          Done
        </button>
      </div>

      <label class="recipe-field">
        <span class="label">Name</span>
        <input class="field wide" value={d.title} placeholder="Lemon drizzle cake" autofocus onInput={(e) => change({ title: input(e) })} />
      </label>

      <div class="recipe-field">
        <span class="label">Photos</span>
        <div class="recipe-photo-edit">
          {photos.map((p, i) => (
            <figure key={p.id}>
              <img src={p.data} alt={i === 0 ? 'Main photo' : `Photo ${i + 1}`} />
              <figcaption>
                {i === 0 ? (
                  <span class="caption">Main</span>
                ) : (
                  <button type="button" class="link-btn" onClick={() => setR({ photos: [p.id, ...d.r.photos.filter((x) => x !== p.id)] })}>
                    Make main
                  </button>
                )}
                <button
                  type="button"
                  class="link-btn"
                  aria-label={`Remove photo ${i + 1}`}
                  onClick={async () => {
                    setR({ photos: d.r.photos.filter((x) => x !== p.id) });
                    await store.remove(p.id);
                  }}
                >
                  Remove
                </button>
              </figcaption>
            </figure>
          ))}
          <button type="button" class="btn" disabled={busy} onClick={() => photoInput.current?.click()}>
            {busy ? 'Shrinking…' : '+ Add photo'}
          </button>
          <input
            ref={photoInput}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              const el = e.target as HTMLInputElement;
              void addPhotos(el.files).then(() => (el.value = ''));
            }}
          />
        </div>
      </div>

      <div class="recipe-grid">
        <div class="recipe-field">
          <span class="label">How many</span>
          <div class="recipe-inline">
            <div class="segmented" role="group" aria-label="Serves or makes">
              <button type="button" aria-pressed={!d.r.makes} onClick={() => setR({ makes: '' })}>
                Serves
              </button>
              <button type="button" aria-pressed={!!d.r.makes} onClick={() => setR({ makes: d.r.makes || ' ' })}>
                Makes
              </button>
            </div>
            <input class="field short-field" inputMode="numeric" value={d.r.serves ?? ''} aria-label="How many" placeholder="4" onInput={(e) => setR({ serves: num(input(e)) && Math.round(num(input(e))!) ? Math.round(num(input(e))!) : null })} />
            {!!d.r.makes && <input class="field" value={d.r.makes.trim()} aria-label="What it makes" placeholder="biscuits" onInput={(e) => setR({ makes: input(e) || ' ' })} />}
          </div>
        </div>
        <label class="recipe-field">
          <span class="label">Prep (minutes)</span>
          <input class="field short-field" inputMode="numeric" aria-label="Prep in minutes" value={d.r.prepMins ?? ''} placeholder="15" onInput={(e) => setR({ prepMins: num(input(e)) !== null ? Math.round(num(input(e))!) : null })} />
        </label>
        <label class="recipe-field">
          <span class="label">Cook (minutes)</span>
          <input class="field short-field" inputMode="numeric" aria-label="Cook in minutes" value={d.r.cookMins ?? ''} placeholder="40" onInput={(e) => setR({ cookMins: num(input(e)) !== null ? Math.round(num(input(e))!) : null })} />
        </label>
        <div class="recipe-field">
          <span class="label">Oven (°C)</span>
          <div class="recipe-inline">
            <input class="field short-field" inputMode="numeric" value={d.r.ovenC ?? ''} aria-label="Oven temperature in °C" placeholder="180" onInput={(e) => setR({ ovenC: num(input(e)) !== null ? Math.round(num(input(e))!) : null })} />
            <div class="segmented" role="group" aria-label="Which oven the temperature is for">
              <button type="button" aria-pressed={!d.r.ovenFan} onClick={() => setR({ ovenFan: false })}>
                Not fan
              </button>
              <button type="button" aria-pressed={d.r.ovenFan} onClick={() => setR({ ovenFan: true })}>
                Fan
              </button>
            </div>
          </div>
          {d.r.ovenC !== null && <span class="caption">{ovenText(d.r.ovenC, d.r.ovenFan)}</span>}
        </div>
      </div>

      <div class="recipe-field">
        <span class="label">Where it's from</span>
        <div class="recipe-inline">
          {book && !book.deleted ? (
            <span class="topic-chip">
              <a href={`#/book/${encodeURIComponent(d.r.book!)}`}>{book.title}</a>
              <button type="button" aria-label={`Unlink ${book.title}`} onClick={() => setR({ book: null })}>
                ×
              </button>
            </span>
          ) : (
            <TopicPicker kind="book" label="+ Cookbook from your Library" exclude={[]} onPick={(b) => setR({ book: b })} create={async (t) => (await store.create('book', newBook(t, [], 'tbr'))).id} />
          )}
          {book && !book.deleted && <input class="field short-field" value={d.r.bookPage} aria-label="Page in the book" placeholder="Page" onInput={(e) => setR({ bookPage: input(e) })} />}
        </div>
        <div class="recipe-inline">
          <input class="field" type="url" value={d.r.url} aria-label="Website" placeholder="Website address (optional)" onInput={(e) => setR({ url: input(e) })} />
          <input class="field" value={d.r.from} aria-label="Somewhere else" placeholder="Or: Nan's, a restaurant…" onInput={(e) => setR({ from: input(e) })} />
        </div>
      </div>

      <div class="recipe-field">
        <span class="label">Ingredients, one per line</span>
        <p class="caption">Metric: g, kg, ml, l, tsp, tbsp, a pinch, or a count like “2 eggs”. Anything after a comma is a note: “200 g plain flour, sifted”.</p>
        {d.r.groups.map((g, i) => (
          <div class="recipe-group-edit" key={g.id}>
            {(d.r.groups.length > 1 || g.title) && (
              <div class="recipe-inline">
                <input
                  class="field"
                  value={g.title}
                  aria-label={`Group ${i + 1} heading`}
                  placeholder={i === 0 ? 'For the cake (optional)' : 'For the sauce'}
                  onInput={(e) => change((p) => ({ r: { ...p.r, groups: p.r.groups.map((x) => (x.id === g.id ? { ...x, title: input(e) } : x)) } }))}
                />
                {d.r.groups.length > 1 && (
                  <button
                    type="button"
                    class="btn btn-small"
                    onClick={() => change((p) => ({ r: { ...p.r, groups: p.r.groups.filter((x) => x.id !== g.id) }, groupText: p.groupText.filter((_, k) => k !== i) }))}
                  >
                    Remove group
                  </button>
                )}
              </div>
            )}
            <textarea
              class="field recipe-text"
              rows={Math.max(4, (d.groupText[i] ?? '').split('\n').length + 1)}
              value={d.groupText[i] ?? ''}
              aria-label={g.title.trim() ? `Ingredients ${g.title.trim()}` : 'Ingredients'}
              placeholder={'225 g self-raising flour\n225 g butter, softened\n4 eggs\n1 lemon, zested'}
              onInput={(e) => {
                const v = (e.target as HTMLTextAreaElement).value;
                change((p) => ({ groupText: p.r.groups.map((_, k) => (k === i ? v : (p.groupText[k] ?? ''))) }));
              }}
            />
          </div>
        ))}
        <div>
          <button type="button" class="btn" onClick={() => change((p) => ({ r: { ...p.r, groups: [...p.r.groups, { id: newId(), title: '', items: [] }] }, groupText: [...p.groupText, ''] }))}>
            + Another group (for the sauce, the topping…)
          </button>
        </div>
      </div>

      <label class="recipe-field">
        <span class="label">Method, one step per line</span>
        <textarea
          class="field recipe-text"
          rows={Math.max(5, d.stepsText.split('\n').length + 1)}
          value={d.stepsText}
          placeholder={'Heat the oven to 180C fan.\nBeat the butter and sugar until pale.'}
          onInput={(e) => change({ stepsText: (e.target as HTMLTextAreaElement).value })}
        />
      </label>
      <p class="caption">Tags are the page's topics, and notes and handwriting go on the page below.</p>
    </section>
  );
}
