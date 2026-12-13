"""Download the FAA Releasable Aircraft Database and save the parts we need as parquet.

Source: https://registry.faa.gov/database/ReleasableAircraft.zip (public, free, no login).
The registry lists every US-registered (N-number) aircraft and its CURRENT registered owner.

Output: data/faa_registry.parquet, one row per N-number:
  n_number         'N123AB' (matches the registration column in the OPDI flights)
  icao24           Mode S hex code, lower case (matches icao24 in the OPDI flights)
  owner_city       registered owner's city (upper case, as in the registry)
  owner_state      two-letter state
  owner_country    country of the owner's address ('US' for most)
  registrant_type  1 individual, 2 partnership, 3 corporation, 4 co-owned, 5 government,
                   7 LLC, 8 non-citizen corporation, 9 non-citizen co-owned
  via_trust        True when the owner is a trust or trust company (Bank of Utah,
                   Wells Fargo Trust, Wilmington Trust, ...): the city is then the
                   trustee's office, not where the user lives
  fractional       True for fractional ownership
  via_operator     True when the owner is a charter, fractional or jet-card operator (NetJets,
                   Flexjet, VistaJet, Wheels Up, ...): the city is the operator's office
  home_known       True when the owner's address is likely where the user is based: a US
                   address, not a trust, operator or fractional owner, and not a Delaware
                   registered-agent address
  home_unknown_reason  why home_known is False (trust, operator, fractional, delaware_agent,
                   no_address, foreign_address)

Owner names and street addresses are NOT kept: the dashboard only shows areas.

Run: python3 scripts/convert_faa_registry.py
"""
import os
import sys
import urllib.request
import zipfile

import duckdb

URL = "https://registry.faa.gov/database/ReleasableAircraft.zip"
FOLDER = "data/faa_registry"
ZIP = os.path.join(FOLDER, "ReleasableAircraft.zip")
MASTER = os.path.join(FOLDER, "MASTER.txt")
OUT = "data/faa_registry.parquet"

COLUMNS = [
    "n_number", "serial_number", "mfr_mdl_code", "eng_mfr_mdl", "year_mfr", "type_registrant", "name",
    "street", "street2", "city", "state", "zip_code", "region", "county", "country", "last_action_date",
    "cert_issue_date", "certification", "type_aircraft", "type_engine", "status_code", "mode_s_code",
    "fract_owner", "air_worth_date", "other_names_1", "other_names_2", "other_names_3", "other_names_4",
    "other_names_5", "expiration_date", "unique_id", "kit_mfr", "kit_model", "mode_s_code_hex", "extra",
]

# Owners whose address is a trustee's office, not the user's home.
TRUST_PATTERNS = [
    "%TRUST%", "%TRUSTEE%", "BANK OF UTAH%", "WELLS FARGO%", "WILMINGTON%", "AIRCRAFT GUARANTY%",
    "SOUTHERN AIRCRAFT CONSULTANCY%", "FIRST SECURITY%", "U S BANK%", "UMB BANK%", "BANK OF AMERICA%",
]

# Charter, fractional and jet-card operators: the address is the operator's office.
OPERATOR_PATTERNS = [
    "%NETJETS%", "NJI %", "%FLEXJET%", "%VISTAJET%", "%VISTA JET%", "%WHEELS UP%", "%XOJET%",
    "%JET LINX%", "%JETSUITE%", "%SENTIENT%", "%PLANESENSE%", "%AIRSHARES%", "%EXECUTIVE JET MANAGEMENT%",
]


def main():
    os.makedirs(FOLDER, exist_ok=True)
    if not os.path.exists(MASTER):
        if not os.path.exists(ZIP):
            print(f"Downloading {URL} ...")
            req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0 (X11; Linux x86_64)"})
            with urllib.request.urlopen(req) as r, open(ZIP, "wb") as f:
                f.write(r.read())
        with zipfile.ZipFile(ZIP) as z:
            z.extract("MASTER.txt", FOLDER)

    con = duckdb.connect()
    names = "[" + ", ".join(f"'{c}'" for c in COLUMNS) + "]"
    trust = " OR ".join(f"upper(trim(name)) LIKE '{p}'" for p in TRUST_PATTERNS)
    operator = " OR ".join(f"upper(trim(name)) LIKE '{p}'" for p in OPERATOR_PATTERNS)
    con.sql(f"""
        COPY (
          WITH r AS (
            SELECT
              'N' || trim(n_number) AS n_number,
              lower(trim(mode_s_code_hex)) AS icao24,
              nullif(trim(city), '') AS owner_city,
              nullif(trim(state), '') AS owner_state,
              nullif(trim(country), '') AS owner_country,
              trim(type_registrant) AS registrant_type,
              ({trust}) AS via_trust,
              ({operator}) AS via_operator,
              trim(fract_owner) = 'Y' AS fractional
            FROM read_csv('{MASTER}', header = true, all_varchar = true, names = {names},
                          quote = '', null_padding = true, ignore_errors = true)
            WHERE trim(n_number) <> ''
          )
          SELECT *,
            CASE
              WHEN owner_city IS NULL THEN 'no_address'
              WHEN coalesce(owner_country, '') <> 'US' THEN 'foreign_address'
              WHEN via_trust THEN 'trust'
              WHEN via_operator THEN 'operator'
              WHEN fractional THEN 'fractional'
              WHEN owner_state = 'DE' THEN 'delaware_agent'
            END AS home_unknown_reason,
            home_unknown_reason IS NULL AS home_known
          FROM r
        ) TO '{OUT}' (FORMAT parquet)
    """)
    n, trusts = con.sql(f"SELECT count(*), count(*) FILTER (WHERE via_trust) FROM '{OUT}'").fetchall()[0]
    print(f"Wrote {OUT}: {n:,} aircraft, {trusts:,} registered via a trust.")
    if n < 100_000:
        sys.exit("Fewer rows than expected: check the registry file format.")


if __name__ == "__main__":
    main()
