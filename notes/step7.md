# Step 7: shared colours, client tabs, Americans in Europe

Your message was cut off in the middle of point 5b ("Save it in data/ and…"). Everything I could read is done. The rest is my own choice and is listed at the bottom.

## Main page (still three sections)
- **Heading:** "Where private jets land, month by month". Subtitle: "Private jet arrivals at the 15 biggest leisure destinations. Darker = more arrivals."
- **Season calendar.** No changes besides the colours (see below).
- **Where clients come from** now has three tabs. Each tab shows one map and one short list.
  - **Europeans:** the old Europe map and top routes, under the heading "Where European clients come from".
  - **Americans:**
    - A US map of all 134 metro areas, sized by business jet departures (FAA).
    - A top-10 list of home bases, with your label.
    - Under the list, "Who flies abroad, and when": the top 5 metro areas by FAA "US to Foreign" departures, each with a 12-month colour strip, plus the note that abroad includes Canada, Mexico and the Caribbean. The top 5 are New York, Miami, Fort Lauderdale, Palm Beach and Houston.
  - **Americans in Europe:** see below.
- **Rising destinations.** Unchanged.

## One colour scale
- Each region has one green scale, from almost white to very dark green (the ColorBrewer "Greens" steps). It is a log scale.
- It runs from the busiest month of any metro area in the region (typical year) down to 1/500 of that.
  - Europe: about 10 to 4.9k arrivals a month.
  - US: about 25 to 12.5k arrivals a month.
- The season calendar and the destination calendar both use this scale, so the same number gets the same colour on every page.
  - Example: Provence in July, about 220 arrivals, has the same colour on both pages.
- The peak month keeps its frame. The legend on the main page shows the real numbers at both ends. The legend text on the detail page now says it uses the same scale as the season calendar.
- The darkest green belongs to the busiest business metro area (London; New York in the US). So the Côte d'Azur peak is one step lighter than the darkest colour.

## Americans in Europe
- **Visiting US jets:** jets with a US registration (N-number) that were seen in Europe in at most 3 months of a year.
  - That is about 1,600 jets a year, which fly about 12,500 flights a year in Europe.
  - N jets that fly in Europe most of the year are left out (often European owners using a US trust).
- **FAA aircraft registry:** the FAA Releasable Aircraft Database (public, no login).
  - The download is saved in `data/faa_registry/` (zip plus text files, about 600 MB, kept out of git).
  - `scripts/convert_faa_registry.py` downloads it if missing and writes `data/faa_registry.parquet`: N-number, owner city, state and flags. Owner names and street addresses are not kept.
- **Owner home:** found for about half of the visiting jets. The rest:
  - registered through a trust (Bank of Utah, Wilmington Trust, …);
  - registered to an operator (NetJets, Flexjet, …) or a fractional owner;
  - registered to a company with a Delaware address (usually just a registered agent);
  - no address;
  - no longer on the registry (sold or de-registered since).
- **Map:** owner home areas with at least one visiting jet a year. A town within 80 km of a listed US metro area counts toward that metro area.
  - Top home areas: New York, Los Angeles, Dallas–Fort Worth, Orange County, Palm Beach, San Francisco Bay Area, Chicago.
- **List:** top 10 European destinations of visiting US jets, with peak month. In order: London, Shannon, Paris, Côte d'Azur, Milan, Reykjavík, Rome, Dublin, Madrid, Zürich.
  - A note says that Shannon and Reykjavík are mostly refuelling stops.
- **Caveat:** the registry shows today's owner, while the flights are from 2022–2026.

## What I assumed (because the message was cut off)
- The tab shows a map of where the owners live and a list of where they go in Europe.
- Trusts, operators and Delaware addresses count as "home unknown" and are not on the map.
- The cut-off point may also have asked for something else, such as a destination-page section or a different threshold. Tell me and I'll add it.

## Checked
- `malloyyo lint` passes.
- The dev server runs on port 4173.
- I rendered all three client tabs and two detail pages (Provence, Aspen) with real data; there were no errors.
- I did not check the pages in a real browser.
