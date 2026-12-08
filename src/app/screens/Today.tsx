// Today: one page per day, made when you first write on it, plus recent pages and days.

import { dayKey, dayTitle, shortDate, type PageItem } from '../../db/model';
import { MentionedIn, PageBody } from '../../pages/PageBody';
import { BackupNudge } from '../../backup/BackupCard';
import { useLive, useStore } from '../context';
import { Icon } from '../icons';
import { go, type Route } from '../router';
import { PageScreen } from './Page';
import { useState } from 'preact/hooks';
import { SaveAsTemplate, TemplateChooser, useTemplates } from '../../templates/TemplateParts';
import { OnTheMap } from '../../map/OnTheMap';
import { templateStyle } from '../../templates/templates';

/** Midday on a day, for its date in a template. */
function dayDate(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

function shiftDay(day: string, by: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + by));
}

export function TodayScreen({ route }: { route: Extract<Route, { name: 'today' | 'day' | 'page' }> }) {
  if (route.name === 'page') return <PageScreen id={route.id} />;
  return <DayScreen day={route.name === 'day' ? route.day : dayKey()} />;
}

function DayScreen({ day }: { day: string }) {
  const store = useStore();
  const today = dayKey();
  const found = useLive(async (s) => ({ page: await s.dayPage(day) }), [day]);
  const recent = useLive(async (s) => {
    const pages = await s.all('page');
    return {
      pages: pages.filter((p) => !p.day && !p.notebook).sort((a, b) => b.updated - a.updated).slice(0, 8),
      days: pages.filter((p) => p.day && p.day !== day && p.text.trim()).sort((a, b) => (b.day! > a.day! ? 1 : -1)).slice(0, 7),
    };
  }, [day]);

  // After a template fills the day page, the page body starts again from what was saved.
  const [applied, setApplied] = useState<{ n: number; page?: PageItem }>({ n: 0 });
  const [choosing, setChoosing] = useState<'day' | 'page' | null>(null);
  const templates = useTemplates('page')?.filter((t) => templateStyle(t) === 'standard'); // scrapbook and album templates make pages in those notebooks
  const blank = found && (!found.page || (!found.page.text.trim() && !found.page.topics.length));

  const newPage = async () => {
    const p = await store.create('page', { title: '', day: null, doc: null, text: '', topics: [], links: [] });
    go({ name: 'page', id: p.id });
  };

  return (
    <div class="page-wrap">
      <header class="screen-head day-head">
        <div>
          <p class="label">{day === today ? 'Today' : 'Day'}</p>
          <h1>{dayTitle(day)}</h1>
        </div>
        <div class="day-nav">
          <a class="btn icon-btn phone-settings" href="#/settings" aria-label="Settings">
            <Icon name="settings" />
          </a>
          <a class="btn icon-btn" href={`#/day/${shiftDay(day, -1)}`} aria-label="Previous day">
            <Icon name="back" />
          </a>
          {day !== today && (
            <a class="btn" href="#/today">
              Today
            </a>
          )}
          <a class="btn icon-btn flip" href={`#/day/${shiftDay(day, 1)}`} aria-label="Next day">
            <Icon name="back" />
          </a>
        </div>
      </header>

      {choosing === 'day' && (
        <TemplateChooser
          withTitle={false}
          when={dayDate(day)}
          note="Handwriting from a template comes only onto notebook pages."
          onClose={() => setChoosing(null)}
          onMake={async (_t, f) => {
            const fields = { doc: f.doc, text: f.text, links: f.links, topics: f.topics };
            const now = await store.dayPage(day);
            const page = now ? await store.update<'page'>(now.id, fields) : await store.create('page', { title: '', day, ...fields });
            setChoosing(null);
            setApplied((a) => ({ n: a.n + 1, page }));
          }}
        />
      )}
      {found && <PageBody key={`${day}:${applied.n}`} page={applied.page?.day === day ? applied.page : found.page} day={day} autofocus={day === today && !choosing} />}
      {blank && !!templates?.length && choosing !== 'day' && (
        <div class="save-template">
          <button type="button" class="btn" onClick={() => setChoosing('day')}>
            Use a template
          </button>
        </div>
      )}
      {found?.page && <MentionedIn id={found.page.id} />}
      {found?.page && !blank && <SaveAsTemplate page={found.page} />}
      {found?.page && !blank && <OnTheMap id={found.page.id} />}

      <section class="card">
        <div class="card-head">
          <h2>Pages</h2>
          <div class="button-row tight">
            {!!templates?.length && (
              <button class="btn" aria-expanded={choosing === 'page'} onClick={() => setChoosing(choosing === 'page' ? null : 'page')}>
                From a template
              </button>
            )}
            <button class="btn btn-add" onClick={() => void newPage()}>
              + New page
            </button>
          </div>
        </div>
        {choosing === 'page' && (
          <TemplateChooser
            note="Handwriting from a template comes only onto notebook pages."
            onClose={() => setChoosing(null)}
            onMake={async (_t, f) => {
              const p = await store.create('page', { day: null, title: f.title, doc: f.doc, text: f.text, links: f.links, topics: f.topics });
              go({ name: 'page', id: p.id });
            }}
          />
        )}
        <PageList items={recent?.pages ?? []} empty="Pages you make, or link to with [[, show here." />
      </section>

      <BackupNudge />

      {!!recent?.days.length && (
        <section class="card">
          <h2>Earlier days</h2>
          <PageList items={recent.days} empty="" />
        </section>
      )}
    </div>
  );
}

function PageList({ items, empty }: { items: PageItem[]; empty: string }) {
  if (!items.length) return <p class="caption">{empty}</p>;
  return (
    <ul class="page-list">
      {items.map((p) => (
        <li key={p.id}>
          <a href={p.day ? `#/day/${p.day}` : `#/page/${p.id}`}>{p.day ? dayTitle(p.day) : p.title.trim() || 'Untitled'}</a>
          <span class="caption">{shortDate(p.updated)}</span>
        </li>
      ))}
    </ul>
  );
}
