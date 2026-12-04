// The app shell: a left rail on the Surface, a bottom bar on the phone, and the screen.

import { Icon, type IconName } from './icons';
import { href, useRoute, useSection, type Route } from './router';
import { SettingsScreen } from './screens/Settings';
import { TodayScreen } from './screens/Today';
import { TopicsScreen } from './screens/Topics';
import { SearchScreen } from './screens/Search';
import { NotebooksScreen } from '../notebooks/NotebooksScreen';
import { LibraryScreen } from '../library/LibraryScreen';
import { MediaScreen } from '../media/MediaScreen';
import { Jump, openJump } from '../topics/Jump';

interface NavItem {
  label: string;
  icon: IconName;
  route?: Route; // none = coming later
  match: Route['name'][];
}

const MAIN: NavItem[] = [
  { label: 'Today', icon: 'today', route: { name: 'today' }, match: ['today', 'day', 'page'] },
  { label: 'Notebooks', icon: 'notebooks', route: { name: 'notebooks' }, match: ['notebooks', 'notebook'] },
  { label: 'Library', icon: 'library', route: { name: 'library' }, match: ['library', 'book', 'scan', 'import', 'reading'] },
  { label: 'Topics', icon: 'topics', route: { name: 'topics' }, match: ['topics', 'topic', 'contents'] },
  { label: 'Media', icon: 'films', route: { name: 'media' }, match: ['media', 'show', 'media-import', 'watching'] },
  { label: 'Search', icon: 'search', route: { name: 'search', q: '' }, match: ['search'] },
];

const LATER: NavItem[] = [
  { label: 'Boards', icon: 'boards', match: [] },
  { label: 'Collections', icon: 'collections', match: [] },
];

// On the phone Media lives inside Topics, so Topics stays lit there.
const PHONE_TOPICS: NavItem = { ...MAIN[3], match: [...MAIN[3].match, 'media', 'show', 'media-import', 'watching'] };

const SETTINGS: NavItem = { label: 'Settings', icon: 'settings', route: { name: 'settings' }, match: ['settings'] };

function NavLink({ item, current }: { item: NavItem; current: Route }) {
  const section = useSection();
  if (!item.route) {
    return (
      <span class="nav-link" aria-disabled="true">
        <Icon name={item.icon} />
        <span>{item.label}</span>
        <span class="nav-later">Later</span>
      </span>
    );
  }
  const active = item.match.includes(section ?? current.name);
  return (
    <a class="nav-link" href={href(item.route)} aria-current={active ? 'page' : undefined}>
      <Icon name={item.icon} />
      <span>{item.label}</span>
    </a>
  );
}

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'today':
    case 'day':
    case 'page':
      return <TodayScreen route={route} />;
    case 'notebooks':
    case 'notebook':
      return <NotebooksScreen route={route} />;
    case 'library':
    case 'book':
    case 'scan':
    case 'import':
    case 'reading':
      return <LibraryScreen route={route} />;
    case 'topics':
    case 'topic':
    case 'contents':
      return <TopicsScreen route={route} />;
    case 'media':
    case 'show':
    case 'media-import':
    case 'watching':
      return <MediaScreen route={route} />;
    case 'search':
      return <SearchScreen q={route.q} />;
    case 'settings':
      return <SettingsScreen />;
  }
}

export function App() {
  const route = useRoute();
  return (
    <div class="shell">
      <nav class="rail" aria-label="Sections">
        <a class="brand" href="#/today">
          <img src="./icon.svg" alt="" width={28} height={28} />
          Commonplace
        </a>
        <button type="button" class="jump-button" onClick={openJump}>
          <Icon name="search" size={18} />
          <span>Jump to…</span>
          <span class="kbd">Ctrl K</span>
        </button>
        {MAIN.map((i) => (
          <NavLink key={i.label} item={i} current={route} />
        ))}
        <p class="rail-heading">Coming later</p>
        {LATER.map((i) => (
          <NavLink key={i.label} item={i} current={route} />
        ))}
        <div class="rail-end">
          <NavLink item={SETTINGS} current={route} />
        </div>
      </nav>

      <main class="screen" id="main">
        <Screen route={route} />
      </main>

      <Jump />

      <nav class="bottombar" aria-label="Sections">
        <NavLink item={MAIN[0]} current={route} />
        <NavLink item={MAIN[1]} current={route} />
        <a class="bottom-plus" href="#/today" aria-label="Write on today's page">
          <Icon name="plus" size={26} />
        </a>
        <NavLink item={MAIN[2]} current={route} />
        <NavLink item={PHONE_TOPICS} current={route} />
        <NavLink item={MAIN[5]} current={route} />
      </nav>
    </div>
  );
}
