import React from "react";
import { useQuery, useUrlState, filters } from "@malloyyo/dashboard";
import {
  Page, Tabs, Bars, EuropeMap, USMap, About, WhenVisible, openDestination, round, exact, pct,
  SEASON_GREENS, seasonStep, MONTHS, MONTHS_LONG, CURRENT_MONTH, REGION_NAME, UNIT, BRAND,
} from "../components/ui.jsx";

const HEAT_CSS = `
.pj .heat { display: grid; grid-template-columns: minmax(225px, 1.5fr) repeat(12, minmax(46px, 1fr)) minmax(140px, 1fr);
  column-gap: 4px; row-gap: 0; align-items: stretch; min-width: 960px; }
.pj .heat .mh { font-size: 12px; font-weight: 600; color: var(--soft); text-align: center; padding-bottom: 6px; align-self: end; }
.pj .heat .mh.now { color: #00592d; font-weight: 800; font-size: 13px; }
.pj .heat .dest, .pj .heat .pc, .pj .heat .size { border-bottom: 1px solid #ececec; }
.pj .heat .dest { font-size: 14.5px; font-weight: 650; padding-right: 8px; line-height: 1.2; display: flex; align-items: center; }
.pj .heat .pc { height: 46px; display: flex; align-items: center; justify-content: center; }
.pj .heat .pc svg { display: block; overflow: visible; }
.pj .heat .size { display: flex; align-items: center; gap: 8px; padding-left: 10px; }
.pj .heat .size div { height: 5px; border-radius: 3px; background: #41ab5d; flex: none; }
.pj .heat .size span { font-size: 12.5px; font-weight: 650; color: var(--soft); white-space: nowrap; }
.pj .heat .rowlink { display: contents; cursor: pointer; }
.pj .heat .rowlink:hover .dest { color: var(--brand); }
/* Phones: the months scroll sideways inside the card, the destination names stay in view. */
@media (max-width: 700px) {
  .pj .heat { grid-template-columns: 112px repeat(12, 46px) 140px; min-width: 0; width: max-content; }
  .pj .heat .dest, .pj .heat .corner { position: sticky; left: 0; z-index: 1; background: var(--dash-panel-bg); }
  .pj .heat .dest { font-size: 13px; }
}
.pj .market { display: flex; gap: 14px; flex-wrap: wrap; margin-top: 22px; }
.pj .market .fig { flex: 1 1 260px; padding: 14px 18px; border-radius: 12px; background: #f3f8f2; }
.pj .market .fig b { display: block; font-size: 28px; font-weight: 800; color: #00592d; line-height: 1.1; }
.pj .market .fig span { font-size: 14px; color: var(--soft); }
.pj .legend { display: flex; gap: 22px; align-items: center; flex-wrap: wrap; font-size: 13px; color: var(--soft); margin: 4px 0 12px; }
.pj .legend .ramp { width: 140px; height: 10px; border-radius: 5px; }
.pj .route { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 11px 0;
  border-bottom: 1px solid var(--dash-border); font-size: 15px; cursor: pointer; }
.pj .route:last-child { border-bottom: 0; }
.pj .route:hover .name { color: var(--brand); }
.pj .route .peak { font-size: 13px; color: var(--soft); white-space: nowrap; width: 72px; text-align: right; flex: none; }
.pj .route .name { flex: 1; min-width: 0; line-height: 1.3; }
.pj .route .rbar { width: 56px; height: 8px; border-radius: 4px; background: var(--dash-chip-bg); flex: none; }
.pj .route .rbar div { height: 8px; border-radius: 4px; background: var(--brand); }
.pj .route .rank { width: 22px; font-size: 13px; font-weight: 700; color: var(--soft); flex: none; }
.pj .route.static { cursor: default; }
.pj .mini { display: grid; grid-template-columns: repeat(12, 1fr); gap: 2px; width: 132px; flex: none; }
.pj .mini div { height: 14px; border-radius: 3px; }
.pj .minihead { display: grid; grid-template-columns: repeat(12, 1fr); gap: 2px; width: 132px; font-size: 9.5px;
  color: var(--soft); text-align: center; }
.pj .subtabs { margin: 4px 0 18px; }
`;

// Season calendar as a punch card.
//  SIZE: circle area proportional to arrivals (radius = sqrt scale), one scale for all rows in the
//        region's view, so sizes compare destinations. Europe and US each have their own scale.
//        The largest circle in the view is 85% of the cell; a circle is never smaller than 20% of
//        that radius (no pin dots); a month with no arrivals shows nothing.
//  COLOUR: within each row only, quietest month = lightest green, busiest = darkest (5 steps).
// Cells are at least 46 px wide and 46 px high, so the circle is drawn in pixels and the legend
// circles below use exactly the same scale.
const CELL = 46;
const R_MAX = (CELL * 0.85) / 2;
const R_MIN = R_MAX * 0.2;
const radius = (v, vmax) => (v > 0 && vmax > 0 ? Math.max(R_MIN, R_MAX * Math.sqrt(v / vmax)) : 0);

function SeasonCalendar({ top, region, vmax }) {
  const maxSize = Math.max(1, ...top.map((d) => d.year_arrivals));
  return (
    <div style={{ overflowX: "auto" }}>
      <div className="heat">
        <div className="corner" />
        {MONTHS.map((m, i) => <div key={m} className={"mh" + (i + 1 === CURRENT_MONTH ? " now" : "")}>{m}</div>)}
        <div className="mh" style={{ textAlign: "left", paddingLeft: 10 }}>Arrivals / year</div>
        {top.map((d) => {
          const by = Object.fromEntries((d.by_month || []).map((m) => [m.month_num, m.typical_arrivals]));
          const vals = MONTHS.map((_, i) => by[i + 1] || 0);
          const nz = vals.filter((v) => v > 0);
          const lo = nz.length ? Math.min(...nz) : 0, hi = Math.max(0, ...vals);
          return (
            <div key={d.metro} className="rowlink" onClick={() => openDestination(filters, d.metro, region)}>
              <div className="dest" title={`${d.metro}, ${d.metro_country_or_state || ""}`}>{d.metro}</div>
              {vals.map((v, i) => {
                const r = radius(v, vmax);
                const tip = `${d.metro}, ${MONTHS_LONG[i]}: ${exact(v)} arrivals per year on average`;
                return (
                  <div key={i} className="pc" title={tip}>
                    {r > 0 && (
                      <svg width={CELL} height={CELL} viewBox={`0 0 ${CELL} ${CELL}`} aria-label={tip}>
                        <circle cx={CELL / 2} cy={CELL / 2} r={r} fill={SEASON_GREENS[seasonStep(v, lo, hi)]}
                          stroke={seasonStep(v, lo, hi) <= 1 ? "#7cbf78" : "none"} strokeWidth="1"><title>{tip}</title></circle>
                      </svg>
                    )}
                  </div>
                );
              })}
              <div className="size" title={`${exact(d.year_arrivals)} ${UNIT[region]} in a typical year`}>
                <div style={{ width: `${Math.max(3, 64 * d.year_arrivals / maxSize)}px` }} />
                <span>{exact(d.year_arrivals)}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function BusiestNow({ rows, region }) {
  const top = ((rows || []).find((r) => r.region === region) || {}).top || [];
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <span className="label">Busiest right now · {MONTHS_LONG[CURRENT_MONTH - 1]}</span>
      {top.map((d) => (
        <button key={d.metro} className="chip" onClick={() => openDestination(filters, d.metro, region)}
          title={`${exact(d.typical_arrivals)} ${UNIT[region]} in a typical ${MONTHS_LONG[CURRENT_MONTH - 1]}`}>
          {d.metro} <span style={{ color: BRAND, fontWeight: 800 }}>{round(d.typical_arrivals)}</span>
        </button>
      ))}
    </div>
  );
}

// Round example values (1, 2 or 5 x 10^k) that fit the region's data, never above its biggest month.
function niceBelow(x) {
  const k = Math.pow(10, Math.floor(Math.log10(x)));
  return [5, 2, 1].map((m) => m * k).find((n) => n <= x) || k;
}
function legendValues(vmax) {
  if (!(vmax > 0)) return [];
  const big = niceBelow(vmax * 0.9);
  const mid = niceBelow(big / 4);
  const small = niceBelow(big / 25);
  return [...new Set([small, mid, big])];
}

// Size legend with three example circles (same scale as the chart) and the colour meaning.
function Legend({ vmax }) {
  const vals = legendValues(vmax);
  return (
    <div className="legend">
      <span style={{ display: "inline-flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        {vals.map((v) => (
          <span key={v} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <svg width={CELL} height={CELL} viewBox={`0 0 ${CELL} ${CELL}`}>
              <circle cx={CELL / 2} cy={CELL / 2} r={radius(v, vmax)} fill="none" stroke="#52ad5f" strokeWidth="1.5" />
            </svg>
            {exact(v)}
          </span>
        ))}
        <span>arrivals in a month</span>
      </span>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
        Quiet {SEASON_GREENS.map((c) => <span key={c} style={{ width: 12, height: 12, borderRadius: 6, background: c, flex: "none" }} />)} busy (each destination's own months)
      </span>
      <span>Hover a circle for the number · click a row for details</span>
    </div>
  );
}

// ── "Where clients come from": three tabs, each one map + one short list ──
function RankList({ items }) {
  const max = Math.max(1e-9, ...items.map((x) => x.value));
  return items.map((x, i) => (
    <div key={x.key || x.label} className={"route" + (x.onPick ? "" : " static")} onClick={x.onPick} title={x.title || ""}>
      <span className="rank">{i + 1}</span>
      <span className="name">{x.label}</span>
      <span className="rbar"><div style={{ width: `${100 * x.value / max}%` }} /></span>
      <span className="peak">{x.right}</span>
    </div>
  ));
}

const TABS = [
  { id: "eu", label: "Europeans", title: "Where European clients come from", map: "europe",
    unit: "flights a year by jets based here", dest: "Europe", listTitle: "Top routes to leisure destinations",
    note: "Map: where the jets are based (the airport each jet uses most over 12 months), EUROCONTROL data, 2022–2025 average. Routes: flights with a known departure airport (about 60%), refuelling stops left out. A proxy for where high-end travelers live, not customer data." },
  { id: "us", label: "Americans", title: "Where American clients come from", map: "us",
    unit: "flights a year by jets based here", dest: "US", listTitle: "Top routes to leisure destinations",
    note: "Map: where the jets are based, estimated the same way as in Europe, from adsb.lol flight tracks over the latest 12 months. Routes: refuelling stops left out. A proxy for where wealthy American travelers are based, not customer data." },
  { id: "us_eu", label: "Americans in Europe", title: "Where Americans flying to Europe come from", map: "us",
    unit: "direct trips a year to Europe", dest: "Europe", listTitle: "Top routes from US metro areas to European leisure destinations",
    note: "US-based jets flying from the US to Europe (adsb.lol, latest 12 months). Map: the US metro area where the trip started. A refuelling stop on the way (Canada, Iceland, Ireland) does not count as the destination. Many trips go to London or Paris first; this list shows the leisure destinations reached directly." },
  { id: "eu_us", label: "Europeans in America", title: "Where Europeans flying to the US are based", map: "europe",
    unit: "flights a year to the US by jets based here", dest: "US", listTitle: "Top routes from Europe to US leisure destinations",
    note: "Europe-based jets flying from Europe to the US (adsb.lol, latest 12 months); jets based in the US flying home are not counted. Map: where those jets are based. Few European jets fly direct to US leisure destinations, so the numbers are small." },
];

function ClientTab({ t, givens }) {
  const homes = useQuery({ query: `homes_${t.id}`, givens });
  const routes = useQuery({ query: `routes_${t.id}`, givens });
  const points = (homes.rows || []).map((r) => ({ name: r.metro, lat: r.lat, lon: r.lon, value: r.typical_flights }));
  const Map = t.map === "us" ? USMap : EuropeMap;
  return (
    <>
      <h3 className="subtabs">{t.title}</h3>
      <div className="grid2">
        <div className="card" style={{ padding: 10 }}>
          {homes.rows ? <Map points={points} unit={t.unit} /> : <div className="skeleton" style={{ height: 400 }} />}
        </div>
        <div className="card">
          <h3>{t.listTitle}</h3>
          {routes.rows
            ? (routes.rows.length
              ? <RankList items={routes.rows.map((r) => ({
                  key: r.origin_metro + r.destination_metro,
                  label: <>{r.origin_metro} → <b>{r.destination_metro}</b></>,
                  value: r.typical_flights,
                  right: `peaks ${MONTHS[(r.peak_month || 1) - 1]}`,
                  title: `${exact(r.typical_flights)} flights a year · busiest in ${MONTHS_LONG[(r.peak_month || 1) - 1]}`,
                  onPick: () => openDestination(filters, r.destination_metro, t.dest),
                }))} />
              : <div className="quiet">No routes.</div>)
            : <div className="skeleton" style={{ height: 300 }} />}
        </div>
      </div>
      <p className="note">{t.note}</p>
    </>
  );
}

export default function Seasons({ givens }) {
  const [region, setRegion] = useUrlState("region", "Europe");
  const [clientTab, setClientTab] = useUrlState("clients", "eu");
  const cal = useQuery({ query: "calendar", givens });
  const now = useQuery({ query: "busiest_now", givens });
  const rising = useQuery({ query: "rising", givens });
  const about = useQuery({ query: "about_rows", givens });
  const top = ((cal.rows || []).find((r) => r.region === region) || {}).top || [];
  // one size scale per region view: the biggest month among the 15 rows shown
  const vmax = Math.max(0, ...top.flatMap((d) => (d.by_month || []).map((m) => m.typical_arrivals || 0)));
  const market = useQuery({ query: "market_size", givens });
  const mk = Object.fromEntries((market.rows || []).map((r) => [r.region, r.flights_per_year]));
  const thousands = (n) => (n == null ? "…" : (Math.round(n / 1000) * 1000).toLocaleString("en-US"));
  const tab = TABS.find((t) => t.id === clientTab) || TABS[0];

  return (
    <Page>
      <style>{HEAT_CSS}</style>
      <div className="eyebrow">Private jet travel · Europe & US</div>
      <h1>Where private jets land, month by month</h1>
      <p className="lede">Private jet arrivals at the 15 biggest leisure destinations, month by month.</p>
      <div className="market">
        <div className="fig"><b>{thousands(mk.US)}</b><span>United States: private jet flights per year</span></div>
        <div className="fig"><b>{thousands(mk.Europe)}</b><span>Europe: private jet flights per year</span></div>
      </div>
      <p className="note" style={{ marginTop: 8 }}>Same source and method for both regions (adsb.lol, latest 12 months).</p>

      {/* 1. Season calendar */}
      <section style={{ marginTop: 40 }}>
        <div className="spread" style={{ marginBottom: 6 }}>
          <h2>Season calendar</h2>
          <Tabs value={region} onChange={setRegion} options={[["Europe", "Europe"], ["US", "United States"]]} />
        </div>
        <p className="explain">The 15 biggest leisure destinations in {REGION_NAME[region]}, and when each one peaks.</p>
        <div className="card">
          <BusiestNow rows={now.rows} region={region} />
          <p className="explain" style={{ margin: "20px 0 10px" }}>Circle size = number of arrivals (compare destinations). Colour = each destination's own busy and quiet months.</p>
          <Legend vmax={vmax} />
          {cal.loading && !cal.rows ? <div className="skeleton" /> : <SeasonCalendar top={top} region={region} vmax={vmax} />}
          {region === "Europe" && (
            <p className="note">Lake Como has no airport of its own: its jets land at Milan or Lugano and are counted under those cities.</p>
          )}
        </div>
      </section>

      {/* 2. Where clients come from */}
      <section>
        <div className="spread" style={{ marginBottom: 6 }}>
          <h2>Where clients come from</h2>
          <Tabs value={tab.id} onChange={setClientTab} options={TABS.map((t) => [t.id, t.label])} />
        </div>
        <WhenVisible height={460}><ClientTab key={tab.id} t={tab} givens={givens} /></WhenVisible>
      </section>

      {/* 3. Rising destinations */}
      <section>
        <h2>Rising destinations</h2>
        <p className="explain">At least +10% more arrivals in 2025 than in 2024, with 500+ arrivals a year. US: also not down in 2026 so far.</p>
        <div className="grid2even">
          {["Europe", "US"].map((r) => {
            const top = ((rising.rows || []).find((x) => x.region === r) || {}).top || [];
            return (
              <div key={r} className="card">
                <h3>{REGION_NAME[r]}</h3>
                {top.length
                  ? <Bars format={pct} labelWidth={210}
                      items={top.map((d) => ({ label: d.metro, value: d.growth_2024_2025, region: r,
                        title: `${d.metro}: ${exact(d.arrivals_2024)} → ${exact(d.arrivals_2025)} arrivals (2024 → 2025)${r === "US" ? `, ${pct(d.growth_2026_so_far)} in 2026 so far` : ""}` }))}
                      onPick={(it) => openDestination(filters, it.label, it.region)} />
                  : <div className="quiet">{rising.loading ? "Loading…" : "No destination meets the rule."}</div>}
              </div>
            );
          })}
        </div>
      </section>

      <About rows={about.rows} />
    </Page>
  );
}
