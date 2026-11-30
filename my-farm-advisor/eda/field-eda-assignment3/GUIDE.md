---
name: field-eda-assignment3
description: >
  Assignment 3 field-year seasonal dashboard — NDVI, precipitation,
  temperature/extremes, and cumulative GDD for one field-year.
version: 1.0.0
author: Boreal Bytes
tags: [eda, assignment3, dashboard, ndvi, weather, gdd]
---

# Workflow: field-eda-assignment3

## Description

Generate a single aligned 4-panel dashboard for field `ia-f3` (Iowa) during
the 2023 growing season. The crop is Corn (98.89 % CDL pixel share).
All four panels share a day-of-year x-axis so seasonal patterns can be
compared directly.

## When to Use This Workflow

- **Assignment 3 deliverable:** you need the approved seasonal dashboard.
- **Single field-year investigation:** quickly understand the interplay
  of vegetation health, rainfall, temperature extremes, and heat-unit
  accumulation for any one field-year.

## Prerequisites

```bash
cd /home/coder/my-farm-advisor-skills/my-farm-advisor/eda/field-eda-assignment3
export DATA_PIPELINE_DATA_ROOT="$HOME/my-farm-advisor-runtime"
source "${DATA_PIPELINE_DATA_ROOT}/data-pipeline/.venv/bin/activate"
```

## Dashboard Catalog

All outputs land in:
`${DATA_PIPELINE_DATA_ROOT}/data-pipeline/eda/assignment3/output/`

| # | File | Module | Story |
|---|------|--------|-------|
| 1 | `field_year_dashboard.png` | dashboard.py | 4-panel aligned dashboard for ia-f3 · 2023 · Corn |

### Panel Details

**Panel 1 — NDVI**
- 9 Sentinel-2 scenes from March 20 to November 30 — full growing season coverage.
- Bare soil NDVI 0.06 (Mar), rapid green-up through June (0.49), peak at 0.60 on July 18, then senescence into November (0.11).
- Callout: *"Peak NDVI 0.60 (Jul 18) — full corn canopy"*

**Panel 2 — Precipitation**
- Daily NASA POWER PRECTOTCORR bars.
- Spring (Apr–May ~85 mm/mo) wetter than summer (Jun–Jul ~30 mm/mo).
- Callout: *"Spring wet period Apr–May"*  and *"Drier summer Jun–Jul"*

**Panel 3 — Temperature & Extremes**
- Daily mean T2M line with T2M_MIN–T2M_MAX fill.
- Frost-free window: last freeze ~Apr 15, first freeze ~Oct 20.
- Annotations at 0 °C frost line crossing and heat stress >32 °C.

**Panel 4 — Cumulative GDD (base 10 °C)**
- Daily GDD = max(((T2M_MAX+T2M_MIN)/2 - 10), 0)
- Total: ~1940 GDD for 2023.
- Reference lines at 2500 GDD (soybean optimum) and 2800 GDD (corn optimum).

## Interpreting the Output

- NDVI shows a full-season corn arc: bare soil in March → rapid green-up through June → peak canopy at 0.60 in mid-July → senescence from September.
- Precipitation shows a spring peak and relative summer dry period.
- Temperature extremes highlight the frost-free window and summer heat.
- Cumulative GDD reaches 2107 — roughly 700 below the corn optimum (2800),
  indicating a moderate heat-unit year for corn in this Iowa location.

## Design Decisions

- **Single field-year-crop selection** hardcoded for reproducibility.
  Modify the `FIELD`, `YEAR`, and grower constants at the top of
  `dashboard.py` to target another field or year.
- **Static PNG only.** No interactive elements — the deliverable is a
  publication-ready single image.
- **Not tracking generated outputs.** PNGs go under the runtime tree,
  never into git.
- **EPSG:4326 source data.** NDVI GeoTIFFs are in EPSG:4326 and read
  natively with rasterio.
- **GDD base 10 °C** follows the standard agronomic formula.