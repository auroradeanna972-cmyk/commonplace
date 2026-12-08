// Running inside the Android app (8c): the app gives the page a small bridge for saving
// files and for what's shared to Commonplace from other apps. On the website nothing here runs.

interface AndroidBridge {
  saveFile(name: string, mime: string, text: string): void;
  /** What was last shared to the app, as JSON, once; '' when nothing is waiting. */
  takeShared(): string;
}

function bridge(): AndroidBridge | null {
  if (typeof window === 'undefined') return null;
  return (window as unknown as { CommonplaceAndroid?: AndroidBridge }).CommonplaceAndroid ?? null;
}

/** Whether this is the Android app rather than a browser. */
export function inAndroidApp(): boolean {
  return bridge() !== null;
}

/** Whether this is the Windows app (8d): a window round the live site, with its own storage. */
export function inWindowsApp(): boolean {
  return typeof window !== 'undefined' && (window as unknown as { __COMMONPLACE_WINDOWS__?: boolean }).__COMMONPLACE_WINDOWS__ === true;
}

/** Saves a file through Android's "Save as" screen. False on the website. */
export function saveInApp(name: string, mime: string, text: string): boolean {
  const b = bridge();
  if (!b) return false;
  b.saveFile(name, mime, text);
  return true;
}

/** Something shared to Commonplace: words (with a subject and any link), or a photo the app holds for a moment. */
export type Shared = { kind: 'text'; text: string } | { kind: 'photo'; url: string; name: string; caption: string };

/** The app's message about a share, made into what the capture sheet needs. Pure, for testing. */
export function readShared(json: string): Shared | null {
  if (!json.trim()) return null;
  let raw: { text?: unknown; subject?: unknown; photo?: unknown; name?: unknown };
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const text = str(raw.text);
  const subject = str(raw.subject);
  const photo = str(raw.photo);
  if (photo) {
    // Only the app's own address for shared photos, never anything else.
    if (!photo.startsWith('https://appassets.androidplatform.net/shared/')) return null;
    return { kind: 'photo', url: photo, name: str(raw.name) || 'shared.jpg', caption: text || subject };
  }
  if (!text && !subject) return null;
  // A page shared from a browser: its title, then its link, unless the text already starts with the title.
  const words = subject && !text.startsWith(subject) ? `${subject}\n${text}`.trim() : text || subject;
  return { kind: 'text', text: words };
}

/** Picks up anything shared to the app (now, and whenever the app says another share arrived). */
export function onShared(take: (s: Shared) => void): () => void {
  const b = bridge();
  if (!b) return () => undefined;
  const check = () => {
    const s = readShared(b.takeShared());
    if (s) take(s);
  };
  check();
  window.addEventListener('commonplace-shared', check);
  return () => window.removeEventListener('commonplace-shared', check);
}
