// The knowledge map: your topics, pages, books, films, quotes, boards and records as dots,
// with lines for their links, either all of it or spreading out from one thing. Drawn on a
// canvas; "Show as a list" gives the same as a plain list (and for screen readers).

import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useLive } from "../app/context";
import { Icon } from "../app/icons";
import { go, href, setSection } from "../app/router";
import type { Item, Kind } from "../db/model";
import { covers, inkColours, scrapColours, color } from "../theme/tokens";
import {
  around,
  buildGraph,
  degrees,
  findOnMap,
  KINDS,
  ofKinds,
  startKinds,
  subgraph,
  type Graph,
  type MapKind,
  type MapNode,
} from "./graph";
import {
  areas as areasOf,
  bounds,
  layout,
  type Area,
  type Point,
} from "./layout";
import "./map.css";

const ITEM_KINDS: Kind[] = [
  "topic",
  "page",
  "book",
  "show",
  "quote",
  "board",
  "record",
  "note",
];
const LIST_KEY = "commonplace:map-list";

/** Each kind's colour, with a letter in its dot so colour is never the only clue. */
const KIND_COLOUR: Record<MapKind, string> = {
  topic: covers.violet.cover,
  page: inkColours.blue,
  book: covers.sage.cover,
  show: covers.apricot.cover,
  quote: covers.rose.cover,
  board: scrapColours.sun,
  record: inkColours.navy,
};
const LETTER = new Map(KINDS.map((k) => [k.key, k.letter]));
const LIGHT_DOTS = new Set<MapKind>(["board"]); // dark letters on these

function readList(): boolean {
  try {
    return localStorage.getItem(LIST_KEY) === "1";
  } catch {
    return false;
  }
}

export function MapScreen({ focus }: { focus: string | null }) {
  useEffect(() => {
    setSection("map");
    return () => setSection(null);
  }, []);
  const graph = useLive(
    async (s) =>
      buildGraph(
        (await Promise.all(ITEM_KINDS.map((k) => s.all(k)))).flat() as Item[],
      ),
    [],
  );
  if (!graph) return null;
  return (
    <MapView
      key={focus ?? ""}
      graph={graph}
      focus={focus && graph.nodes.some((n) => n.id === focus) ? focus : null}
      missing={!!focus && !graph.nodes.some((n) => n.id === focus)}
    />
  );
}

function MapView({
  graph,
  focus,
  missing,
}: {
  graph: Graph;
  focus: string | null;
  missing: boolean;
}) {
  const [kinds, setKinds] = useState<Set<MapKind>>(() =>
    focus ? new Set(KINDS.map((k) => k.key)) : startKinds(graph),
  );
  const [steps, setSteps] = useState(2);
  const [selected, setSelected] = useState<string | null>(null);
  const [asList, setAsList] = useState(readList);
  const [q, setQ] = useState("");
  const kindsKey = [...kinds].sort().join(",");

  const sub = useMemo(
    () =>
      subgraph(
        graph,
        focus ? around(graph, focus, steps, kinds) : ofKinds(graph, kinds),
      ),
    [graph, focus, steps, kindsKey],
  );
  const at = useMemo(
    () => layout(sub, sub.nodes.length > 1500 ? 160 : 300),
    [sub],
  );
  const areas = useMemo(() => areasOf(sub, at), [sub, at]);
  const deg = useMemo(() => degrees(graph), [graph]);
  const byId = useMemo(
    () => new Map(graph.nodes.map((n) => [n.id, n])),
    [graph],
  );
  const found = useMemo(() => findOnMap(graph, q), [graph, q]);
  const picked = selected ? byId.get(selected) : undefined;
  const focusNode = focus ? byId.get(focus) : undefined;
  const hiddenCount = graph.nodes.length - ofKinds(graph, kinds).size;

  const toggle = (k: MapKind) => {
    const next = new Set(kinds);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    if (next.size) setKinds(next);
  };
  const setList = (v: boolean) => {
    setAsList(v);
    try {
      localStorage.setItem(LIST_KEY, v ? "1" : "0");
    } catch {
      // Not remembered: fine.
    }
  };
  const summary = `Map of ${sub.nodes.length === 1 ? "1 thing" : `${sub.nodes.length} things`} and ${sub.edges.length === 1 ? "1 link" : `${sub.edges.length} links`}${focusNode ? `, spreading out from ${focusNode.label}` : ""}. Show as a list gives the same.`;

  return (
    <div class="page-wrap map-wrap">
      <header class="screen-head map-head">
        <div>
          <p class="label">
            <a href="#/topics">Topics</a>
          </p>
          <h1>{focusNode ? focusNode.label : "Knowledge map"}</h1>
          {focusNode && (
            <p class="caption">
              {focusNode.what} and what’s linked to it, up to{" "}
              {steps === 1 ? "1 step" : `${steps} steps`} away.
            </p>
          )}
          {missing && (
            <p class="caption">
              That isn’t on the map (a blank page, or something deleted), so
              here’s the whole map.
            </p>
          )}
        </div>
        <div class="map-head-actions">
          {focusNode && (
            <>
              <a class="btn" href={href(focusNode.open)}>
                Open
              </a>
              <a class="btn" href="#/map">
                Whole map
              </a>
            </>
          )}
        </div>
      </header>

      <div class="map-tools">
        <div class="map-find">
          <input
            class="field"
            type="search"
            value={q}
            placeholder="Find on the map"
            aria-label="Find on the map"
            onInput={(e) => setQ((e.target as HTMLInputElement).value)}
          />
          {!!q.trim() && (
            <ul class="map-found" aria-label="Found on the map">
              {found.length ? (
                found.map((n) => (
                  <li key={n.id}>
                    <a
                      href={href({ name: "map", id: n.id })}
                      onClick={() => setQ("")}
                    >
                      <Dot kind={n.kind} />
                      <span>{n.label}</span>
                      <span class="caption">{n.what}</span>
                    </a>
                  </li>
                ))
              ) : (
                <li class="caption map-none">
                  Nothing on the map is called that.
                </li>
              )}
            </ul>
          )}
        </div>
        <div class="map-kinds" role="group" aria-label="Show these">
          {KINDS.map((k) => (
            <button
              key={k.key}
              type="button"
              class="chip map-kind"
              aria-pressed={kinds.has(k.key)}
              onClick={() => toggle(k.key)}
            >
              <Dot kind={k.key} />
              {k.label}
            </button>
          ))}
        </div>
        <div class="map-row">
          {focus && (
            <div class="choice">
              <span class="label">Steps</span>
              <div class="segmented" role="group" aria-label="Steps out">
                {[1, 2, 3].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={steps === n}
                    onClick={() => setSteps(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          )}
          <label class="map-list-switch">
            <input
              type="checkbox"
              checked={asList}
              onChange={(e) => setList((e.target as HTMLInputElement).checked)}
            />
            Show as a list
          </label>
          <span class="caption">
            {sub.nodes.length} shown
            {hiddenCount > 0 && !focus
              ? `, ${hiddenCount} hidden by the choices above`
              : ""}
          </span>
        </div>
      </div>

      {asList ? (
        <MapList sub={sub} deg={deg} focus={focus} />
      ) : sub.nodes.length ? (
        <div class="map-stage">
          <MapCanvas
            sub={sub}
            at={at}
            areas={areas}
            deg={deg}
            byId={byId}
            focus={focus}
            selected={selected}
            onSelect={setSelected}
            label={summary}
          />
          {picked && (
            <div class="map-picked card" role="status">
              <div class="map-picked-what">
                <Dot kind={picked.kind} />
                <span class="caption">{picked.what}</span>
              </div>
              <p class="map-picked-name">{picked.label}</p>
              <p class="caption">
                {deg.get(picked.id) === 1
                  ? "1 link"
                  : `${deg.get(picked.id) ?? 0} links`}
              </p>
              <div class="button-row">
                <a class="btn btn-small btn-primary" href={href(picked.open)}>
                  Open
                </a>
                {picked.id !== focus && (
                  <a
                    class="btn btn-small"
                    href={href({ name: "map", id: picked.id })}
                  >
                    Focus here
                  </a>
                )}
                <button
                  type="button"
                  class="btn btn-small"
                  onClick={() => setSelected(null)}
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div class="card empty">
          <p>
            Nothing to show yet. Pages with topics or @ mentions, books, films
            and boards all appear here, with lines for their links.
          </p>
        </div>
      )}
    </div>
  );
}

function Dot({ kind }: { kind: MapKind }) {
  return (
    <span
      class={`map-dot${LIGHT_DOTS.has(kind) ? " light" : ""}`}
      style={{ background: KIND_COLOUR[kind] }}
      aria-hidden="true"
    >
      {LETTER.get(kind)}
    </span>
  );
}

/** The same as the map, as a list by kind, most linked first. */
function MapList({
  sub,
  deg,
  focus,
}: {
  sub: Graph;
  deg: Map<string, number>;
  focus: string | null;
}) {
  return (
    <div class="map-list">
      {KINDS.map((k) => {
        const nodes = sub.nodes
          .filter((n) => n.kind === k.key)
          .sort(
            (a, b) =>
              (deg.get(b.id) ?? 0) - (deg.get(a.id) ?? 0) ||
              a.label.localeCompare(b.label, "en-GB"),
          );
        if (!nodes.length) return null;
        return (
          <section key={k.key} class="card">
            <h2>
              {k.label} <span class="caption">({nodes.length})</span>
            </h2>
            <ul>
              {nodes.map((n) => (
                <li key={n.id}>
                  <a href={href(n.open)}>{n.label}</a>{" "}
                  <span class="caption">
                    {n.what !== k.label.replace(/s$/, "") ? `${n.what} · ` : ""}
                    {deg.get(n.id) === 1
                      ? "1 link"
                      : `${deg.get(n.id) ?? 0} links`}
                  </span>
                  {n.id !== focus && (
                    <a
                      class="map-list-focus"
                      href={href({ name: "map", id: n.id })}
                      aria-label={`Focus the map on ${n.label}`}
                    >
                      Focus
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

interface Camera {
  x: number; // the map point in the middle of the canvas
  y: number;
  k: number; // screen px per map px
}

const radius = (n: MapNode, deg: Map<string, number>) =>
  n.kind === "topic"
    ? 11
    : 6 + Math.min(6, Math.sqrt(deg.get(n.id) ?? 0) * 1.5);

function MapCanvas({
  sub,
  at,
  areas,
  deg,
  byId,
  focus,
  selected,
  onSelect,
  label,
}: {
  sub: Graph;
  at: Map<string, Point>;
  areas: Area[];
  deg: Map<string, number>;
  byId: Map<string, MapNode>;
  focus: string | null;
  selected: string | null;
  onSelect: (id: string | null) => void;
  label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const cam = useRef<Camera>({ x: 0, y: 0, k: 1 });
  const size = useRef({ w: 0, h: 0 });
  const frame = useRef(0);
  const live = useRef({ sub, at, areas, deg, byId, focus, selected });
  live.current = { sub, at, areas, deg, byId, focus, selected };

  const draw = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => paint());
  };

  const paint = () => {
    const c = canvas.current;
    if (!c) return;
    const { w, h } = size.current;
    const dpr = window.devicePixelRatio || 1;
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const { sub, at, areas, deg, byId, focus, selected } = live.current;
    const { x, y, k } = cam.current;
    const sx = (px: number) => (px - x) * k + w / 2;
    const sy = (py: number) => (py - y) * k + h / 2;

    // Topic areas.
    for (const a of areas) {
      ctx.beginPath();
      ctx.arc(sx(a.x), sy(a.y), a.r * k, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(124, 108, 242, 0.07)";
      ctx.fill();
      ctx.strokeStyle = "rgba(124, 108, 242, 0.3)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    // Lines, the picked thing's on top and stronger.
    const near = new Set<string>();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(25, 28, 34, 0.16)";
    ctx.beginPath();
    for (const e of sub.edges) {
      if (e.a === selected || e.b === selected) {
        near.add(e.a);
        near.add(e.b);
        continue;
      }
      const a = at.get(e.a)!;
      const b = at.get(e.b)!;
      ctx.moveTo(sx(a.x), sy(a.y));
      ctx.lineTo(sx(b.x), sy(b.y));
    }
    ctx.stroke();
    if (selected) {
      ctx.strokeStyle = color.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const e of sub.edges) {
        if (e.a !== selected && e.b !== selected) continue;
        const a = at.get(e.a)!;
        const b = at.get(e.b)!;
        ctx.moveTo(sx(a.x), sy(a.y));
        ctx.lineTo(sx(b.x), sy(b.y));
      }
      ctx.stroke();
    }
    // Dots, with their letter when big enough to read.
    const dots = () => {
      for (const n of sub.nodes) {
        const p = at.get(n.id)!;
        const r = Math.max(3, radius(n, deg) * Math.min(1.4, k));
        const px = sx(p.x);
        const py = sy(p.y);
        if (px < -40 || py < -40 || px > w + 40 || py > h + 40) continue;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fillStyle = KIND_COLOUR[n.kind];
        ctx.fill();
        if (n.id === selected || n.id === focus) {
          ctx.lineWidth = 3;
          ctx.strokeStyle = color.accent;
          ctx.beginPath();
          ctx.arc(px, py, r + 3, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (r >= 8) {
          ctx.fillStyle = LIGHT_DOTS.has(n.kind) ? color.ink : "#FFFFFF";
          ctx.font = `700 ${Math.round(r * 1.05)}px Inter, system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(LETTER.get(n.kind) ?? "", px, py + 0.5);
        }
      }
    };
    // Names: zoomed out, only the big topics' (over the dots); zoomed in, everything's (under them, so no name hides a dot).
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    const label = (
      text: string,
      px: number,
      py: number,
      bold: boolean,
      size = 13,
    ) => {
      const t = text.length > 34 ? `${text.slice(0, 33)}…` : text;
      ctx.font = `${bold ? 700 : 500} ${size}px Inter, system-ui, sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
      ctx.strokeText(t, px, py);
      ctx.fillStyle = color.ink;
      ctx.fillText(t, px, py);
    };
    if (k < 0.75) {
      dots();
      ctx.textAlign = "center";
      const shown = new Set<string>();
      for (const a of areas) {
        if (a.r * k < 36) continue;
        const n = byId.get(a.id);
        if (!n) continue;
        shown.add(a.id);
        label(n.label, sx(a.x), sy(a.y) - a.r * k + 16, true, 14);
      }
      ctx.textAlign = "left";
      for (const id of [selected, focus, ...near]) {
        if (!id || shown.has(id)) continue;
        const n = byId.get(id);
        const p = at.get(id);
        if (!n || !p) continue;
        shown.add(id);
        label(
          n.label,
          sx(p.x) + radius(n, deg) * Math.min(1.4, k) + 5,
          sy(p.y),
          id === selected || id === focus,
        );
      }
    } else {
      for (const n of sub.nodes) {
        const p = at.get(n.id)!;
        const px = sx(p.x);
        const py = sy(p.y);
        if (px < -40 || py < -20 || px > w + 20 || py > h + 20) continue;
        label(
          n.label,
          px + radius(n, deg) * Math.min(1.4, k) + 5,
          py,
          n.kind === "topic" || n.id === selected || n.id === focus,
        );
      }
      dots();
    }
  };

  /** Shows the whole of what's drawn. */
  const fit = () => {
    const { w, h } = size.current;
    if (!w || !h) return;
    // Every dot, and the topic areas round them.
    const b = bounds([
      ...live.current.at.values(),
      ...live.current.areas.flatMap((a) => [
        { x: a.x - a.r, y: a.y - a.r },
        { x: a.x + a.r, y: a.y + a.r },
      ]),
    ]);
    const k = Math.min(
      1.6,
      Math.max(0.04, Math.min(w / (b.x1 - b.x0 + 60), h / (b.y1 - b.y0 + 60))),
    );
    cam.current = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, k };
    draw();
  };

  const zoomBy = (
    f: number,
    ox = size.current.w / 2,
    oy = size.current.h / 2,
  ) => {
    const c = cam.current;
    const k = Math.min(4, Math.max(0.03, c.k * f));
    const { w, h } = size.current;
    // Keep the map point under (ox, oy) where it is.
    const mx = (ox - w / 2) / c.k + c.x;
    const my = (oy - h / 2) / c.k + c.y;
    cam.current = { k, x: mx - (ox - w / 2) / k, y: my - (oy - h / 2) / k };
    draw();
  };

  // Size, and fitting a new layout.
  useEffect(() => {
    const el = box.current;
    const c = canvas.current;
    if (!el || !c) return;
    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      const dpr = window.devicePixelRatio || 1;
      const first = !size.current.w;
      size.current = { w, h };
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      if (first) fit();
      else draw();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(fit, [at]);
  useEffect(draw, [selected, focus]);

  // Dragging, pinching, wheel zoom, and taps to pick.
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const pts = new Map<number, { x: number; y: number }>();
    let start: { x: number; y: number; t: number; moved: boolean } | null =
      null;
    let pinch: { d: number } | null = null;
    const local = (e: PointerEvent | WheelEvent) => {
      const r = c.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const hit = (x: number, y: number): string | null => {
      const { sub, at, deg } = live.current;
      const { w, h } = size.current;
      const cm = cam.current;
      let best: string | null = null;
      let bestD = Infinity;
      for (const n of sub.nodes) {
        const p = at.get(n.id)!;
        const d = Math.hypot(
          (p.x - cm.x) * cm.k + w / 2 - x,
          (p.y - cm.y) * cm.k + h / 2 - y,
        );
        const reach = Math.max(14, radius(n, deg) * Math.min(1.4, cm.k) + 6);
        if (d < reach && d < bestD) {
          best = n.id;
          bestD = d;
        }
      }
      return best;
    };
    const down = (e: PointerEvent) => {
      c.setPointerCapture(e.pointerId);
      const p = local(e);
      pts.set(e.pointerId, p);
      if (pts.size === 1) start = { ...p, t: performance.now(), moved: false };
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) };
        if (start) start.moved = true;
      }
    };
    const move = (e: PointerEvent) => {
      const before = pts.get(e.pointerId);
      if (!before) return;
      const p = local(e);
      pts.set(e.pointerId, p);
      if (pts.size === 2 && pinch) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch.d > 0) zoomBy(d / pinch.d, (a.x + b.x) / 2, (a.y + b.y) / 2);
        pinch.d = d;
        return;
      }
      if (pts.size !== 1) return;
      if (start && Math.hypot(p.x - start.x, p.y - start.y) > 6)
        start.moved = true;
      if (start?.moved) {
        const cm = cam.current;
        cam.current = {
          ...cm,
          x: cm.x - (p.x - before.x) / cm.k,
          y: cm.y - (p.y - before.y) / cm.k,
        };
        draw();
      }
    };
    const up = (e: PointerEvent) => {
      const p = local(e);
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (
        !pts.size &&
        start &&
        !start.moved &&
        performance.now() - start.t < 600
      )
        onSelect(hit(p.x, p.y));
      if (!pts.size) start = null;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = local(e);
      zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), p.x, p.y);
    };
    const dbl = (e: MouseEvent) => {
      const r = c.getBoundingClientRect();
      const id = hit(e.clientX - r.left, e.clientY - r.top);
      const n = id ? live.current.byId.get(id) : undefined;
      if (n) go(n.open);
    };
    c.addEventListener("pointerdown", down);
    c.addEventListener("pointermove", move);
    c.addEventListener("pointerup", up);
    c.addEventListener("pointercancel", up);
    c.addEventListener("wheel", wheel, { passive: false });
    c.addEventListener("dblclick", dbl);
    return () => {
      c.removeEventListener("pointerdown", down);
      c.removeEventListener("pointermove", move);
      c.removeEventListener("pointerup", up);
      c.removeEventListener("pointercancel", up);
      c.removeEventListener("wheel", wheel);
      c.removeEventListener("dblclick", dbl);
    };
  }, []);

  const key = (e: KeyboardEvent) => {
    const step = 60 / cam.current.k;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (moves[e.key]) {
      cam.current = {
        ...cam.current,
        x: cam.current.x + moves[e.key][0],
        y: cam.current.y + moves[e.key][1],
      };
      draw();
    } else if (e.key === "+" || e.key === "=") zoomBy(1.25);
    else if (e.key === "-") zoomBy(0.8);
    else if (e.key === "0") fit();
    else if (e.key === "Escape") onSelect(null);
    else return;
    e.preventDefault();
  };

  return (
    <div class="map-canvas" ref={box}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={label}
        tabIndex={0}
        onKeyDown={key}
      />
      <div class="map-zoom" role="group" aria-label="Zoom">
        <button
          type="button"
          class="btn btn-small"
          aria-label="Zoom in"
          onClick={() => zoomBy(1.35)}
        >
          <Icon name="plus" size={18} />
        </button>
        <button
          type="button"
          class="btn btn-small"
          aria-label="Zoom out"
          onClick={() => zoomBy(1 / 1.35)}
        >
          <Icon name="minus" size={18} />
        </button>
        <button type="button" class="btn btn-small" onClick={fit}>
          Fit
        </button>
      </div>
    </div>
  );
}
