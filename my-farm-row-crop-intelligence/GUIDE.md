---
name: my-farm-row-crop-intelligence
description: Reusable Row Crop Intelligence dashboard skill that builds a self-contained Plotly HTML page and CSV for one grower, with a field map, KPI strip, exploratory and canopy charts, weather and degree-day series, a written interpretation and explained Field Health and Conservation Priority scores.
---

# Row Crop Intelligence Dashboard Guide

## What it does

One build reads a grower's soil, weather, crop rotation, terrain and boundary
tables and its satellite NDVI scenes, scores every field, and writes an
interactive HTML page together with a CSV table of the same fields.

- **Field Health Score, 0 to 100.** Points from eight indicators: available
  water storage, organic matter, pH, drainage, heat stress, growing-season rain,
  crop rotation and slope.
- **Conservation Priority Score, 0 to 100.** Points from five reasons to spend
  conservation effort on a field first: steepness, poor drainage, a repeated
  crop, low organic matter and low water storage.
- **Flagged issues.** When an indicator loses a large share of its points, the
  page states what was measured, suggests a response and names the decision that
  is left with the grower.

The page covers one grower and every field that grower has. Run it without
`--grower` to include every grower with complete inputs in one page.

## When to use it

- **Farm review.** See the health of every field of a grower in one place.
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
cd my-farm-row-crop-intelligence
PY="${DATA_PIPELINE_DATA_ROOT}/data-pipeline/.venv/bin/python"

"$PY" src/build_dashboard.py --grower ia-grower  # one grower
"$PY" src/build_dashboard.py                     # every grower with complete inputs
```

| Option | Effect |
|---|---|
| `--grower SLUG` (or `-g`, repeatable) | Include only the named growers |
| `--output PATH` (or `-o`) | Write the page to `PATH`; the CSV is written beside it under the same name |
| `--skip-csv` | Do not write the CSV |

A build for one grower of ten fields takes a few seconds and writes about 5 MB.
The build prints the farms it loaded and skipped, the paths it wrote and a
numbered list of findings. It exits with an error if no farm has the full set of
inputs.

## Output

By default both files are written to
`${DATA_PIPELINE_DATA_ROOT}/data-pipeline/shared/reports/`.

| File | Content |
|---|---|
| `row_crop_intelligence_dashboard.html` | The interactive page, about 5 MB. It holds the data, the chart library and the field shapes. |
| `row_crop_intelligence_dashboard.csv` | One row per field with the score and band, the points and the measured value of each indicator, the three canopy measures and the Conservation Priority Score. |

The page's **Download CSV** button writes the same table again under the name
`row_crop_intelligence_dashboard_fields.csv`. It is written with a byte-order
mark so that Excel reads the accented characters; read it in pandas with
`encoding="utf-8-sig"`.

## Reading the page

A field is **in focus** when it passes the grower chip, the band chips, the crop
chips and the quick filters. Every view below shows the same fields in focus. The
status line under the filter bar always gives the number of fields in focus,
their acreage and their average score.

### Filter bar

- A **grower** chip (only shown when more than one grower is in the page), the
  **band** chips (Act Now, Watch, Good, Excellent), the **crop** chips (Corn,
  Soybeans) and the **quick filters** for common issues.
- **Reset filters** clears every filter. The active filters also appear as a
  sentence in the status line.

### Grower KPIs

Six cards: average Field Health Score, total acres, mean peak NDVI,
growing-season rainfall, average hot days and average Conservation Priority
Score. The caption under each card is computed from the fields in focus, never
fixed text.

### Field map and pillar scores

The map draws each field's true outline over the outline of the state it sits
in, with a coloured dot at the centre and the field id beside it; the dot colour
is the health band and the dot size grows with acreage. At statewide scale each
field is only a few pixels wide, so:

- **Hover** a dot to read the field's id, score, band, crop and acreage.
- **Click** a dot to select the field. The map then zooms to that field's
  boundary, the selected outline is drawn on top, and a popup opens with the
  field's KPI chips, its indicator points and its flagged issues.
- The popup's **View full detail** button closes the popup and scrolls to the
  selected field detail panel.
- The **⤢ Whole state** button beside the map zooms back out to every field.
- Scroll or drag the map to zoom and pan.

Beside the map, a bar chart shows the grower's average points per indicator as a
share of the maximum, and an insight box names the weakest and strongest pillars.

### Grower comparison

One card for all fields in focus and one per crop, each with fields, acres,
average score, band counts, average water storage, organic matter and hot days,
and the group's canopy peak against same-crop, same-year peers. Click a card to
filter by crop.

### Exploratory analysis

Four charts: the Field Health Score ranked lowest first, water storage against
organic matter, peak NDVI against hot days, and the health band distribution.
Zoom, hover and click any point or bar.

### Canopy and weather time series

NDVI through each season for the selected field, its monthly rain and
temperature, its cumulative growing degree days by year, and its crop sequence.

### All fields and selected field detail

- **All fields in focus** is a table of every field in focus with its score,
  indicator points and canopy measures. Click a column heading to sort; click a
  row to select the field.
- **Selected field detail** opens below the table for the selected field: a gauge
  of the Field Health Score, the points per indicator, the Conservation Priority
  reasons, the field boundary, and the flagged issues with the evidence, a
  suggested response and the decision each leaves. Clicking a field anywhere on
  the page fills this panel.

### What the data says, sustainability, method and data sources

- **What the data says** is the written findings, computed by the build.
- **Sustainability indicators** are the counts of fields that meet each test.
- **Method** prints the thresholds of both scores and the eight indicators.
- **Data sources** lists where each dataset comes from.

### Keyboard use

Every control can be reached with the Tab key and worked with Enter or Space.
When the filters redraw the controls, the keyboard focus stays on the control
that was used.

## Score methodology

### Field Health Score

The score is the sum of points from eight indicators, 100 in total. The
thresholds are coded in `src/scoring.py`.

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
earns the full 10. The Method section of the page states the same thresholds in
shorter form.

### Health bands

| Band | Score | Colour |
|---|---|---|
| Excellent | 85 and above | `#1a9850` |
| Good | 70 to 84 | `#a6d96a` |
| Watch | 55 to 69 | `#fdae61` |
| Act Now | Below 55 | `#d73027` |

The four colours are four classes of ColorBrewer's Red-Yellow-Green scheme.
ColorBrewer does not class this scheme as safe for readers with colour-vision
deficiency, so colour is never the only sign of a band: the score is written on
each bar and in the table, and the legend names each band with its score range.

### Weights

This page prints the balanced thresholds and does not offer weight controls;
the eight indicators above are the weights. The companion classic design in the
`field-health-dashboard` subskill adds reweighting controls on top of the same
scores.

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
flag) or 60% or more (a high flag). A third kind of flag, **Uneven canopy**, is a
note on a field whose NDVI spread within the field at peak canopy is 0.08 or
more. The flags use fixed thresholds. Each flag states the measurement, suggests
a response and ends with the decision that belongs to the grower.

One indicator can raise more than one issue, and each issue has its own response
and decision:

| Indicator | Issues it raises |
|---|---|
| Drainage | **Slow drainage** on poorly, very poorly or somewhat poorly drained soil; **Rapidly drained soil** on excessively or somewhat excessively drained soil |
| Soil pH | **Acid soil** below pH 6.0; **Alkaline soil** above pH 7.2 |
| Growing-season rain | **Low growing-season rain** under 350 mm; **Wet growing seasons** over 550 mm |

The page gives each issue its own treatment in the detail panel, so the advice
fits every field concerned.

### Sustainability indicators

Each indicator is a yes or no test on the points the score already assigns, so
it has no thresholds of its own. A field meets the indicator when it earns the
stated points.

| Indicator | A field meets it when it earns | In words |
|---|---|---|
| Diversified rotation | 15 of 15 rotation points | No crop is repeated in the crop record |
| Soil organic matter | 7 of 10 organic matter points or more | Organic matter is 2% or more |
| Water storage | 20 of 25 water storage points or more | The soil holds at least 6 in of plant-available water |
| Drainage | 8 of 10 drainage points or more | The soil drains well or moderately well |
| Erosion control | 8 of 10 slope points or more | The median slope is 5% or less |
| Heat exposure | 8 of 10 heat stress points or more | There are 15 or fewer days above 32 °C in a season |

### Canopy measures

NDVI (Normalised Difference Vegetation Index) is measured from satellite scenes;
values near 0.9 mean a dense canopy. The page uses three measures:

- **Peak NDVI.** For each year, the 90th percentile of the field's mean NDVI
  over its June to September scenes. A field's peak NDVI is the average of these
  annual peaks over the years of the crop-history record that have scenes.
- **Canopy against same-crop peers.** For each of those years the field's peak is
  divided by the average peak of all fields that grew the same crop in that year.
  The measure is the average of these ratios minus 1, written as a percentage.
  Zero means the field matched its peers.
- **Canopy unevenness.** Within each field, the spread of NDVI among the pixels
  (standard deviation divided by the mean) of each July and August scene at peak
  canopy, meaning a scene whose mean NDVI is 0.6 or more. The measure is the
  median of these values over the scenes of all the satellites, and it needs at
  least three such scenes. A higher number means a less even canopy.

## Limits

- **The map needs no connection.** The page draws its own state outline and the
  field shapes from data kept in the file, so it looks the same online and
  offline. There is no basemap, so the map shows no roads or towns.
- **Fields are small at statewide scale.** One grower's fields can be spread
  across a whole state, so at the default view each field is a dot. Click a field
  to zoom to its boundary; the note under the map and the **⤢ Whole state**
  button keep the reader oriented.
- **The scores are judgements.** The thresholds are rules of thumb. They are not
  fitted to yield data and should be reviewed with a local agronomist before they
  guide spending.
- **Weather is averaged.** Hot days and season rain are averages over the whole
  weather record (2021 to 2025 for the current farms), so a single unusual year
  does not stand out in the score. The weather charts show single years.
- **Canopy measures depend on the scenes.** The build uses every scene the
  pipeline downloaded from Landsat 8, Landsat 9 and Sentinel-2 and leaves out a
  scene with fewer than ten valid pixels. A scene is not dropped for cloud cover,
  so a partly cloudy scene lowers that field's mean for its date, and fields can
  be compared on different numbers of scenes. The comparison with peers only uses
  fields that grew the same crop in the same year.
- **Associations are not causes.** The correlations in the page describe how
  measures move together across the fields in focus. With few fields they are
  unstable, and they do not show that one measure causes another.
- **The charts take a moment to follow a change.** The cards, counts and the
  table answer a click at once; the charts are then drawn again.
- **Parts of the page script are written for the chart library in this build.**
  The page is built and tested with plotly.py 7.2.0 (plotly.js 4.1.1). The script
  relies on how that version behaves for the map and the filters. Open the page
  and click through the map, the popup and the detail panel before another major
  version of the library is used.

## Data sources

| Data | Source | Used for |
|---|---|---|
| Field boundaries, acres, latest crop | USDA NASS Crop Sequence Boundaries, through the FIBOA `us-usda-cropland` collection | Outlines, acreage, state and county |
| Soil | USDA NRCS Soil Survey (SSURGO) | Water storage, organic matter, pH, drainage class, texture |
| Crop history | USDA NASS Cropland Data Layer | Crop sequence, repeated crops |
| Weather | NASA POWER, daily values at each field | Rain, hot days, temperature, growing degree days |
| Terrain | USGS 3DEP elevation (The National Map) | Median slope, elevation |
| NDVI | Landsat 8 and 9 and Sentinel-2 scenes from Microsoft Planetary Computer | Peak NDVI, canopy against peers, canopy unevenness |

[AGENTS.md](AGENTS.md) holds notes for anyone changing this skill.
