// Topics: A to Z, one topic, or the contents page.

import { ContentsPage } from '../../topics/ContentsPage';
import { TopicPage } from '../../topics/TopicPage';
import { TopicsHome } from '../../topics/TopicsHome';
import type { Route } from '../router';

export function TopicsScreen({ route }: { route: Extract<Route, { name: 'topics' | 'topic' | 'contents' }> }) {
  if (route.name === 'topic') return <TopicPage id={route.id} />;
  if (route.name === 'contents') return <ContentsPage />;
  return <TopicsHome />;
}
