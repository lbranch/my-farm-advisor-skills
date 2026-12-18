# Provenance

## my-farm-row-crop-intelligence

- source_repo: N/A (authored in this repository for the final project)
- source_local_path: `my-farm-advisor/data-pipeline/field-health-dashboard/` (in this repository)
- source_ref: N/A
- source_commit: N/A
- source_status: N/A
- source_path: `my-farm-advisor/data-pipeline/field-health-dashboard/src/`
- destination_path: `my-farm-row-crop-intelligence/`
- import_date: 2026-12-18
- exclusions: the classic Shneiderman page of the source subskill
  (`dashboard_template.html`, `dashboard_app.js`) and its reweighting controls;
  generated runtime outputs.
- local_modifications: Re-packaged the intelligence design of the
  `field-health-dashboard` subskill as its own reusable, grower-level skill. The
  payload engine (`build_dashboard.py`, `loaders.py`, `scoring.py`) and the
  intelligence page (`intelligence_template.html`, `intelligence_app.js`) were
  copied and adapted: the build now produces a single design, the default output
  name is `row_crop_intelligence_dashboard.html`, the page title is "Field
  Health Intelligence", and the map zooms to a selected field's boundary. The
  documentation set (`SKILL.md`, `README.md`, `INDEX.md`, `AGENTS.md`,
  `GUIDE.md`, `SUPPLEMENTARY_DASHBOARD_INFO.md`) was written fresh for this
  skill.
- update_procedure: This skill is standalone. To pick up engine fixes from the
  source subskill, re-copy `src/build_dashboard.py`, `src/loaders.py`,
  `src/scoring.py`, `src/intelligence_template.html` and `src/intelligence_app.js`
  from `my-farm-advisor/data-pipeline/field-health-dashboard/src/`, then re-apply
  the single-design adaptations described in `local_modifications` and re-run
  `./scripts/validate.sh` from the repository root.
