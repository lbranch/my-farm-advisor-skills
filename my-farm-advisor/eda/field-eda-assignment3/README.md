# field-eda-assignment3

**Assignment 3 — Field-Year Seasonal Dashboard**

Selects one field (`ia-f3`), one year (2023), and its CDL crop (Corn,
98.89 %) from the Assignment 2 runtime dataset. Generates a single aligned
4-panel dashboard PNG with a shared day-of-year x-axis.

**Required panels:** NDVI, precipitation, temperature/extremes, cumulative GDD.

**Output:** `~/my-farm-advisor-runtime/data-pipeline/eda/assignment3/output/field_year_dashboard.png`

## Assignment

- **Workflow:** `field-eda-assignment3` (`src/dashboard.py`)
- **Current selection:** field `ia-f3`, year 2023, crop Corn (CDL 98.89 %)
- **Input files:**
  - Weather: `growers/ia-grower/farms/ia-grower-iowa/derived/tables/ia_grower_iowa_weather_2021_2025.csv`
  - NDVI: `growers/ia-grower/farms/ia-grower-iowa/fields/<field>/satellite/sentinel/manifest.json` + per-scene `*_ndvi.tif`
  - CDL crop: `growers/ia-grower/farms/ia-grower-iowa/derived/tables/ia_grower_iowa_2023_cdl.csv`
- **Weather metrics:** daily T2M (mean, max, min), PRECTOTCORR (precip), cumulative GDD base 10 °C
- **Dashboard path:** `eda/assignment3/output/field_year_dashboard.png`
- **Rerun:** edit `FIELD`, `YEAR`, `CROP` at the top of `src/dashboard.py`, then run `python src/dashboard.py`
- **Known limitations:** only fields ia-f1, ia-f2, ia-f3 have Sentinel-2 NDVI scenes (ia-f4 through ia-f10 have empty manifests); CDL crop labels are only available through 2023

## Quick start

```bash
cd /home/coder/my-farm-advisor-skills/my-farm-advisor/eda/field-eda-assignment3
export DATA_PIPELINE_DATA_ROOT="$HOME/my-farm-advisor-runtime"
source "${DATA_PIPELINE_DATA_ROOT}/data-pipeline/.venv/bin/activate"
python src/dashboard.py
```