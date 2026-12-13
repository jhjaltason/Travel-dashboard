# Step 6: improvements

Run with `malloyyo dashboard dev --port 4173` and open http://localhost:4173. Not published, not committed.

## What changed

1. **Rising destinations: new rule.** Growth from 2024 to 2025 (two normal years), at least +10%, at least 500 arrivals in 2024 and in 2025.
   - US only: 2026 so far must not be down against the same months of 2025.
   - Europe skips the 2026 check, because Europe 2026 is likely undercounted.
   - No asterisks.
   - The rule lives in the model (`rising_destinations` view, new measures `arrivals_2024` and `growth_2024_2025`), so an AI uses the same one.
   - Result, Europe (7): French Alps +35%, Ibiza +35%, Sicily +33%, Deauville +20%, Marbella & Costa del Sol +19%, Tuscany +15%, Antalya +14%.
   - Result, US (only 3 pass): Stuart & Vero Beach +25%, Fort Lauderdale +11%, Charleston (SC) +10%.
   - The destination page now also shows 2024→2025 growth.
2. **Season calendar colors.** One shared color scale per region (Europe or US), on a log scale.
   - Bigger destinations are darker overall, and a small destination never looks as busy as a big one. Example: Provence at its July peak is still lighter than Côte d'Azur in its quietest month.
   - Each row's own seasons stay visible, and the peak month keeps its bold frame.
   - Trade-off: Côte d'Azur is dark all year, so its summer peak shows mostly through the frame.
3. **Orlando** is now business (`filters/metro_areas.csv`). Las Vegas stays leisure.
4. **Italy:**
   - Olbia is now "Sardinia (Costa Smeralda)", leisure.
   - Naples and Salerno are now "Amalfi Coast & Capri", leisure. Capri has no airport; its jets land at Naples or Salerno.
   - Lake Como has no airport with private jet traffic. Jets land at Milan (Linate, Malpensa, Bergamo, 50–56 km away) or Lugano (23 km). The season calendar now notes this under the Europe tab.
5. **Top routes** now have a small bar showing each route's size compared with the biggest route.
6. **Small airfields.** Airports not in `filters/metro_areas.csv` now follow this rule (in `storage.malloy`):
   - within 25 km of a listed airport: join its metro area (for example RAF Odiham, shown before as "Hook", now counts under London);
   - busy enough to stand alone (500+ arrivals a year in Europe, 3,000+ in the US): their own business metro area (for example Nuremberg; Reno, NV);
   - small, but within 50 km of a listed airport: join the nearest metro area;
   - otherwise: left out of destinations and client areas.

   Effect on typical arrivals per year:

   | | Listed in the CSV | Grouped into a nearby metro | Own metro area | Left out |
   |---|---|---|---|---|
   | Europe | 155 airports, 76% | 90 airports, 2% | 60 airports, 13% | 651 airports, 9% |
   | US | 148 airports, 56% | 350 airports, 5% | 99 airports, 15% | 3,170 airports, 24% |

   - The US loses more because the FAA data covers thousands of small airfields. Adding airports to the CSV brings them back.
   - Origin countries on the destination page now come from the airport itself, so flights from left-out airfields still count for their country.
7. **notes/step2.md and notes/step3.md** now start with a line saying they are outdated, pointing to step4.md and giving the corrected August 2024 total (60,259 private jet flights).

## Problems and things to know

- **Not checked in a real browser.** I checked both pages by rendering them with real query results. Please look at the colors and the route bars.
- **Fixed thresholds.** The grouping distances (25 km, 50 km) and the traffic thresholds are fixed numbers in `storage.malloy`. A small airfield next to a leisure metro joins it as leisure. That is fine for places like Nice, but worth checking for any metro area that grew unexpectedly.
- **Only 3 US rising destinations** pass +10% from 2024 to 2025. US business jet traffic grew only about 4% overall that year.
