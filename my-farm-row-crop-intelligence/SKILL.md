---
name: my-farm-row-crop-intelligence
description: Reusable Row Crop Intelligence dashboard skill. Use when you need to build, run, or extend the field-level "Field Health Intelligence" dashboard for a grower — a self-contained Plotly HTML page (plus a CSV) with a KPI strip, a state-context field map coloured by health band, exploratory and canopy charts, weather and growing-degree-day series, soil and sustainability metrics, a written interpretation and a clickable field table with a detail panel. Works at the grower level, covering every field of the selected grower.
version: 1.0.0
author: final-project
tags: [dashboard, visualization, plotly, row-crop, health-score, ndvi, weather, soil, sustainability, geospatial, interactive]
---

# Row Crop Intelligence Dashboard

Build a single self-contained HTML page that turns a grower's farm data into a
clear, decision-support dashboard. One build scores every field, writes the
data, the drawing code and the field shapes into one file, and adds a companion
CSV. The reader opens the file in a browser — no server, no internet connection,
no Python.

## When to use it

- **Farm review.** See the health of every field of a grower in one place.
- **Season planning.** Find the fields that need drainage work, a rotation
  change, erosion control or a closer look at the canopy.
- **Reporting.** Send the HTML file by email or drop it on a shared drive; the
  reader needs only a browser.
- **Conservation planning.** The Conservation Priority Score ranks the fields
  with the most reasons to spend conservation effort on them first.

The dashboard is built for one grower at a time (`--grower ia-grower`) and
covers every field that grower has.

## Where to start

| I want to… | Open |
|---|---|
| Run the build and read the page | [`README.md`](README.md) |
| Route by task (run, output, data, scoring, limits) | [`INDEX.md`](INDEX.md) |
| Read the full guide to the page and the scores | [`GUIDE.md`](GUIDE.md) |
| Read the project, dataset and interpretation notes | [`SUPPLEMENTARY_DASHBOARD_INFO.md`](SUPPLEMENTARY_DASHBOARD_INFO.md) |
| Change the skill | [`AGENTS.md`](AGENTS.md) |
| See the shortest possible command | [`examples/README.md`](examples/README.md) |

## What it produces

| Output | What it is |
|---|---|
| `row_crop_intelligence_dashboard.html` | The interactive page, about 5 MB. Holds the data, the chart library and the field shapes |
| `row_crop_intelligence_dashboard.csv` | One row per field: score and band, the points and value of each indicator, the canopy measures and the Conservation Priority Score |

Both are written to
`${DATA_PIPELINE_DATA_ROOT}/data-pipeline/shared/reports/` by default and are
generated at runtime, not kept in the repository.

## The three-step contract

The page follows Ben Shneiderman's mantra — **overview first, zoom and filter,
then details on demand** — and its parts are named in that order:

1. **Overview** — a filter bar, six KPI cards and a written findings list.
2. **Zoom and filter** — a field map coloured by health band, the pillar chart
   and the grower comparison, plus a clickable table and exploratory charts.
3. **Details on demand** — click any field on the map or table to open its
   popup and a full detail panel (gauge, indicator points, conservation
   reasons, field boundary, NDVI, weather and degree days).

Read [`GUIDE.md`](GUIDE.md) for every section, the scoring method and the
limits.
