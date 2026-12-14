import React from "react";
import { useQuery, useGiven, useUrlState, filters } from "@malloyyo/dashboard";
import {
  Page, Tabs, Bars, About, WhenVisible, go, round, exact, pct, SEASON_GREENS, seasonInk, seasonStep, MONTHS, MONTHS_LONG, CURRENT_MONTH, REGION_NAME, UNIT,
} from "../components/ui.jsx";

const CSS = `
.pj .strip { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 6px; }
@media (max-width: 700px) { .pj .strip { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
.pj .strip .m { border-radius: 12px; padding: 14px 4px 12px; text-align: center; }
.pj .strip .m b { display: block; font-size: 13px; }
.pj .strip .m span { font-size: 12px; opacity: .85; }
.pj .strip .lab { text-align: center; font-size: 12px; font-weight: 600; color: var(--soft); }
.pj .strip .lab.now { color: #00592d; font-weight: 800; font-size: 13px; }
.pj .route { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 11px 0;
  border-bottom: 1px solid var(--dash-border); font-size: 15px; }
.pj .route:last-child { border-bottom: 0; }
.pj .route .peak { font-size: 13px; color: var(--soft); white-space: nowrap; flex: none; }
.pj .search { font: inherit; font-size: 15px; padding: 10px 14px; border-radius: 10px; border: 1px solid var(--dash-border);
  background: var(--dash-control-bg); color: var(--dash-fg); width: 100%; max-width: 420px; margin: 18px 0 8px; }
.pj .group h3 { margin: 26px 0 10px; font-size: 15px; color: var(--soft); text-transform: uppercase; letter-spacing: .06em; }
.pj .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 10px; }
.pj .dcard { text-align: left; font: inherit; cursor: pointer; padding: 12px 14px; border-radius: 12px;
  border: 1px solid var(--dash-border); background: var(--dash-control-bg); color: var(--dash-fg); }
.pj .dcard:hover { border-color: #41ab5d; box-shadow: 0 2px 10px rgba(0, 89, 45, .12); }
.pj .dcard b { display: block; font-size: 15px; }
.pj .dcard span { font-size: 13px; color: var(--soft); }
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

// Colours compare months within this destination: its quietest month is lightest, its busiest
// darkest (the same 5 greens as the season calendar). The numbers stay in the cells.
function Calendar({ d }) {
  const by = Object.fromEntries((d.by_month || []).map((m) => [m.month_num, m.typical_arrivals]));
  const vals = MONTHS.map((_, i) => by[i + 1] || 0);
  const nz = vals.filter((v) => v > 0);
  const lo = nz.length ? Math.min(...nz) : 0, hi = Math.max(0, ...vals);
  return (
    <>
      <div className="strip" style={{ marginBottom: 6 }}>
        {MONTHS.map((m, i) => <div key={m} className={"lab" + (i + 1 === CURRENT_MONTH ? " now" : "")}>{m}</div>)}
      </div>
      <div className="strip">
        {vals.map((v, i) => {
          const step = seasonStep(v, lo, hi);
          return (
            <div key={i} className="m" style={{ background: v > 0 ? SEASON_GREENS[step] : "transparent", color: v > 0 ? seasonInk(step) : "var(--soft)" }}
              title={`${d.metro}, ${MONTHS_LONG[i]}: ${exact(v)} arrivals per year on average`}>
              <span style={{ fontSize: 14, fontWeight: 700, opacity: 1 }}>{exact(v)}</span>
            </div>
          );
        })}
      </div>
      <div className="legend" style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 13, color: "var(--soft)" }}>
        <span>{exact(lo)}</span>
        <span style={{ display: "inline-flex", gap: 2 }}>{SEASON_GREENS.map((c) => <span key={c} style={{ width: 20, height: 12, background: c, borderRadius: 3 }} />)}</span>
        <span>{exact(hi)} arrivals</span>
        <span style={{ marginLeft: 8 }}>Colours compare months within this destination.</span>
      </div>
    </>
  );
}

// Overview when no destination is chosen: region toggle, search, cards grouped by country
// (Europe) or state (US). Groups A-Z, biggest destination first inside each group.
function Overview({ givens, onPick }) {
  const [region, setRegion] = useUrlState("browse", "Europe");
  const [text, setText] = React.useState("");
  const { rows } = useQuery({ query: "dest_cards", givens });
  const needle = text.trim().toLowerCase();
  const list = (rows || []).filter((r) => r.region === region)
    .filter((r) => !needle || r.metro.toLowerCase().includes(needle) || placeName(region, r.country).toLowerCase().includes(needle));
  const groups = [...new Set(list.map((r) => placeName(region, r.country)))].sort((a, b) => a.localeCompare(b));
  return (
    <section style={{ marginTop: 28 }}>
      <div className="spread">
        <h2>All destinations</h2>
        <Tabs value={region} onChange={setRegion} options={[["Europe", "Europe"], ["US", "United States"]]} />
      </div>
      <input className="search" type="search" placeholder={`Search ${REGION_NAME[region]} destinations…`} value={text}
        onChange={(e) => setText(e.target.value)} aria-label="Search destinations" />
      {!rows && <div className="skeleton" />}
      {rows && !list.length && <p className="quiet">No destination matches “{text}”.</p>}
      <p className="note" style={{ marginTop: 0 }}>Destinations with fewer than 100 private jet arrivals a year in our data are not shown.</p>
      {groups.map((g) => (
        <div key={g} className="group">
          <h3>{g}</h3>
          <div className="cards">
            {list.filter((r) => placeName(region, r.country) === g)
              .sort((a, b) => (b.year_arrivals || 0) - (a.year_arrivals || 0))
              .map((r) => {
                const by = r.by_month || [];
                const pk = by.reduce((m, x) => ((x.typical_arrivals || 0) > (m ? m.typical_arrivals || 0 : -1) ? x : m), null);
                return (
                  <button key={r.metro} className="dcard" onClick={() => onPick(r.metro, region)}
                    title={`${r.metro}: ${exact(r.year_arrivals)} ${UNIT[region]} a year`}>
                    <b>{r.metro}</b>
                    <span>{round(r.year_arrivals)} a year{pk && pk.typical_arrivals > 0 ? ` · peaks ${MONTHS[pk.month_num - 1]}` : ""}</span>
                  </button>
                );
              })}
          </div>
        </div>
      ))}
    </section>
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
          {!o.rows ? <div className="skeleton" /> : o.rows.length ? <Bars format={exact} labelWidth={170}
            items={o.rows.map((x) => ({ label: x.origin_country || "Unknown", value: x.typical_flights }))} /> : <div className="quiet">Not enough flights to show: each item needs at least 5 flights a year besides its busiest jet.</div>}
        </div>
        <div className="card">
          <h3>Top routes</h3>
          {r.rows && !r.rows.length && <div className="quiet">Not enough flights to show: each item needs at least 5 flights a year besides its busiest jet.</div>}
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
      {!metro && <p className="lede">Pick a destination below, search for one, or use the list at the top right.</p>}
      {d && (
        <p className="lede">
          About <b>{round(d.year_arrivals)}</b> {UNIT[d.region]} a year
          {d.growth_2024_2025 != null ? <> · <b>{pct(d.growth_2024_2025)}</b> from 2024 to 2025</> : null}.
        </p>
      )}
      {!metro && <Overview givens={givens} onPick={pick} />}
      {!d && !loading && metro && <p className="lede">No data for {metro}{region ? ` in ${REGION_NAME[region]}` : ""}.</p>}
      {loading && !d && metro && <div className="skeleton" style={{ marginTop: 32 }} />}

      {d && (
        <>
          <section style={{ marginTop: 40 }}>
            <h2>When it is busy</h2>
            <p className="explain">Arrivals in a typical year. Darker = busier month for this destination.</p>
            <Calendar d={d} />
          </section>
          <WhenVisible height={320}><OriginDetails givens={givens} name={d.metro} region={d.region} /></WhenVisible>
        </>
      )}

      <About rows={about.rows} />
    </Page>
  );
}
