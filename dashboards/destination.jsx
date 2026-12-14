import React from "react";
import { useQuery, useGiven, filters } from "@malloyyo/dashboard";
import {
  Page, Bars, About, WhenVisible, go, round, exact, pct, YLGN, ylgnInk, linearStep, MONTHS, MONTHS_LONG, CURRENT_MONTH, REGION_NAME, UNIT,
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

const STATE = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
  DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana",
  IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan",
  MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey",
  NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
  RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia",
  WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", PR: "Puerto Rico", VI: "U.S. Virgin Islands" };
const placeName = (reg, c) => (reg === "US" ? STATE[c] || c : c) || "Other";

const first = (v) => (filters.values(v || "") || [])[0] || "";

// The picker and the title read the SAME two givens (METRO + REGION), so they always agree.
// Grouped: Europe, then the US; inside each, countries (Europe) or states (US) A-Z as headings,
// destinations A-Z under them.
function Picker({ givens, metro, region, onPick }) {
  const { rows } = useQuery({ query: "metro_list", givens });
  const all = rows || [];
  const match = all.find((r) => r.metro === metro && (!region || r.region === region));
  const value = metro ? `${region || (match && match.region) || ""}|${metro}` : "";
  const byAZ = (a, b) => a.localeCompare(b);
  return (
    <select className="pick" value={value} aria-label="Choose a destination"
      onChange={(e) => { const [r, ...m] = e.target.value.split("|"); if (m.length) onPick(m.join("|"), r); }}>
      {!value && <option value="">Choose a destination…</option>}
      {value && !match && <option value={value}>{metro}</option>}
      {["Europe", "US"].flatMap((reg) => {
        const inReg = all.filter((r) => r.region === reg);
        const places = [...new Set(inReg.map((r) => placeName(reg, r.country)))].sort(byAZ);
        return [
          <option key={"h" + reg} disabled value={"#" + reg}>{`━━ ${REGION_NAME[reg]} ━━`}</option>,
          ...places.map((pl) => (
            <optgroup key={reg + pl} label={reg === "US" ? `${pl}, US` : pl}>
              {inReg.filter((r) => placeName(reg, r.country) === pl).sort((a, b) => byAZ(a.metro, b.metro)).map((r) => (
                <option key={reg + r.metro} value={`${reg}|${r.metro}`}>{r.metro}</option>
              ))}
            </optgroup>
          )),
        ];
      })}
    </select>
  );
}

// Colours compare months within this destination: its quietest month is lightest, its busiest darkest
// (7 equal YlGn steps between the two). The numbers stay in the cells.
function Calendar({ d }) {
  const by = Object.fromEntries((d.by_month || []).map((m) => [m.month_num, m.typical_arrivals]));
  const vals = MONTHS.map((_, i) => by[i + 1] || 0);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const peak = vals.indexOf(hi);
  return (
    <>
      <div className="strip">
        {vals.map((v, i) => {
          const step = linearStep(v, lo, hi);
          return (
            <div key={i} className={"m" + (i === peak ? " peak" : "") + (i + 1 === CURRENT_MONTH ? " now" : "")}
              style={{ background: YLGN[step], color: ylgnInk(step) }}
              title={`${MONTHS_LONG[i]}: ${exact(v)} ${UNIT[d.region]} in a typical year`}>
              <b>{MONTHS[i]}</b><span>{exact(v)}</span>
            </div>
          );
        })}
      </div>
      <div className="legend" style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 13, color: "var(--soft)" }}>
        <span>{exact(lo)}</span>
        <span style={{ display: "inline-flex", gap: 2 }}>{YLGN.map((c) => <span key={c} style={{ width: 20, height: 12, background: c, borderRadius: 3 }} />)}</span>
        <span>{exact(hi)} arrivals</span>
        <span style={{ marginLeft: 8 }}>Colours compare months within this destination.</span>
      </div>
    </>
  );
}

function OriginDetails({ givens, name, region }) {
  const o = useQuery({ query: "origins", givens });
  const r = useQuery({ query: "dest_routes_q", givens });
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
              <span className="peak">{exact(x.typical_flights)} a year · peaks {x.peak_month ? MONTHS[x.peak_month - 1] : "–"}</span>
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
  const about = useQuery({ query: "about_rows", givens });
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
          About <b>{round(d.year_arrivals)}</b> {UNIT[d.region]} a year
          {d.growth_2024_2025 != null ? <> · <b>{pct(d.growth_2024_2025)}</b> from 2024 to 2025</> : null}.
        </p>
      )}
      {!d && !loading && metro && <p className="lede">No data for {metro}{region ? ` in ${REGION_NAME[region]}` : ""}.</p>}
      {loading && !d && metro && <div className="skeleton" style={{ marginTop: 32 }} />}

      {d && (
        <>
          <section style={{ marginTop: 40 }}>
            <h2>When it is busy</h2>
            <p className="explain">Arrivals in a typical year. Darker = busier month for this destination. Framed = peak month.</p>
            <Calendar d={d} />
          </section>
          <WhenVisible height={320}><OriginDetails givens={givens} name={d.metro} region={d.region} /></WhenVisible>
        </>
      )}

      <About rows={about.rows} />
    </Page>
  );
}
