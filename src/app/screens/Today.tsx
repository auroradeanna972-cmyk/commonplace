// Today: one page per day. Writing on it arrives in slice 1b.

import { dayKey, dayTitle } from '../../db/model';
import type { Route } from '../router';

export function TodayScreen({ route }: { route: Extract<Route, { name: 'today' | 'day' | 'page' }> }) {
  const day = route.name === 'day' ? route.day : dayKey();
  return (
    <div class="page-wrap">
      <header class="screen-head">
        <p class="label">{route.name === 'today' ? 'Today' : 'Day'}</p>
        <h1>{dayTitle(day)}</h1>
      </header>
      <div class="card empty">
        <h2>Today's page</h2>
        <p>Typing here, with links and topics, comes in the next slice. Everything will save on this device first and sync later.</p>
      </div>
    </div>
  );
}
