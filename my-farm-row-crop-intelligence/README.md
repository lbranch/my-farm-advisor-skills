# Row Crop Intelligence Dashboard

A reusable skill that builds the **Field Health Intelligence** dashboard for a
grower: one self-contained HTML file, written from the grower's farm data by a
single build command. Every field receives a Field Health Score from 0 to 100,
built from soil, weather, crop rotation, terrain and satellite (NDVI) evidence,
and the page lets a grower compare fields, narrow the view to the fields that
need attention and read the evidence behind any score.

- **Self-contained.** The file (about 5 MB for a grower) holds the data, the
  drawing code and the field shapes. It opens from a double-click in any modern
  browser without a server and without an internet connection.
- **Grower level.** The build takes a grower slug (`--grower ia-grower`) and
  covers every field that grower has. Run it without `--grower` to include every
  grower with complete inputs.
- **Built on Ben Shneiderman's principles.** The page follows his visual
  information-seeking mantra: overview first, zoom and filter, then details on
  demand. [SUPPLEMENTARY_DASHBOARD_INFO.md](SUPPLEMENTARY_DASHBOARD_INFO.md)
  maps each principle to the part of the page that applies it.

## How to run it

```bash
export DATA_PIPELINE_DATA_ROOT=/absolute/path/to/my-farm-advisor-runtime
cd my-farm-row-crop-intelligence
PY="${DATA_PIPELINE_DATA_ROOT}/data-pipeline/.venv/bin/python"

# one grower (the flag can be repeated)
"$PY" src/build_dashboard.py --grower ia-grower

# every grower with complete inputs
"$PY" src/build_dashboard.py

# write the page somewhere else, or leave out the companion CSV
"$PY" src/build_dashboard.py --output /tmp/rc.html
"$PY" src/build_dashboard.py --skip-csv
```

`DATA_PIPELINE_DATA_ROOT` must be exported as an absolute path before the build;
the script stops with a message if it is missing. A farm is included when it has
its soil summary, weather, crop rotation and terrain tables and a boundary file.
Any farm without them is skipped and named in the output and in the page footer.
The build prints a summary of the findings, which are the numbers to quote.

Open the HTML file in a browser. No further step is needed. See
[examples/README.md](examples/README.md) for the shortest version and
[GUIDE.md](GUIDE.md) for the full guide.

## Where the data lives

The skill reads the data-pipeline runtime and writes only its two output files.
Nothing is read from or written into this repository.

| What | Path |
|---|---|
| Runtime root | `${DATA_PIPELINE_DATA_ROOT}`, set by the user |
| Runtime base | `${DATA_PIPELINE_DATA_ROOT}/data-pipeline` |
| Python environment | `${DATA_PIPELINE_DATA_ROOT}/data-pipeline/.venv` |
| Farm inputs | `${DATA_PIPELINE_DATA_ROOT}/data-pipeline/growers/<grower>/farms/<farm>/` |
| Dashboard | `${DATA_PIPELINE_DATA_ROOT}/data-pipeline/shared/reports/row_crop_intelligence_dashboard.html` |
| Score table | `${DATA_PIPELINE_DATA_ROOT}/data-pipeline/shared/reports/row_crop_intelligence_dashboard.csv` |

With `--output`, the page goes to the given path and the CSV beside it under the
same name.

## Dependencies

The build runs in the data pipeline's Python environment and needs `plotly`,
`pandas`, `numpy`, `geopandas`, `rasterio` and `shapely`. `requirements.txt`
lists them with the versions they were tested with.

The chart library (plotly.js, about 4.8 MB) is copied into the HTML file from
the installed `plotly` package, so the computer that opens the page needs
neither Python nor plotly. Parts of the page script are written for this version
of the library, so `requirements.txt` keeps `plotly` to the major version that
was tested.

## What is in this folder

| File | Purpose |
|---|---|
| `src/build_dashboard.py` | Loads the farms, assembles the data bundle, writes the HTML and the CSV |
| `src/loaders.py` | Reads the runtime tables and the NDVI scenes |
| `src/scoring.py` | Field Health Score and Conservation Priority Score |
| `src/intelligence_template.html` | Page shell: layout, styles and the placeholders the build fills |
| `src/intelligence_app.js` | Page script: draws every view from the data bundle and handles the filters |
| `requirements.txt` | Python packages the build needs, with the tested versions |
| `GUIDE.md` | Full guide: running, reading the page, scoring method, limits |
| `SUPPLEMENTARY_DASHBOARD_INFO.md` | Project documentation: datasets, interpretation, design principles, AI use |
| `AGENTS.md` | Notes for anyone (or any agent) changing this skill |
| `examples/README.md` | Quick start |

The two output files are generated at runtime and are not kept in this
repository.

## How AI was used

An AI coding agent (OpenCode, driving large language models served through
OpenRouter — this build's model was a DeepSeek V4.1 Flash variant) did the
implementation under the author's direction:

1. **Code.** The build script, the page script, the page template and the
   written findings the build generates were written by the agent.
2. **Design.** The agent proposed the layout and interactions and applied Ben
   Shneiderman's published principles to them; the sources it relied on are
   listed in `SUPPLEMENTARY_DASHBOARD_INFO.md`.
3. **Debugging and testing.** The agent traced defects in the rendered page and
   wrote headless-browser scripts that click through the page's controls and
   report any console error.
4. **Documentation.** This README, the guide and the project documentation were
   drafted by the agent from the code and from a real build.

The agent did not create or change any farm data. The data comes from the
my-farm-advisor pipeline, which downloads it from public sources: field
boundaries and crop history from USDA NASS, soil from USDA NRCS (SSURGO),
weather from NASA POWER, elevation from USGS 3DEP, and satellite scenes from
Landsat and Sentinel-2 through Microsoft Planetary Computer.

The score thresholds are rules of thumb written into `src/scoring.py` and
restated in the Method section of the page. They are judgement calls to review
with a local agronomist, not values fitted to yield data.
