# Field Health Dashboard: project notes

This document accompanies the dashboard page. It describes the page, the
datasets behind it, how each part of the page works, what the current data show,
and how Ben Shneiderman's published design principles shaped the page.
[README.md](README.md) says how to build the page and where the data and the
output live. [GUIDE.md](GUIDE.md) describes the page, the scoring method and the
limits in full.

## Overview

The Field Health Dashboard is one self-contained HTML file, built from a
grower's farm data by the `field-health-dashboard` skill. It is not a Dash or
Streamlit app and needs no server: the data, the chart library (Plotly) and
every field shape are inside the file, which opens from a double-click.

The page covers every farm at once, and a farm filter narrows it to one farm.
The current build holds two farms in Iowa and Illinois with 20 fields and 22,409
acres. For each field the page gives:

- a **Field Health Score** from 0 to 100, made up of eight indicators of soil,
  weather, crop rotation and terrain;
- a **Conservation Priority Score** from 0 to 100, counting the reasons to spend
  conservation effort on that field first;
- three **canopy measures** from satellite NDVI;
- the **issues** flagged on the field, each with the evidence, a suggested
  response and the decision that is left with the grower.

## Datasets

The build reads the data that the my-farm-advisor data pipeline has already
downloaded and derived for each farm. Nothing in this folder is data. Every
dataset below covers all 20 fields of the current build; a farm that lacks one
of the five farm inputs (boundaries, soil summary, weather, crop rotation,
terrain summary) is skipped and named on the page.

| Data | Source | Years | Used for |
|---|---|---|---|
| Field boundaries | USDA NASS Crop Sequence Boundaries, through the FIBOA `us-usda-cropland` collection | 2025 | Field outlines, acreage, state, county, and the crop carried by the boundary record |
| Soil | USDA NRCS Soil Survey (SSURGO), weighted by each map unit's share of the field | — | Plant-available water storage, organic matter, pH, drainage class, texture, erosion risk |
| Crop history | USDA NASS Cropland Data Layer | 2019 to 2023 | Crop sequence and repeated crops |
| Weather | NASA POWER, daily values at each field | 2021 to 2025 | Rain, hot days, temperature, growing degree days |
| Terrain | USGS 3DEP one-metre elevation (The National Map) | — | Median slope and elevation |
| Canopy | Landsat 8 and 9 (collection 2, level 2) and Sentinel-2 (level 2A) scenes from Microsoft Planetary Computer | 2021 to 2025 | Peak NDVI, canopy against peers, canopy unevenness |
| Map background | CARTO and OpenStreetMap | Fetched while the page is open | Basemap of the map |

The satellite manifests list 1,548 scenes for the 20 fields: 439 from Landsat 8,
309 from Landsat 9, 333 from Sentinel-2A, 390 from Sentinel-2B and 77 from
Sentinel-2C, dated from 1 March 2021 to 23 November 2025. The build uses 1,515 of
them and leaves out 33 that hold fewer than ten valid pixels.

## How the Field Health Score is calculated

The Field Health Score is the soil health and sustainability metric of the
dashboard. It is the sum of the points a field earns on eight indicators, 100
points in total:

| Indicator | Points | Measured from |
|---|---|---|
| Plant-available water storage | 25 | SSURGO soil |
| Organic matter | 10 | SSURGO soil |
| Soil pH | 10 | SSURGO soil |
| Drainage class | 10 | SSURGO soil |
| Heat stress (days above 32 °C, May to September) | 10 | NASA POWER |
| Growing-season rain (May to September) | 10 | NASA POWER |
| Crop rotation (longest run of one crop) | 15 | Cropland Data Layer |
| Slope (median slope inside the field) | 10 | USGS 3DEP |

Each indicator has fixed thresholds. For example, a soil that holds 8 inches
or more of plant-available water earns all 25 points, one with 6 to under
8 inches earns 20, and one with under 3 inches earns 3. The full thresholds are
in the Method section of the page and in [GUIDE.md](GUIDE.md#field-health-score).
The four soil indicators together are worth 55 points, and the "Soil health" card
shows the share of them that the fields in focus have earned.

Worked example from the current build, for field ia-f4 in Butler County, Iowa:

| Indicator | Measured value | Points earned |
|---|---|---|
| Water storage | 2.8 in (under 3 in earns 3) | 3 of 25 |
| Organic matter | 3.64% (3% or more earns 10) | 10 of 10 |
| Soil pH | 6.30 (6.0 to 7.2 earns 10) | 10 of 10 |
| Drainage | Somewhat poorly drained (earns 5) | 5 of 10 |
| Heat stress | 16 hot days a season (16 to 25 earns 6) | 6 of 10 |
| Growing-season rain | 491 mm (350 to 550 mm earns 10) | 10 of 10 |
| Crop rotation | Corn three years in a row (earns 4) | 4 of 15 |
| Slope | 3.8% (over 2% to 5% earns 8) | 8 of 10 |
| **Field Health Score** | | **56 of 100** |

A score of 56 falls in the **Watch** band. The bands are Excellent (85 and
above), Good (70 to 84), Watch (55 to 69) and Act Now (below 55), coloured with
four classes of ColorBrewer's Red-Yellow-Green scheme. ColorBrewer does not
class this scheme as safe for readers with colour-vision deficiency, so colour
is never the only sign of a band: the score is written on each ranking bar, on
each treemap tile and in the table, and the legend gives the score range of each
band.

The page also states two related measures.

- **Sustainability indicators.** Six yes-or-no tests, each defined by points the
  score already assigns, so they add no thresholds of their own: a diversified
  rotation (all 15 rotation points), organic matter of 2% or more (7 of 10
  points), water storage of 6 in or more (20 of 25 points), soil that drains well
  or moderately well (8 of 10 points), a median slope of 5% or less (8 of 10
  points) and 15 or fewer hot days (8 of 10 points). The tiles above the ranking
  chart show how many fields in focus meet each one, and clicking a tile keeps
  only the fields that meet it.
- **Conservation Priority Score.** Points for reasons to work on a field first:
  slope (up to 35), poor drainage (up to 25), a repeated crop (up to 20), low
  organic matter (up to 10) and low water storage (up to 10). Higher means more
  need. Field ia-f4 scores 55 on it: 20 for three years of corn, 15 for somewhat
  poorly drained soil, 10 for a slope between 2% and 5% and 10 for under 4 in of
  water storage.

The thresholds are rules of thumb written in `src/scoring.py`. They are not
fitted to yield data and should be reviewed with a local agronomist before they
guide spending.

## The dashboard

The page is read in three steps, named in a strip under the title: overview
first, zoom and filter, then details on demand. A filter bar stays at the top of
the window while the page scrolls.

| Part | What it shows |
|---|---|
| Filter bar | Farm buttons (All farms, Iowa, Illinois), health-band chips, a status line with the number of fields in focus, their acreage and average score, the active filters as tags, and Back, Reset filters and Download CSV |
| Step 1: Overview | Six cards: fields in focus and their acreage; Field Health Score; soil health as a share of the 55 soil points; peak NDVI and its comparison with same-crop peers; season rain; hot days per season. Six sustainability tiles. A ranking chart of the Field Health Score, lowest first. A treemap of acreage by farm and field. A written list, "What the data says" |
| Step 2, Zoom: Where the fields are | A map with one dot per field, sized by acreage, zoom buttons and three backgrounds. Zooming in replaces the dots with the field outlines (level 10) and then with the field names inside the outlines (level 12). Below it, "Crop sequence by year" aligns the crop record of every field on the same years |
| Step 2, Filter: Compare and brush | Quick filters for common issues, and a scatter chart of the fields on two chosen measures. A box drawn on the chart keeps only the fields inside it |
| Relate: Canopy vigour from satellite | NDVI through the year for every scene, peak NDVI by crop, and a heat map of peak NDVI by field and year |
| History: Rain, temperature and heat accumulation | Monthly rain and mean temperature for the average year or one chosen year, and cumulative growing degree days |
| Relate: Which conditions travel together | A scatterplot matrix of seven measures, and a bar chart of Pearson's correlation between a chosen measure and the others |
| Explain: What makes up each score | Stacked bars of the points each indicator adds to a field's score, and of the factors that add to the Conservation Priority Score |
| Decide: Actions to consider | One card for each issue, listing the fields concerned, a suggested response and the decision left with the grower |
| Method: How the scores are calculated | The thresholds of both scores, weight controls for the eight indicators, and three sets of weights |
| Step 3: All fields in focus | A table of every field in focus with its score, points and canopy measures, sortable by any column |
| Field details | A panel beside the charts that opens when a field is selected anywhere on the page: its identity, score and band, points and measured values, soil and site details, canopy measures, Conservation Priority Score and flagged issues |

A field is **in focus** when it passes the farm filter, the band chips, the
quick filter and the box on the scatter chart. The cards, tiles, charts, action
cards and table all show the same set of fields in focus, and the fields that
fail a filter stay visible in grey. Resting on a dot, bar, tile or field shows
its details, and clicking it selects the field.

The map keeps a plain background inside the file, so the fields are still drawn
when the computer has no internet connection and no basemap can be loaded.

## What the data show

These figures come from a build on 10 December 2026 for the two current farms.
A new build prints its own findings, which are the numbers to quote if the data
change.

### Scores and bands

- Field Health Scores run from 56 to 86 and average 79 across the 20 fields.
- Four fields are Excellent (il-f8 and il-f9 with 86, ia-f2 and ia-f5 with 85),
  15 are Good, one is on Watch (ia-f4 with 56) and none is rated Act Now.
- The fields earn 1,577 of the 2,000 points possible, including 802 of the 1,100
  soil points (73%).

### Healthier fields and fields at risk

- The healthiest fields are il-f8 and il-f9 in McLean County, Illinois (86 each)
  and ia-f2 in Woodbury County, Iowa (85). The first three on the list share an
  average of 6.4 in of plant-available water storage, a corn-soybean rotation
  with no repeated crop, and soil that drains well or moderately well.
- ia-f4 in Butler County, Iowa, is the only field below Good. It loses 22 of 25
  points on water storage (the soil holds 2.8 in), 11 of 15 on rotation (corn
  three years in a row) and 5 of 10 on drainage (somewhat poorly drained soil).
- 14 of the 20 fields carry a high-priority flag on at least one indicator. By
  the score's thresholds the most widespread issues are low water storage
  (17 fields), heat stress (15 fields) and slow drainage (6 fields). Five fields
  are flagged for steep ground and three carry a note on an uneven canopy.

### How conditions vary

- Between the farms. Illinois (10 fields, 10,511 acres) averages a Field Health
  Score of 80 and Iowa (10 fields, 11,898 acres) 78. Illinois fields are flatter
  (median slopes 1.3% to 2.1%, against 1.9% to 14.1% in Iowa) and cooler (14 to
  22 hot days a season, against 16 to 38), but hold less water (4.0 in of water
  storage on average, against 6.0 in). Illinois is 2 points ahead of Iowa: slope
  adds 3 points, heat stress 2 and rotation 1, against 5 points lost on water
  storage.
- Across all fields. Water storage ranges from 2.8 to 10.3 in. Nine fields are
  on moderately well drained soil, five on somewhat poorly drained soil, four on
  well drained soil, one on somewhat excessively drained soil (ia-f3) and one on
  very poorly drained soil (ia-f6). Every field earns full points for pH and
  for growing-season rain.
- Where points are lost. Of the 423 points the fields do not earn, 234 (55%) are
  lost on water storage, 82 (19%) on heat stress, 55 (13%) on drainage, 32 (8%)
  on slope, 11 (3%) on rotation and 9 (2%) on organic matter.
- Sustainability tests met, out of 20 fields: organic matter on 20, a
  diversified rotation on 19, erosion control on 15, drainage on 13, heat
  exposure on 5 and water storage on 3.

### Trends over the seasons

- The average peak canopy NDVI was 0.86 in 2021, 0.77 in 2022, 0.88 in 2023,
  0.83 in 2024 and 0.80 in 2025. The season matters more than the crop here: the
  mean peaks are 0.84 for corn and 0.83 for soybeans.
- Rain from May to September, averaged over the fields, was 497 mm in 2021,
  403 mm in 2022, 382 mm in 2023, 498 mm in 2024 and 502 mm in 2025. The mean
  temperature for those months was 21.5, 21.6, 21.9, 21.6 and 21.4 °C.
- Measured against fields that grew the same crop in the same year, ia-f2
  (+10%) and il-f1 (+4%) grew the most vigorous canopies and il-f5 (−6%) and
  il-f4 (−5%) the least vigorous.

### Decisions the dashboard can inform

The page suggests a response for every issue and leaves the decision with the
grower. In the current data:

- **Where to spend conservation effort first.** The Conservation Priority Score
  runs from 13 to 55. The highest are ia-f4 (55), ia-f6 (40), ia-f2 and il-f5
  (35 each), ia-f7 (33) and ia-f8 (30).
- **Dry ground.** On the 17 fields with low water storage the page suggests
  drought-tolerant hybrids, residue left in place and more organic matter, and
  asks whether some fields should move to more drought-tolerant crops.
- **Heat.** On the 15 fields flagged for heat stress it suggests hybrids rated
  for heat and earlier planting, and asks the grower to check that maturity
  choices and planting dates still suit the number of hot days.
- **Wet ground.** On the six fields with slow drainage, among them ia-f6 on very
  poorly drained soil, it suggests better outlets or tile drainage and split
  nitrogen applications, to be weighed against the yield lost in wet years.
- **Erosion.** On steep ground it suggests reduced tillage, contour farming and
  grassed waterways on the steepest parts, and asks whether erosion controls or
  taking that ground out of row crops is the better choice.
- **Rotation.** On ia-f4 it suggests returning to a corn-soybean rotation where
  the lease and the market allow.
- **Uneven canopies.** On the three fields with an uneven canopy (ia-f7, il-f4
  and il-f3) it suggests finding the cause with a walk-through or zone soil
  samples before treating the whole field.

### The most important variables

- **Water storage** carries the most weight (25 points) and accounts for 55%
  of all the points lost, so it separates the fields more than any other
  indicator.
- **Heat stress and drainage** follow, with 19% and 13% of the points lost.
- Across the 20 fields, canopy vigour relative to same-crop peers moves most
  closely with median slope (r = +0.55) and water storage (r = +0.53), and fields
  with a more even canopy reach a higher peak relative to their peers
  (r = −0.68 between relative peak and within-field NDVI variability). With 20
  fields these are associations, not proof of cause.

## Design principles from Ben Shneiderman

The page was designed around principles that Ben Shneiderman published while at
the University of Maryland, and the page footer says so. Each is listed here
with the part of the page that applies it.

| Principle | Source | Where the page applies it |
|---|---|---|
| Visual information-seeking mantra: overview first, zoom and filter, then details on demand | Shneiderman, 1996, [The Eyes Have It: A Task by Data Type Taxonomy for Information Visualizations](https://www.cs.umd.edu/~ben/papers/Shneiderman1996eyes.pdf) | The three-step strip under the title and the steps themselves: Step 1 Overview, Step 2 Zoom and Filter, Step 3 Details on demand |
| Task by data type taxonomy | The same paper | The section names Relate and History are two of the task names in the taxonomy |
| Dynamic query filters, starfield displays and tight coupling | Ahlberg and Shneiderman, 1994, [Visual Information Seeking: Tight Coupling of Dynamic Query Filters with Starfield Displays](http://www.cs.umd.edu/hcil/trs/93-14/93-14.html) | The farm buttons, band chips and quick filters change every view at once, and the status line gives the count of fields in focus immediately. The scatter chart is the starfield display: points on two chosen measures, with zooming, a box selection and details when a point is selected |
| Treemaps | [HCIL Treemap project](https://www.cs.umd.edu/hcil/treemap/), first designed by Shneiderman in the 1990s | Acreage by farm and field: the area of a tile is the field's acreage and its colour is its health band |
| One-screen overview, semantic zooming and filters | [HCIL LifeLines project](https://www.cs.umd.edu/hcil/lifelines/), Plaisant et al. | The cards, tiles and ranking chart give an overview of every field in focus. The map is a semantic zoom: a field is a dot at a wide view, then its outline, then a named outline |
| Aligned event sequences | [HCIL EventFlow project](https://www.cs.umd.edu/hcil/eventflow/) | Crop sequence by year places every field on one row with the years in columns, so a repeated crop is seen at once |
| The Eight Golden Rules of Interface Design | Shneiderman, [The Eight Golden Rules](https://www.cs.umd.edu/~ben/goldenrules.html) | See the table below |
| Human-Centered AI: high levels of automation with people kept in control | Shneiderman, 2020, [Human-Centered Artificial Intelligence: Reliable, Safe and Trustworthy](https://hcil.umd.edu/human-centered-ai/), and his book *Human-Centered AI* (Oxford University Press, 2022) | The page suggests a response for each issue and ends it with the decision left to the grower. The thresholds are printed in the Method section, and the reader can change the weights |

The Eight Golden Rules are applied as follows.

| Rule | Where the page follows it |
|---|---|
| Strive for consistency | Each farm and each health band keeps one colour in every chart, and the fields are ordered by score in the ranking chart and in the stacked bars |
| Seek universal usability | Every control can be reached with the Tab key and worked from the keyboard. Each band is named with its score range, and the score is written on the bars, tiles and table, so colour is not the only sign. Each chart has a caption that says how to read it. The map works without an internet connection |
| Offer informative feedback | The status line reports the fields in focus, their acreage and average score after every change, active filters appear as tags, and pressed buttons show their state |
| Design dialogs to yield closure | A filter change ends with a visible result: the tags name what is active, the table lists the fields that remain, and Back or Reset filters ends the task |
| Prevent errors | The last indicator that is still switched on cannot be switched off, and a farm with no field in focus is labelled "filtered out" on the map instead of disappearing |
| Permit easy reversal of actions | Back undoes the last change, each tag has an `×`, clicking the active quick filter again switches it off, and double-clicking the scatter chart clears its zoom and box |
| Keep users in control | The page moves no view and changes no filter by itself. The reader chooses the farm, the bands, the filters, the measures, the weights and the basemap, and every decision stays with the grower |
| Reduce short-term memory load | The filter bar with its tags stays at the top of the window, the selected field's profile stays open beside the charts, and legends and names are written on the charts |

The four band colours come from ColorBrewer's Red-Yellow-Green scheme, as the
earlier assignment asked.

## How AI was used

An AI coding agent (OpenCode, with a GLM language model from Z.ai served through
OpenRouter) did the implementation under the author's direction.

1. **Code.** The agent wrote the build script, the page script, the page template
   and the text of the written findings that the build generates.
2. **Design.** The agent proposed the layout and the interactions and applied
   Shneiderman's principles to them, checking each one against its source, which
   are linked above.
3. **Testing.** The agent opened the built page in a browser through Playwright
   and clicked through its controls, online and with every network request
   blocked. This is how it found and fixed a map that stayed blank when the file
   was opened without a connection.
4. **Documentation.** The agent drafted this document, the README and the guide
   from the code and from a real build.

The agent did not create or change any farm data, and the scores are computed
by the build from the data sources listed above. The thresholds in
`src/scoring.py` are the author's rules of thumb, not values fitted to data.

## Files in this skill

| File | Purpose |
|---|---|
| `src/build_dashboard.py` | Loads the farms, scores the fields, writes the data bundle, the HTML page and the CSV |
| `src/scoring.py` | Thresholds of the Field Health Score, the Conservation Priority Score and the flagged issues |
| `src/loaders.py` | Reads the farm tables, the boundary file and the NDVI scenes from the runtime |
| `src/dashboard_template.html` | The page shell: layout, styles and the places the build fills |
| `src/dashboard_app.js` | The page script: draws every chart from the data bundle and handles the filters |
| `requirements.txt` | Python packages the build needs, with the versions tested |
| `README.md` | How to run the skill, where the data lives, dependencies |
| `GUIDE.md` | Full guide to the page, the scoring method and the limits |
| `examples/README.md` | Quick start |
| `AGENTS.md` | Notes for anyone changing the skill |

The dashboard file and the CSV are written to the runtime folder when the skill
runs and are not kept in the repository.
