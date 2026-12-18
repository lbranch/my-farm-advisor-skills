# Row Crop Intelligence Dashboard: quick start

```bash
export DATA_PIPELINE_DATA_ROOT=/absolute/path/to/my-farm-advisor-runtime
cd my-farm-row-crop-intelligence
PY="${DATA_PIPELINE_DATA_ROOT}/data-pipeline/.venv/bin/python"

"$PY" src/build_dashboard.py --grower ia-grower
```

The build writes two files to
`${DATA_PIPELINE_DATA_ROOT}/data-pipeline/shared/reports/`:

- `row_crop_intelligence_dashboard.html` — the interactive page.
- `row_crop_intelligence_dashboard.csv` — one row per field.

Open the HTML file in a browser. No server and no internet connection are
needed. Click a field on the map to zoom to its boundary and open its popup;
click **View full detail** in the popup to jump to the detail panel.

See [../README.md](../README.md) for the options and [../GUIDE.md](../GUIDE.md)
for the full guide.

## The test farm

The current build on this machine uses the Iowa grower `ia-grower` (farm
`ia-grower-iowa`): 10 fields and 11,898 acres. It is the worked example in
[../SUPPLEMENTARY_DASHBOARD_INFO.md](../SUPPLEMENTARY_DASHBOARD_INFO.md).
