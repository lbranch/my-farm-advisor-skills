# Provenance — field-eda-assignment3

| Field | Value |
|---|---|
| **Skill** | `field-eda-assignment3` |
| **Author** | Boreal Bytes |
| **Source** | My Farm Advisor umbrella skill, EDA subtree `(my-farm-advisor/eda/)` |
| **Assignment** | 3 |
| **Created** | 2026-11-25 |
| **Dataset** | 3 growers × 10 fields under `my-farm-advisor-runtime/data-pipeline/growers/` |
| **Selected Field** | ia-f3, 2023, Corn (CDL 98.89 %) |

## Dependencies

No new PyPI packages. Uses the existing `.venv` at
`${DATA_PIPELINE_DATA_ROOT}/data-pipeline/.venv` which provides:

- pandas, numpy, matplotlib
- rasterio (for NDVI GeoTIFF mean extraction)

## Output Scope

Generated PNGs are **not committed** — they live under
`${DATA_PIPELINE_DATA_ROOT}/data-pipeline/eda/assignment3/output/`.

## Attribution

Based on the Assignment 3 field-year dashboard design, using runtime data from
the My Farm Advisor data pipeline.