"""Private jet filter for OPDI flight lists, shared by every script in this repo.

A flight is a private jet flight when at least one of four signals matches,
and its operator is not on the exclude list:

  1. typecode  - its ICAO aircraft type is a business jet
                 (filters/business_jet_typecodes.csv)
  2. tail      - its callsign is its own registration (e.g. DEKFF for D-EKFF),
                 it is a jet (icao_aircraft_class L?J, so no propeller planes
                 or helicopters), and its type is unknown. Tail-number jets of a
                 KNOWN type are left to signals 1 and 4, because the others are
                 mostly airliners on ferry flights and military trainers.
  3. operator  - its operator is a business jet company
                 (filters/business_jet_operators.csv)
  4. vip_model - its model text names a VIP airliner, e.g. ACJ319 or 737 BBJ
                 (filters/vip_airliner_model_patterns.csv)

  Exclude: operator is an air ambulance, flight school, air force or other
           state operator (filters/not_private_operators.csv).

The operator is the callsign's 3-letter prefix when the callsign looks like
an operator code plus a number (NJE123, VJT45K), else OPDI's icao_operator.

Arrivals are counted on `ades`, the single airport OPDI says the flight landed
at. `ades_p` is only a list of other nearby candidates and is not used.
"""

from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
FILTERS = ROOT / "filters"


def sql_literal(text: str) -> str:
    return "'" + text.replace("'", "''") + "'"


def load_filter_tables(con: duckdb.DuckDBPyConnection) -> None:
    for name in (
        "business_jet_typecodes",
        "business_jet_operators",
        "not_private_operators",
        "vip_airliner_model_patterns",
    ):
        path = FILTERS / f"{name}.csv"
        con.execute(
            f"CREATE OR REPLACE TABLE {name} AS "
            f"SELECT * FROM read_csv(?, header = true, all_varchar = true)",
            [str(path)],
        )


def create_private_jet_view(con: duckdb.DuckDBPyConnection, flight_list: str) -> None:
    """Create view `flights` (every flight, with signals) and
    `private_jet_flights` (only private jet flights) from a flight list parquet
    path or glob."""
    load_filter_tables(con)
    con.execute(
        f"""
        CREATE OR REPLACE VIEW flights AS
        WITH raw AS (
          -- OPDI months differ: up to 2025-08 dates are TIMESTAMP and id is
          -- unsigned; from 2025-09 dates are text; from 2025-12 id is signed.
          -- Read by column name and make every month look the same.
          -- Some OPDI months hold exact copies of the same flight (2023-09 has
          -- 172,603 extra rows), so keep one row per id.
          SELECT DISTINCT ON (id) CAST(id AS VARCHAR) AS id, icao24, flt_id,
            CAST(dof AS TIMESTAMP) AS dof, adep, ades, adep_p, ades_p,
            registration, model, typecode, icao_aircraft_class, icao_operator,
            CAST(first_seen AS TIMESTAMP) AS first_seen,
            CAST(last_seen AS TIMESTAMP) AS last_seen, version
          FROM read_parquet({sql_literal(flight_list)}, union_by_name = true)
        ), base AS (
          SELECT *,
            trim(flt_id) AS callsign,
            replace(trim(flt_id), '-', '') = replace(registration, '-', '') AS tail_callsign,
            -- doubled braces: this is a Python f-string
            regexp_full_match(trim(flt_id), '[A-Z]{{3}}[0-9][0-9A-Z]{{0,3}}') AS operator_callsign
          FROM raw
        ), ops AS (
          SELECT *,
            CASE WHEN operator_callsign AND NOT coalesce(tail_callsign, false)
                 THEN left(callsign, 3) ELSE icao_operator END AS operator
          FROM base
        )
        SELECT *,
          typecode IN (SELECT typecode FROM business_jet_typecodes) AS sig_typecode,
          coalesce(tail_callsign, false)
            AND icao_aircraft_class LIKE 'L_J'
            AND typecode IS NULL AS sig_tail,
          (operator IN (SELECT code FROM business_jet_operators)
            OR icao_operator IN (SELECT code FROM business_jet_operators)) AS sig_operator,
          coalesce(EXISTS (SELECT 1 FROM vip_airliner_model_patterns p
                           WHERE contains(lower(model), lower(p.pattern))), false) AS sig_vip_model,
          coalesce(operator IN (SELECT code FROM not_private_operators)
            OR icao_operator IN (SELECT code FROM not_private_operators), false) AS excluded
        FROM ops
        """
    )
    con.execute(
        """
        CREATE OR REPLACE VIEW private_jet_flights AS
        SELECT * FROM flights
        WHERE (coalesce(sig_typecode, false) OR sig_tail
               OR coalesce(sig_operator, false) OR sig_vip_model)
          AND NOT excluded
        """
    )
