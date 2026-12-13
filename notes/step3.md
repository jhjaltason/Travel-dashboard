> **Outdated.** The numbers in this note come from a version of the private jet filter with a bug (operator callsigns were never matched) and from one month only. For corrected numbers see [step4.md](step4.md). Corrected August 2024 total: 60,259 private jet flights (not 60,817).

# Step 3: finding where private jets come from when the origin is unknown

## What we tested
About 4 in 10 private jet arrivals at Nice, Paris Le Bourget and Geneva have no known departure airport. We tried two ways to fill this in, using August 2024:

1. **Home base:** for each aircraft (by `icao24`), find the airport it was at most often, counting all its known departures and arrivals in August. That airport's country becomes the guessed origin.
2. **Registration country:** read the country from the tail number prefix. `N` is the US, `G-` the UK, `HB-` Switzerland, `9H-` Malta, and so on.

We also tried **method 1b**, a fairer version of method 1: the aircraft's most frequent airport *other than the airport it is arriving at*.

No repo files were changed. The test script was in the scratchpad.

## Problem with method 1 as first defined
Method 1 filled 100% of the unknown flights, but only because the arrival being explained counts as one of the jet's own airport visits. For 40–45% of the unknown flights, the "home base" was just the arrival airport itself:

| Airport | Unknown arrivals | "Home base" = this same airport |
|---|---|---|
| Nice | 700 | 311 |
| Paris Le Bourget | 555 | 249 |
| Geneva | 421 | 168 |

That tells us nothing about where the jet came from. Method 1b fixes this.

## How much "unknown" drops
| Airport | Arrivals | Unknown before | Method 1 | Method 1b | Method 2 | 1b, then 2 |
|---|---|---|---|---|---|---|
| Nice | 1,741 | 700 (40.2%) | 0 | 34 (2.0%) | 2 (0.1%) | 1 (0.1%) |
| Paris Le Bourget | 1,490 | 555 (37.2%) | 0 | 35 (2.3%) | 4 (0.3%) | 2 (0.1%) |
| Geneva | 968 | 421 (43.5%) | 0 | 19 (2.0%) | 0 | 0 |

## How often each method guesses right
We checked each method on the 2,523 arrivals at these three airports whose origin we do know:

| Method | Right country |
|---|---|
| 1: home base, first rule | 37.9% |
| 1b: home base, not this airport | 43.2% |
| 2: registration country | 16.4% |

The 43.2% is a bit generous, because the known origin was itself one of the airports counted.

All three methods make "unknown" almost disappear, but none is a reliable guess of where a jet actually came from. Method 1b is the best of the three.

## Why registration country is weak
Business jets are often registered where the company is based or where the tax rules are good, not where the owner lives:
- Portugal (`CS-`) is mostly NetJets Europe.
- Malta (`9H-`) is mostly VistaJet.
- The Isle of Man and San Marino are popular low-tax registries.

Registration countries of the unknown-origin arrivals at the three airports together:

| Registered in | Arrivals |
|---|---|
| Portugal | 232 |
| Germany | 219 |
| United States | 209 |
| Malta | 195 |
| France | 164 |
| Austria | 116 |
| Luxembourg | 70 |
| Switzerland | 50 |
| Turkey | 25 |
| Czech Republic | 25 |
| Isle of Man | 24 |
| San Marino | 24 |
| Slovenia | 22 |
| Greece | 21 |
| Qatar | 18 |

## New top 10 countries
Known origins are kept. Only the unknown ones are filled in by the method.

### Method 1b (best)
- **Nice:** UK 20.0%, France 15.4%, Switzerland 10.8%, Spain 9.2%, Italy 7.8%, Germany 7.6%, Austria 3.1%, Turkey 2.9%, Netherlands 2.8%, Portugal 2.1%
- **Paris Le Bourget:** France 27.7%, UK 22.6%, Switzerland 8.5%, Spain 7.6%, Germany 7.1%, Italy 4.7%, Netherlands 3.3%, Belgium 2.3%, unknown 2.3%, Portugal 1.5%
- **Geneva:** France 31.0%, UK 16.7%, Spain 9.1%, Germany 7.7%, Italy 6.2%, Switzerland 5.9%, Austria 3.2%, Netherlands 2.4%, unknown 2.0%, Turkey 1.9%

### Method 1 (first rule)
The home country is inflated here, because many "home bases" are the arrival airport itself.
- **Nice:** France 30.4%, UK 17.2%, Switzerland 8.4%, Spain 7.7%, Italy 6.9%, Germany 6.4%, Austria 2.5%, Netherlands 2.4%, Turkey 2.4%, Belgium 1.8%
- **Paris Le Bourget:** France 39.2%, UK 18.6%, Switzerland 7.4%, Spain 7.0%, Germany 5.8%, Italy 4.4%, Netherlands 2.8%, Belgium 1.9%, Portugal 1.4%, Czech Republic 1.1%
- **Geneva:** France 26.4%, Switzerland 22.3%, UK 14.2%, Spain 7.4%, Germany 7.0%, Italy 4.8%, Austria 2.4%, Netherlands 2.1%, Turkey 1.9%, Belgium 1.5%

### Method 2 (registration)
- **Nice:** UK 11.9%, France 10.9%, Germany 10.7%, Switzerland 6.9%, Malta 6.2%, Italy 6.0%, Portugal 5.9%, Spain 5.9%, US 5.3%, Austria 5.2%
- **Paris Le Bourget:** France 25.4%, UK 14.5%, Germany 8.0%, Portugal 7.0%, US 5.7%, Switzerland 5.6%, Spain 5.0%, Italy 3.8%, Malta 3.1%, Austria 2.6%
- **Geneva:** France 18.8%, Germany 10.5%, UK 10.2%, Switzerland 7.5%, Portugal 7.3%, Malta 5.8%, Spain 5.4%, Austria 5.2%, Italy 4.1%, Luxembourg 3.5%

## Recommendation
- **Origin:** use the known origin when there is one. Otherwise use method 1b, labeled "estimated from home base", so viewers can tell real origins from guesses.
- **Registration:** don't use it to show where a jet came from. Show it as a separate "registered in" view.
- **More data:** home bases would be steadier with more than one month of data. A single month mixes up a jet's holiday stops with its true base.
