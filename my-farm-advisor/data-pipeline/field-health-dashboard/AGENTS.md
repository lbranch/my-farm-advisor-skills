---
name: field-health-dashboard
description: Self-contained interactive Field Health Dashboard for row-crop intelligence. Builds one Plotly HTML page and a companion CSV for every grower with complete inputs (or for chosen growers), with a Field Health Score per field, a farm filter, a map, exploratory and weather charts, sustainability indicators and actions to consider.
version: 2.0.0
author: assignment-2
tags: [dashboard, visualization, plotly, health-score, ndvi, weather, soil, sustainability, interactive]
---

# Field Health Dashboard

## Purpose

Build one self-contained HTML page with a Field Health Score and a Conservation
Priority Score for every field, the soil, weather, crop rotation, terrain and
satellite (NDVI) evidence behind them, a map, exploratory and weather charts,
sustainability indicators and suggested actions. The page follows Ben
Shneiderman's design principles; `DASHBOARD_INFO.md` maps each one to the part
of the page that applies it.

## Invocation

```bash
export DATA_PIPELINE_DATA_ROOT=/absolute/path/to/my-farm-advisor-runtime
cd my-farm-advisor/data-pipeline/field-health-dashboard
PY="${DATA_PIPELINE_DATA_ROOT}/data-pipeline/.venv/bin/python"

"$PY" src/build_dashboard.py                     # every grower with complete inputs
"$PY" src/build_dashboard.py --grower ia-grower  # one grower; the flag can be repeated
"$PY" src/build_dashboard.py --output /tmp/field_health.html --skip-csv
```

The build stops with a message if `DATA_PIPELINE_DATA_ROOT` is missing or no
farm has the full set of inputs. It prints the farms loaded and skipped, the
paths it wrote and a numbered list of findings. Quote the numbers a build
prints, not numbers from an earlier build.

## Output

- Page: `${DATA_PIPELINE_DATA_ROOT}/data-pipeline/shared/reports/field_health_dashboard.html`
  (about 5 MB for 20 fields).
- Score table: `${DATA_PIPELINE_DATA_ROOT}/data-pipeline/shared/reports/field_health_dashboard.csv`.
- With `--output PATH`, the page goes to `PATH` and the CSV beside it under the
  same name.

Both files are generated and stay out of the repository.

## What's inside

| Part of the page | What it shows |
|---|---|
| Filter bar | Farm buttons, health-band chips, a status line with the number of fields in focus, the active filters as tags, and Back, Reset filters and Download CSV |
| Step 1: Overview | Six cards, six sustainability tiles, a ranking of the Field Health Score, an acreage treemap and the written findings |
| Step 2, Zoom | A map that shows a dot, then the outline, then the name of a field as the reader zooms in; buttons that zoom to a farm or a field; three backgrounds; the crop sequence of every field by year |
| Step 2, Filter | Quick filters for common issues and a scatter chart on two chosen measures, with a box that keeps only the fields inside it |
| Canopy, weather, relations | NDVI through the year, peak NDVI by crop and by year, monthly rain and temperature, growing degree days, a scatterplot matrix and a correlation chart |
| Explain and Decide | Stacked bars that make up each score, and one card per issue with the fields concerned, a response and the decision left to the grower |
| Method | The thresholds of both scores and weight controls |
| Step 3: Details | A table of every field in focus, and a profile panel that opens for the selected field |

A field is **in focus** when it passes the farm buttons, the band chips, the
quick filter and the box. Every card, chart and list shows the same fields in
focus.

## Dependencies

The build runs in the data pipeline's Python environment and needs `plotly`,
`pandas`, `numpy`, `geopandas`, `rasterio` and `shapely`; `requirements.txt`
lists them with the versions tested. The chart library is copied into the HTML
file from the installed `plotly` package, so the page itself needs only a
browser.

## Safe edit scope

Edits should stay in this folder. Do not change parent `SKILL.md`, sibling
workflows, or root policy unless the task is about this dashboard.

## Notes for anyone changing the skill

- **The page has no build step of its own.** `src/dashboard_template.html` is
  the shell, and `src/dashboard_app.js` is one plain JavaScript file that the
  build inlines into it. Banner comments in the script mark its parts (data,
  state, score and focus, actions, HTML views, ranking, treemap, map, two
  measures, canopy, weather, relations, score parts). Edit the file directly.
  The build stops if the script contains `</script` or `<!--`, or if a
  placeholder of the template is missing.
- **Thresholds live in more than one place.** The points are computed in
  `compute_scores` in `src/scoring.py`. The Method section of the page prints
  the `rule` strings of `INDICATORS` and `CONSERVATION` in
  `src/build_dashboard.py`, which say the same thresholds in words, and the
  health bands are set both by `BANDS` there and by the grades in
  `scoring.py`. The tables in `GUIDE.md` and `DASHBOARD_INFO.md` repeat them
  too. Change them together.
- **Each issue has its own texts.** `issue()` in `src/build_dashboard.py`
  returns a title, the evidence, a suggested response and the decision left
  with the grower. One indicator can raise more than one issue with its own
  title, for example drainage raises "Slow drainage" on wet soil and "Rapidly
  drained soil" on droughty ground. The page groups the action cards by title,
  so a card's advice must fit every field it lists.
- **The map code is written for one version of the chart library.** The page
  was built and tested with plotly.py 7.2.0 (plotly.js 4.1.1, MapLibre GL 6.9.0),
  and `requirements.txt` keeps plotly to major version 7. The script contains
  work-arounds for the map, among them the worker started from a file, the
  single-step change of basemap, the names that are always drawn and the plain
  background used when no basemap can be loaded. They are listed in the Limits
  section of `GUIDE.md`. After moving to another major version, open the page
  from disk with and without a network connection before trusting it.
- **The level of detail of the map follows the zoom level.** The constants
  `POINT_MIN_ZOOM`, `OUTLINE_MIN_ZOOM` and `LABEL_MIN_ZOOM` (9, 10 and 12) in
  the script decide when a field is a dot, an outline or a named outline. The
  map always draws its seven layers in the same order, so the reader keeps the
  view while the fields shown change; a new layer goes at the end. Farm names
  are the last layer, and they are placed for the current view by `nameFarms`
  and moved by `nameFarmsFor`.
- **Text that describes the map must follow the code.** The note under the map,
  the subtitle of the map section and the guides all describe the map: its zoom
  levels, its backgrounds and how a farm is named. When the code changes, check
  each of them.
- **Check the page after a change.** Build it, then open the file from disk in a
  browser and look at the browser console. Use the farm buttons, the band chips,
  a quick filter, a box on the scatter chart, the zoom buttons and the three
  backgrounds. Repeat with the network connection blocked: the fields must then
  be drawn on the plain background and no error may be reported by the page.
- **Keep the page usable from the keyboard.** Every control is reached with the
  Tab key, and a control that is built again after it was used keeps the
  keyboard focus (`holdFocus` in the script).
