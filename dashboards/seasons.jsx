import React from "react";
import { useQuery, useUrlState, filters } from "@malloyyo/dashboard";
import {
  Page, Tabs, Bars, EuropeMap, USMap, About, openDestination, round, exact, pct, green, scaleFor, monthLabel,
  MONTHS, MONTHS_LONG, CURRENT_MONTH, REGION_NAME, UNIT, BRAND,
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

function SeasonCalendar({ rows, region, scale }) {
  const top = ((rows || []).find((r) => r.region === region) || {}).top || [];
  const maxSize = Math.max(1, ...top.map((d) => d.typical_arrivals));
  // The region's shared log colour scale (also used on the destination page).
  const shade = (v) => (scale ? scale.t(v) : 0);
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
                  style={{ background: green(shade(v)) }}
                  title={`${d.metro} · ${MONTHS_LONG[i]}: ${exact(v)} ${UNIT[region]} in a typical year${i === peak ? " · peak month" : ""}`} />
              ))}
              <div className="size" title={`${exact(d.typical_arrivals)} ${UNIT[region]} in a typical year`}>
                <div style={{ width: `${Math.max(4, 70 * d.typical_arrivals / maxSize)}%` }} />
                <span>{round(d.typical_arrivals)}</span>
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

function Legend({ scale }) {
  const ramp = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1].map((t) => green(t)).join(", ");
  return (
    <div className="legend">
      <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
        title={scale ? `Log scale: ${round(scale.lo)} to ${round(scale.hi)} arrivals a month` : ""}>
        {scale ? round(scale.lo) : "Fewer"} <span className="ramp" style={{ background: `linear-gradient(90deg, ${ramp})` }} /> {scale ? round(scale.hi) : "More"} arrivals a month
        <span>(same scale on every page)</span>
      </span>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
        <span style={{ width: 18, height: 14, borderRadius: 4, boxShadow: "inset 0 0 0 3px var(--dash-fg)", background: green(1) }} /> Peak month
      </span>
      <span>Hover a cell for exact numbers · click a row for details</span>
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

const peakOf = (r) => (r.peak && r.peak[0] ? r.peak[0].month_name : "–");
const routeItems = (rows, region) => (rows || []).map((r) => ({
  key: r.origin_metro + r.destination_metro,
  label: <>{r.origin_metro} → <b>{r.destination_metro}</b></>,
  value: r.typical_flights,
  right: `peaks ${peakOf(r)}`,
  title: `${exact(r.typical_flights)} flights a year`,
  onPick: () => openDestination(filters, r.destination_metro, region),
}));
const homePoints = (rows) => (rows || []).map((r) => ({ name: r.client_metro, lat: r.client_lat, lon: r.client_lon, value: r.typical_flights }));

// Same layout for both regions: where the jets are based (map) + top 10 routes (list).
function ClientTab({ title, map, list, note }) {
  return (
    <>
      <h3 className="subtabs">{title}</h3>
      <div className="grid2">
        <div className="card" style={{ padding: 10 }}>{map}</div>
        <div className="card"><h3>Top routes to leisure destinations</h3>{list}</div>
      </div>
      <p className="note">{note}</p>
    </>
  );
}

function Europeans({ givens }) {
  const homes = useQuery({ query: "eu_home_map", givens });
  const routes = useQuery({ query: "eu_routes", givens });
  return (
    <ClientTab title="Where European clients come from"
      map={homes.rows ? <EuropeMap points={homePoints(homes.rows)} unit="flights a year by jets based here" />
        : <div className="skeleton" style={{ height: 420 }} />}
      list={<RankList items={routeItems(routes.rows, "Europe")} />}
      note="Where the jets are based (the airport each jet uses most over 12 months), from EUROCONTROL data, 2022–2025 average. A proxy for where high-end travelers live, not customer data. Routes use flights with a known departure airport (about 60%); refuelling stops are left out." />
  );
}

function Americans({ givens }) {
  const homes = useQuery({ query: "us_home_map", givens });
  const routes = useQuery({ query: "us_routes", givens });
  const cov = useQuery({ query: "adsb_coverage", givens });
  const c = (cov.rows || [])[0];
  return (
    <ClientTab title="Where American clients come from"
      map={homes.rows ? <USMap points={homePoints(homes.rows)} unit="flights a year by jets based here" />
        : <div className="skeleton" style={{ height: 380 }} />}
      list={<RankList items={routeItems(routes.rows, "US")} />}
      note={`Where the jets are based, estimated the same way as in Europe, from adsb.lol flight tracks${c ? ` (${monthLabel(c.first_month)} – ${monthLabel(c.last_month)}, both airports known for ${Math.round(100 * c.both_ends_share)}% of flights)` : ""}. Flights per year over the latest 12 months; refuelling stops are left out. A proxy for where wealthy American travelers are based, not customer data.`} />
  );
}

function AmericansInEurope({ givens }) {
  const q = useQuery({ query: "us_europe", givens });
  const d = useQuery({ query: "us_europe_destinations", givens });
  const rows = q.rows || [];
  const dests = (d.rows || []).map((r) => r.destination_metro).join(", ");
  return (
    <>
      <h3 className="subtabs">Where Americans flying to Europe come from</h3>
      <div className="grid2">
        <div className="card" style={{ padding: 10 }}>
          {q.rows ? <USMap points={rows.map((r) => ({ name: r.origin_metro, lat: r.origin_lat, lon: r.origin_lon, value: r.typical_flights }))}
              unit="private jet flights a year to Europe" />
            : <div className="skeleton" style={{ height: 380 }} />}
        </div>
        <div className="card">
          <h3>Top 10 US metro areas flying to Europe</h3>
          <RankList items={rows.slice(0, 10).map((r) => ({
            key: r.origin_metro,
            label: <>{r.origin_metro} → <b>{r.top_destination && r.top_destination[0] ? r.top_destination[0].destination_metro : "Europe"}</b></>,
            value: r.typical_flights,
            right: `peaks ${peakOf(r)}`,
            title: `${exact(r.typical_flights)} private jet flights a year from ${r.origin_metro} to Europe; the arrow shows the most frequent destination`,
            onPick: r.top_destination && r.top_destination[0] ? () => openDestination(filters, r.top_destination[0].destination_metro, "Europe") : undefined,
          }))} />
        </div>
      </div>
      <p className="note">Private jet flights from US airports to Europe in the latest 12 months (adsb.lol), by the metro area the trip started from; a refuelling stop on the way (for example in Canada, Iceland or Ireland) does not count as the destination.{dests ? ` Top destinations: ${dests}.` : ""}</p>
    </>
  );
}

export default function Seasons({ givens }) {
  const [region, setRegion] = useUrlState("region", "Europe");
  const [clientTab, setClientTab] = useUrlState("clients", "eu");
  const cal = useQuery({ query: "calendar", givens });
  const now = useQuery({ query: "busiest_now", givens });
  const scale = useQuery({ query: "scale", givens });
  const rising = useQuery({ query: "rising", givens });
  const about = useQuery({ query: "about", givens });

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
          {cal.loading && !cal.rows ? <div className="skeleton" /> : <SeasonCalendar rows={cal.rows} region={region} scale={scaleFor(scale.rows, region)} />}
          <Legend scale={scaleFor(scale.rows, region)} />
          {region === "Europe" && (
            <p className="note">Lake Como has no airport of its own: its jets land at Milan or Lugano and are counted under those cities.</p>
          )}
        </div>
      </section>

      {/* 2. Where clients come from */}
      <section>
        <div className="spread" style={{ marginBottom: 6 }}>
          <h2>Where clients come from</h2>
          <Tabs value={clientTab} onChange={setClientTab}
            options={[["eu", "Europeans"], ["us", "Americans"], ["usEu", "Americans in Europe"]]} />
        </div>
        {clientTab === "eu" && <Europeans givens={givens} />}
        {clientTab === "us" && <Americans givens={givens} />}
        {clientTab === "usEu" && <AmericansInEurope givens={givens} />}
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
