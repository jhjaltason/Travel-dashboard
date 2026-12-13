import React from "react";
import { useQuery, useUrlState, filters } from "@malloyyo/dashboard";
import {
  Page, Tabs, Bars, EuropeMap, USMap, About, openDestination, round, exact, pct, green, scaleFor, SCALE_SPAN,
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

function Europeans({ givens }) {
  const clients = useQuery({ query: "client_map", givens });
  const routes = useQuery({ query: "routes", givens });
  return (
    <>
      <h3 className="subtabs">Where European clients come from</h3>
      <div className="grid2">
        <div className="card" style={{ padding: 10 }}>
          {clients.rows
            ? <EuropeMap points={clients.rows.map((r) => ({ name: r.metro, lat: r.metro_lat, lon: r.metro_lon, value: r.typical_client_flights }))}
                unit="flights a year by jets based here" />
            : <div className="skeleton" style={{ height: 420 }} />}
        </div>
        <div className="card">
          <h3>Top routes</h3>
          <RankList items={(routes.rows || []).map((r) => ({
            key: r.origin_metro + r.destination_metro,
            label: <>{r.origin_metro} → <b>{r.destination_metro}</b></>,
            value: r.typical_flights,
            right: `peaks ${r.peak && r.peak[0] ? r.peak[0].month_name : "–"}`,
            title: `${exact(r.typical_flights)} flights in a typical year`,
            onPick: () => openDestination(filters, r.destination_metro, "Europe"),
          }))} />
        </div>
      </div>
      <p className="note">Estimated from where each jet is based. Proxy for high-end travelers, not customer data. Routes use flights with a known departure airport (about 60%).</p>
    </>
  );
}

function AbroadStrips({ rows }) {
  const hi = Math.max(1, ...rows.flatMap((r) => (r.by_month || []).map((m) => m.typical_abroad_departures)));
  return (
    <>
      <div className="route static" style={{ borderBottom: 0, paddingBottom: 0 }}>
        <span className="name" />
        <div className="minihead">{MONTHS.map((m) => <span key={m}>{m[0]}</span>)}</div>
      </div>
      {rows.map((r) => {
        const by = Object.fromEntries((r.by_month || []).map((m) => [m.month_num, m.typical_abroad_departures]));
        return (
          <div key={r.metro} className="route static" title={`${r.metro}: ${exact(r.typical_abroad_departures)} departures abroad in a typical year`}>
            <span className="name">{r.metro}</span>
            <span style={{ fontSize: 13, fontWeight: 700, color: "var(--soft)" }}>{round(r.typical_abroad_departures)}</span>
            <div className="mini">
              {MONTHS.map((m, i) => (
                <div key={m} style={{ background: green((by[i + 1] || 0) / hi) }}
                  title={`${r.metro} · ${MONTHS_LONG[i]}: ${exact(by[i + 1] || 0)} departures abroad`} />
              ))}
            </div>
          </div>
        );
      })}
    </>
  );
}

function Americans({ givens }) {
  const q = useQuery({ query: "us_clients", givens });
  const abroad = useQuery({ query: "us_abroad", givens });
  const rows = q.rows || [];
  return (
    <>
      <h3 className="subtabs">Where American clients come from</h3>
      <div className="grid2">
        <div className="card" style={{ padding: 10 }}>
          {q.rows
            ? <USMap points={rows.map((r) => ({ name: r.metro, lat: r.metro_lat, lon: r.metro_lon, value: r.typical_client_flights }))}
                unit="business jet departures a year" />
            : <div className="skeleton" style={{ height: 380 }} />}
        </div>
        <div className="card">
          <h3>Top 10 home bases</h3>
          <RankList items={rows.slice(0, 10).map((r) => ({
            label: r.metro, value: r.typical_client_flights, right: round(r.typical_client_flights),
            title: `${r.metro}: ${exact(r.typical_client_flights)} business jet departures in a typical year`,
          }))} />
          <h3 style={{ marginTop: 28, marginBottom: 4 }}>Who flies abroad, and when</h3>
          {abroad.rows ? <AbroadStrips rows={abroad.rows} /> : <div className="skeleton" style={{ height: 120 }} />}
          <p className="note">Abroad includes Canada, Mexico and the Caribbean. Darker = more departures abroad (one scale for these five).</p>
        </div>
      </div>
      <p className="note">Where US private jets depart from. Proxy for where wealthy American travelers are based. Some places, like Palm Beach and Miami, are both home bases and destinations.</p>
    </>
  );
}

function AmericansInEurope({ givens }) {
  const sum = useQuery({ query: "us_visitor_summary", givens });
  const homes = useQuery({ query: "us_visitor_homes", givens });
  const dest = useQuery({ query: "us_visitor_destinations", givens });
  const s = (sum.rows || [])[0];
  return (
    <>
      <h3 className="subtabs">Where Americans visiting Europe come from, and where they go</h3>
      <div className="grid2">
        <div className="card" style={{ padding: 10 }}>
          {homes.rows
            ? <USMap points={homes.rows.map((r) => ({ name: r.home_metro, lat: r.home_lat, lon: r.home_lon,
                  value: r.visiting_jets_per_year, valueText: (Math.round(r.visiting_jets_per_year * 10) / 10).toString() }))}
                unit="US jets a year visiting Europe, by owner's home" />
            : <div className="skeleton" style={{ height: 380 }} />}
        </div>
        <div className="card">
          <h3>Where they go in Europe</h3>
          <RankList items={(dest.rows || []).map((r) => ({
            label: r.destination_metro, value: r.typical_flights,
            right: `peaks ${r.peak && r.peak[0] ? r.peak[0].month_name : "–"}`,
            title: `${exact(r.typical_flights)} flights a year by visiting US jets`,
            onPick: () => openDestination(filters, r.destination_metro, "Europe"),
          }))} />
          <p className="note">Shannon and Reykjavík are mostly refuelling stops on the way across the Atlantic.</p>
        </div>
      </div>
      <p className="note">
        US-registered jets (N-numbers) seen in Europe in at most 3 months of a year: about {s ? round(s.visiting_jets_per_year) : "…"} jets
        a year. Jets that fly in Europe most of the year are left out (often European owners using a US trust).
        The map shows the registered owner's home from the FAA aircraft registry, known for {s ? Math.round(100 * s.jets_with_home / s.visiting_jets_per_year) + "%" : "…"} of
        them: trusts, operators, fractional owners and Delaware companies give no real home. The map shows home areas with at least one visiting jet a year. The registry is today's; the flights span 2022–2026.
      </p>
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
