# Row Crop Intelligence Dashboard: Supplementary Dashboard Info

This document accompanies the dashboard page. It is the project write-up: the
overview, the datasets behind the page, how the page works, what the current
data show, the design principles behind it, and how AI tools were used.
[README.md](README.md) says how to build the page and where the data and the
output live. [GUIDE.md](GUIDE.md) describes the page, the scoring method and the
limits in full.

## Project overview

The Row Crop Intelligence dashboard is one self-contained HTML file, built from
a grower's farm data by the `my-farm-row-crop-intelligence` skill. It is not a
Dash or Streamlit app and needs no server: the data, the chart library (Plotly)
and every field shape are inside the file, which opens from a double-click and
looks the same with or without an internet connection.

The skill works at the **grower level**: one command builds the page for one
grower and covers every field that grower has. The current build is for the Iowa
grower (`ia-grower`), 10 fields and 11,898 acres. For each field the page gives:

- a **Field Health Score** from 0 to 100, made up of eight indicators of soil,
  weather, crop rotation and terrain;
- a **Conservation Priority Score** from 0 to 100, counting the reasons to spend
  conservation effort on that field first;
- three **canopy measures** from satellite NDVI;
- the **issues** flagged on the field, each with the evidence, a suggested
  response and the decision that is left with the grower.

The page is a growing-consoles design: a filter bar, a KPI strip, a field map
whose outlines are coloured by health band, exploratory charts, canopy and
weather time series, a written interpretation and a field table with a detail
panel.

## Datasets

The build reads the data that the my-farm-advisor data pipeline has already
downloaded and derived for each farm. Nothing in this folder is data. Every
dataset below covers all 10 fields of the current build; a farm that lacks one of
the five farm inputs (boundaries, soil summary, weather, crop rotation, terrain
summary) is skipped and named on the page.

| Data | Source | Years | Used for |
|---|---|---|---|
| Field boundaries | USDA NASS Crop Sequence Boundaries, through the FIBOA `us-usda-cropland` collection | 2025 | Field outlines, acreage, state, county, and the crop carried by the boundary record |
| Soil | USDA NRCS Soil Survey (SSURGO), weighted by each map unit's share of the field | — | Plant-available water storage, organic matter, pH, drainage class, texture, erosion risk |
| Crop history | USDA NASS Cropland Data Layer | 2019 to 2023 | Crop sequence and repeated crops |
| Weather | NASA POWER, daily values at each field | 2021 to 2025 | Rain, hot days, temperature, growing degree days |
| Terrain | USGS 3DEP elevation (The National Map) | — | Median slope and elevation |
| Canopy | Landsat 8 and 9 (collection 2, level 2) and Sentinel-2 (level 2A) scenes from Microsoft Planetary Computer | 2021 to 2025 | Peak NDVI, canopy against peers, canopy unevenness |

The satellite manifests list the scenes for the 10 fields from Landsat 8,
Landsat 9 and Sentinel-2, dated from 2021 to 2025. The build uses a scene unless
it holds fewer than ten valid pixels.

## The dashboard

The page follows Ben Shneiderman's mantra — overview first, zoom and filter, then
details on demand — in top-down order.

| Part | What it shows |
|---|---|
| Filter bar | A grower chip (only when several growers are in the page), health-band and crop chips, the quick filters and a status line with the fields in focus, their acreage and average score |
| Grower KPIs | Six cards: average Field Health Score, total acres, mean peak NDVI, growing-season rainfall, average hot days and average Conservation Priority Score; every caption is computed from the fields in focus |
| Field map and pillar scores | The map draws each field's true outline over the state it sits in, with a band-coloured dot and the field id. Clicking a field zooms the map to its boundary and opens a popup whose **View full detail** button jumps to the detail panel; a **⤢ Whole state** button zooms back out. Beside the map, the pillar chart shows the grower's average points per indicator, with an insight box naming the weakest and strongest pillars |
| Grower comparison | One card for all fields in focus and one per crop, with fields, acres, average score, band counts, water storage, organic matter, hot days and the group's canopy peak against same-crop, same-year peers |
| Exploratory analysis | The score ranked lowest first, water storage against organic matter, peak NDVI against hot days, and the band distribution |
| Canopy and weather | NDVI through each season, monthly rain and temperature, and cumulative growing degree days, for the selected field, plus its crop sequence |
| All fields and detail | A clickable, sortable table of every field in focus and a detail panel with the gauge, the points per indicator, the Conservation Priority reasons, the field boundary, the flagged issues and the time series |
| What the data says, sustainability, method, data sources | The written findings, the fields that meet each sustainability test, the thresholds of both scores and the sources |

A field is **in focus** when it passes the grower, band and crop chips and the
quick filters. The cards, charts and table all show the same set of fields in
focus. Every bar shows the points a field or a grower actually earned out of the
maximum; the page contains no random or placeholder values.

## What the data show

These figures come from a build on 18 December 2026 for the Iowa grower
(`ia-grower`, 10 fields, 11,898 acres). A new build prints its own findings,
which are the numbers to quote if the data change.

### Scores and bands

- Field Health Scores run from 56 to 85 and average 78 across the 10 fields.
- Two fields are Excellent (ia-f2 and ia-f5 with 85), seven are Good, one is on
  Watch (ia-f4 with 56) and none is rated Act Now.
- The fields earn 780 of the 1,000 points possible, including 423 of the 550
  soil points (77%).

### Healthier fields and fields at risk

- The healthiest fields are ia-f2 and ia-f5 in Woodbury and Kossuth counties (85
  each) and ia-f1 (82). The first three share an average of 8.1 in of
  plant-available water storage, a corn-soybean rotation with no repeated crop,
  and soil that drains well or moderately well.
- ia-f4 in Butler County, Iowa, is the only field below Good. It loses 22 of 25
  points on water storage (the soil holds 2.8 in), 11 of 15 on rotation (corn
  three years in a row) and 5 of 10 on drainage (somewhat poorly drained soil).
- Eight of the 10 fields carry a high-priority flag on at least one indicator. By
  the score's thresholds the most widespread issues are heat stress (10 fields),
  low water storage (7 fields) and steep ground (5 fields).

### How conditions vary

- Water storage ranges from 2.8 to 10.31 in and averages 6.0 in. Median slopes
  range from 1.87% to 14.12%. Hot days range from 16 to 38 a season and average
  27. Every field earns full points for pH (6.12 to 7.03) and for
  growing-season rain (421 to 491 mm).
- Drainage classes: four fields well drained, two moderately well drained, two
  somewhat poorly drained, one somewhat excessively drained (ia-f3) and one very
  poorly drained (ia-f6).
- Where points are lost. Of the 220 points the fields do not earn, 92 (42%) are
  lost on water storage, 52 (24%) on heat stress, 30 (14%) on slope, 26 (12%) on
  drainage, 11 (5%) on rotation and 9 (4%) on organic matter. No points are lost
  on pH or growing-season rain.
- Sustainability tests met, out of 10 fields: organic matter on 10, a diversified
  rotation on 9, drainage on 6, erosion control on 5, water storage on 3 and heat
  exposure on 0.

### Trends over the seasons

- The average field peak canopy NDVI was 0.89 in 2021, 0.79 in 2022 and 0.87 in
  2023. The crop matters too: mean peaks were 0.87 for corn and 0.82 for
  soybeans.
- Measured against fields that grew the same crop in the same year, ia-f2 (+8%)
  and ia-f4 (+2%) grew the most vigorous canopies and ia-f7 (−4%) and ia-f9
  (−4%) the least vigorous.

### Decisions the dashboard can inform

The page suggests a response for every issue and leaves the decision with the
grower. In the current data:

- **Where to spend conservation effort first.** The Conservation Priority Score
  runs from 13 to 55. The highest are ia-f4 (55), ia-f6 (40), ia-f2 (35),
  ia-f7 (33), ia-f8 (30) and ia-f9 (25).
- **Dry ground.** On the seven fields with low water storage the page suggests
  drought-tolerant hybrids, residue left in place and more organic matter, and
  asks whether some fields should move to more drought-tolerant crops.
- **Heat.** On all 10 fields flagged for heat stress it suggests hybrids rated
  for heat and earlier planting, and asks the grower to check that maturity
  choices and planting dates still suit the number of hot days.
- **Wet ground.** On the fields with slow drainage, among them ia-f6 on very
  poorly drained soil, it suggests better outlets or tile drainage and split
  nitrogen applications, to be weighed against the yield lost in wet years.
- **Erosion.** On steep ground it suggests reduced tillage, contour farming and
  grassed waterways on the steepest parts, and asks whether erosion controls or
  taking that ground out of row crops is the better choice.
- **Rotation.** On ia-f4 it suggests returning to a corn-soybean rotation where
  the lease and the market allow.

### The most important variables

- **Water storage** carries the most weight (25 points) and accounts for 42% of
  all the points lost, so it separates the fields more than any other indicator.
- **Heat stress and slope** follow, with 24% and 14% of the points lost.
- Across the 10 fields, canopy vigour relative to same-crop peers moves most
  closely with soil pH (r = +0.59) and water storage (r = +0.58), and fields with
  a more even canopy reach a higher peak relative to their peers (r = −0.57
  between relative peak and within-field NDVI variability). With 10 fields these
  are associations, not proof of cause.

## Design principles from Ben Shneiderman

The page was designed around principles that Ben Shneiderman published while at
the University of Maryland:

| Principle | Source | Where the page applies it |
|---|---|---|
| Visual information-seeking mantra: overview first, zoom and filter, then details on demand | Shneiderman, 1996, [The Eyes Have It](https://www.cs.umd.edu/~ben/papers/Shneiderman1996eyes.pdf) | The page order itself: filter bar and KPIs, then the map and the comparison, then the table and the detail panel |
| Dynamic query filters and tight coupling | Ahlberg and Shneiderman, 1994, [Visual Information Seeking](http://www.cs.umd.edu/hcil/trs/93-14/93-14.html) | The band and crop chips and the quick filters change every view at once, and the status line gives the count of fields in focus immediately |
| Semantic zooming | [HCIL LifeLines project](https://www.cs.umd.edu/hcil/lifelines/) | A field is a dot at the statewide view; clicking it zooms to the field's own boundary |
| The Eight Golden Rules of Interface Design | Shneiderman, [The Eight Golden Rules](https://www.cs.umd.edu/~ben/goldenrules.html) | Consistent colours per band, keyboard access, a status line that reports every change, reset and easy reversal, and the decision left with the grower |
| Human-Centered AI: high automation with people kept in control | Shneiderman, 2020, [Human-Centered AI](https://hcil.umd.edu/human-centered-ai/) | The page suggests a response for each issue and ends it with the decision left to the grower; the thresholds are printed in the Method section |

The four band colours are four classes of ColorBrewer's Red-Yellow-Green scheme.
Because that scheme is not classed as safe for colour-vision deficiency, colour
is never the only sign of a band: the score is written on the bars and in the
table, and the legend names each band with its score range.

## How AI was used

An AI coding agent (**OpenCode**) did the implementation under the author's
direction. OpenCode drove large language models served through **OpenRouter**;
this build's model was a **DeepSeek V4.1 Flash** variant (the environment also
lists the harness model id as `deepseek-v4.1-flash`).

1. **Code.** The agent wrote the build script, the page script, the page template
   and the text of the written findings that the build generates.
2. **Design.** The agent proposed the layout and the interactions and applied
   Shneiderman's principles to them, checking each one against its source, which
   are linked above.
3. **Testing.** The agent opened the built page in a headless browser and clicked
   through its controls, reporting any console error, and verified the map zoom,
   the popup "View full detail" button and the "Whole state" button.
4. **Documentation.** The agent drafted this document, the README and the guide
   from the code and from a real build.

The agent did not create or change any farm data, and the scores are computed by
the build from the data sources listed above. The thresholds in `src/scoring.py`
are the author's rules of thumb, not values fitted to data. All outputs were
reviewed and verified by the author.

## Files in this skill

| File | Purpose |
|---|---|
| `src/build_dashboard.py` | Loads the farms, scores the fields, writes the data bundle, the HTML page and the CSV |
| `src/scoring.py` | Thresholds of the Field Health Score, the Conservation Priority Score and the flagged issues |
| `src/loaders.py` | Reads the farm tables, the boundary file and the NDVI scenes from the runtime |
| `src/intelligence_template.html` | The page shell: layout, styles and the places the build fills |
| `src/intelligence_app.js` | The page script: draws every view from the data bundle and handles the filters |
| `requirements.txt` | Python packages the build needs, with the versions tested |
| `README.md` | How to run the skill, where the data lives, dependencies |
| `GUIDE.md` | Full guide to the page, the scoring method and the limits |
| `examples/README.md` | Quick start |
| `AGENTS.md` | Notes for anyone changing the skill |

The dashboard file and the CSV are written to the runtime folder when the skill
runs and are not kept in the repository.
