// One of your templates, to change: a page template is written and drawn on like a notebook
// page (its paper and size can be the notebook's own); a collection layout shows what it keeps.

import { useEffect, useRef, useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import { go, setSection } from '../app/router';
import type { PageItem, PageSize, Paper, TemplateItem } from '../db/model';
import type { InkLayer, InkState } from '../ink/layer';
import { Choice } from '../notebooks/NotebooksScreen';
import { useFit } from '../notebooks/NotebookPage';
import { InkHost, InkToolbar, usePenChoice, WriteSwitch } from '../notebooks/InkTools';
import { PAPERS, SHEET, SIZES } from '../notebooks/notebooks';
import { PageBody } from '../pages/PageBody';
import { removeTemplate } from './TemplateParts';
import { ScrapWorkspace } from '../scrapbook/ScrapPage';
import { AlbumWorkspace } from '../albums/AlbumPage';
import { makesLabel } from './templates';
import './templates.css';

const OWN = 'own';

export function TemplateScreen({ id }: { id: string }) {
  const t = useLive((s) => s.get<'template'>(id), [id]);
  useEffect(() => {
    setSection('settings');
    return () => setSection(null);
  }, []);
  if (t === undefined) return null;
  if (!t || t.deleted || t.kind !== 'template')
    return (
      <div class="page-wrap">
        <div class="card empty">
          <h2>{t?.deleted ? 'This template was deleted' : 'Template not found'}</h2>
          <p>
            <a href="#/settings">Back to Settings</a>
          </p>
        </div>
      </div>
    );
  return <TemplateView key={id} t={t} />;
}

function TemplateView({ t }: { t: TemplateItem }) {
  const store = useStore();
  const [name, setName] = useState(t.name);
  const [confirming, setConfirming] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const saveName = (v: string) => {
    setName(v);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void store.update<'template'>(t.id, { name: v.trim() || 'Untitled template' }), 400);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <div class="page-wrap template-wrap">
      <header class="screen-head">
        <p class="label">
          <a href="#/settings">Settings</a> · {makesLabel(t)} template
        </p>
        <input class="title-input field" value={name} aria-label="Template name" placeholder="Template name" onInput={(e) => saveName((e.target as HTMLInputElement).value)} />
      </header>

      {t.makes === 'collection' ? (
        <LayoutTemplate t={t} />
      ) : t.album ? (
        <>
          <p class="caption">A photo album page layout: how many photos, the paper, captions and the place, with no photos. Words in double braces fill in when you use it, like {'{{place}}'}.</p>
          <AlbumWorkspace target={t.id} stored={t.album} size={t.size ?? 'a4'} title={t.title} allowPhotos={false} />
        </>
      ) : t.scrap ? (
        <>
          <p class="caption">A scrapbook page layout. Its photo frames are empty, to fill on each new page. Words in double braces on it fill in when you use it, like {'{{date}}'} or {'{{place}}'}.</p>
          <ScrapWorkspace target={t.id} stored={t.scrap} size={t.size ?? 'a4'} title={t.title} allowPhotos={false} />
        </>
      ) : (
        <PageTemplate t={t} />
      )}

      <div class="danger-row">
        {confirming ? (
          <>
            <span>Delete the template “{t.name}”? Pages and collections made from it stay as they are.</span>
            <button
              class="btn btn-primary"
              onClick={async () => {
                await removeTemplate(store, t);
                go({ name: 'settings' });
              }}
            >
              Delete
            </button>
            <button class="btn" onClick={() => setConfirming(false)}>
              Keep it
            </button>
          </>
        ) : (
          <button class="btn" onClick={() => setConfirming(true)}>
            Delete template
          </button>
        )}
      </div>
    </div>
  );
}

function PageTemplate({ t }: { t: TemplateItem }) {
  const store = useStore();
  const [pen, setPen] = usePenChoice();
  const [ink, setInk] = useState<InkLayer | null>(null);
  const [inkState, setInkState] = useState<InkState>({ canUndo: false, canRedo: false, strokes: 0, selected: 0 });
  const paper: Paper = t.paper ?? 'lined';
  const size: PageSize = t.size ?? 'a4';
  const { ref, zoom: fit } = useFit(SHEET[size].width);
  useEffect(() => ink?.refit(), [fit, ink]);
  // The page editor saves a page's fields; a template has the same ones.
  const asPage = t as unknown as PageItem;

  return (
    <>
      <p class="caption">
        Words in double braces fill in when you use it: {'{{date}}'}, {'{{weekday}}'}, {'{{time}}'} and {'{{title}}'} by themselves, and anything else, like {'{{book}}'}, is asked for. Its topics go onto every page made from it.
      </p>
      <div class="nb-tools">
        <Choice label="Paper" options={[{ key: OWN, label: "Notebook's" }, ...PAPERS]} value={t.paper ?? OWN} onChange={(v) => void store.update<'template'>(t.id, { paper: v === OWN ? null : (v as Paper) })} />
        <Choice label="Size" options={[{ key: OWN, label: "Notebook's" }, ...SIZES]} value={t.size ?? OWN} onChange={(v) => void store.update<'template'>(t.id, { size: v === OWN ? null : (v as PageSize) })} />
      </div>
      <div class="nb-ink-row">
        <InkToolbar choice={pen} set={setPen} state={inkState} layer={ink} />
      </div>
      <WriteSwitch choice={pen} set={setPen} floating />
      <div class="nb-paper-area" ref={ref}>
        <div class="nb-zoom" style={{ zoom: fit }}>
          <InkHost pageId={t.id} sheetWidth={SHEET[size].width} endless={size === 'endless'} choice={pen} onReady={setInk} onState={setInkState}>
            <PageBody page={asPage} sheet={{ paper, size }} titlePlaceholder="Title (optional)" />
          </InkHost>
        </div>
      </div>
    </>
  );
}

function LayoutTemplate({ t }: { t: TemplateItem }) {
  return (
    <section class="card">
      <h2>What it keeps</h2>
      <p class="caption">A new collection from it starts with these properties and views, and no records.</p>
      <h3>Properties</h3>
      <ul class="template-props">
        {t.props.map((p) => (
          <li key={p.id}>
            {p.name} <span class="caption">({p.type}{p.options?.length ? `: ${p.options.join(', ')}` : ''})</span>
          </li>
        ))}
      </ul>
      {!!t.views.length && (
        <>
          <h3>Views</h3>
          <ul class="template-props">
            {t.views.map((v) => (
              <li key={v.id}>
                {v.name} <span class="caption">({v.layout})</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <p class="caption">To change it, start a collection from it, change that, and save its layout as a template again.</p>
    </section>
  );
}
