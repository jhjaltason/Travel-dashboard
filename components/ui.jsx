// Shared look and building blocks for the two pages (main page and destination detail).
// Lives outside dashboards/ so it is not a page itself.
import React from "react";
import { geoMercator, geoAlbersUsa, geoPath } from "d3-geo";
import { feature, mesh } from "topojson-client";
import world from "world-atlas/countries-110m.json";
import usStates from "us-atlas/states-10m.json";

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const CURRENT_MONTH = new Date().getMonth() + 1;
export const REGION_NAME = { Europe: "Europe", US: "United States" };
export const UNIT = { Europe: "private jet arrivals", US: "business jet arrivals" };

// ── navigation ───────────────────────────────────────────────────────
// Same message the runtime's own drill uses; the dev server and the static
// site both listen for it, and it carries the filters (givens) along.
export function go(dashboard, givens = {}) {
  window.parent.postMessage({ type: "navigate", dashboard, givens }, "*");
}
export function openDestination(filters, name, region) {
  go("destination", { METRO: filters.oneOf(name), REGION: filters.oneOf(region) });
}

// ── numbers ─────────────────────────────────────────────────────────
// Pages show rounded labels; exact numbers only in hover text and on the detail view.
export function round(n) {
  n = Number(n) || 0;
  if (n < 100) return String(Math.round(n));
  if (n < 1000) return String(Math.round(n / 10) * 10);
  if (n < 10000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  if (n < 1e6) return Math.round(n / 1000) + "k";
  return (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
}
export const exact = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
export const pct = (x) => (x == null || isNaN(x) ? "" : (x >= 0 ? "+" : "−") + Math.abs(Math.round(x * 100)) + "%");
export function monthLabel(d) {
  if (!d) return "";
  const [y, m] = String(d).slice(0, 7).split("-");
  return `${MONTHS[Number(m) - 1]} ${y}`;
}

// ── colour: almost white (quiet) -> very dark green (busy) ─────────
// Stops of the ColorBrewer "Greens" ramp, so the steps look even to the eye.
const GREENS = ["#f7fcf5", "#e5f5e0", "#c7e9c0", "#a1d99b", "#74c476", "#41ab5d", "#238b45", "#006d2c", "#00441b"]
  .map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
export function green(t) {
  t = Math.max(0, Math.min(1, t || 0)) * (GREENS.length - 1);
  const i = Math.min(GREENS.length - 2, Math.floor(t)), f = t - i;
  return `rgb(${GREENS[i].map((v, k) => Math.round(v + (GREENS[i + 1][k] - v) * f)).join(",")})`;
}
// ── Season greens: 5 steps from light (#c7e9c0) to dark (#00592d) ──────
// Used per destination: its quietest month gets the lightest green, its busiest the darkest.
export const SEASON_GREENS = ["#c7e9c0", "#8fcf8a", "#52ad5f", "#237f3f", "#00592d"];
export const seasonInk = (step) => (step >= 2 ? "white" : "#163d26");
export const seasonStep = (v, lo, hi) => (hi > lo ? Math.min(4, Math.floor(((v - lo) / (hi - lo)) * 5)) : 4);

// ── 7-step ColorBrewer YlGn: almost white -> yellow -> dark green ───────
export const YLGN = ["#ffffcc", "#d9f0a3", "#addd8e", "#78c679", "#41ab5d", "#238443", "#005a32"];
export const ylgnInk = (step) => (step >= 4 ? "white" : "#163d26");
// Step boundaries at the quantiles of the values shown (6 boundaries -> 7 steps).
export function quantileBounds(values) {
  const v = values.filter((x) => x > 0).sort((a, b) => a - b);
  if (!v.length) return [];
  return [1, 2, 3, 4, 5, 6].map((k) => v[Math.min(v.length - 1, Math.floor((k / 7) * v.length))]);
}
export const stepOf = (v, bounds) => { let i = 0; while (i < bounds.length && v >= bounds[i]) i++; return i; };
// Equal steps from a minimum to a maximum (detail page: the destination's own quiet -> busy month).
export const linearStep = (v, lo, hi) => (hi > lo ? Math.min(6, Math.floor(((v - lo) / (hi - lo)) * 7)) : 3);

// Load a part of the page only when it scrolls into view (saves queries on first load).
export function WhenVisible({ children, height = 300 }) {
  const ref = React.useRef(null);
  const [on, setOn] = React.useState(!!globalThis.__EAGER);
  React.useEffect(() => {
    if (on) return;
    if (typeof IntersectionObserver === "undefined") { setOn(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setOn(true); io.disconnect(); } }, { rootMargin: "400px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [on]);
  return <div ref={ref}>{on ? children : <div className="skeleton" style={{ height }} />}</div>;
}

// Dark text on light cells, white on dark ones.
export const ink = (t) => (t > 0.55 ? "white" : "#163d26");

// The ONE arrivals colour scale per region, shared by the season calendar and the
// destination calendar, so the same colour means the same number of arrivals on every page.
// `busiest` is the busiest month of any metro area in the region (query `scale`).
// Log scale from busiest/500 (almost white) to busiest (darkest).
export const SCALE_SPAN = 500;
export function arrivalScale(busiest) {
  const hi = Math.max(1, busiest || 1), lo = hi / SCALE_SPAN;
  const t = (v) => (v <= 0 ? 0 : Math.max(0, Math.min(1, Math.log(v / lo) / Math.log(hi / lo))));
  return { t, color: (v) => green(t(v)), hi, lo };
}
export function scaleFor(rows, region) {
  const r = (rows || []).find((x) => x.region === region);
  return r ? arrivalScale(r.busiest_month) : null;
}
export const BRAND = "#1f7a4d";

// ── styles ──────────────────────────────────────────────────────────
export const CSS = `
.pj { --brand: ${BRAND}; --soft: color-mix(in srgb, var(--dash-fg) 58%, transparent);
  max-width: 1160px; margin: 0 auto; padding: 40px 28px 40px; color: var(--dash-fg); font-family: var(--dash-font);
  -webkit-font-smoothing: antialiased; }
.pj * { box-sizing: border-box; }
.pj .eyebrow { font-size: 12px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: var(--brand); }
.pj h1 { font-size: 42px; line-height: 1.08; letter-spacing: -0.02em; margin: 8px 0 10px; font-weight: 800; }
.pj .lede { font-size: 17px; color: var(--soft); margin: 0; max-width: 660px; }
.pj section { margin-top: 64px; }
.pj h2 { font-size: 27px; letter-spacing: -0.01em; margin: 0 0 6px; font-weight: 750; }
.pj h3 { font-size: 17px; margin: 0 0 14px; font-weight: 700; }
.pj .explain { font-size: 15px; color: var(--soft); margin: 0 0 22px; }
.pj .card { background: var(--dash-panel-bg); border: 1px solid var(--dash-border); border-radius: 18px;
  padding: 24px; box-shadow: 0 1px 2px rgba(0,0,0,.04), 0 10px 30px rgba(0,0,0,.05); }
.pj .spread { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.pj .tabs { display: inline-flex; padding: 4px; border-radius: 999px; background: var(--dash-chip-bg); }
.pj .tabs button { border: 0; background: none; font: inherit; font-size: 14px; font-weight: 650; padding: 8px 20px;
  border-radius: 999px; color: var(--soft); cursor: pointer; }
.pj .tabs button.on { background: var(--dash-panel-bg); color: var(--dash-fg); box-shadow: 0 1px 4px rgba(0,0,0,.14); }
@media (max-width: 600px) {
  .pj .tabs { display: flex; flex-wrap: wrap; width: 100%; border-radius: 22px; }
  .pj .tabs button { flex: 1 1 40%; padding: 8px 10px; }
}
.pj .chip { display: inline-flex; align-items: center; gap: 6px; padding: 7px 14px; border-radius: 999px;
  background: color-mix(in srgb, var(--brand) 11%, transparent); color: var(--dash-fg); font-size: 14px;
  font-weight: 650; cursor: pointer; border: 0; font-family: inherit; }
.pj .chip:hover { background: color-mix(in srgb, var(--brand) 20%, transparent); }
.pj .label { font-size: 13px; color: var(--soft); font-weight: 600; }
.pj .click { cursor: pointer; }
.pj .click:hover .name { color: var(--brand); }
.pj .note { font-size: 13px; color: var(--soft); margin: 16px 0 0; }
.pj .grid2 { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr); gap: 20px; align-items: stretch; }
.pj .grid2even { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 20px; }
@media (max-width: 860px) { .pj .grid2, .pj .grid2even { grid-template-columns: 1fr; } .pj h1 { font-size: 32px; } .pj { padding: 28px 16px; } }
.pj .about { margin-top: 72px; padding-top: 16px; border-top: 1px solid var(--dash-border); font-size: 12px; color: var(--soft); }
.pj .skeleton { height: 220px; border-radius: 14px; background: var(--dash-chip-bg); opacity: .6; }
.pj .quiet { font-size: 14px; color: var(--soft); padding: 14px 16px; border-radius: 12px; background: var(--dash-chip-bg); }
.pj .back { font-size: 14px; font-weight: 650; color: var(--brand); cursor: pointer; background: none; border: 0; padding: 0; font-family: inherit; }
`;

export function Page({ children }) {
  return (
    <div className="pj">
      <style>{CSS}</style>
      {children}
    </div>
  );
}

export function Tabs({ value, onChange, options }) {
  return (
    <div className="tabs" role="tablist">
      {options.map(([v, label]) => (
        <button key={v} role="tab" aria-selected={value === v} className={value === v ? "on" : ""}
          onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  );
}

// ── horizontal bars ─────────────────────────────────────────────────
export function Bars({ items, format = round, color = BRAND, onPick, labelWidth = 200, scaleMax }) {
  // scaleMax: the value of a full-length bar, to share one scale between lists
  const max = scaleMax || Math.max(1e-9, ...items.map((i) => i.value));
  return (
    <div style={{ display: "grid", gap: 11 }}>
      {items.map((it) => (
        <div key={it.label} className={onPick ? "click" : ""} onClick={() => onPick && onPick(it)}
          title={it.title || ""}
          style={{ display: "grid", gridTemplateColumns: `min(${labelWidth}px, 44%) minmax(0, 1fr) 48px`, alignItems: "center", gap: 10 }}>
          <div className="name" style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.25 }}>{it.label}</div>
          <div className="bar" style={{ height: 14, width: `${100 * it.value / max}%`, minWidth: 2, background: color, borderRadius: 4 }} />
          <span style={{ fontSize: 13, fontWeight: 700, color: "var(--soft)", whiteSpace: "nowrap", textAlign: "right" }}>{format(it.value)}</span>
        </div>
      ))}
    </div>
  );
}

// ── Europe bubble map; only the top 8 are labelled, and labels never overlap ──
const land = feature(world, world.objects.countries);
const borders = mesh(world, world.objects.countries, (a, b) => a !== b);
const FRAME = { type: "Feature", geometry: { type: "MultiPoint", coordinates: [[-11, 35.5], [33, 35.5], [-11, 60], [33, 60]] } };

function placeLabels(points, radius, width, height) {
  const boxes = points.map((p) => { const r = radius(p); return { x: p.xy[0] - r, y: p.xy[1] - r, w: 2 * r, h: 2 * r, bubble: p.name }; });
  const hit = (b, self) => boxes.some((o) => o.bubble !== self && b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y);
  const out = [];
  for (const p of points) {
    const w = p.name.length * 7.3 + 6, h = 16, r = radius(p) + 2;
    const [x, y] = p.xy;
    const tries = [
      { x: x + r, y: y - h / 2, anchor: "start" }, { x: x - r - w, y: y - h / 2, anchor: "end" },
      { x: x - w / 2, y: y - r - h, anchor: "middle" }, { x: x - w / 2, y: y + r, anchor: "middle" },
      { x: x + r - 2, y: y - r - h + 4, anchor: "start" }, { x: x + r - 2, y: y + r - 4, anchor: "start" },
      { x: x - r - w + 2, y: y - r - h + 4, anchor: "end" }, { x: x - r - w + 2, y: y + r - 4, anchor: "end" },
    ].filter((t) => t.x >= 2 && t.x + w <= width - 2 && t.y >= 2 && t.y + h <= height - 2);
    const spot = tries.find((t) => !hit({ ...t, w, h }, null));
    if (!spot) continue;
    boxes.push({ ...spot, w, h, bubble: "label:" + p.name });
    const tx = spot.anchor === "start" ? spot.x + 3 : spot.anchor === "end" ? spot.x + w - 3 : spot.x + w / 2;
    out.push({ name: p.name, x: tx, y: spot.y + h - 4, anchor: spot.anchor });
  }
  return out;
}

const states = feature(usStates, usStates.objects.states);
const stateBorders = mesh(usStates, usStates.objects.states, (a, b) => a !== b);
const EUROPE = { width: 640, height: 470, land, borders, label: "Map of Europe",
  projection: () => geoMercator().fitExtent([[8, 8], [632, 462]], FRAME) };
const USA = { width: 640, height: 400, land: states, borders: stateBorders, label: "Map of the United States",
  projection: () => geoAlbersUsa().fitExtent([[10, 10], [630, 390]], states) };

export function EuropeMap(props) { return <BubbleMap {...props} geo={EUROPE} />; }
export function USMap(props) { return <BubbleMap {...props} geo={USA} />; }

function BubbleMap({ geo, points, onPick, color = BRAND, labels = 8, unit = "flights a year" }) {
  const { width, height } = geo;
  const projection = React.useMemo(() => geo.projection(), [geo]);
  const path = geoPath(projection);
  const max = Math.max(1, ...points.map((p) => p.value || 0));
  const radius = (p) => 4 + 26 * Math.sqrt((p.value || 0) / max);
  const placed = points
    .map((p) => ({ ...p, xy: p.lon == null || p.lat == null ? null : projection([Number(p.lon), Number(p.lat)]) }))
    .filter((p) => p.xy && p.xy[0] > 0 && p.xy[0] < width && p.xy[1] > 0 && p.xy[1] < height)
    .sort((a, b) => b.value - a.value);
  const tags = placeLabels(placed.slice(0, labels), radius, width, height);
  const [hover, setHover] = React.useState(null);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} style={{ width: "100%", height: "auto", display: "block" }} role="img" aria-label={geo.label}>
      <defs><clipPath id={"clip-" + width + height}><rect width={width} height={height} rx="14" /></clipPath></defs>
      <g clipPath={`url(#clip-${width}${height})`}>
        <rect width={width} height={height} fill="color-mix(in srgb, var(--dash-chip-bg) 70%, var(--dash-panel-bg))" />
        <path d={path(geo.land)} fill="var(--dash-panel-bg)" />
        <path d={path(geo.borders)} fill="none" stroke="var(--dash-border)" strokeWidth={0.7} />
        {[...placed].reverse().map((p) => (
          <circle key={p.name} cx={p.xy[0]} cy={p.xy[1]} r={radius(p)} fill={color}
            fillOpacity={hover === p.name ? 0.9 : 0.5} stroke="white" strokeWidth={1}
            style={{ cursor: onPick ? "pointer" : "default", transition: "fill-opacity .15s" }}
            onMouseEnter={() => setHover(p.name)} onMouseLeave={() => setHover(null)}
            onClick={() => onPick && onPick(p.name)}>
            <title>{`${p.name}: ${p.valueText || exact(p.value)} ${unit}`}</title>
          </circle>
        ))}
        {tags.map((t) => (
          <text key={t.name} x={t.x} y={t.y} textAnchor={t.anchor} fontSize={12.5} fontWeight={700}
            fill="var(--dash-fg)" stroke="var(--dash-panel-bg)" strokeWidth={3.5} paintOrder="stroke"
            style={{ pointerEvents: "none" }}>{t.name}</text>
        ))}
      </g>
    </svg>
  );
}

// ── "About the data" ────────────────────────────────────────────────
// Data sources footer, on every page. adsb.lol data is used under the Open Database License
// (ODbL 1.0), which asks for attribution with a link to the source and to the license.
export function About({ rows }) {
  const latest = Object.fromEntries((rows || []).map((r) => [r.region, r.latest_data_month]));
  const a = (href, text) => <a href={href} target="_blank" rel="noopener noreferrer" style={{ color: "inherit" }}>{text}</a>;
  return (
    <div className="about" style={{ fontSize: 12, color: "#8a8f98" }}>
      <div>
        Data: OPDI flight data ({a("https://www.opdi.aero/", "EUROCONTROL")}), {a("https://aspm.faa.gov/tfms/sys/Main.asp", "FAA TFMSC")},{" "}
        {a("https://adsb.lol/", "adsb.lol")} ({a("https://opendatacommons.org/licenses/odbl/1-0/", "Open Database License, ODbL")}),{" "}
        {a("https://ourairports.com/data/", "OurAirports")}.
      </div>
      {rows && rows.length ? (
        <div style={{ marginTop: 4 }}>
          Latest data: Europe {monthLabel(latest.Europe) || "…"} · US {monthLabel(latest.US) || "…"} · flight tracks (adsb.lol) {monthLabel(latest.adsb) || "…"}.
          {" "}A typical year is the 2022–2025 average; routes and maps that include the US cover the latest 12 months.
          Refuelling stops are left out, except in the US arrival counts.
          The adsb.lol data, and the tables on this site made from it, are shared under the ODbL.
        </div>
      ) : null}
    </div>
  );
}
