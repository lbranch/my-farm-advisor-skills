---
name: field-health-dashboard
description: Self-contained interactive Field Health Dashboard in one Plotly HTML file, with a farm filter, a map, exploratory and weather charts, sustainability indicators and an explained Field Health Score.
---

# Field Health Dashboard Guide

## What it does

One build reads each farm's soil, weather, crop rotation, terrain and boundary
tables and its satellite NDVI scenes, scores every field, and writes an
interactive HTML page together with a CSV table of the same fields.

- **Field Health Score, 0 to 100.** Points from eight indicators: available
  water storage, organic matter, pH, drainage, heat stress, growing-season rain,
  crop rotation and slope.
- **Conservation Priority Score, 0 to 100.** Points from five reasons to spend
  conservation effort on a field first: steepness, poor drainage, a repeated
  crop, low organic matter and low water storage.
- **Flagged issues.** When an indicator loses a large share of its points, the
  page states what was measured, suggests a response and names the decision
  that is left with the grower.

The page covers every farm by default. Buttons in the filter bar narrow it to
one farm.

## When to use it

- **Farm review.** See the health of every field of one or more farms in one
  place.
- **Season planning.** Find the fields that need drainage work, a change of
  rotation, erosion control or a closer look at the canopy.
- **Reporting.** Send the HTML file by email or place it on a shared drive; the
  reader needs only a browser.
- **Conservation planning.** The Conservation Priority Score ranks the fields
  with the most reasons to spend conservation effort there first.

## Prerequisites

- `DATA_PIPELINE_DATA_ROOT` is exported and points to the absolute path of the
  runtime root, the folder that contains `data-pipeline/`.
- At least one farm has these files under
  `data-pipeline/growers/<grower>/farms/<farm>/`:

| Input | Path | Used for |
|---|---|---|
| Field boundaries | `boundary/field_boundaries.geojson` | Outlines, acres, state and county, the latest crop |
| Soil summary | `derived/tables/<farm>_ssurgo_summary.csv` | Water storage, organic matter, pH, drainage class |
| Weather | `derived/tables/<farm>_weather_2021_2025.csv` | Rain, hot days, temperature, growing degree days |
| Crop rotation | `derived/tables/<farm>_crop_rotation.csv` | Crop sequence and the longest run of one crop |
| Terrain summary | `derived/tables/<farm>_dem_summary.csv` | Median slope and elevation |

`<farm>` in a table name is the farm folder's name with hyphens replaced by
underscores. A farm that lacks any of the five is skipped and named in the
build output and in the page footer.

- NDVI scenes are optional per field. They are read from
  `fields/<field>/satellite/<sensor>/manifest.json` and the scene tiles it
  lists. A field without scenes shows no canopy measures.
- The data pipeline's Python environment has the packages in `requirements.txt`.

## Usage

```bash
export DATA_PIPELINE_DATA_ROOT=/absolute/path/to/my-farm-advisor-runtime
cd my-farm-advisor/data-pipeline/field-health-dashboard
PY="${DATA_PIPELINE_DATA_ROOT}/data-pipeline/.venv/bin/python"

"$PY" src/build_dashboard.py                    # every grower with complete inputs
"$PY" src/build_dashboard.py --grower ia-grower # one grower
```

| Option | Effect |
|---|---|
| `--grower SLUG` (or `-g`, repeatable) | Include only the named growers |
| `--output PATH` (or `-o`) | Write the page to `PATH`; the CSV is written beside it under the same name |
| `--skip-csv` | Do not write the CSV |

The build for the two current farms (20 fields) took 14 seconds in one run and
47 seconds in another when it was timed for this guide. It prints the farms it
loaded and skipped, the paths it wrote and a numbered list of findings. It
exits with an error if no farm has the full set of inputs.

## Output

By default both files are written to
`${DATA_PIPELINE_DATA_ROOT}/data-pipeline/shared/reports/`.

| File | Content |
|---|---|
| `field_health_dashboard.html` | The interactive page, about 5 MB. It holds the data, the chart library and the field shapes. |
| `field_health_dashboard.csv` | One row per field with the score and band, the points and the measured value of each indicator, the three canopy measures and the Conservation Priority Score. |

The page's **Download CSV** button writes a second, wider table named
`field_health_dashboard_fields.csv`. Besides everything in the build's CSV it
holds the farm, county, latest crop, whether the field is in focus, the score
under the balanced and under the current weights, and the flagged issues of
each field. When weights have been changed on the page the file name ends in
`-reweighted.csv`. It is written with a byte-order mark so that Excel reads the
accented characters; read it in pandas with `encoding="utf-8-sig"`.

## Reading the page

A field is **in focus** when it passes the farm buttons, the band chips, the
quick filter and the box drawn on the scatter chart. Fields in focus are drawn
in full colour, listed in the table and counted in the cards. The others turn
grey in every chart and are counted nowhere; a farm with no field in focus is
labelled "filtered out" on the map. The status line in the filter bar always
gives the number of fields in focus, their acreage and their average score.

### Step 1: Overview first

- **Six cards** count the fields in focus. In order, they show the number of
  fields in focus and their acreage; the average Field Health Score and the
  lowest and highest scores; the share of the 55 soil points earned; the average
  peak NDVI and its comparison with same-crop peers; the season rain; and the
  hot days per season.
- **Six sustainability tiles** show, as a share of the fields in focus, how many
  have a diversified rotation, enough organic matter, enough water storage, good
  drainage, erosion control and limited heat exposure. Each tile is a button
  that keeps only the fields that meet it.
- **Field Health Score, lowest first** ranks the fields. The dotted lines mark
  where the health bands begin.
- **Acreage by farm and field** is a treemap: the area of a tile is its acreage
  and its colour is its health band. Click a farm header to show only that farm.
- **What the data says** is a list of findings written when the page was built.
  It describes all fields with the balanced score and does not follow the
  filters; the cards and tiles above it do.

### Step 2: Zoom

The map, **Where the fields are**, starts with one dot per field, sized by
acreage, and a name for each farm. The name is placed below the farm's fields;
where that place lies under the map's credit for the basemap or outside the map,
it goes above the fields; and in a view fitted to one farm, which has room at
neither place, it goes inside the extent of the farm's fields, at a corner where
the name covers no dot. Zooming in changes what is drawn:

| Zoom level | Shown |
|---|---|
| Below 9 | Dots and farm names |
| 9 to below 10 | Dots |
| 10 to below 12 | Field outlines, coloured by health band |
| 12 and above | Field outlines with the field name inside each one |

Rest on a dot or a field for its name, score, acreage and crop. The buttons
above the map zoom to all fields, to one farm, or to the selected field. A
second set chooses the background: **Light base**, **Street base** or **Plain
base**. The field shapes are stored in the page. The light and street bases are
basemaps that load only while the computer is online. The plain background is
kept in the file and shows no roads or state lines. A note under the map says
which background is shown.

**Crop sequence by year** places every field on one row and the years in
columns, one cell per crop. Each cell shows the crop's letter in the crop's
colour, `C` for corn and `S` for soybeans. A solid cell is a year of the
crop-history record (2019 to 2023); a dashed border marks the pipeline's
expected next crop (2024) and a dotted border the crop carried by the boundary
record (2025). The legend under the table names these marks, and the sentence
under the title says what each kind of year is. Click a row to select the field.

### Step 2: Filter

- **Farm buttons and band chips** sit in the filter bar, which stays at the top
  of the window while the page scrolls.
- **Quick filters** are one-click choices above the scatter chart, for example
  low water storage, heat stress or an uneven canopy. One quick filter can be
  active at a time; clicking the active one again switches it off.
- **Fields on two measures** is a scatter chart. Choose the two measures, colour
  the points by health band, farm or latest crop, then draw a box with the
  pointer to keep only the fields inside it. **Draw a box**, **Move around** and
  **Zoom** select what the pointer does; a double-click returns to the full
  range. Click a point to select its field.
- **Back** undoes the last change. **Reset filters** clears the farm, band,
  quick-filter and box filters and leaves the weights and the selected field as
  they are. Every active filter appears as a tag with an `×` that removes it.

### Step 3: Details on demand

Select a field by clicking it in any chart, on the map, on a treemap tile or in
the table. It stays selected while filters change, and clicking it again clears
the selection. The selected field is drawn with a wide outline on the map and
its profile opens in a panel on the right (as a sheet from the bottom on a
window narrower than 1160 pixels):

- name, farm, county, acreage and latest crop;
- the score and its band;
- the points earned by each indicator with the measured value beside them;
- soil and site details: soil series, drainage class, erosion risk, the clay and
  sand shares, cation exchange capacity, elevation, median slope and the longest
  run of one crop;
- the three canopy measures, the season rain and the hot days;
- the Conservation Priority Score with the factors that add to it;
- the flagged issues, each with the evidence, a suggested response and the
  decision left with the grower.

When no field is selected, the same panel lists the fields in focus from the
lowest score upwards; click one to select it.

**All fields in focus** is a table of every field in focus with its score,
indicator points and canopy measures. Click a column heading to sort by it;
click it again to reverse the order. Click a row to select the field.

### Other sections

- **Canopy vigour from satellite.** A line chart of NDVI through the year for
  every satellite scene, a chart of peak NDVI by crop and a heat map of peak
  NDVI by year.
- **Rain, temperature and heat accumulation.** Monthly rain as bars and mean
  temperature as lines, for the average year or for one year chosen with the
  buttons above the chart, followed by cumulative growing degree days.
- **Which conditions travel together.** A scatterplot matrix of seven measures
  in every pair, and a bar chart of Pearson's correlation between a chosen
  target measure and the others. The target can be the canopy against same-crop
  peers, the peak NDVI, the Field Health Score or the Conservation Priority
  Score. The chart needs at least four fields in focus.
- **What makes up each score.** Stacked bars that show how each indicator adds
  to a field's score, and how each factor adds to the Conservation Priority
  Score.
- **Actions to consider.** One card for each issue, such as low water storage,
  slow drainage or heat stress. A card lists the fields concerned, a suggested
  response and the decision left with the grower. Rest on a field for its own
  measurement, or click it to open its profile.
- **How the scores are calculated.** The thresholds of both scores, the weight
  controls and the three presets.

### Keyboard use

Every control can be reached with the Tab key: buttons with Enter or Space,
and the four drop-down lists with the arrow keys. Enter and Space act on a
focused table row or column heading in the same way as a click. When a filter
redraws the controls, the keyboard focus stays on the control that was used.

## Score methodology

### Field Health Score

The score is the sum of points from eight indicators, 100 in total with the
balanced weights. The thresholds are coded in `src/scoring.py`.

| Indicator | Points | Condition | Measured from |
|---|---|---|---|
| Available water storage | 25 | 8 in or more: 25. 6 in to under 8: 20. 4 in to under 6: 15. 3 in to under 4: 8. Under 3 in: 3 | SSURGO, weighted by each map unit's share of the field |
| Organic matter | 10 | 3% or more: 10. 2% to under 3%: 7. 1.5% to under 2%: 5. Under 1.5%: 2 | SSURGO, same weighting |
| Soil pH | 10 | 6.0 to 7.2: 10. 5.5 to under 6.0, or over 7.2 to 7.5: 6. Otherwise: 2 | SSURGO, same weighting |
| Drainage | 10 | Well drained: 10. Moderately well drained: 8. Somewhat excessively drained: 6. Excessively or somewhat poorly drained: 5. Poorly drained: 3. Very poorly drained: 2. An unknown class: 5 | SSURGO drainage class |
| Heat stress | 10 | 5 or fewer days: 10. 6 to 15: 8. 16 to 25: 6. 26 to 40: 4. More than 40: 2 | Days above 32 °C from May to September, averaged over the weather record |
| Growing-season rain | 10 | 350 to 550 mm: 10. 250 to under 350, or over 550 to 650 mm: 7. Otherwise: 4 | Rain from May to September, averaged over the weather record |
| Crop rotation | 15 | No repeated crop: 15. No crop record: 12. Two in a row: 8. Three or more in a row: 4 | Longest run of one crop in the crop-history record |
| Slope | 10 | 2% or less: 10. Over 2% to 5%: 8. Over 5% to 10%: 6. Over 10% to 15%: 4. Over 15%: 2 | Median slope inside the field, from the terrain model |

Each row is written so that a value on the edge of two ranges earns the points
of the range it falls in. For example, exactly 6 in of water storage earns 20
points, a slope of exactly 5% earns 8, and a season with exactly 550 mm of rain
earns the full 10. The Method section of the page states the same thresholds
in shorter form.

### Health bands

| Band | Score | Colour |
|---|---|---|
| Excellent | 85 and above | `#1a9850` |
| Good | 70 to 84 | `#a6d96a` |
| Watch | 55 to 69 | `#fdae61` |
| Act Now | Below 55 | `#d73027` |

The four colours are four classes of ColorBrewer's Red-Yellow-Green scheme, as
the assignment asks. ColorBrewer does not class this scheme as safe for readers
with colour-vision deficiency, so colour is never the only sign of a band: the
score is written on each ranking bar, on each treemap tile and in the table,
and the legend names each band with its score range.

### Weights

The Method section lets the reader change how much each indicator counts.
Each indicator has a weight of off, half, normal, double or triple. The score
with changed weights is 100 times the weighted points earned, divided by the
weighted points possible, rounded to a whole number. The thresholds of each
indicator do not change, and the last indicator that is still on cannot be
switched off. Three presets set the weights at once: **Balanced**, **Soil
first** (the four soil indicators count double) and **Weather first** (heat
stress counts triple; season rain and water storage count double).

The written findings and the CSV written by the build always describe the
balanced score.

### Conservation Priority Score

Higher means there are more reasons to spend conservation effort on the field
first. Unlike the health score, more points here mean more need.

| Factor | Points | Condition |
|---|---|---|
| Slope | 35 | Over 10%: 35. 5% to 10%: 20. 2% to under 5%: 10. Under 2%: 0 |
| Drainage | 25 | Poorly or very poorly drained: 25. Somewhat poorly drained: 15. Moderately well, excessively, somewhat excessively drained or an unknown class: 8. Well drained: 0 |
| Repeated crop | 20 | Three or more in a row: 20. Two in a row: 10. Otherwise: 0 |
| Low organic matter | 10 | Under 1.5%: 10. 1.5% to under 2%: 7. 2% or more: 0 |
| Low water storage | 10 | Under 4 in: 10. 4 in to under 6 in: 5. 6 in or more: 0 |

### Flagged issues

An indicator is flagged when a field loses 40% or more of its points (a medium
flag) or 60% or more (a high flag). A third kind of flag, **Uneven canopy**, is
a note on a field whose NDVI spread within the field at peak canopy is 0.08 or
more. The flags use fixed thresholds, so they do not move when the weights
change. Each flag states the measurement, suggests a response and ends with the
decision that belongs to the grower.

One indicator can raise more than one issue, and each issue has its own
response and decision:

| Indicator | Issues it raises | Fields in the current build |
|---|---|---|
| Drainage | **Slow drainage** on poorly, very poorly or somewhat poorly drained soil; **Rapidly drained soil** on excessively or somewhat excessively drained soil | 6 and 1 |
| Soil pH | **Acid soil** below pH 6.0; **Alkaline soil** above pH 7.2 | none |
| Growing-season rain | **Low growing-season rain** under 350 mm; **Wet growing seasons** over 550 mm | none |

The page gives each issue its own card, so the advice on a card fits every
field it lists. A quick filter named **Drainage flagged** keeps all seven fields,
while the written findings name slow drainage separately.

### Sustainability indicators

Each indicator is a yes or no test on the points the score already assigns, so
it has no thresholds of its own. A field meets the indicator when it earns the
stated points.

| Indicator | A field meets it when it earns | In words |
|---|---|---|
| Diversified rotation | 15 of 15 rotation points | No crop is repeated in the 2019 to 2023 crop record |
| Soil organic matter | 7 of 10 organic matter points or more | Organic matter is 2% or more |
| Water storage | 20 of 25 water storage points or more | The soil holds at least 6 in of plant-available water |
| Drainage | 8 of 10 drainage points or more | The soil drains well or moderately well |
| Erosion control | 8 of 10 slope points or more | The median slope is 5% or less |
| Heat exposure | 8 of 10 heat stress points or more | There are 15 or fewer days above 32 °C in a season |

### Canopy measures

NDVI (Normalised Difference Vegetation Index) is measured from satellite
scenes; values near 0.9 mean a dense canopy. The page uses three measures:

- **Peak NDVI.** For each year, the 90th percentile of the field's mean NDVI
  over its June to September scenes. A field's peak NDVI is the average of these
  annual peaks over the years of the crop-history record that have scenes.
- **Canopy against same-crop peers.** For each of those years the field's peak
  is divided by the average peak of all fields that grew the same crop in that
  year. The measure is the average of these ratios minus 1, written as a
  percentage. Zero means the field matched its peers.
- **Canopy unevenness.** Within each field, the spread of NDVI among the pixels
  (standard deviation divided by the mean) of each July and August scene at
  peak canopy, meaning a scene whose mean NDVI is 0.6 or more. The measure is
  the median of these values over the scenes of all the satellites, and it needs
  at least three such scenes. A higher number means a less even canopy.

## Limits

- **The basemaps need a connection.** The field shapes and every chart are
  stored in the page, but the light and street basemaps are downloaded while the
  page is open. When the style of a basemap is refused, or has not arrived
  7 seconds after the drawing that first asked for it, the page draws the
  fields on a plain background kept in the file. The note under the map then
  says so, and the reader can choose a basemap again. The plain background shows
  no roads or state lines, and the names on it are drawn by the map library in
  the letter style of the browser. The browser console lists each basemap file
  that could not be fetched, such as "AJAXError: Failed to fetch" and "Unable to
  load glyph range".
- **On the street base, names can be missing without a connection.** The style
  of the street base is part of the chart library, so that base is never given
  up: its tiles fail, the fields are still drawn, and one warning in the browser
  console says that the basemap could not load all of its tiles and fonts. When
  its requests are left without an answer rather than refused, the page's own
  names, of fields and farms, wait for that basemap's font files and are not
  drawn. The plain background needs no font files, and the light base is
  replaced by the plain background when its style does not arrive.
- **The scores are judgements.** The thresholds are rules of thumb. They are not
  fitted to yield data and should be reviewed with a local agronomist before
  they guide spending.
- **Weather is averaged.** Hot days and season rain are averages over the whole
  weather record (2021 to 2025 for the current farms), so a single unusual year
  does not stand out in the score. The weather charts show single years.
- **Canopy measures depend on the scenes.** The build uses every scene the
  pipeline downloaded from Landsat 8, Landsat 9 and Sentinel-2 and leaves out a
  scene with fewer than ten valid pixels. A scene is not dropped for cloud
  cover, so a partly cloudy scene lowers that field's mean for its date, and
  fields can be compared on different numbers of scenes. The comparison with
  peers only uses fields that grew the same crop in the same year.
- **Associations are not causes.** The correlations in the page describe how
  measures move together across the fields in focus. With few fields they are
  unstable, and they do not show that one measure causes another.
- **The charts take a moment to follow a change.** The cards, tiles, counts and
  the table answer a click at once; the twelve charts are then drawn again, one
  per frame. Measured in a browser started without graphics-card acceleration,
  on a machine shared with other work, the drawing went on for about 2 to 8
  seconds after one change. Clicks made in that time are not lost: every chart
  is drawn once more after the last of them.
- **Parts of the page script are written for the chart library in this build.**
  The page was built and tested with plotly.py 7.2.0, which carries plotly.js
  4.1.1 and MapLibre GL 6.9.0. The script works around the library, or depends
  on how it behaves, in these places. The page should be opened and clicked
  through again before another major version of the library is used.

  - On a page opened from disk, the map's background worker is started from
    plain script, in place of the form the library uses, which the browser
    refuses there.
  - A change of basemap replaces the whole basemap in one step. Merged piece by
    piece, as the library does by default, it made the field shapes vanish.
  - The page's own names, of fields and farms, are always drawn and carry a pale
    outline. Left to the library, a name that would touch a name of the basemap
    is left out, so a farm's name went missing where a town lies.
  - While the style of a basemap is missing, the map is not updated; the next
    drawing of the map shows the change. The library reports each refused
    drawing as an uncaught "Map error.", so the page allows one such report for
    each failure it has dealt with and says what the failure means itself.
  - The farm names are placed for the view a zoom button asks for before the move
    is made, and again after a move made by hand. Placed after the move, they
    would wait for the basemap tiles of the new view.
  - The level of detail follows a move made by hand at once. A move commanded by
    a zoom button is followed only once the basemap tiles of the new view have
    arrived, which took between 0.3 and 3 seconds when it was measured online.

## Data sources

| Data | Source | Used for |
|---|---|---|
| Field boundaries, acres, latest crop | USDA NASS Crop Sequence Boundaries, through the FIBOA `us-usda-cropland` collection | Outlines, acreage, state and county |
| Soil | USDA NRCS Soil Survey (SSURGO) | Water storage, organic matter, pH, drainage class, texture |
| Crop history | USDA NASS Cropland Data Layer, 2019 to 2023 | Crop sequence, repeated crops |
| Weather | NASA POWER, daily values at each field | Rain, hot days, temperature, growing degree days |
| Terrain | USGS 3DEP one-metre elevation | Median slope, elevation |
| NDVI | Landsat 8 and 9 and Sentinel-2 scenes from Microsoft Planetary Computer | Peak NDVI, canopy against peers, canopy unevenness |
| Basemap | CARTO and OpenStreetMap | Background of the map |

`AGENTS.md` holds notes for anyone changing this skill.
