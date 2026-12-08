// A single page: title, text, "Mentioned in", and delete.

import { useState } from 'preact/hooks';
import { MentionedIn, PageBody } from '../../pages/PageBody';
import { useLive, useStore } from '../context';
import { go } from '../router';
import { NotebookPageScreen } from '../../notebooks/NotebookPage';
import { PutOnBoard } from '../../boards/PutOnBoard';
import { SaveAsTemplate } from '../../templates/TemplateParts';

export function PageScreen({ id }: { id: string }) {
  const store = useStore();
  const found = useLive(async (s) => ({ page: await s.get<'page'>(id) }), [id]);
  const [confirming, setConfirming] = useState(false);

  if (!found) return null;
  const page = found.page;
  if (!page || page.deleted || page.kind !== 'page') {
    return (
      <div class="page-wrap">
        <div class="card empty">
          <h2>{page?.deleted ? 'This page was deleted' : 'Page not found'}</h2>
          <p>
            <a href="#/today">Back to Today</a>
          </p>
        </div>
      </div>
    );
  }
  if (page.day) {
    go({ name: 'day', day: page.day }, true);
    return null;
  }

  if (page.notebook) return <NotebookPageScreen page={page} />;

  return (
    <div class="page-wrap">
      <PageBody key={id} page={page} autofocus={!page.text} />
      <MentionedIn id={id} />
      <PutOnBoard id={id} kind="page" />
      <SaveAsTemplate page={page} />
      <div class="danger-row">
        {confirming ? (
          <>
            <span>Delete this page? Links to it will show as deleted.</span>
            <button
              class="btn btn-primary"
              onClick={async () => {
                await store.remove(id);
                go({ name: 'today' });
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
            Delete page
          </button>
        )}
      </div>
    </div>
  );
}
