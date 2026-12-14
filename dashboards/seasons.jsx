import React from "react";
import { useQuery, useUrlState, filters } from "@malloyyo/dashboard";
import {
  Page, Tabs, Bars, EuropeMap, USMap, About, WhenVisible, openDestination, round, exact, pct,
  YLGN, quantileBounds, stepOf, MONTHS, MONTHS_LONG, CURRENT_MONTH, REGION_NAME, UNIT, BRAND,
} from "../components/ui.jsx";

const HEAT_CSS = `
.pj .heat { display: grid; grid-template-columns: minmax(215px, 1.5fr) repeat(12, minmax(30px, 1fr)) minmax(110px, 1fr);
  gap: 5px; align-items: center; min-width: 820px; }
.pj .heat .mh { font-size: 12px; font-weight: 650; color: var(--soft); text-align: center; padding-bottom: 4px; }
.pj .heat .mh.now { color: var(--brand); }
.pj .heat .mh.now::after { content: ""; display: block; width: 6px; height: 6px; border-radius: 3px; background: var(--brand); margin: 3px auto 0; }
.pj .heat .dest { font-size: 14.5px; font-weight: 650; padding-right: 8px; line-height: 1.2; }
.pj .heat .cell { height: 34px; border-radius: 8px; transition: transform .12s; }
.pj .heat .cell:hover { transform: scale(1.08); }
.pj .heat .cell.peak { box-shadow: inset 0 0 0 3px var(--dash-fg); }
.pj .heat .cell.nowcol { outline: 1.5px dashed color-mix(in srgb, var(--brand) 55%, transparent); outline-offset: 1px; }
.pj .heat .size { display: flex; align-items: center; gap: 8px; padding-left: 8px; }
.pj .heat .size div { height: 10px; border-radius: 5px; background: color-mix(in srgb, var(--dash-fg) 22%, transparent); }
.pj .heat .size span { font-size: 13px; font-weight: 700; color: var(--soft); }
.pj .heat .rowlink { display: contents; cursor: pointer; }
.pj .heat .rowlink:hover .dest { color: var(--brand); }
.pj .legend { display: flex; gap: 22px; align-items: center; flex-wrap: wrap; font-size: 13px; color: var(--soft); margin-top: 18px; }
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

// Season calendar colours: 7 YlGn steps with boundaries at the quantiles of the cells shown
// for the region, so the whole colour range is used; one scale for all rows, so bigger
// destinations still look darker than smaller ones.
function SeasonCalendar({ top, region, bounds }) {
  const maxSize = Math.max(1, ...top.map((d) => d.year_arrivals));
  return (
    <div style={{ overflowX: "auto" }}>
      <div className="heat">
        <div />
        {MONTHS.map((m, i) => <div key={m} className={"mh" + (i + 1 === CURRENT_MONTH ? " now" : "")}>{m}</div>)}
        <div className="mh" style={{ textAlign: "left", paddingLeft: 8 }}>Arrivals / year</div>
        {top.map((d) => {
          const by = Object.fromEntries((d.by_month || []).map((m) => [m.month_num, m.typical_arrivals]));
          const vals = MONTHS.map((_, i) => by[i + 1] || 0);
          const peak = vals.indexOf(Math.max(...vals));
          return (
            <div key={d.metro} className="rowlink" onClick={() => openDestination(filters, d.metro, region)}>
              <div className="dest" title={`${d.metro}, ${d.metro_country_or_state || ""}`}>{d.metro}</div>
              {vals.map((v, i) => (
                <div key={i} className={"cell" + (i === peak ? " peak" : "") + (i + 1 === CURRENT_MONTH ? " nowcol" : "")}
                  style={{ background: YLGN[stepOf(v, bounds)] }}
                  title={`${d.metro} · ${MONTHS_LONG[i]}: ${exact(v)} ${UNIT[region]} in a typical year${i === peak ? " · peak month" : ""}`} />
              ))}
              <div className="size" title={`${exact(d.year_arrivals)} ${UNIT[region]} in a typical year`}>
                <div style={{ width: `${Math.max(4, 70 * d.year_arrivals / maxSize)}%` }} />
                <span>{round(d.year_arrivals)}</span>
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

// Legend: the 7 steps with their boundaries (arrivals a month).
function Legend({ bounds }) {
  const label = (i) => i === 0 ? `< ${round(bounds[0])}` : i === 6 ? `${round(bounds[5])}+` : `${round(bounds[i - 1])}–${round(bounds[i])}`;
  return (
    <div className="legend">
      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
        <span style={{ marginRight: 6 }}>Arrivals a month</span>
        {bounds.length === 6 && YLGN.map((c, i) => (
          <span key={c} style={{ display: "inline-flex", alignItems: "center", gap: 4, marginRight: 8 }}>
            <span style={{ width: 22, height: 14, borderRadius: 4, background: c, border: "1px solid rgba(0,0,0,.06)" }} />
            <span style={{ fontSize: 12 }}>{label(i)}</span>
          </span>
        ))}
      </span>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
        <span style={{ width: 18, height: 14, borderRadius: 4, boxShadow: "inset 0 0 0 3px var(--dash-fg)", background: YLGN[6] }} /> Peak month
      </span>
      <span>Each step holds about 1/7 of the cells shown · hover a cell for exact numbers · click a row for details</span>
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
  const bounds = quantileBounds(top.flatMap((d) => (d.by_month || []).map((m) => m.typical_arrivals)));
  const tab = TABS.find((t) => t.id === clientTab) || TABS[0];

  return (
    <Page>
      <style>{HEAT_CSS}</style>
      <div className="eyebrow">Private jet travel · Europe & US</div>
      <h1>Where private jets land, month by month</h1>
      <p className="lede">Private jet arrivals at the 15 biggest leisure destinations. Darker = more arrivals.</p>

      {/* 1. Season calendar */}
      <section style={{ marginTop: 40 }}>
        <div className="spread" style={{ marginBottom: 6 }}>
          <h2>Season calendar</h2>
          <Tabs value={region} onChange={setRegion} options={[["Europe", "Europe"], ["US", "United States"]]} />
        </div>
        <p className="explain">The 15 biggest leisure destinations in {REGION_NAME[region]}, and when each one peaks.</p>
        <div className="card">
          <BusiestNow rows={now.rows} region={region} />
          <div style={{ height: 22 }} />
          {cal.loading && !cal.rows ? <div className="skeleton" /> : <SeasonCalendar top={top} region={region} bounds={bounds} />}
          <Legend bounds={bounds} />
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
