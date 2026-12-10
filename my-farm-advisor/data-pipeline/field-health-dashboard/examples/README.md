# Field Health Dashboard: quick start

The short way to build the dashboard and read it. [GUIDE.md](../GUIDE.md) has
the full guide.

## 1. Build the page

The data pipeline's Python environment must have the packages listed in
[requirements.txt](../requirements.txt). At least one farm must have its soil,
weather, crop rotation and terrain tables and a boundary file.

```bash
export DATA_PIPELINE_DATA_ROOT=/absolute/path/to/my-farm-advisor-runtime
cd my-farm-advisor/data-pipeline/field-health-dashboard
PY="${DATA_PIPELINE_DATA_ROOT}/data-pipeline/.venv/bin/python"

"$PY" -m pip install -r requirements.txt   # once, if a package is missing
"$PY" src/build_dashboard.py
```

The build writes two files and prints a summary of the findings:

```
${DATA_PIPELINE_DATA_ROOT}/data-pipeline/shared/reports/field_health_dashboard.html
${DATA_PIPELINE_DATA_ROOT}/data-pipeline/shared/reports/field_health_dashboard.csv
```

To build for one grower only, add `--grower ia-grower`. The flag selects a
grower, and the page then holds that grower's farms.

## 2. Open the page

Double-click the HTML file, or drag it into a browser window. No server and
no internet connection are needed: the data, the charts and the field shapes
are inside the file. With a connection the map has a basemap behind the
fields; without one the fields are drawn on a plain background.

## 3. Read the page in three steps

1. **Overview.** The six cards at the top count every field, and the first
   chart ranks the fields by Field Health Score.
2. **Zoom and filter.** Click a farm button (Iowa or Illinois) in the bar at
   the top to see that farm alone. Rest on any dot, bar or map field to read
   its details. Use the buttons above the map to zoom to a farm.
3. **Details.** Click a field anywhere, for example on the map or in the
   table, to open its profile on the right: the points earned by each
   indicator, the measured values and the issues flagged on that field.

Every control can also be reached with the Tab key: buttons are used with
Enter or Space, and the drop-down lists with the arrow keys.
