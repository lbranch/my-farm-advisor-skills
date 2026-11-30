# Local Instructions

## Purpose

This folder owns the Assignment 3 field-year seasonal dashboard: a single
aligned 4-panel PNG (NDVI, precipitation, temperature/extremes, cumulative
GDD) for one field-year-crop combination selected from the runtime data.

## Safe edit scope

Edits should stay in this folder and its children unless the user explicitly
asks for a broader skill change. Do not change parent `SKILL.md`, sibling EDA
workflows, or root policy from a subskill task unless explicitly requested.

## Read nearby docs first

Read `GUIDE.md` first. If routing context is needed, read `../INDEX.md` and
`../../SKILL.md`.

## Local validation

Run `./scripts/validate.sh` from the repository root after structural changes.
After editing the dashboard script, run it to verify the PNG is generated:

```bash
export DATA_PIPELINE_DATA_ROOT="$HOME/my-farm-advisor-runtime"
source "${DATA_PIPELINE_DATA_ROOT}/data-pipeline/.venv/bin/activate"
python src/dashboard.py
```

## Generated output policy

Do NOT commit generated PNGs from this subskill. All generated artifacts go
under `${DATA_PIPELINE_DATA_ROOT}/data-pipeline/eda/assignment3/`.