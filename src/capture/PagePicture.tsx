// A photo on a page, drawn inside the editor: the photo (tap to see it full screen),
// its caption to type, and Remove.

import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { StoreContext, useLive, useStore } from '../app/context';
import type { Store } from '../db/store';
import { PhotoViewer } from '../albums/PhotoViewer';
import { pictureUsed } from './capture';
import type { PictureActions, PictureAttrs } from '../pages/pictureNode';
import '../albums/albums.css';
import './capture.css';

function PagePicture({ attrs, actions }: { attrs: PictureAttrs; actions: PictureActions }) {
  const data = useLive(
    async (s) => {
      if (!attrs.picture) return null;
      const it = await s.get<'picture'>(attrs.picture);
      return it && it.kind === 'picture' && !it.deleted ? it : null;
    },
    [attrs.picture],
  );
  const [caption, setCaption] = useState(attrs.caption);
  const [viewing, setViewing] = useState(false);
  const store = useStore();
  useEffect(() => setCaption(attrs.caption), [attrs.caption]);
  const keep = () => {
    if (caption.trim() !== attrs.caption) actions.setCaption(caption.trim());
  };
  const missing = data === null;

  return (
    <figure class="page-picture-inner">
      {data ? (
        <button type="button" class="page-picture-photo" aria-label={`${attrs.caption || 'Photo'}: see it full screen`} onClick={() => setViewing(true)}>
          <img src={data.data} alt={attrs.caption || 'Photo'} width={data.w} height={data.h} draggable={false} />
        </button>
      ) : (
        <p class="page-picture-missing caption">{missing ? 'This photo is no longer here.' : 'Loading the photo…'}</p>
      )}
      <figcaption class="page-picture-foot">
        <input
          class="field page-picture-caption"
          value={caption}
          placeholder="Add a caption"
          aria-label="Photo caption"
          onInput={(e) => setCaption((e.target as HTMLInputElement).value)}
          onBlur={keep}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
        <button type="button" class="btn" onClick={() => actions.remove()}>
          Remove
        </button>
      </figcaption>
      {viewing && data && (
        <ViewerOnTop store={store}>
          <PhotoViewer
            label="Photo"
            photos={[
              {
                id: data.id,
                page: '',
                picture: data.id,
                caption: attrs.caption,
                line: '',
                data: data.data,
              },
            ]}
            start={0}
            onClose={() => setViewing(false)}
          />
        </ViewerOnTop>
      )}
    </figure>
  );
}

/** The full-screen viewer goes straight in the page body, out of the editor. */
function ViewerOnTop({ store, children }: { store: Store; children: preact.ComponentChildren }) {
  const [host] = useState(() => document.createElement('div'));
  useEffect(() => {
    document.body.append(host);
    return () => {
      render(null, host);
      host.remove();
    };
  }, []);
  useEffect(() => render(<StoreContext.Provider value={store}>{children}</StoreContext.Provider>, host));
  return null;
}

/** For the editor: draws a page photo into its block. */
export function drawPagePicture(store: Store) {
  return (dom: HTMLElement, attrs: PictureAttrs, actions: PictureActions) => {
    const paint = (a: PictureAttrs) =>
      render(
        <StoreContext.Provider value={store}>
          <PagePicture attrs={a} actions={actions} />
        </StoreContext.Provider>,
        dom,
      );
    paint(attrs);
    return { update: paint, stop: () => render(null, dom) };
  };
}

/** After a photo is taken off a page: once the page has saved, its picture goes if no page still shows it. */
export function forgetPagePicture(store: Store) {
  return (picture: string) => {
    window.setTimeout(async () => {
      const pages = await store.all('page');
      if (!pictureUsed(pages, picture)) await store.remove(picture);
    }, 1500);
  };
}
