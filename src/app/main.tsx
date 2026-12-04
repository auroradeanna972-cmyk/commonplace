import '../theme/base.css';
import './app.css';
import '../topics/topics.css';
import '../notebooks/notebooks.css';
import '../library/library.css';
import { render } from 'preact';
import { Store } from '../db/store';
import { loadTitles } from '../pages/titles';
import { applyTokens } from '../theme/tokens';
import { App } from './App';
import { StoreContext } from './context';
import { setUpStorage } from './storage';
import { quietBackup } from '../backup/backup';
import { watchPending } from '../library/fill';
import { watchShowsPending } from '../media/fill';
import { SyncRunner } from '../sync/runner';
import { SyncContext } from '../sync/SyncCard';
import { signedInEmail, supabaseRemote } from '../sync/supabase';

applyTokens();

const root = document.getElementById('app')!;

Store.open()
  .then(async (store) => {
    await loadTitles(store);
    const sync = new SyncRunner(store, supabaseRemote, async () => !!(await signedInEmail()));
    render(
      <StoreContext.Provider value={store}>
        <SyncContext.Provider value={sync}>
          <App />
        </SyncContext.Provider>
      </StoreContext.Provider>,
      root,
    );
    void setUpStorage();
    void quietBackup(store);
    sync.start();
    watchPending(store);
    watchShowsPending(store);
  })
  .catch((err: unknown) => {
    root.innerHTML = '';
    const p = document.createElement('p');
    p.className = 'card';
    p.style.margin = '24px';
    p.textContent = `Couldn't open the notes on this device: ${String(err)}`;
    root.append(p);
  });
