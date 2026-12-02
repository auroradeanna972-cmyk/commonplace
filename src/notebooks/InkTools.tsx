// The handwriting layer on a notebook sheet, and its toolbar: tool, colour, width,
// undo, redo, and Write (let a finger or the mouse write too).

import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useStore } from '../app/context';
import { TOOLS, WIDTHS } from '../ink/ink';
import { InkLayer, type InkState, type PenChoice } from '../ink/layer';
import { inkColours } from '../theme/tokens';

const PREFS_KEY = 'commonplace.pen';
const COLOURS = Object.keys(inkColours);
const COLOUR_NAMES: Record<string, string> = { black: 'Black', navy: 'Navy', blue: 'Blue', green: 'Green', pink: 'Pink', orange: 'Orange' };

function loadChoice(): PenChoice {
  const fallback: PenChoice = { tool: 'pen', colour: 'navy', width: 'medium', write: false };
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as Partial<PenChoice> | null;
    return saved ? { ...fallback, ...saved } : fallback;
  } catch {
    return fallback;
  }
}

/** Pen choices are kept per device: the Surface and the phone are used differently. */
export function usePenChoice() {
  const [choice, setChoice] = useState<PenChoice>(loadChoice);
  const set = (c: Partial<PenChoice>) =>
    setChoice((prev) => {
      const next = { ...prev, ...c };
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      return next;
    });
  return [choice, set] as const;
}

export function InkToolbar({ choice, set, state, layer }: { choice: PenChoice; set: (c: Partial<PenChoice>) => void; state: InkState; layer: InkLayer | null }) {
  const picking = choice.tool === 'eraser' || choice.tool === 'lasso';
  const chosen = state.selected > 0;
  return (
    <div class="ink-tools" role="toolbar" aria-label="Pen">
      <div class="segmented" role="group" aria-label="Tool">
        {TOOLS.map((t) => (
          <button key={t.key} type="button" aria-pressed={choice.tool === t.key} onClick={() => set({ tool: t.key })}>
            {t.label}
          </button>
        ))}
      </div>
      {chosen ? (
        <div class="ink-selection" role="group" aria-label="Selected writing">
          <span class="ink-selected" aria-live="polite">
            {state.selected === 1 ? '1 stroke selected' : `${state.selected} strokes selected`}
          </span>
          <div class="ink-colours" role="group" aria-label="Change colour">
            {COLOURS.map((c) => (
              <button
                key={c}
                type="button"
                class="ink-swatch"
                aria-label={`Make it ${(COLOUR_NAMES[c] ?? c).toLowerCase()}`}
                title={COLOUR_NAMES[c] ?? c}
                style={{ '--c': `var(--ink-${c})` }}
                onClick={() => layer?.recolour(c)}
              />
            ))}
          </div>
          <button type="button" class="btn" onClick={() => layer?.deleteSelected()}>
            Delete
          </button>
          <button type="button" class="btn" onClick={() => layer?.deselect()}>
            Done
          </button>
        </div>
      ) : (
        <>
          <div class="ink-colours" role="radiogroup" aria-label="Colour">
            {COLOURS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                class="ink-swatch"
                aria-checked={choice.colour === c}
                aria-label={COLOUR_NAMES[c] ?? c}
                title={COLOUR_NAMES[c] ?? c}
                style={{ '--c': `var(--ink-${c})` }}
                disabled={picking}
                onClick={() => set({ colour: c })}
              />
            ))}
          </div>
          <div class="segmented" role="group" aria-label="Width">
            {WIDTHS.map((w) => (
              <button key={w.key} type="button" aria-pressed={choice.width === w.key} disabled={picking} onClick={() => set({ width: w.key })}>
                {w.label}
              </button>
            ))}
          </div>
        </>
      )}
      <div class="ink-history">
        <button type="button" class="btn" disabled={!state.canUndo} onClick={() => layer?.undo()}>
          Undo
        </button>
        <button type="button" class="btn" disabled={!state.canRedo} onClick={() => layer?.redo()}>
          Redo
        </button>
      </div>
      <label class="ink-write" title="Let a finger or the mouse write on the page. The pen always writes.">
        <input type="checkbox" checked={choice.write} onChange={(e) => set({ write: (e.target as HTMLInputElement).checked })} />
        <span>Write with finger or mouse</span>
      </label>
    </div>
  );
}

/** Wraps the sheet: the ink sits on top of the text, in the same page px. */
export function InkHost({
  pageId,
  sheetWidth,
  endless,
  choice,
  onReady,
  onState,
  children,
}: {
  pageId: string;
  sheetWidth: number;
  endless: boolean;
  choice: PenChoice;
  onReady: (layer: InkLayer | null) => void;
  onState: (s: InkState) => void;
  children: ComponentChildren;
}) {
  const store = useStore();
  const host = useRef<HTMLDivElement>(null);
  const layer = useRef<InkLayer | null>(null);
  const state = useRef(onState);
  state.current = onState;

  useEffect(() => {
    const l = new InkLayer(host.current!, store, pageId, sheetWidth, endless, (s) => state.current(s));
    l.setChoice(choice);
    layer.current = l;
    onReady(l);
    return () => {
      l.destroy();
      layer.current = null;
      onReady(null);
    };
  }, [pageId, sheetWidth, endless]);

  useEffect(() => layer.current?.setChoice(choice), [choice]);

  return (
    <div class="ink-host" ref={host}>
      {children}
    </div>
  );
}
