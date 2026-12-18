# Row Crop Intelligence Dashboard — Agent Notes

Local operating rules for anyone (or any agent) changing this skill. Read
[README.md](README.md) for the run instructions and [GUIDE.md](GUIDE.md) for the
page and the scoring method.

## Invocation

```bash
export DATA_PIPELINE_DATA_ROOT=/absolute/path/to/my-farm-advisor-runtime
cd my-farm-row-crop-intelligence
PY="${DATA_PIPELINE_DATA_ROOT}/data-pipeline/.venv/bin/python"

"$PY" src/build_dashboard.py --grower ia-grower
"$PY" src/build_dashboard.py --output /tmp/rc.html --skip-csv
```

The build prints the farms it loaded and skipped, the paths it wrote and a
numbered list of findings. Quote the numbers a build prints, not numbers from an
earlier build.

## Output

- Page: `${DATA_PIPELINE_DATA_ROOT}/data-pipeline/shared/reports/row_crop_intelligence_dashboard.html`
- Score table: `${DATA_PIPELINE_DATA_ROOT}/data-pipeline/shared/reports/row_crop_intelligence_dashboard.csv`
- With `--output PATH`, the page goes to `PATH` and the CSV beside it.

Both files are generated and stay out of the repository.

## Dependencies

The build runs in the data pipeline's Python environment and needs `plotly`,
`pandas`, `numpy`, `geopandas`, `rasterio` and `shapely` (`requirements.txt`).
The chart library is copied into the HTML file from the installed `plotly`
package, so the page itself needs only a browser.

## Safe edit scope

Edits should stay in this folder. Do not change parent repository policy, sibling
skills, or the `field-health-dashboard` subskill unless the task is about them.

## Notes for anyone changing the skill

- **There is one page design.** `src/intelligence_template.html` is the shell and
  `src/intelligence_app.js` is its script. The build pairs a shell with the
  script of the same stem (`_app_script_for`), so a shell called
  `foo_template.html` wants `foo_app.js`. The build stops if the script contains
  `</script` or `<!--`, or if a placeholder of the template is missing
  (`__TITLE__`, `__LEDE__`, `__GENERATED__`, `__PAYLOAD__`, `__PLOTLY_JS__`,
  `__APP_JS__`).
- **The page has no build step of its own.** `src/intelligence_template.html` is
  the shell and `src/intelligence_app.js` is one plain JavaScript file that the
  build inlines into it. Banner comments in the script mark its parts (data,
  state, controls, KPI, map, pillars, comparison, exploratory, series, table,
  detail, popup, method, interpretation). Edit the file directly.
- **The state outline is built from the shared geoadmin file.** `state_outlines`
  in `src/build_dashboard.py` reads
  `shared/geoadmin/l1_states/states_usa.geojson`, keeps only the states that hold
  fields and thins each with shapely. A missing file or library simply writes the
  page without the outline.
- **Thresholds live in more than one place.** The points are computed in
  `compute_scores` in `src/scoring.py`. The Method section of the page prints the
  `rule` strings of `INDICATORS` and `CONSERVATION` in `src/build_dashboard.py`,
  which restate the same thresholds in words, and the health bands are set both
  by `BANDS` there and by the grades in `scoring.py`. The tables in `GUIDE.md`
  and `SUPPLEMENTARY_DASHBOARD_INFO.md` repeat them too. Change them together.
- **Each issue has its own texts.** `issue()` in `src/build_dashboard.py` returns
  a title, the evidence, a suggested response and the decision left with the
  grower. One indicator can raise more than one issue with its own title, for
  example drainage raises "Slow drainage" on wet soil and "Rapidly drained soil"
  on droughty ground. The page groups the action cards by title, so a card's
  advice must fit every field it lists.
- **The map code is written for one version of the chart library.** The page is
  built and tested with plotly.py 7.2.0 (plotly.js 4.1.1). `requirements.txt`
  keeps `plotly` to major version 7. After moving to another major version, open
  the page from disk and click through the map, the popup and the detail panel
  before trusting it.
- **The map follows the selected field.** `state.focus` holds the field the map
  is zoomed to. `selectField` sets it and redraws the map; the `⤢ Whole state`
  button (`resetMapView`) clears it. The map draws the focus field's outline on
  top, fits the view to its boundary, and binds the `plotly_click` handler once
  (`el._fhClickBound`) so redraws do not stack listeners. Keep those three in
  step.
- **Text that describes the map must follow the code.** The note under the map,
  the subtitle of the map card and the guides all describe the map. When the
  code changes, check each of them.
- **Check the page after a change.** Build it, open the file from disk in a
  browser, and look at the browser console. Use the filters, click a field (the
  popup, the "View full detail" button and the "Whole state" button must all
  work), and confirm there are no console errors. There must be no
  `Math.random()` or placeholder values anywhere in the page: every number is
  computed from the data bundle.
- **Keep the page usable from the keyboard.** Every control is reached with the
  Tab key.

## Validation

Run from the repository root after a structural change:

```bash
./scripts/validate.sh
```
