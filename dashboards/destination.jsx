import React from "react";
import { useQuery, useGiven, filters } from "@malloyyo/dashboard";
import {
  Page, Bars, About, go, round, exact, pct, green, ink, scaleFor, MONTHS, MONTHS_LONG, CURRENT_MONTH, REGION_NAME, UNIT,
} from "../components/ui.jsx";

const CSS = `
.pj .strip { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 6px; }
@media (max-width: 700px) { .pj .strip { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
.pj .strip .m { border-radius: 12px; padding: 14px 4px 12px; text-align: center; }
.pj .strip .m b { display: block; font-size: 13px; }
.pj .strip .m span { font-size: 12px; opacity: .85; }
.pj .strip .m.peak { box-shadow: inset 0 0 0 3px var(--dash-fg); }
.pj .strip .m.now { outline: 2px dashed var(--brand); outline-offset: 2px; }
.pj .route { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 11px 0;
  border-bottom: 1px solid var(--dash-border); font-size: 15px; }
.pj .route:last-child { border-bottom: 0; }
.pj .route .peak { font-size: 13px; color: var(--soft); white-space: nowrap; flex: none; }
.pj select.pick { font: inherit; font-size: 14px; padding: 8px 12px; border-radius: 10px; border: 1px solid var(--dash-border);
  background: var(--dash-control-bg); color: var(--dash-fg); max-width: 280px; }
`;

const first = (v) => (filters.values(v || "") || [])[0] || "";

// The picker and the title read the SAME two givens (METRO + REGION), so they always agree.
function Picker({ givens, metro, region, onPick }) {
  const { rows } = useQuery({ query: "metro_list", givens });
  const all = rows || [];
  const match = all.find((r) => r.metro === metro && (!region || r.region === region));
  const value = metro ? `${region || (match && match.region) || ""}|${metro}` : "";
  return (
    <select className="pick" value={value} aria-label="Choose a destination"
      onChange={(e) => { const [r, ...m] = e.target.value.split("|"); if (m.length) onPick(m.join("|"), r); }}>
      {!value && <option value="">Choose a destination…</option>}
      {value && !match && <option value={value}>{metro}</option>}
      {["Europe", "US"].map((reg) => (
        <optgroup key={reg} label={REGION_NAME[reg]}>
          {all.filter((r) => r.region === reg).map((r) => (
            <option key={reg + r.metro} value={`${reg}|${r.metro}`}>{r.metro}</option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

// Same colour scale as the season calendar on the main page (one scale per region).
function Calendar({ d, scale }) {
  const by = Object.fromEntries((d.by_month || []).map((m) => [m.month_num, m.typical_arrivals]));
  const vals = MONTHS.map((_, i) => by[i + 1] || 0);
  const peak = vals.indexOf(Math.max(...vals));
  return (
    <div className="strip">
      {vals.map((v, i) => {
        const t = scale ? scale.t(v) : 0;
        return (
          <div key={i} className={"m" + (i === peak ? " peak" : "") + (i + 1 === CURRENT_MONTH ? " now" : "")}
            style={{ background: green(t), color: ink(t) }}
            title={`${MONTHS_LONG[i]}: ${exact(v)} ${UNIT[d.region]} in a typical year`}>
            <b>{MONTHS[i]}</b><span>{exact(v)}</span>
          </div>
        );
      })}
    </div>
  );
}

function OriginDetails({ givens, name, region }) {
  const o = useQuery({ query: "origins", givens });
  const r = useQuery({ query: "dest_routes", givens });
  const c = useQuery({ query: "origin_coverage", givens });
  const share = c.rows && c.rows[0] ? c.rows[0].known_origin_share : null;
  return (
    <section style={{ marginTop: 48 }}>
      <div className="grid2even">
        <div className="card">
          <h3>Where its jets come from</h3>
          {o.rows ? <Bars format={exact} labelWidth={170}
            items={o.rows.map((x) => ({ label: x.origin_country || "Unknown", value: x.typical_flights }))} /> : <div className="skeleton" />}
        </div>
        <div className="card">
          <h3>Top routes</h3>
          {(r.rows || []).map((x) => (
            <div key={x.origin_metro} className="route">
              <span>{x.origin_metro} → <b>{name}</b></span>
              <span className="peak">{exact(x.typical_flights)} a year · peaks {x.peak && x.peak[0] ? x.peak[0].month_name : "–"}</span>
            </div>
          ))}
        </div>
      </div>
      <p className="note">{region === "US"
        ? "Flights per year over the latest 12 months, by state of the departure airport, from adsb.lol flight tracks (the arrivals calendar above is FAA data)."
        : "Flights per year (2022–2025 average) by country of the departure airport, from EUROCONTROL data."} Refuelling stops are left out; based on flights with a known departure airport ({share == null ? "…" : Math.round(share * 100) + "% here"}).</p>
    </section>
  );
}

export default function Destination({ givens }) {
  const metroG = useGiven("METRO");
  const regionG = useGiven("REGION");
  const metro = first(metroG.value);
  const region = first(regionG.value);
  const { rows, loading } = useQuery({ query: "destination", givens });
  const about = useQuery({ query: "about", givens });
  const scaleQ = useQuery({ query: "scale", givens });
  // only use a row that matches the selected destination, never a stale or different one
  const d = metro ? (rows || []).find((r) => r.metro === metro && (!region || r.region === region)) : null;
  const pick = (m, r) => { metroG.set(filters.oneOf(m)); regionG.set(filters.oneOf(r)); };

  return (
    <Page>
      <style>{CSS}</style>
      <div className="spread">
        <button className="back" onClick={() => go("seasons")}>← All destinations</button>
        <Picker givens={givens} metro={metro} region={region} onPick={pick} />
      </div>

      <div className="eyebrow" style={{ marginTop: 28 }}>
        {d ? `${d.kind === "leisure" ? "Leisure" : "Business"} destination · ${d.metro_country_or_state || ""} · ${REGION_NAME[d.region]}` : "Destination"}
      </div>
      <h1>{metro || "Choose a destination"}</h1>
      {d && (
        <p className="lede">
          About <b>{round(d.typical_arrivals)}</b> {UNIT[d.region]} a year
          {d.growth_2024_2025 != null ? <> · <b>{pct(d.growth_2024_2025)}</b> from 2024 to 2025</> : null}.
        </p>
      )}
      {!d && !loading && metro && <p className="lede">No data for {metro}{region ? ` in ${REGION_NAME[region]}` : ""}.</p>}
      {loading && !d && metro && <div className="skeleton" style={{ marginTop: 32 }} />}

      {d && (
        <>
          <section style={{ marginTop: 40 }}>
            <h2>When it is busy</h2>
            <p className="explain">A typical year. Darker = more arrivals, on the same colour scale as the season calendar, so colours compare across destinations in {REGION_NAME[d.region]}. Framed = peak month.</p>
            <Calendar d={d} scale={scaleFor(scaleQ.rows, d.region)} />
          </section>
          <OriginDetails givens={givens} name={d.metro} region={d.region} />
        </>
      )}

      <About rows={about.rows} />
    </Page>
  );
}
