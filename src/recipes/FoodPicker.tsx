// Choosing the food an ingredient line is, and adding a food from a pack: typed from
// its label, or looked up by its barcode (scanned or typed) on Open Food Facts.

import { useEffect, useRef, useState } from 'preact/hooks';
import type { FoodItem, Nutrients } from '../db/model';
import { useStore } from '../app/context';
import { closeCamera, makeReader, openCamera, readPhoto, productCode, type Reader } from '../library/scanner';
import { emptyNutrients, fillEnergy, readValue, searchFoods, type Food } from './nutrition';
import { lookUpProduct, ProductLookupError } from './openfoodfacts';

/** Find a food by name, or add one from a pack. */
export function FoodPicker({ foods, start, onPick, onClose }: { foods: Food[]; start: string; onPick: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState(start);
  const [pack, setPack] = useState(false);
  const found = searchFoods(q, foods);
  if (pack) return <PackForm name={q} onSaved={(f) => onPick(f.id)} onCancel={() => setPack(false)} />;
  return (
    <div class="food-picker">
      <input class="field" value={q} autofocus aria-label="Find a food" placeholder="Find a food: flour, chickpeas…" onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
      <ul class="food-results">
        {found.map((f) => (
          <li key={f.id}>
            <button type="button" onClick={() => onPick(f.id)}>
              <span>{f.name}</span>
              <span class="caption">{f.own ? 'Your food' : 'UK tables'} · {f.per100.kcal ?? '–'} kcal per 100 g</span>
            </button>
          </li>
        ))}
        {!found.length && q.trim() && <li class="caption">Nothing called that in the UK list or your foods.</li>}
      </ul>
      <div class="button-row">
        <button type="button" class="btn" onClick={() => setPack(true)}>
          + From a pack…
        </button>
        <button type="button" class="btn" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}

const FIELDS: { key: keyof Nutrients; label: string; unit: string }[] = [
  { key: 'kj', label: 'Energy', unit: 'kJ' },
  { key: 'kcal', label: 'Energy', unit: 'kcal' },
  { key: 'fat', label: 'Fat', unit: 'g' },
  { key: 'sat', label: 'of which saturates', unit: 'g' },
  { key: 'carb', label: 'Carbohydrate', unit: 'g' },
  { key: 'sugar', label: 'of which sugars', unit: 'g' },
  { key: 'fibre', label: 'Fibre', unit: 'g' },
  { key: 'protein', label: 'Protein', unit: 'g' },
  { key: 'salt', label: 'Salt', unit: 'g' },
];

const shown = (n: Nutrients) => Object.fromEntries(FIELDS.map((f) => [f.key, n[f.key] === null ? '' : String(n[f.key])])) as Record<keyof Nutrients, string>;

/** A food from a pack: its name and the label's "per 100 g" column. Saved as your own food, to use again. */
export function PackForm({ name, onSaved, onCancel }: { name: string; onSaved: (f: FoodItem) => void; onCancel: () => void }) {
  const store = useStore();
  const [v, setV] = useState({ name, brand: '', barcode: '', each: '', from: 'pack' as FoodItem['from'] });
  const [vals, setVals] = useState(shown(emptyNutrients()));
  const [note, setNote] = useState('');
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);

  const look = async (code: string) => {
    const c = productCode(code.replace(/\s/g, ''));
    if (!c) return setNote('That isn’t a barcode number the app can use: it should be 8 or 13 digits (12 for some packs).');
    setV((x) => ({ ...x, barcode: c }));
    setNote('Looking it up on Open Food Facts…');
    try {
      const p = await lookUpProduct(c);
      if (!p) return setNote('Open Food Facts doesn’t have that one (or has no nutrition for it). Type the values from the pack instead.');
      setV((x) => ({ ...x, name: p.name || x.name, brand: p.brand, barcode: c, from: 'openfoodfacts' }));
      setVals(shown(p.per100));
      setNote('Filled in from Open Food Facts. Check them against the pack: anyone can edit it.');
    } catch (e) {
      setNote(e instanceof ProductLookupError && e.message === 'No connection' ? 'No connection just now. Type the values from the pack instead, or look it up later.' : 'Open Food Facts didn’t answer. Try again in a moment, or type the values from the pack.');
    }
  };

  const per100 = fillEnergy(Object.fromEntries(FIELDS.map((f) => [f.key, readValue(vals[f.key])])) as unknown as Nutrients);
  const some = Object.values(per100).some((x) => x !== null);

  return (
    <form
      class="pack-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!v.name.trim() || !some) return;
        setBusy(true);
        try {
          const f = await store.create('food', { name: v.name.trim(), brand: v.brand.trim(), barcode: v.barcode || null, per100, from: v.from, each: readValue(v.each) });
          onSaved(f);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h4>From a pack</h4>
      <div class="recipe-inline">
        <input class="field" value={v.barcode} inputMode="numeric" aria-label="Barcode number" placeholder="Barcode number" onInput={(e) => setV({ ...v, barcode: (e.target as HTMLInputElement).value })} />
        <button type="button" class="btn" disabled={!v.barcode.trim()} onClick={() => void look(v.barcode)}>
          Look up
        </button>
        <button type="button" class="btn" onClick={() => setScanning(true)}>
          Scan barcode
        </button>
      </div>
      {scanning && (
        <BarcodeScan
          onCode={(c) => {
            setScanning(false);
            void look(c);
          }}
          onClose={() => setScanning(false)}
        />
      )}
      {note && (
        <p class="caption" role="status">
          {note}
        </p>
      )}
      <div class="recipe-inline">
        <input class="field" value={v.name} required aria-label="Food name" placeholder="Name: oat drink" onInput={(e) => setV({ ...v, name: (e.target as HTMLInputElement).value })} />
        <input class="field" value={v.brand} aria-label="Brand" placeholder="Brand (optional)" onInput={(e) => setV({ ...v, brand: (e.target as HTMLInputElement).value })} />
      </div>
      <p class="caption">Per 100 g (or 100 ml) from the label. Leave blank what it doesn’t say; one energy figure is enough.</p>
      <div class="pack-grid">
        {FIELDS.map((f) => (
          <label key={f.key} class={f.label.startsWith('of which') ? 'sub' : undefined}>
            <span>
              {f.label} ({f.unit})
            </span>
            <input class="field" inputMode="decimal" value={vals[f.key]} onInput={(e) => {
                const value = (e.target as HTMLInputElement).value;
                setVals((x) => ({ ...x, [f.key]: value }));
              }} />
          </label>
        ))}
        <label>
          <span>One weighs (g, optional)</span>
          <input class="field" inputMode="decimal" value={v.each} placeholder="for “2 bars”" onInput={(e) => setV({ ...v, each: (e.target as HTMLInputElement).value })} />
        </label>
      </div>
      <div class="button-row">
        <button class="btn btn-primary" type="submit" disabled={busy || !v.name.trim() || !some}>
          Save and use
        </button>
        <button class="btn" type="button" onClick={onCancel}>
          Back
        </button>
      </div>
    </form>
  );
}

type Camera = 'starting' | 'on' | 'none' | 'refused';

/** The camera, reading a pack's barcode. A photo works too, where there's no camera. */
function BarcodeScan({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const reader = useRef<Reader | null>(null);
  const [camera, setCamera] = useState<Camera>('starting');
  const [note, setNote] = useState('');
  const done = useRef(onCode);
  done.current = onCode;

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer = 0;
    let last = '';
    const loop = async () => {
      if (stopped) return;
      const v = video.current;
      if (v && v.readyState >= 2 && reader.current && document.visibilityState === 'visible') {
        const code = await reader.current.read(v).catch(() => null);
        // The app's own reader must see the same code twice running, so a misread is never used.
        if (code && (reader.current.kind === 'built-in' || code === last)) {
          navigator.vibrate?.(40);
          stopped = true;
          return done.current(code);
        }
        last = code ?? '';
      }
      timer = window.setTimeout(() => void loop(), 160);
    };
    void (async () => {
      reader.current = await makeReader('product');
      if (!navigator.mediaDevices?.getUserMedia) return setCamera('none');
      try {
        stream = await openCamera(video.current!);
        if (stopped) return closeCamera(stream);
        setCamera('on');
        void loop();
      } catch (e) {
        setCamera((e as Error).name === 'NotAllowedError' ? 'refused' : 'none');
      }
    })();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      closeCamera(stream);
    };
  }, []);

  const fromPhoto = async (file: File | null) => {
    if (!file) return;
    setNote('Reading the photo…');
    reader.current ??= await makeReader('product');
    const code = await readPhoto(reader.current, file).catch(() => null);
    if (code) onCode(code);
    else setNote('No barcode found in that photo. Try one closer up, straight on, with the whole barcode in it.');
  };

  return (
    <div class="pack-scan">
      <div class="pack-scan-view">
        <video ref={video} muted playsInline aria-label="Camera" />
        {camera === 'on' && <span class="pack-scan-guide" aria-hidden="true" />}
        {camera === 'starting' && <p class="caption">Starting the camera…</p>}
        {camera === 'refused' && <p class="caption">The camera isn’t allowed for this app. Use a photo instead, or type the number.</p>}
        {camera === 'none' && <p class="caption">No camera here. Use a photo instead, or type the number.</p>}
      </div>
      {camera === 'on' && <p class="caption">Hold the barcode inside the box.</p>}
      <div class="button-row">
        <label class="btn file-btn">
          Use a photo
          <input type="file" accept="image/*" hidden onChange={(e) => void fromPhoto((e.target as HTMLInputElement).files?.[0] ?? null)} />
        </label>
        <button type="button" class="btn" onClick={onClose}>
          Stop scanning
        </button>
      </div>
      {note && <p class="caption">{note}</p>}
    </div>
  );
}
