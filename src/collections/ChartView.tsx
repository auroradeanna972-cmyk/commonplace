// Charts of your own, drawn by hand (no chart library): bars, a line, a ring or a scatter,
// each described in words for screen readers and with what it leaves out written under it.

import { useState } from 'preact/hooks';
import { useLive, useStore } from '../app/context';
import type { ChartItem, ChartSummary, ChartType, Draft } from '../db/model';
import { Choice } from '../notebooks/NotebooksScreen';
import {
  CHART_LABELS,
  CHART_TYPES,
  chartNumber,
  chartProblem,
  chartTitle,
  dayFromNumber,
  describeChart,
  describeScatter,
  EVERYTHING_ELSE,
  fitChart,
  leftOut,
  newChart,
  scatter,
  shares,
  summarise,
  SUMMARY_LABELS,
  xFields,
  yFields,
  type ChartPoint,
  type ChartSource,
} from './charts';
import { formatNumber, shortDay } from './collections';
import './charts.css';

type Settings = Pick<ChartItem, 'title' | 'view' | 'type' | 'x' | 'step' | 'summary' | 'y'>;

/** Ring colours, in order; "Everything else" is always grey. The key names every slice, so colour is never the only clue. */
const RING = ['violet', 'sky', 'sage', 'apricot', 'rose'].flatMap((c, i, all) => [`var(--cover-${c}-deep)`, `var(--cover-${all[(i + 2) % all.length]})`]);

/** A chart, drawn from its source. */
export function ChartFigure({ chart, source }: { chart: Settings; source: ChartSource }) {
  const problem = chartProblem(chart, source.fields);
  if (problem) return <p class="caption chart-problem">{problem}</p>;
  if (chart.type === 'scatter') return <Scatter chart={chart} source={source} />;
  const result = summarise(source, chart);
  const said = describeChart(chart, source, result);
  const note = leftOut(chart, source, result).trim();
  const pts = chart.type === 'ring' ? result.points.filter((p) => (p.value ?? 0) > 0) : result.points;
  if (!pts.length) return <p class="caption chart-empty">Nothing to chart yet{result.rows ? ` from these ${source.unit[1]}` : ''}.{note ? ` ${note}` : ''}</p>;
  const xf = source.fields.find((f) => f.id === chart.x);
  const ordered = xf?.type === 'date' || xf?.type === 'number' || xf?.type === 'rating';
  // With several choices or links a row counts in each group, so the groups add up to more than the rows.
  const several = xf?.type === 'multi' || xf?.type === 'link';
  const severalNote = several && pts.length > 1 ? `A ${source.unit[0]} with more than one ${xf!.name} counts once in each.` : '';
  return (
    <>
      {chart.type === 'ring' ? (
        <Ring points={pts} summary={chart.summary} said={said} total={!several} />
      ) : chart.type === 'line' ? (
        <Line points={pts} summary={chart.summary} said={said} />
      ) : ordered ? (
        <Columns points={pts} summary={chart.summary} said={said} />
      ) : (
        <Bars points={pts} summary={chart.summary} said={said} />
      )}
      {(note || severalNote) && <p class="caption chart-note">{[severalNote, note].filter(Boolean).join(' ')}</p>}
    </>
  );
}

const range = (values: number[]) => {
  const lo = Math.min(0, ...values);
  const hi = Math.max(...values);
  return { lo, hi: hi > lo ? hi : lo + 1 };
};

/** Every nth label, so a long run of months stays readable. */
const every = (n: number, room = 8) => Math.max(1, Math.ceil(n / room));

function Columns({ points, summary, said }: { points: ChartPoint[]; summary: ChartSummary; said: string }) {
  const { lo, hi } = range(points.map((p) => p.value ?? 0));
  const k = every(points.length, 12);
  const showValues = points.length <= 16;
  return (
    <figure class="columns chart-columns" role="img" aria-label={said}>
      {points.map((p, i) => (
        <div key={p.key} class="column" aria-hidden="true">
          <span class="column-value">{showValues && p.value ? chartNumber(p.value, summary) : ''}</span>
          <span class="column-track">
            <span class="column-bar" style={{ height: `${((Math.max(0, p.value ?? 0) - lo) / (hi - lo)) * 100}%` }} />
          </span>
          <span class="column-label">{i % k === 0 ? p.label : ''}</span>
        </div>
      ))}
    </figure>
  );
}

function Bars({ points, summary, said }: { points: ChartPoint[]; summary: ChartSummary; said: string }) {
  const max = Math.max(1, ...points.map((p) => p.value ?? 0));
  return (
    <figure class="chart-bars" role="img" aria-label={said}>
      <ul class="bar-rows" aria-hidden="true">
        {points.map((p) => (
          <li key={p.key}>
            <span class="bar-name" title={p.name}>
              {p.name}
            </span>
            <span class="bar-track">
              <span class="bar-fill" style={{ width: `${(Math.max(0, p.value ?? 0) / max) * 100}%` }} />
            </span>
            <span class="bar-count">{chartNumber(p.value, summary)}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

function Line({ points, summary, said }: { points: ChartPoint[]; summary: ChartSummary; said: string }) {
  const { lo, hi } = range(points.map((p) => p.value ?? 0));
  const x = (i: number) => (points.length === 1 ? 50 : (i / (points.length - 1)) * 100);
  const y = (v: number) => 100 - ((v - lo) / (hi - lo)) * 100;
  // An average with nothing in it breaks the line rather than dropping to zero.
  const runs: { i: number; v: number }[][] = [[]];
  points.forEach((p, i) => (p.value === null ? runs.push([]) : runs[runs.length - 1].push({ i, v: p.value })));
  const k = every(points.length);
  return (
    <figure class="chart-line" role="img" aria-label={said}>
      <div class="line-plot" aria-hidden="true">
        <span class="axis-note axis-top">{chartNumber(hi, summary)}</span>
        <span class="axis-note axis-bottom">{chartNumber(lo, summary)}</span>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" class="line-svg">
          <line x1="0" x2="100" y1={y(lo)} y2={y(lo)} class="line-base" vector-effect="non-scaling-stroke" />
          {runs
            .filter((r) => r.length > 1)
            .map((r) => (
              <polyline key={r[0].i} points={r.map((p) => `${x(p.i)},${y(p.v)}`).join(' ')} class="line-path" vector-effect="non-scaling-stroke" />
            ))}
        </svg>
        {points.map((p, i) => (p.value === null ? null : <span key={p.key} class="line-dot" style={{ left: `${x(i)}%`, top: `${y(p.value)}%` }} title={`${p.name}: ${chartNumber(p.value, summary)}`} />))}
      </div>
      <div class="line-labels" aria-hidden="true">
        {points.map((p, i) =>
          i % k === 0 || i === points.length - 1 ? (
            <span key={p.key} style={{ left: `${x(i)}%` }}>
              {p.label}
            </span>
          ) : null,
        )}
      </div>
    </figure>
  );
}

function Ring({ points, summary, said, total: showTotal }: { points: ChartPoint[]; summary: ChartSummary; said: string; total: boolean }) {
  const values = points.map((p) => p.value ?? 0);
  const pct = shares(values);
  const total = values.reduce((t, v) => t + v, 0);
  const r = 44;
  const c = 2 * Math.PI * r;
  const gap = points.length > 1 ? 1.5 : 0;
  let start = 0;
  const colour = (p: ChartPoint, i: number) => (p.name === EVERYTHING_ELSE ? 'var(--color-border-strong)' : RING[i % RING.length]);
  return (
    <figure class="chart-ring" role="img" aria-label={said}>
      <div class="ring-wrap" aria-hidden="true">
        <svg viewBox="0 0 120 120" class="ring-svg">
          <circle cx="60" cy="60" r={r} class="ring-track" />
          {points.map((p, i) => {
            const len = (values[i] / total) * c;
            const el = <circle key={p.key} cx="60" cy="60" r={r} class="ring-slice" stroke={colour(p, i)} stroke-dasharray={`${Math.max(0, len - gap)} ${c}`} stroke-dashoffset={-start} />;
            start += len;
            return el;
          })}
        </svg>
        <span class="ring-total">{summary === 'average' || !showTotal ? '' : chartNumber(total, summary)}</span>
      </div>
      <ul class="ring-key" aria-hidden="true">
        {points.map((p, i) => (
          <li key={p.key}>
            <span class="ring-swatch" style={{ background: colour(p, i) }} />
            <span class="ring-name">{p.name}</span>
            <span class="ring-value">
              {chartNumber(p.value, summary)} <span class="caption">({pct[i]}%)</span>
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

function Scatter({ chart, source }: { chart: Settings; source: ChartSource }) {
  const result = scatter(source, chart);
  const said = describeScatter(chart, source, result);
  const xName = source.fields.find((f) => f.id === chart.x)?.name ?? '';
  const yName = source.fields.find((f) => f.id === chart.y)?.name ?? '';
  const note = result.left ? `Not shown: ${result.left.toLocaleString('en-GB')} ${result.left === 1 ? source.unit[0] : source.unit[1]} without both ${xName} and ${yName}.` : '';
  if (!result.points.length) return <p class="caption chart-empty">Nothing to chart yet. {note}</p>;
  const xs = result.points.map((p) => p.x);
  const ys = result.points.map((p) => p.y);
  const span = (v: number[]) => {
    const lo = Math.min(...v);
    const hi = Math.max(...v);
    return hi > lo ? { lo, hi } : { lo: lo - 1, hi: hi + 1 };
  };
  const sx = span(xs);
  const sy = span(ys);
  const showX = (n: number) => (result.dates ? shortDay(dayFromNumber(n)) : formatNumber(n));
  return (
    <>
      <figure class="chart-scatter" role="img" aria-label={said}>
        <div class="scatter-grid" aria-hidden="true">
          <span class="axis-name axis-y">{yName}</span>
          <div class="scatter-plot">
            <span class="axis-note axis-top">{formatNumber(sy.hi)}</span>
            <span class="axis-note axis-bottom">{formatNumber(sy.lo)}</span>
            {result.points.map((p) => (
              <span key={p.id} class="scatter-dot" style={{ left: `${4 + ((p.x - sx.lo) / (sx.hi - sx.lo)) * 92}%`, top: `${96 - ((p.y - sy.lo) / (sy.hi - sy.lo)) * 92}%` }} title={`${p.name}: ${showX(p.x)}, ${formatNumber(p.y)}`} />
            ))}
          </div>
          <div class="scatter-x">
            <span>{showX(sx.lo)}</span>
            <span class="axis-name">{xName}</span>
            <span>{showX(sx.hi)}</span>
          </div>
        </div>
      </figure>
      {note && <p class="caption chart-note">{note}</p>}
    </>
  );
}

// ---------------------------------------------------------------- your charts on a page

/**
 * The charts drawn from one source (a collection, your books or your films), each with
 * Edit, and + New chart. `sourceFor` gives the rows for a view (collections) or all of them.
 */
export function ChartsCard({ sourceId, sourceFor, views, currentView = null, intro }: { sourceId: string; sourceFor: (view: string | null) => ChartSource; views?: { id: string; name: string }[]; currentView?: string | null; intro?: string }) {
  const store = useStore();
  const charts = useLive(async (s) => (await s.all('chart')).filter((c) => c.source === sourceId).sort((a, b) => a.created - b.created), [sourceId]);
  const [editing, setEditing] = useState<string | null>(null); // a chart's id, or 'new'
  if (!charts) return null;
  const viewName = (id: string | null) => views?.find((v) => v.id === id)?.name;

  return (
    <section class="card charts-card" aria-labelledby={`charts-${sourceId}`}>
      <div class="charts-head">
        <h2 id={`charts-${sourceId}`}>Charts</h2>
        {editing !== 'new' && (
          <button type="button" class="btn btn-small btn-add" onClick={() => setEditing('new')}>
            + New chart
          </button>
        )}
      </div>
      {!charts.length && editing !== 'new' && <p class="caption">{intro ?? 'Make a chart from these records: count them by a property, or add up or average a number.'}</p>}
      {editing === 'new' && (
        <ChartEditor
          initial={newChart(sourceFor(currentView), views ? currentView : null)}
          sourceFor={sourceFor}
          views={views}
          onSave={async (c) => {
            await store.create('chart', c);
            setEditing(null);
          }}
          onCancel={() => setEditing(null)}
        />
      )}
      <div class="chart-list">
        {charts.map((c) => {
          if (editing === c.id)
            return (
              <ChartEditor
                key={c.id}
                initial={c}
                sourceFor={sourceFor}
                views={views}
                onSave={async (d) => {
                  await store.update<'chart'>(c.id, d);
                  setEditing(null);
                }}
                onDelete={async () => {
                  await store.remove(c.id);
                  setEditing(null);
                }}
                onCancel={() => setEditing(null)}
              />
            );
          const source = sourceFor(c.view);
          const from = c.view && viewName(c.view);
          return (
            <article key={c.id} class="chart-card" aria-labelledby={`chart-${c.id}`}>
              <div class="chart-card-head">
                <h3 id={`chart-${c.id}`}>{chartTitle(c, source)}</h3>
                <button type="button" class="btn btn-small" aria-label={`Edit the chart ${chartTitle(c, source)}`} onClick={() => setEditing(c.id)}>
                  Edit
                </button>
              </div>
              {from && from !== 'All' && <p class="caption chart-from">From the {from} view</p>}
              <ChartFigure chart={c} source={source} />
            </article>
          );
        })}
      </div>
    </section>
  );
}

function ChartEditor({
  initial,
  sourceFor,
  views,
  onSave,
  onCancel,
  onDelete,
}: {
  initial: Settings | Draft<'chart'>;
  sourceFor: (view: string | null) => ChartSource;
  views?: { id: string; name: string }[];
  onSave: (c: Draft<'chart'>) => Promise<void>;
  onCancel: () => void;
  onDelete?: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<Settings>({ title: initial.title, view: initial.view, type: initial.type, x: initial.x, step: initial.step, summary: initial.summary, y: initial.y });
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const source = sourceFor(draft.view);
  const put = (change: Partial<Settings>) => setDraft((d) => fitChart({ ...d, ...change }, source.fields));
  const xs = xFields(source.fields, draft.type);
  const ys = yFields(source.fields);
  const xf = source.fields.find((f) => f.id === draft.x);
  const auto = chartTitle({ ...draft, title: '' }, source);
  const canDraw = !chartProblem(draft, source.fields);

  return (
    <form
      class="chart-editor"
      aria-label={onDelete ? 'Edit chart' : 'New chart'}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!canDraw) return;
        setBusy(true);
        try {
          await onSave({ ...draft, title: draft.title.trim(), source: source.id });
        } finally {
          setBusy(false);
        }
      }}
    >
      <div class="chart-fields">
        <label class="choice">
          <span class="label">Name</span>
          <input class="field" value={draft.title} placeholder={auto} onInput={(e) => setDraft({ ...draft, title: (e.target as HTMLInputElement).value })} />
        </label>
        {views && views.length > 1 && (
          <label class="choice">
            <span class="label">Records from</span>
            <select class="field" value={draft.view ?? ''} onChange={(e) => put({ view: (e.target as HTMLSelectElement).value || null })}>
              {views.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name === 'All' ? 'All (every record)' : `The ${v.name} view`}
                </option>
              ))}
            </select>
          </label>
        )}
        <Choice<ChartType> label="Chart" options={CHART_TYPES.map((t) => ({ key: t, label: CHART_LABELS[t] }))} value={draft.type} onChange={(type) => put({ type })} />
        {!xs.length ? (
          <p class="caption">{draft.type === 'line' ? 'A line needs a date, number or star property to run along.' : 'A scatter needs a date, number or star property to run across.'}</p>
        ) : (
          <label class="choice">
            <span class="label">{draft.type === 'scatter' ? 'Across' : draft.type === 'line' ? 'Along' : 'Group by'}</span>
            <select class="field" value={draft.x} onChange={(e) => put({ x: (e.target as HTMLSelectElement).value })}>
              {xs.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {xf?.type === 'date' && draft.type !== 'scatter' && (
          <Choice<'month' | 'year'>
            label="Dates by"
            options={[
              { key: 'month', label: 'Month' },
              { key: 'year', label: 'Year' },
            ]}
            value={draft.step}
            onChange={(step) => put({ step })}
          />
        )}
        {draft.type === 'scatter' ? (
          ys.length ? (
            <label class="choice">
              <span class="label">Up</span>
              <select class="field" value={draft.y ?? ''} onChange={(e) => put({ y: (e.target as HTMLSelectElement).value })}>
                {ys.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p class="caption">A scatter needs a number or star property to plot up.</p>
          )
        ) : ys.length ? (
          <>
            <Choice<ChartSummary> label="Show" options={(['count', 'sum', 'average'] as const).map((s) => ({ key: s, label: SUMMARY_LABELS[s] }))} value={draft.summary} onChange={(summary) => put({ summary })} />
            {draft.summary !== 'count' && (
              <label class="choice">
                <span class="label">Of</span>
                <select class="field" value={draft.y ?? ''} onChange={(e) => put({ y: (e.target as HTMLSelectElement).value })}>
                  {ys.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        ) : null}
      </div>

      <div class="chart-preview">
        <h3>{draft.title.trim() || auto}</h3>
        <ChartFigure chart={draft} source={source} />
      </div>

      <div class="button-row">
        <button class="btn btn-primary" type="submit" disabled={busy || !canDraw}>
          {onDelete ? 'Save chart' : 'Add chart'}
        </button>
        <button class="btn" type="button" onClick={onCancel}>
          Cancel
        </button>
        {onDelete &&
          (asking ? (
            <span class="chart-delete">
              <span>Delete this chart? Your records stay as they are.</span>
              <button class="btn btn-small btn-primary" type="button" onClick={() => void onDelete()}>
                Delete
              </button>
              <button class="btn btn-small" type="button" onClick={() => setAsking(false)}>
                Keep it
              </button>
            </span>
          ) : (
            <button class="btn" type="button" onClick={() => setAsking(true)}>
              Delete chart
            </button>
          ))}
      </div>
    </form>
  );
}
