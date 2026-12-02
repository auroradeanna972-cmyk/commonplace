import '../theme/base.css';
import './app.css';
import '../topics/topics.css';
import { render } from 'preact';
import { Store } from '../db/store';
import { loadTitles } from '../pages/titles';
import { applyTokens } from '../theme/tokens';
import { App } from './App';
import { StoreContext } from './context';
import { setUpStorage } from './storage';
import { quietBackup } from '../backup/backup';

applyTokens();

const root = document.getElementById('app')!;

Store.open()
  .then(async (store) => {
    await loadTitles(store);
    render(
      <StoreContext.Provider value={store}>
        <App />
      </StoreContext.Provider>,
      root,
    );
    void setUpStorage();
    void quietBackup(store);
  })
  .catch((err: unknown) => {
    root.innerHTML = '';
    const p = document.createElement('p');
    p.className = 'card';
    p.style.margin = '24px';
    p.textContent = `Couldn't open the notes on this device: ${String(err)}`;
    root.append(p);
  });
