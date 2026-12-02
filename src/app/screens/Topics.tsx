// Topics: filled in by slice 1c.

import type { Route } from '../router';

export function TopicsScreen(_: { route: Extract<Route, { name: 'topics' | 'topic' | 'contents' }> }) {
  return (
    <div class="page-wrap">
      <header class="screen-head">
        <h1>Topics</h1>
      </header>
      <div class="card empty">
        <h2>No topics yet</h2>
        <p>Topics can sit under several parents, so there's never one path to remember. They arrive after Today's page.</p>
      </div>
    </div>
  );
}
