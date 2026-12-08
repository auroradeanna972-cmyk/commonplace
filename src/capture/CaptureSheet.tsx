// The phone's central +: a quick note, a photo or a book by its barcode, each added to
// the end of today's page (made if there isn't one yet). You stay where you were.

import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useStore } from '../app/context';
import { Icon } from '../app/icons';
import { go, href } from '../app/router';
import { dayKey } from '../db/model';
import { savePicture } from '../boards/pictures';
import { addToDay, noteBlocks, pictureBlock } from './capture';
import { onShared } from '../app/native';
import './capture.css';

export const OPEN_CAPTURE = 'commonplace:open-capture';

/** What the sheet opens at: its menu, a note or a photo, maybe already filled in (from a share). */
export interface CaptureStart {
  at: 'menu' | 'note' | 'photo';
  text?: string;
  file?: File;
  caption?: string;
}

/** Opens the quick capture sheet, at its menu or straight at a note or photo. */
export function openCapture(at: CaptureStart['at'] | CaptureStart = 'menu'): void {
  window.dispatchEvent(new CustomEvent(OPEN_CAPTURE, { detail: typeof at === 'string' ? { at } : at }));
}

type Step = { at: 'menu' } | { at: 'note' } | { at: 'photo'; file: File | null; preview: string | null };

export function CaptureSheet() {
  const store = useStore();
  const [step, setStep] = useState<Step | null>(null);
  const [text, setText] = useState('');
  const [caption, setCaption] = useState('');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const open = (e: Event) => {
      const start = (e as CustomEvent<CaptureStart>).detail;
      opener.current = document.activeElement as HTMLElement | null;
      setText(start.text ?? '');
      setCaption(start.caption ?? '');
      setProblem('');
      setDone(null);
      setSaving(false);
      if (start.at === 'photo') setStep({ at: 'photo', file: start.file ?? null, preview: start.file ? URL.createObjectURL(start.file) : null });
      else setStep({ at: start.at });
    };
    window.addEventListener(OPEN_CAPTURE, open);
    // The app icon's "Quick note" shortcut opens #/capture/note: today's page, with the note open.
    const fromAddress = () => {
      const m = /^#\/capture\/(note|photo)$/.exec(location.hash);
      if (!m) return;
      go({ name: 'today' }, true);
      openCapture(m[1] as 'note' | 'photo');
    };
    fromAddress();
    window.addEventListener('hashchange', fromAddress);
    // In the Android app: words or a photo shared to Commonplace from another app open the sheet filled in.
    const offShared = onShared((s) => {
      if (s.kind === 'text') return openCapture({ at: 'note', text: s.text });
      void fetch(s.url)
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error('gone'))))
        .then((b) => openCapture({ at: 'photo', file: new File([b], s.name, { type: b.type || 'image/jpeg' }), caption: s.caption }))
        .catch(() => undefined);
    });
    return () => {
      offShared();
      window.removeEventListener(OPEN_CAPTURE, open);
      window.removeEventListener('hashchange', fromAddress);
    };
  }, []);

  // Focus goes into the sheet when it opens or moves on, and back to the + when it closes.
  useLayoutEffect(() => {
    if (!step) return;
    const first = sheet.current?.querySelector<HTMLElement>('textarea, [data-first]');
    first?.focus();
  }, [step?.at]);

  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(() => setDone(null), 8000);
    return () => window.clearTimeout(t);
  }, [done]);

  // The photo's small copy to look at while writing its caption.
  const preview = step?.at === 'photo' ? step.preview : null;
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const close = () => {
    setStep(null);
    setSaving(false);
    opener.current?.focus?.();
  };

  const finish = (what: string) => {
    close();
    setDone(what);
  };

  const saveNote = async () => {
    if (!text.trim()) return setProblem('Write something first.');
    setSaving(true);
    try {
      await addToDay(store, dayKey(), async () => noteBlocks(text, new Date()));
      finish('Note added to today');
    } catch {
      setSaving(false);
      setProblem("That didn't save. Try again?");
    }
  };

  const savePhoto = async (file: File) => {
    setSaving(true);
    try {
      await addToDay(store, dayKey(), async (pageId) => {
        const pic = await savePicture(store, pageId, file);
        return [pictureBlock(pic.id, caption)];
      });
      finish('Photo added to today');
    } catch {
      setSaving(false);
      setProblem("That photo couldn't be read. Try another?");
    }
  };

  const picked = (input: HTMLInputElement) => {
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (!file) return;
    setProblem('');
    setStep({ at: 'photo', file, preview: URL.createObjectURL(file) });
  };

  return (
    <>
      {step && (
        <div class="capture-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <div
            ref={sheet}
            class="capture-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="capture-title"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                close();
              }
            }}
          >
            {step.at === 'menu' && (
              <>
                <h2 id="capture-title">Add to today</h2>
                <div class="capture-choices">
                  <button type="button" class="capture-choice" data-first onClick={() => setStep({ at: 'note' })}>
                    <Icon name="pen" />
                    <span>Note</span>
                  </button>
                  <button type="button" class="capture-choice" onClick={() => setStep({ at: 'photo', file: null, preview: null })}>
                    <Icon name="camera" />
                    <span>Photo</span>
                  </button>
                  <a
                    class="capture-choice"
                    href={href({ name: 'scan', today: true })}
                    onClick={() => {
                      setStep(null);
                    }}
                  >
                    <Icon name="barcode" />
                    <span>Book by barcode</span>
                  </a>
                </div>
                <div class="button-row">
                  <a class="btn" href="#/today" onClick={() => setStep(null)}>
                    Open today’s page
                  </a>
                  <button type="button" class="btn" onClick={close}>
                    Cancel
                  </button>
                </div>
              </>
            )}

            {step.at === 'note' && (
              <form
                class="capture-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveNote();
                }}
              >
                <h2 id="capture-title">A note for today</h2>
                <textarea
                  class="field capture-text"
                  value={text}
                  rows={5}
                  aria-label="Note"
                  placeholder="Write anything"
                  onInput={(e) => {
                    setText((e.target as HTMLTextAreaElement).value);
                    setProblem('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                      e.preventDefault();
                      void saveNote();
                    }
                  }}
                />
                {problem && (
                  <p class="caption" role="status">
                    {problem}
                  </p>
                )}
                <div class="button-row">
                  <button type="submit" class="btn btn-primary" disabled={saving}>
                    Add to today
                  </button>
                  <button type="button" class="btn" onClick={close}>
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {step.at === 'photo' && (
              <div class="capture-form">
                <h2 id="capture-title">A photo for today</h2>
                <input
                  ref={camera}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  class="sr-only"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(e) => picked(e.target as HTMLInputElement)}
                />
                <input ref={picker} type="file" accept="image/*" class="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => picked(e.target as HTMLInputElement)} />
                {step.file && step.preview ? (
                  <>
                    <img class="capture-preview" src={step.preview} alt="The photo you chose" />
                    <label class="choice">
                      <span class="label">Caption (optional)</span>
                      <input
                        class="field"
                        value={caption}
                        data-first
                        onInput={(e) => setCaption((e.target as HTMLInputElement).value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && step.file && !saving) {
                            e.preventDefault();
                            void savePhoto(step.file);
                          }
                        }}
                      />
                    </label>
                  </>
                ) : (
                  <div class="button-row">
                    <button type="button" class="btn" data-first onClick={() => camera.current?.click()}>
                      <Icon name="camera" size={18} /> Take a photo
                    </button>
                    <button type="button" class="btn" onClick={() => picker.current?.click()}>
                      Choose a photo
                    </button>
                  </div>
                )}
                {problem && (
                  <p class="caption" role="status">
                    {problem}
                  </p>
                )}
                <div class="button-row">
                  {step.file && (
                    <>
                      <button type="button" class="btn btn-primary" disabled={saving} onClick={() => step.file && void savePhoto(step.file)}>
                        {saving ? 'Adding…' : 'Add to today'}
                      </button>
                      <button type="button" class="btn" onClick={() => picker.current?.click()}>
                        A different photo
                      </button>
                    </>
                  )}
                  <button type="button" class="btn" onClick={close}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      {done && (
        <div class="capture-done" role="status">
          <span>{done}.</span>
          <button
            type="button"
            class="btn"
            onClick={() => {
              setDone(null);
              go({ name: 'today' });
            }}
          >
            Open it
          </button>
        </div>
      )}
    </>
  );
}
