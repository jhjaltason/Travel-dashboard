> **Outdated.** The numbers in this note come from a version of the private jet filter with a bug (operator callsigns were never matched) and from one month only. For corrected numbers see [step4.md](step4.md). Corrected August 2024 total: 60,259 private jet flights (not 60,817).

For private jet arrivals with unknown origin, test two ways to find where the jet comes from:
1. Home base: for each aircraft (registration or icao24), find the airport it is most often at, using all its known departures and arrivals in August 2024.
2. Registration country from the registration prefix (N = US, G = UK, etc.).
For Nice, Paris Le Bourget and Geneva, show how much "unknown" drops with each method, and the new top 10 home base countries. Do not change any files yet.First, write your full answer from the home base test to notes/step3.md in plain words, with all the numbers.

Then, while I wait for the FAA file:
1. Download all OPDI flight list months from January 2022 to the latest available month with scripts/download_data.sh. Tell me if any month is missing.
2. Run the private jet filter on all months, and add home base and registration country for each aircraft, using the method that worked best in the home base test.
3. Save one smaller file, data/europe_private_jets.parquet, with only the private jet flights and the columns we need for the dashboard (date, departure airport, arrival airport, aircraft, home base, registration country).
4. Tell me how many private jet flights there are per year, and the top 10 destinations for the whole period.
Do not build the dashboard yet. Do not commit the big parquet files.