// Editing one value of a record, the same in a table cell and on the record's page:
// typed values save as you go, choices and links open a small list.

import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import type { CollectionProp, RecordItem, RecordValue } from '../db/model';
import type { Store } from '../db/store';
import { StarPicker } from '../library/Stars';
import { savePicture } from '../boards/pictures';
import { addOption, byOrder, newRecord, parseNumber, recordName, safeUrl, setValue, showValue, tidyUrl } from './collections';

/** Saves one value onto the latest copy of the record. */
export async function saveValue(store: Store, props: CollectionProp[], id: string, propId: string, value: RecordValue): Promise<void> {
  const r = await store.get<'record'>(id);
  if (!r || r.kind !== 'record') return;
  await store.update<'record'>(id, setValue(props, r, propId, value));
}

/** A text box that keeps what you type and saves it shortly after, or when you leave it. */
export function TextInput({ value, onCommit, label, placeholder, inputMode, class: cls, autoFocus, id, lazy }: { value: string; onCommit: (v: string) => void; label: string; lazy?: boolean; placeholder?: string; inputMode?: 'decimal' | 'url' | 'text'; class?: string; autoFocus?: boolean; id?: string }) {
  const [v, setV] = useState(value);
  const focused = useRef(false);
  const latest = useRef({ v, value, onCommit });
  latest.current = { v, value, onCommit };
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!focused.current) setV(value);
  }, [value]);
  const commit = () => {
    window.clearTimeout(timer.current);
    const l = latest.current;
    if (l.v !== l.value) l.onCommit(l.v);
  };
  useEffect(() => () => commit(), []);
  const el = useRef<HTMLInputElement>(null);
  // autoFocus only works when the page first loads, so focus new rows by hand.
  useEffect(() => {
    if (autoFocus) el.current?.focus();
  }, []);
  return (
    <input
      ref={el}
      id={id}
      class={cls ?? 'cell-input'}
      value={v}
      aria-label={label}
      placeholder={placeholder}
      inputMode={inputMode}
      spellcheck={inputMode ? false : undefined}
      onFocus={() => (focused.current = true)}
      onBlur={() => {
        focused.current = false;
        commit();
        // Show what was saved (a number that couldn't be read goes back to the last one).
        window.setTimeout(() => {
          if (!focused.current) setV(latest.current.value);
        }, 400);
      }}
      onInput={(e) => {
        setV((e.target as HTMLInputElement).value);
        window.clearTimeout(timer.current);
        if (!lazy && (!inputMode || inputMode === 'text')) timer.current = window.setTimeout(commit, 600);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          setV(latest.current.value);
          latest.current.v = latest.current.value;
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

/** A small list that opens under a button and closes on Escape or a tap elsewhere. */
export function Popover({ anchor, onClose, label, children }: { anchor: HTMLElement; onClose: () => void; label: string; children: ComponentChildren }) {
  const el = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const place = () => {
    const box = el.current;
    if (!box) return;
    const r = anchor.getBoundingClientRect();
    const vh = window.visualViewport?.height ?? window.innerHeight;
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    let top = r.bottom + 4;
    if (top + h > vh - 8) top = Math.max(8, Math.min(r.top - h - 4, vh - h - 8));
    setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)), top });
  };
  useLayoutEffect(place, []);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!el.current?.contains(t) && !anchor.contains(t)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        anchor.focus();
      }
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key, true);
    window.visualViewport?.addEventListener('resize', place);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key, true);
      window.visualViewport?.removeEventListener('resize', place);
    };
  }, []);
  return (
    <div ref={el} class="popover" role="dialog" aria-label={label} style={pos ? { left: `${pos.left}px`, top: `${pos.top}px` } : { visibility: 'hidden' }}>
      {children}
    </div>
  );
}

interface CellProps {
  prop: CollectionProp;
  props: CollectionProp[];
  record: RecordItem;
  /** Names of records, for link values. */
  names: Map<string, string>;
  /** Saves a change to the property (new choices). */
  onProp: (p: CollectionProp) => void;
  label: string;
}

/** The editor for one value, chosen by the property's type. */
export function ValueCell({ prop, props, record, names, onProp, label }: CellProps) {
  const store = useStore();
  const value = record.values[prop.id];
  const save = (v: RecordValue) => void saveValue(store, props, record.id, prop.id, v);
  switch (prop.type) {
    case 'text':
      return <TextInput value={typeof value === 'string' ? value : ''} label={label} onCommit={(v) => save(v.trim() ? v : null)} />;
    case 'number':
      return <NumberInput value={typeof value === 'number' ? value : null} label={label} onCommit={save} />;
    case 'url': {
      const href = typeof value === 'string' ? safeUrl(value) : null;
      return (
        <span class="cell-url">
          <TextInput value={typeof value === 'string' ? value : ''} label={label} inputMode="url" placeholder="" onCommit={(v) => save(tidyUrl(v))} />
          {href && (
            <a class="cell-open" href={href} target="_blank" rel="noopener noreferrer" aria-label={`Open ${showValue(prop, value, () => undefined)}`}>
              ↗
            </a>
          )}
        </span>
      );
    }
    case 'date':
      return <input class="cell-input" type="date" value={typeof value === 'string' ? value : ''} aria-label={label} onChange={(e) => save((e.target as HTMLInputElement).value || null)} />;
    case 'check':
      return (
        <label class="cell-check">
          <input type="checkbox" checked={value === true} aria-label={label} onChange={(e) => save((e.target as HTMLInputElement).checked)} />
        </label>
      );
    case 'rating':
      return <StarPicker compact label={label} rating={typeof value === 'number' ? value : null} onChange={save} />;
    case 'select':
    case 'multi':
      return <ChoiceCell prop={prop} value={value} label={label} onSave={save} onProp={onProp} />;
    case 'photo':
      return <PhotoCell prop={prop} props={props} record={record} label={label} />;
    case 'link':
      return <LinkCell prop={prop} value={value} label={label} names={names} onSave={save} self={record.id} />;
  }
}

/** Removes photos that are no longer used (a record, a property or a collection was deleted). */
export async function removePhotos(store: Store, props: CollectionProp[], records: RecordItem[], only?: string): Promise<void> {
  for (const p of props) {
    if (p.type !== 'photo' || (only && p.id !== only)) continue;
    for (const r of records) {
      const v = r.values[p.id];
      if (typeof v === 'string') await store.remove(v);
    }
  }
}

/** A record's photo: added from a file or the camera, shrunk and synced like board pictures. */
function PhotoCell({ prop, props, record, label }: { prop: CollectionProp; props: CollectionProp[]; record: RecordItem; label: string }) {
  const store = useStore();
  const value = record.values[prop.id];
  const id = typeof value === 'string' ? value : null;
  const pic = useLive(async (s) => (id ? ((await s.get<'picture'>(id)) ?? null) : null), [id]);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const use = async (file: File) => {
    setBusy(true);
    setProblem('');
    try {
      const p = await savePicture(store, record.id, file);
      await saveValue(store, props, record.id, prop.id, p.id);
      if (id) await store.remove(id);
    } catch {
      setProblem('That picture couldn’t be opened. Try a JPEG or PNG.');
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setAnchor(null);
    await saveValue(store, props, record.id, prop.id, null);
    if (id) await store.remove(id);
  };
  const shown = pic && !pic.deleted && pic.kind === 'picture' ? pic : null;
  return (
    <span class="cell-photo">
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = (e.target as HTMLInputElement).files?.[0];
          (e.target as HTMLInputElement).value = '';
          if (f) void use(f);
        }}
      />
      {shown ? (
        <button type="button" class="photo-button" aria-label={`${label}: change or remove`} aria-expanded={!!anchor} onClick={(e) => setAnchor(anchor ? null : (e.currentTarget as HTMLElement))}>
          <img src={shown.data} alt="" />
        </button>
      ) : (
        <button type="button" class="cell-button" aria-label={`${label}: add a photo`} disabled={busy} onClick={() => input.current?.click()}>
          <span class="cell-empty">{busy ? 'Shrinking…' : 'Add photo'}</span>
        </button>
      )}
      {problem && <span class="caption" role="alert">{problem}</span>}
      {anchor && shown && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} label={label}>
          <img class="photo-preview" src={shown.data} alt={label} />
          <div class="prop-actions">
            <button
              type="button"
              class="btn btn-small"
              onClick={() => {
                setAnchor(null);
                input.current?.click();
              }}
            >
              Change photo
            </button>
            <button type="button" class="btn btn-small" onClick={() => void remove()}>
              Remove photo
            </button>
          </div>
        </Popover>
      )}
    </span>
  );
}

function NumberInput({ value, label, onCommit }: { value: number | null; label: string; onCommit: (n: number | null) => void }) {
  const shown = value === null ? '' : String(value);
  return <TextInput value={shown} label={label} inputMode="decimal" class="cell-input cell-number" onCommit={(v) => onCommit(v.trim() ? (parseNumber(v) ?? value) : null)} />;
}

function ChoiceCell({ prop, value, label, onSave, onProp }: { prop: CollectionProp; value: RecordValue | undefined; label: string; onSave: (v: RecordValue) => void; onProp: (p: CollectionProp) => void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [typed, setTyped] = useState('');
  const multi = prop.type === 'multi';
  const chosen = Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
  const pick = (o: string) => {
    if (multi) onSave(chosen.includes(o) ? chosen.filter((x) => x !== o) : [...chosen, o]);
    else {
      onSave(chosen[0] === o ? null : o);
      setAnchor(null);
    }
  };
  const add = () => {
    const o = typed.trim();
    if (!o) return;
    const existing = (prop.options ?? []).find((x) => x.toLocaleLowerCase('en-GB') === o.toLocaleLowerCase('en-GB'));
    if (!existing) onProp(addOption(prop, o));
    setTyped('');
    pick(existing ?? o);
  };
  return (
    <>
      <button type="button" class="cell-button" aria-label={`${label}: ${chosen.length ? chosen.join(', ') : 'none'}`} aria-expanded={!!anchor} onClick={(e) => setAnchor(anchor ? null : (e.currentTarget as HTMLElement))}>
        {chosen.length ? (
          chosen.map((c) => (
            <span class="value-chip" key={c}>
              {c}
            </span>
          ))
        ) : (
          <span class="cell-empty">Choose</span>
        )}
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} label={label}>
          <p class="label">{multi ? 'Pick any' : 'Pick one'}</p>
          <div class="choice-list">
            {(prop.options ?? []).map((o) => (
              <button type="button" key={o} class="chip" aria-pressed={chosen.includes(o)} onClick={() => pick(o)}>
                {o}
              </button>
            ))}
          </div>
          <form
            class="choice-add"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <input class="cell-input" value={typed} placeholder="New choice" aria-label="New choice" autoFocus={!prop.options?.length} onInput={(e) => setTyped((e.target as HTMLInputElement).value)} />
            <button type="submit" class="btn btn-small" disabled={!typed.trim()}>
              Add
            </button>
          </form>
        </Popover>
      )}
    </>
  );
}

function LinkCell({ prop, value, label, names, onSave, self }: { prop: CollectionProp; value: RecordValue | undefined; label: string; names: Map<string, string>; onSave: (v: RecordValue) => void; self: string }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const chosen = Array.isArray(value) ? value : [];
  if (!prop.target) return <span class="cell-empty">Choose a collection for this property first</span>;
  return (
    <span class="cell-links">
      {chosen.map((id) => (
        <a key={id} class="value-chip value-chip-link" href={`#/record/${encodeURIComponent(id)}`}>
          {names.get(id) ?? 'A deleted record'}
        </a>
      ))}
      <button type="button" class="cell-button cell-add" aria-label={`${label}: link a record`} aria-expanded={!!anchor} onClick={(e) => setAnchor(anchor ? null : (e.currentTarget as HTMLElement))}>
        {chosen.length ? '+' : <span class="cell-empty">Link</span>}
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} label={label}>
          <LinkPicker target={prop.target} chosen={chosen} self={self} onChange={onSave} />
        </Popover>
      )}
    </span>
  );
}

function LinkPicker({ target, chosen, self, onChange }: { target: string; chosen: string[]; self: string; onChange: (ids: string[]) => void }) {
  const store = useStore();
  const [q, setQ] = useState('');
  const data = useLive(async (s) => ({ records: byOrder((await s.all('record')).filter((r) => r.collection === target && r.id !== self)), col: await s.get<'collection'>(target) }), [target]);
  const found = (data?.records ?? []).filter((r) => recordName(r).toLocaleLowerCase('en-GB').includes(q.trim().toLocaleLowerCase('en-GB'))).slice(0, 30);
  const toggle = (id: string) => onChange(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  const make = async () => {
    const r = await store.create('record', newRecord(target, q.trim()));
    onChange([...chosen, r.id]);
    setQ('');
  };
  return (
    <>
      <input class="cell-input" value={q} autoFocus placeholder={`Find in ${data?.col?.title.trim() || 'the collection'}`} aria-label="Find a record" onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
      <ul class="link-list">
        {found.map((r) => (
          <li key={r.id}>
            <label>
              <input type="checkbox" checked={chosen.includes(r.id)} onChange={() => toggle(r.id)} />
              {recordName(r)}
            </label>
          </li>
        ))}
        {data && !found.length && !q.trim() && <li class="caption">Nothing in this collection yet.</li>}
      </ul>
      {q.trim() && !found.some((r) => recordName(r).toLocaleLowerCase('en-GB') === q.trim().toLocaleLowerCase('en-GB')) && (
        <button type="button" class="btn btn-small" onClick={make}>
          + New: {q.trim()}
        </button>
      )}
    </>
  );
}
