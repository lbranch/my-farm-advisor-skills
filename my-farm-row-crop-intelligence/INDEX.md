# Row Crop Intelligence Dashboard — Index

Route by task. Open only what the task needs.

| Task | File |
|---|---|
| Run the build and look at the page | [README.md](README.md#how-to-run-it) |
| The shortest possible command | [examples/README.md](examples/README.md) |
| Understand a section of the page | [GUIDE.md](GUIDE.md#reading-the-page) |
| Understand the Field Health Score, bands and weights | [GUIDE.md](GUIDE.md#score-methodology) |
| Understand the Conservation Priority Score and the flagged issues | [GUIDE.md](GUIDE.md#conservation-priority-score) |
| Know what the page cannot do, and why | [GUIDE.md](GUIDE.md#limits) |
| Read the project overview, datasets and interpretation | [SUPPLEMENTARY_DASHBOARD_INFO.md](SUPPLEMENTARY_DASHBOARD_INFO.md) |
| See how AI tools were used | [SUPPLEMENTARY_DASHBOARD_INFO.md](SUPPLEMENTARY_DASHBOARD_INFO.md#how-ai-was-used) |
| Change the skill | [AGENTS.md](AGENTS.md) |
| Check the input files the build expects | [GUIDE.md](GUIDE.md#prerequisites) |

## How the pieces fit

```text
src/build_dashboard.py   reads runtime data -> scores fields -> fills the shell
  ├── src/loaders.py     reads farm tables, boundaries and NDVI scene manifests
  ├── src/scoring.py     Field Health Score + Conservation Priority thresholds
  └── src/intelligence_template.html  the shell, with the page script inlined
        └── src/intelligence_app.js   draws every view from the data bundle
```

The build writes one HTML file and one CSV to the runtime reports folder. See
[README.md](README.md#where-the-data-lives) for the exact paths.
