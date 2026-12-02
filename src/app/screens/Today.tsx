// Today: one page per day, made when you first write on it, plus recent pages and days.

import { dayKey, dayTitle, shortDate, type PageItem } from '../../db/model';
import { MentionedIn, PageBody } from '../../pages/PageBody';
import { BackupNudge } from '../../backup/BackupCard';
import { useLive, useStore } from '../context';
import { Icon } from '../icons';
import { go, type Route } from '../router';
import { PageScreen } from './Page';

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

      {found && <PageBody key={day} page={found.page} day={day} autofocus={day === today} />}
      {found?.page && <MentionedIn id={found.page.id} />}

      <section class="card">
        <div class="card-head">
          <h2>Pages</h2>
          <button class="btn btn-add" onClick={() => void newPage()}>
            + New page
          </button>
        </div>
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
