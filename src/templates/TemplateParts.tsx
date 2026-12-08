// Saving a page or a collection as a template, and choosing a template to start from.

import { useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import type { CollectionItem, NotebookStyle, PageItem, TemplateItem } from '../db/model';
import type { Store } from '../db/store';
import { inkId } from '../ink/ink';
import { newId } from '../lib/id';
import { go } from '../app/router';
import { askedBy, templateStyle, blankPageTemplate, builtIns, copyStrokes, pageFrom, templateFromCollection, templateFromPage, titleFrom, valuesFrom } from './templates';
import './templates.css';

/** Your templates that make pages, or collection layouts, by name. */
export function useTemplates(makes: TemplateItem['makes']): TemplateItem[] | undefined {
  return useLive(async (s) => (await s.all('template')).filter((t) => t.makes === makes).sort((a, b) => a.name.localeCompare(b.name, 'en-GB', { sensitivity: 'base' })), [makes]);
}

/** Copies one page's (or template's) handwriting onto another. */
export async function copyInk(store: Store, from: string, to: string): Promise<boolean> {
  const ink = await store.get<'ink'>(inkId(from));
  if (!ink || ink.deleted || !ink.strokes.length) return false;
  const strokes = copyStrokes(ink.strokes, newId);
  const there = await store.get<'ink'>(inkId(to));
  if (there) await store.update<'ink'>(there.id, { strokes, deleted: false });
  else await store.create('ink', { id: inkId(to), page: to, strokes });
  return true;
}

/** Deletes a template and its handwriting. */
export async function removeTemplate(store: Store, t: TemplateItem): Promise<void> {
  await store.remove(t.id);
  if (await store.get(inkId(t.id))) await store.remove(inkId(t.id));
}

const PLACEHOLDER_HELP = 'Words in double braces fill in when you use it: {{date}}, {{weekday}}, {{time}} and {{title}} by themselves, and anything else, like {{book}}, is asked for.';

/** "Save as template…" on a page. */
export function SaveAsTemplate({ page }: { page: PageItem }) {
  const store = useStore();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [withInk, setWithInk] = useState(true);
  const [done, setDone] = useState('');
  const ink = useLive((s) => (open ? s.get<'ink'>(inkId(page.id)) : Promise.resolve(undefined)), [open, page.id], (changed) => open && changed.some((i) => i.id === inkId(page.id)));
  const hasInk = !!ink && !ink.deleted && ink.strokes.length > 0;

  if (!open)
    return (
      <div class="save-template">
        <button
          type="button"
          class="btn"
          onClick={() => {
            setName(page.day ? 'Day page' : page.title.trim());
            setDone('');
            setOpen(true);
          }}
        >
          Save as template…
        </button>
        {done && (
          <p class="caption" role="status">
            {done}
          </p>
        )}
      </div>
    );
  return (
    <form
      class="card save-template"
      aria-label="Save as template"
      onSubmit={async (e) => {
        e.preventDefault();
        const t = await store.create('template', templateFromPage(page, name));
        if (hasInk && withInk) await copyInk(store, page.id, t.id);
        setOpen(false);
        setDone(`Saved as “${t.name}”. Use it from + From a template, and change it in Settings → Templates.`);
      }}
    >
      <h2>Save as template</h2>
      <label class="field-row">
        <span class="label">Name</span>
        <input class="field" value={name} required placeholder="Weekly review" onInput={(e) => setName((e.target as HTMLInputElement).value)} />
      </label>
      {hasInk && (
        <label class="check-row">
          <input type="checkbox" checked={withInk} onChange={(e) => setWithInk((e.target as HTMLInputElement).checked)} />
          <span>Include the handwriting</span>
        </label>
      )}
      <p class="caption">It keeps the title, text, topics, paper and size. {PLACEHOLDER_HELP}</p>
      <div class="button-row">
        <button class="btn btn-primary" type="submit" disabled={!name.trim()}>
          Save template
        </button>
        <button class="btn" type="button" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** "Save as template" on a collection: its properties and views, without its records. */
export function SaveCollectionTemplate({ collection }: { collection: CollectionItem }) {
  const store = useStore();
  const [done, setDone] = useState('');
  return (
    <div class="save-template">
      <button
        type="button"
        class="btn"
        onClick={async () => {
          const t = await store.create('template', templateFromCollection(collection, `${collection.title.trim() || 'Untitled'} layout`));
          setDone(`Saved its properties and views as “${t.name}”. It's under Your templates when you start a collection, and in Settings → Templates.`);
        }}
      >
        Save layout as template
      </button>
      {done && (
        <p class="caption" role="status">
          {done}
        </p>
      )}
    </div>
  );
}

/** The fields of a page made from a template, ready to create or put on a page. */
export type PageFields = ReturnType<typeof pageFrom>;

/**
 * Choosing a page template, then filling in what it asks for. `onMake` gets the template and the page's
 * fields; `withTitle` false for day pages (their title is the date).
 */
export function TemplateChooser({ onMake, onClose, withTitle = true, note, when, style = 'standard' }: { onMake: (t: TemplateItem, fields: PageFields) => Promise<void>; onClose: () => void; withTitle?: boolean; note?: string; when?: Date; style?: NotebookStyle }) {
  const templates = useTemplates('page')?.filter((t) => templateStyle(t) === style);
  const [chosen, setChosen] = useState<TemplateItem | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);

  const make = async (t: TemplateItem, typed: Record<string, string>, pageTitle: string) => {
    setBusy(true);
    try {
      const values = valuesFrom(typed, builtIns(when ?? new Date(), pageTitle));
      await onMake(t, pageFrom(t, values, withTitle ? pageTitle : ''));
    } finally {
      setBusy(false);
    }
  };

  const choose = (t: TemplateItem) => {
    const asked = askedBy(t);
    const startTitle = titleFrom(t, valuesFrom({}, builtIns(new Date())));
    if (!asked.length && !withTitle) return void make(t, {}, '');
    setChosen(t);
    setAnswers({});
    setTitle(startTitle);
  };

  if (!templates) return null;
  if (chosen) {
    const asked = askedBy(chosen);
    return (
      <form
        class="card template-chooser"
        aria-label={`Fill in ${chosen.name}`}
        onSubmit={(e) => {
          e.preventDefault();
          void make(chosen, answers, title.trim());
        }}
      >
        <h2>{chosen.name}</h2>
        {withTitle && (
          <label class="field-row">
            <span class="label">Title</span>
            <input class="field" value={title} placeholder="Untitled" onInput={(e) => setTitle((e.target as HTMLInputElement).value)} />
          </label>
        )}
        {asked.map((w, i) => (
          <label class="field-row" key={w}>
            <span class="label">{w}</span>
            <input class="field" aria-label={w} value={answers[w] ?? ''} autofocus={i === 0} placeholder="Leave blank to skip" onInput={(e) => setAnswers({ ...answers, [w]: (e.target as HTMLInputElement).value })} />
          </label>
        ))}
        <div class="button-row">
          <button class="btn btn-primary" type="submit" disabled={busy}>
            Make page
          </button>
          <button class="btn" type="button" onClick={() => setChosen(null)}>
            Back
          </button>
        </div>
      </form>
    );
  }
  return (
    <section class="card template-chooser" aria-labelledby="tmpl-choose-h">
      <div class="card-head">
        <h2 id="tmpl-choose-h">Start from a template</h2>
        <button type="button" class="btn btn-small" onClick={onClose}>
          Cancel
        </button>
      </div>
      {!templates.length ? (
        <p class="caption">No page templates yet. On any page, Save as template… keeps it to start from, or make one in Settings → Templates.</p>
      ) : (
        <ul class="template-list">
          {templates.map((t) => (
            <li key={t.id}>
              <button type="button" class="template-pick" disabled={busy} onClick={() => choose(t)}>
                <span class="template-name">{t.name}</span>
                <span class="caption">{templateLine(t)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {note && <p class="caption">{note}</p>}
    </section>
  );
}

/** A short line about a page template: its first words and what it asks for. */
export function templateLine(t: TemplateItem): string {
  const asked = askedBy(t);
  if (t.scrap) return [`Scrapbook page · ${t.scrap.pieces.length === 1 ? '1 piece' : `${t.scrap.pieces.length} pieces`}`, asked.length ? `asks for ${asked.join(', ')}` : ''].filter(Boolean).join(' · ');
  if (t.album) return [`Photo album page · ${t.album.layout === 1 ? '1 photo' : `${t.album.layout} photos`}`, asked.length ? `asks for ${asked.join(', ')}` : ''].filter(Boolean).join(' · ');
  const words = (t.title.trim() || t.text.replace(/\s+/g, ' ').trim()).slice(0, 60);
  return [words, asked.length ? `asks for ${asked.join(', ')}` : ''].filter(Boolean).join(' · ') || 'Blank';
}

/** Settings → Templates: every template, to open, change or delete. */
export function TemplatesCard() {
  const store = useStore();
  const pages = useTemplates('page');
  const layouts = useTemplates('collection');
  if (!pages || !layouts) return null;
  const all = [...pages, ...layouts];
  return (
    <section class="card" aria-labelledby="templates-h">
      <div class="card-head">
        <h2 id="templates-h">Templates</h2>
        <button
          type="button"
          class="btn btn-small"
          onClick={async () => {
            const t = await store.create('template', blankPageTemplate('New template'));
            go({ name: 'template', id: t.id });
          }}
        >
          + New page template
        </button>
      </div>
      {!all.length ? (
        <p class="caption">Your own starting points. On any page, Save as template… keeps it (with its handwriting, if you like); on a collection, Save layout as template keeps its properties and views. {PLACEHOLDER_HELP}</p>
      ) : (
        <ul class="template-rows">
          {all.map((t) => (
            <li key={t.id}>
              <a href={`#/template/${encodeURIComponent(t.id)}`} class="template-name">
                {t.name}
              </a>
              <span class="caption">{t.makes === 'page' ? `Page · ${templateLine(t)}` : `Collection layout · ${t.props.length === 1 ? '1 property' : `${t.props.length} properties`}`}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
