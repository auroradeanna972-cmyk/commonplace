// The app shell: a left rail on the Surface, a bottom bar on the phone, and the screen.

import { Icon, type IconName } from './icons';
import { href, useRoute, useSection, type Route } from './router';
import { useScrollMemory } from './scroll';
import { SettingsScreen } from './screens/Settings';
import { TodayScreen } from './screens/Today';
import { TopicsScreen } from './screens/Topics';
import { SearchScreen } from './screens/Search';
import { NotebooksScreen } from '../notebooks/NotebooksScreen';
import { LibraryScreen } from '../library/LibraryScreen';
import { MediaScreen } from '../media/MediaScreen';
import { BoardsScreen } from '../boards/BoardsScreen';
import { Jump, openJump } from '../topics/Jump';
import { NoteDialog } from '../boards/NoteDialog';
import { RecipesScreen } from '../recipes/RecipesScreen';
import { TemplateScreen } from '../templates/TemplateScreen';
import { CollectionsScreen } from '../collections/CollectionsScreen';
import { MapScreen } from '../map/MapScreen';
import { CaptureSheet, openCapture } from '../capture/CaptureSheet';

interface NavItem {
  label: string;
  icon: IconName;
  route?: Route; // none = coming later
  match: Route['name'][];
}

const TODAY: NavItem = { label: 'Today', icon: 'today', route: { name: 'today' }, match: ['today', 'day', 'page'] };
const NOTEBOOKS: NavItem = { label: 'Notebooks', icon: 'notebooks', route: { name: 'notebooks' }, match: ['notebooks', 'notebook', 'recipes'] };
const BOARDS: NavItem = { label: 'Boards', icon: 'boards', route: { name: 'boards' }, match: ['boards', 'board', 'note'] };
const LIBRARY: NavItem = { label: 'Library', icon: 'library', route: { name: 'library' }, match: ['library', 'book', 'scan', 'import', 'reading'] };
const TOPICS: NavItem = { label: 'Topics', icon: 'topics', route: { name: 'topics' }, match: ['topics', 'topic', 'contents'] };
const MEDIA: NavItem = { label: 'Media', icon: 'films', route: { name: 'media' }, match: ['media', 'show', 'media-import', 'watching'] };
const COLLECTIONS: NavItem = { label: 'Collections', icon: 'collections', route: { name: 'collections' }, match: ['collections', 'collection', 'record'] };
const MAP: NavItem = { label: 'Knowledge map', icon: 'map', route: { name: 'map', id: null }, match: ['map'] };
const SEARCH: NavItem = { label: 'Search', icon: 'search', route: { name: 'search', q: '' }, match: ['search'] };

const MAIN: NavItem[] = [TODAY, NOTEBOOKS, BOARDS, LIBRARY, TOPICS, MEDIA, COLLECTIONS, MAP, SEARCH];

// On the phone Boards lives inside Notebooks, and Media, Collections and the map inside Topics, so those stay lit there.
const PHONE_NOTEBOOKS: NavItem = { ...NOTEBOOKS, match: [...NOTEBOOKS.match, ...BOARDS.match] };
const PHONE_TOPICS: NavItem = { ...TOPICS, match: [...TOPICS.match, ...MEDIA.match, ...COLLECTIONS.match, ...MAP.match] };

const SETTINGS: NavItem = { label: 'Settings', icon: 'settings', route: { name: 'settings' }, match: ['settings', 'template'] };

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
    case 'recipes':
      return <RecipesScreen />;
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
    case 'boards':
    case 'board':
    case 'note':
      return <BoardsScreen route={route} />;
    case 'collections':
    case 'collection':
    case 'record':
      return <CollectionsScreen route={route} />;
    case 'map':
      return <MapScreen focus={route.id} />;
    case 'search':
      return <SearchScreen q={route.q} />;
    case 'settings':
      return <SettingsScreen />;
    case 'template':
      return <TemplateScreen id={route.id} />;
  }
}

export function App() {
  const route = useRoute();
  useScrollMemory('main');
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
        <div class="rail-end">
          <NavLink item={SETTINGS} current={route} />
        </div>
      </nav>

      <main class="screen" id="main">
        <Screen route={route} />
      </main>

      <Jump />
      <NoteDialog />
      <CaptureSheet />

      <nav class="bottombar" aria-label="Sections">
        <NavLink item={TODAY} current={route} />
        <NavLink item={PHONE_NOTEBOOKS} current={route} />
        <button type="button" class="bottom-plus" aria-label="Add to today: a note, a photo or a book" aria-haspopup="dialog" onClick={() => openCapture()}>
          <Icon name="plus" size={26} />
        </button>
        <NavLink item={LIBRARY} current={route} />
        <NavLink item={PHONE_TOPICS} current={route} />
        <NavLink item={SEARCH} current={route} />
      </nav>
    </div>
  );
}
