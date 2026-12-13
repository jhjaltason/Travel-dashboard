# Step 4: rolling home base for Europe, and the FAA business jet data for the US

## A. Europe: new home base and origin fields

### Which OPDI months are included
The download from last time had finished. I checked again before rebuilding:
- **Included:** every month from **January 2022 to September 2026** (57 months).
- **October 2026** is published but empty (0 rows), and later months don't exist yet.
- **Months with missing days**, which match OpenSky outages: Apr 2022 (29 of 30 days), Dec 2022 (27 of 31), Jan 2023 (27 of 31), Oct 2023 (27 of 31, plus 3 nearly empty days), Aug 2025 (29 of 31), Jan 2026 (21 of 31).

### What changed in `data/europe_private_jets.parquet`
- **`known_origin`** (and `known_origin_country`): only the real departure airport from OPDI. It stays empty when OPDI could not tell, and is never filled with a guess.
- **`home_base_estimated`** (and `home_base_estimated_country`): method 1b over a **rolling 12 months**. It's the airport the aircraft was at most often in the flight's month and the 11 months before, counting the known departure and arrival airports of all its flights, but never the airport this flight lands at. The data starts in January 2022, so flights in 2022 have a shorter window.
- **`registered_in`:** the country from the tail number prefix. It is only "where the jet is registered" and is not used as an origin.

All columns: `flight_id`, `date`, `known_origin`, `known_origin_country`, `arrival_airport`, `arrival_country`, `icao24`, `registration`, `typecode`, `operator`, `home_base_estimated`, `home_base_estimated_country`, `registered_in`.

### The numbers
- **Size:** 3,036,190 private jet flights (no duplicates), 1 January 2022 to 30 September 2026, 64 MB.
- **Known origin:** 58.2% of flights.
- **Known arrival airport:** 66.8%.
- **Estimated home base:** 99.7%.
- **Registration country:** 97.1%.
- **No origin at all** (neither known nor estimated): 0.3%.

Flights per year (same as before; the filter didn't change):

| Year | Private jet flights |
|---|---|
| 2022 | 681,903 |
| 2023 | 634,035 |
| 2024 | 643,460 |
| 2025 | 624,033 |
| 2026 (to Sep 30) | 452,759 |

### Is the 12-month home base a better guess of the origin?
We tested it on arrivals at Nice, Le Bourget and Geneva whose origin *is* known, counting how often the estimated home base is in the right country:

| | Arrivals with known origin | Home base right | Registration right |
|---|---|---|---|
| Aug 2024 | 2,575 | 37.3% | 16.1% |
| All other months | 141,581 | 38.5% | 17.7% |

The one-month home base from step 3 scored 43.2%. So the 12-month version is **steadier but not more accurate as a guess of the origin**. It shows where the jet usually lives, not where it was flying that month. Registration country stays much worse (16–18%).

### Unknown origins, August 2024
| Airport | Arrivals | Unknown origin | Still unknown with home base |
|---|---|---|---|
| Nice | 1,782 | 710 (39.8%) | 5 (0.3%) |
| Paris Le Bourget | 1,510 | 565 (37.4%) | 6 (0.4%) |
| Geneva | 976 | 418 (42.8%) | 1 (0.1%) |

### Top 10 origin countries (known origin, else estimated home base)
**August 2024**
- **Nice:** UK 22.2%, France 20.5%, Switzerland 9.3%, Italy 8.1%, Spain 7.4%, Germany 7.4%, Austria 3.3%, Netherlands 2.5%, Turkey 2.3%, Czech Republic 2.1%
- **Paris Le Bourget:** France 26.6%, UK 25.4%, Switzerland 12.3%, Germany 6.6%, Spain 6.0%, Italy 4.8%, Netherlands 2.5%, Belgium 2.0%, Portugal 1.4%, Austria 1.1%
- **Geneva:** France 38.7%, UK 18.0%, Germany 6.7%, Spain 6.6%, Italy 6.0%, Switzerland 5.0%, Austria 2.7%, Netherlands 1.9%, Turkey 1.6%, Belgium 1.4%

**January 2022 – September 2026**
- **Nice:** UK 22.5%, France 21.2%, Italy 10.3%, Switzerland 9.0%, Germany 7.2%, Spain 6.6%, Austria 2.7%, Belgium 2.3%, Netherlands 2.0%, Czech Republic 1.9%
- **Paris Le Bourget:** UK 23.5%, France 22.2%, Switzerland 14.8%, Italy 8.1%, Germany 6.8%, Spain 5.8%, Netherlands 2.2%, Belgium 1.9%, Portugal 1.5%, Austria 1.4%
- **Geneva:** France 33.1%, UK 19.3%, Italy 8.2%, Germany 6.6%, Switzerland 5.5%, Spain 5.4%, Netherlands 2.3%, Belgium 2.1%, Austria 2.0%, Czech Republic 1.7%

### Fixes made along the way
- **Callsign rule bug:** the "operator code + number" callsign check never matched, so the operator list and the exclude list only used OPDI's operator column. It's fixed. For August 2024: 60,259 private jet flights (was 60,817), and the exclude list now removes 1,905 (was 589). The top 20 airports are the same 20; Zürich moves from 6th to 9th because Rega ambulance flights are now removed. **`notes/step2.md` and `notes/step3.md` still have the old numbers.**
- **Duplicate flights in OPDI:** some months contain exact copies of the same flight (September 2023 has 172,603 extra rows). The build keeps one row per flight.
- **Three OPDI file layouts:** Jan 2022 – Aug 2025, Sep – Nov 2025 (dates stored as text), and Dec 2025 onward (id stored differently). The reader now handles all three.
- **2026 data:** from Dec 2025 the files carry an older method label (`v0.0.2`), and aircraft type is filled in less often (about 78% by Sep 2026, against about 87% before). 2026 is probably slightly undercounted.

## B. US: FAA TFMSC business jet data

### The file
`data/TFMSC-Report-99517.xls` is an HTML table saved as .xls (452 MB). It comes from the FAA's Traffic Flow Management System Counts (TFMSC), Airport view, filtered to Business Jet = Yes, for January 2022 to October 2026. It has 649,590 rows and one total line at the end.

`scripts/convert_faa.py` turns it into `data/faa_business_jets.parquet` (6.6 MB). Its sums match the report's own total line exactly: 13,229,701 departures, 13,227,242 arrivals and 26,456,943 operations.

### The columns in plain words
Each row is **one month, at one airport, for one kind of flight and one kind of operator**. The numbers count business jet flights only.

| Column | Meaning |
|---|---|
| `month` | The month (the report gives MM/YYYY; stored as the first day of the month). |
| `airport_code`, `airport_name` | The airport. US airports use FAA codes (TEB, VNY, 00C); foreign airports use 4-letter ICAO codes (CYYZ Toronto, MMTO Mexico City). |
| `flight_type` | Where the flight went. **Domestic:** both ends in the US. **US to Foreign:** leaving the US. **Foreign to US:** coming into the US. **Foreign:** flights at foreign airports that the FAA tracked but that are not to or from the US. |
| `user_class` | Who flew it, as the FAA classes the operator: **General Aviation** (private and corporate flights, 13.3 million operations), **Air Carrier** (6.2 million), **Air Taxi** (charter, 5.1 million), **Other** (1.3 million), **Military** (0.44 million), **Freight** (14). |
| `departures` | Business jet flights leaving this airport that month. |
| `arrivals` | Business jet flights landing at this airport that month. |
| `operations` | Departures plus arrivals. One flight is one departure at one airport and one arrival at another. |
| `departure_seats`, `arrival_seats` | Total seats on those flights, where the FAA knows them (78.6% of rows; about 9.7 seats per departure on average). |
| `avg_departure_seats`, `avg_arrival_seats` | Seats per flight. |

Columns I added:

| Column | Meaning |
|---|---|
| `airport_key` | One code per airport for the whole period. **Palm Beach International changed its code from PBI to DJT in July 2026**; both are stored as DJT. The list of code changes is `filters/faa_code_changes.csv`. |
| `is_us` | False for foreign airports (4-letter codes). This rule is right for 99.9% of traffic. |
| `city`, `state` | From OurAirports, for US airports. |

Things to keep in mind:
- **Domestic flights are counted at both ends.** Adding up operations across all airports counts each domestic flight twice: a departure at one airport and an arrival at another.
- **Military is included** (437,777 operations). We will probably want to leave it out for private travel.
- **Air Carrier is surprisingly large.** It is how the FAA labels the operator; the file doesn't say which companies are in it.

### Top 20 US airports by business jet operations, January 2022 – October 2026
"Abroad" means US to Foreign plus Foreign to US.

| # | Code | City | State | Operations | Domestic | Abroad | % abroad |
|---|---|---|---|---|---|---|---|
| 1 | TEB | Teterboro | NJ | 698,872 | 616,873 | 81,999 | 11.7% |
| 2 | DAL | Dallas (Love Field) | TX | 362,588 | 342,944 | 19,644 | 5.4% |
| 3 | DJT (PBI) | West Palm Beach | FL | 358,745 | 319,827 | 38,918 | 10.8% |
| 4 | HPN | White Plains | NY | 300,707 | 271,095 | 29,612 | 9.8% |
| 5 | VNY | Van Nuys | CA | 291,490 | 276,576 | 14,914 | 5.1% |
| 6 | IAD | Dulles (Washington) | VA | 291,162 | 274,514 | 16,648 | 5.7% |
| 7 | LAS | Las Vegas | NV | 286,783 | 271,373 | 15,410 | 5.4% |
| 8 | OPF | Miami (Opa-locka) | FL | 266,575 | 208,977 | 57,598 | 21.6% |
| 9 | SDL | Scottsdale | AZ | 254,010 | 238,092 | 15,918 | 6.3% |
| 10 | HOU | Houston (Hobby) | TX | 252,722 | 220,232 | 32,490 | 12.9% |
| 11 | APF | Naples | FL | 230,290 | 215,731 | 14,559 | 6.3% |
| 12 | PDK | Atlanta (Peachtree-DeKalb) | GA | 215,786 | 209,064 | 6,722 | 3.1% |
| 13 | APA | Denver (Centennial) | CO | 209,981 | 202,116 | 7,865 | 3.7% |
| 14 | MDW | Chicago (Midway) | IL | 209,342 | 201,231 | 8,111 | 3.9% |
| 15 | AUS | Austin | TX | 203,749 | 192,662 | 11,087 | 5.4% |
| 16 | SNA | Santa Ana (Orange County) | CA | 201,561 | 196,972 | 4,589 | 2.3% |
| 17 | BNA | Nashville | TN | 199,892 | 192,841 | 7,051 | 3.5% |
| 18 | BED | Bedford (Boston area) | MA | 181,187 | 166,463 | 14,724 | 8.1% |
| 19 | FLL | Fort Lauderdale | FL | 172,249 | 129,322 | 42,927 | 24.9% |
| 20 | SJC | San Jose | CA | 158,857 | 150,386 | 8,471 | 5.3% |

All US airports together: 23,890,377 operations, of which 22,676,792 are domestic and 1,208,804 abroad (about 5%).

Teterboro has by far the most business jet traffic, about twice the next airport. The airports with the most traffic abroad are in Florida: Fort Lauderdale (24.9%) and Miami Opa-locka (21.6%), mostly to and from the Caribbean and Latin America. Teterboro (11.7%), Houston Hobby (12.9%), Palm Beach (10.8%) and White Plains (9.8%) also have a lot of international traffic.

### Monthly pattern for the top 5
Average operations per calendar month, 2022–2025:

| Month | Teterboro | Dallas | Palm Beach | White Plains | Van Nuys |
|---|---|---|---|---|---|
| Jan | 10,087 | 5,894 | 8,822 | 4,656 | 5,021 |
| Feb | 10,443 | 5,714 | 8,431 | 4,574 | 5,171 |
| Mar | 11,949 | 6,324 | 9,302 | 4,854 | 5,380 |
| Apr | 12,227 | 6,281 | 8,110 | 5,121 | 5,309 |
| May | 13,232 | 6,445 | 6,608 | 5,803 | 5,489 |
| Jun | 12,026 | 5,933 | 4,052 | 5,261 | 4,845 |
| Jul | 9,303 | 5,398 | 3,252 | 5,025 | 4,710 |
| Aug | 9,415 | 5,625 | 3,384 | 4,872 | 4,866 |
| Sep | 13,816 | 6,544 | 3,702 | 5,234 | 5,186 |
| Oct | 13,728 | 6,995 | 5,519 | 5,399 | 5,278 |
| Nov | 13,342 | 6,656 | 7,262 | 5,540 | 5,120 |
| Dec | 13,354 | 6,371 | 7,629 | 5,389 | 4,794 |

What the pattern shows:
- **Palm Beach is a winter destination.** It is busiest from December to April (about 8,000–9,300 a month) and quietest in July and August (about 3,300), almost a third of its peak.
- **Teterboro (New York) dips in summer and in January–February.** It is busiest in May and from September to December (about 13,000–13,800). Its July and August low (about 9,300) fits wealthy New Yorkers being away in summer, and the Palm Beach peak fits New Yorkers going south for the winter.
- **Dallas, White Plains and Van Nuys are steady all year.** They vary by only about ±10–15%, with small autumn peaks.

Operations per year, top 5 (2026 = January–October only):

| Year | Teterboro | Dallas | Palm Beach | White Plains | Van Nuys |
|---|---|---|---|---|---|
| 2022 | 140,395 | 74,176 | 84,437 | 63,451 | 67,926 |
| 2023 | 142,208 | 71,779 | 78,308 | 57,125 | 62,675 |
| 2024 | 143,706 | 73,854 | 77,442 | 59,485 | 60,989 |
| 2025 | 145,367 | 76,902 | 64,104 | 66,842 | 53,078 |
| 2026 (Jan–Oct) | 127,196 | 65,877 | 54,454 | 53,804 | 46,822 |

- **Teterboro** grows a little every year. Its October 2026 (15,100) is the highest month in the data.
- **Palm Beach** fell from 84,437 (2022) to 64,104 (2025).
- **Van Nuys** fell from 67,926 to 53,078, with especially weak months in January 2025 (3,700), December 2025 (3,500) and January 2026 (3,000). The data doesn't say why.

The monthly numbers for every month from January 2022 to October 2026 are printed by the queries in this step and can be rebuilt from `data/faa_business_jets.parquet`.

## Files
- **Changed:** `scripts/build_europe.py` (rolling home base, new fields), `scripts/private_jets.py` (fixes).
- **New:** `scripts/convert_faa.py`, `filters/faa_code_changes.csv`, `filters/registration_prefixes.csv`, `notes/step4.md`.
- **Data:** `data/europe_private_jets.parquet` and `data/faa_business_jets.parquet` are git-ignored, like the other Parquet files. The FAA source file `data/TFMSC-Report-99517.xls` (452 MB) is not ignored yet, because `.gitignore` only covers `*.parquet` and `*.csv`.
- Nothing has been committed.
