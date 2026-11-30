---
name: field-eda-assignment3
description: >
  Assignment 3 field-year dashboard combining NDVI, precipitation,
  temperature/extremes, and cumulative GDD on a shared time axis.
  Selects one field-year and its CDL crop, generates a single aligned
  dashboard PNG with annotations.
license: Apache-2.0
metadata:
  author: Clayton Young / Superior Byte Works, LLC (@borealBytes)
  skill-author: Boreal Bytes
  skill-version: "1.0.0"
  assignment: "3"
  dataset: my-farm-advisor-assignment2
  runtime-data-root: DATA_PIPELINE_DATA_ROOT
---

# field-eda-assignment3

**Assignment 3 — Field-Year Seasonal Dashboard**  
**Selection:** `ia-f3`, 2023, Corn (CDL 98.89 % dominant)  
**Output:** `${DATA_PIPELINE_DATA_ROOT}/data-pipeline/eda/assignment3/output/field_year_dashboard.png`

## Start Here

Open the [GUIDE.md](GUIDE.md) for the full workflow walkthrough, then run:

```bash
cd /home/coder/my-farm-advisor-skills/my-farm-advisor/eda/field-eda-assignment3
export DATA_PIPELINE_DATA_ROOT="$HOME/my-farm-advisor-runtime"
source "${DATA_PIPELINE_DATA_ROOT}/data-pipeline/.venv/bin/activate"
python src/dashboard.py
```

### Dashboard Panels (shared x-axis)

| # | Panel | Data Source |
|---|-------|-------------|
| 1 | NDVI | Sentinel-2 scene mean from per-scene GeoTIFFs |
| 2 | Precipitation | NASA POWER daily (PRECTOTCORR) |
| 3 | Temperature & Extremes | NASA POWER daily (T2M, T2M_MAX, T2M_MIN) |
| 4 | Cumulative GDD | Derived from T2M base 10 °C |

### Routing

This is a subskill of the **EDA** subtree within My Farm Advisor. Load the
umbrella skill first, then open this guide when the task is "run the
Assignment 3 field-year dashboard".