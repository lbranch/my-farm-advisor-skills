#!/usr/bin/env python3
"""Build the self-contained Row Crop Intelligence dashboard (one HTML file).

The page is a compact grower console for one operation: a filter bar and a KPI
strip, a state-context field map whose field outlines are coloured by health
band, KPI-style field popups, exploratory charts, canopy and weather time
series, a written interpretation and a field-by-field table with a detail panel.
It follows Ben Shneiderman's visual information-seeking mantra: overview first,
zoom and filter, then details on demand.

This script assembles one data bundle (the payload). The page script
(intelligence_app.js) draws every view from that bundle, so the filters and the
selected field stay in step across the whole page.

Usage
-----
    export DATA_PIPELINE_DATA_ROOT=/absolute/path/to/my-farm-advisor-runtime
    python src/build_dashboard.py                        # every grower with complete inputs
    python src/build_dashboard.py --grower ia-grower     # one grower (flag is repeatable)
    python src/build_dashboard.py --output /tmp/rc.html

Inputs
------
    src/intelligence_template.html   shell with the layout, styles and placeholders
    src/intelligence_app.js          script: draws every view from the payload

Output (default location)
-------------------------
    ${DATA_PIPELINE_DATA_ROOT}/data-pipeline/shared/reports/row_crop_intelligence_dashboard.html
    ${DATA_PIPELINE_DATA_ROOT}/data-pipeline/shared/reports/row_crop_intelligence_dashboard.csv
"""

from __future__ import annotations

import argparse
import json
import math
import sys
import warnings
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from shapely.geometry import mapping, shape
from shapely.geometry.polygon import orient

_SRC = Path(__file__).resolve().parent
if str(_SRC) not in sys.path:
    sys.path.insert(0, str(_SRC))

from loaders import daily_gdd_f, load_farm, peak_ndvi_by_year, runtime_root, scan_farms  # noqa: E402
from scoring import compute_scores  # noqa: E402

BANDS = [
    {"name": "Excellent", "min": 85, "color": "#1a9850"},
    {"name": "Good", "min": 70, "color": "#a6d96a"},
    {"name": "Watch", "min": 55, "color": "#fdae61"},
    {"name": "Act Now", "min": 0, "color": "#d73027"},
]

# Field Health Score indicators. `max` points add up to 100; `key` matches the
# s_<key> columns written by scoring.compute_scores. The `rule` text restates the
# thresholds coded in scoring.py: change the two together.
INDICATORS = [
    {
        "key": "aws",
        "name": "Available water storage",
        "short": "Water storage",
        "max": 25,
        "soil": True,
        "why": "Inches of plant-available water the soil profile can hold (SSURGO, weighted by map unit share). Stored water carries a crop through dry spells.",
        "rule": "8 in or more: 25 · 6 to 8: 20 · 4 to 6: 15 · 3 to 4: 8 · under 3: 3",
    },
    {
        "key": "om",
        "name": "Organic matter",
        "short": "Organic matter",
        "max": 10,
        "soil": True,
        "why": "Organic matter improves soil structure, water holding and nutrient supply.",
        "rule": "3% or more: 10 · 2 to 3%: 7 · 1.5 to 2%: 5 · under 1.5%: 2",
    },
    {
        "key": "ph",
        "name": "Soil pH",
        "short": "pH",
        "max": 10,
        "soil": True,
        "why": "Nutrients are most available between pH 6.0 and 7.2 for corn and soybeans.",
        "rule": "6.0 to 7.2: 10 · 5.5 to 6.0 or 7.2 to 7.5: 6 · otherwise: 2",
    },
    {
        "key": "drain",
        "name": "Drainage",
        "short": "Drainage",
        "max": 10,
        "soil": True,
        "why": "Well-drained soils allow timely planting and keep nitrogen from being lost; very wet or very droughty classes are penalised.",
        "rule": "Well drained: 10 · Moderately well: 8 · Somewhat excessively: 6 · Excessively or Somewhat poorly: 5 · Poorly: 3 · Very poorly: 2",
    },
    {
        "key": "heat",
        "name": "Heat stress",
        "short": "Heat stress",
        "max": 10,
        "why": "Growing-season days above 32 °C, averaged over the weather record. Pollination and grain fill suffer in sustained heat.",
        "rule": "5 or fewer: 10 · 6 to 15: 8 · 16 to 25: 6 · 26 to 40: 4 · more than 40: 2",
    },
    {
        "key": "precip",
        "name": "Growing-season rain",
        "short": "Season rain",
        "max": 10,
        "why": "May to September rainfall, averaged per year. Too little limits yield; too much delays fieldwork and leaches nutrients.",
        "rule": "350 to 550 mm: 10 · 250 to 350 or 550 to 650: 7 · otherwise: 4",
    },
    {
        "key": "rot",
        "name": "Crop rotation",
        "short": "Rotation",
        "max": 15,
        "why": "The longest run of the same crop in the crop-history record. Rotation breaks pest and disease cycles and protects yield.",
        "rule": "No repeated crop: 15 · no crop record: 12 · two in a row: 8 · three or more in a row: 4",
    },
    {
        "key": "slope",
        "name": "Slope",
        "short": "Slope",
        "max": 10,
        "why": "Median slope inside the field from the terrain model. Steeper ground loses soil and water to erosion and runoff.",
        "rule": "0 to 2%: 10 · 2 to 5%: 8 · 5 to 10%: 6 · 10 to 15%: 4 · over 15%: 2",
    },
]

# Conservation Priority Score factors. `key` matches the c_<key> columns written
# by scoring.compute_scores.
CONSERVATION = [
    {"key": "slope", "name": "Slope", "max": 35, "rule": "over 10%: 35 · 5 to 10%: 20 · 2 to 5%: 10 · flatter: 0"},
    {"key": "drain", "name": "Drainage", "max": 25, "rule": "Poorly or Very poorly: 25 · Somewhat poorly: 15 · any other non-ideal class: 8 · Well drained: 0"},
    {"key": "rot", "name": "Repeated crop", "max": 20, "rule": "three or more in a row: 20 · two in a row: 10 · otherwise: 0"},
    {"key": "om", "name": "Low organic matter", "max": 10, "rule": "under 1.5%: 10 · 1.5 to 2%: 7 · otherwise: 0"},
    {"key": "aws", "name": "Low water storage", "max": 10, "rule": "under 4 in: 10 · 4 to 6 in: 5 · otherwise: 0"},
]

GROWER_COLORS = ["#7570b3", "#1b9e77", "#d95f02", "#e7298a", "#66a61e", "#e6ab02", "#a6761d", "#666666"]
STATE_NAMES = {
    "AL": "Alabama", "AR": "Arkansas", "IA": "Iowa", "IL": "Illinois", "IN": "Indiana",
    "KS": "Kansas", "KY": "Kentucky", "MI": "Michigan", "MN": "Minnesota", "MO": "Missouri",
    "NE": "Nebraska", "ND": "North Dakota", "OH": "Ohio", "SD": "South Dakota", "WI": "Wisconsin",
}
WET_DRAINAGE = ("Somewhat poorly drained", "Poorly drained", "Very poorly drained")
WELL_DRAINED = ("Well drained", "Moderately well drained")

# Sentences that compare fields or crops are only written with this many fields or field-years.
MIN_FIELDS_FOR_COMPARISON = 6
MIN_FIELD_YEARS_FOR_CROP = 4

# A within-field NDVI spread at or above this value flags uneven growth.
UNEVEN_CANOPY_CV = 0.08

CROP_COLORS = {"Corn": "#e3a21a", "Soybeans": "#7b5aa6"}

# The one page design this skill builds: the shell, the default file name used
# when no --output is given, and the page title. The shell's matching page
# script is <stem>_app.js (see _app_script_for).
TEMPLATE = "intelligence_template.html"
DEFAULT_OUTPUT = "row_crop_intelligence_dashboard.html"
PAGE_TITLE = "Field Health Intelligence"


# ---------------------------------------------------------------- helpers


def _num(value, digits: int = 2):
    """Round to `digits`, or None when the value is missing (never NaN or inf)."""
    if value is None or (not isinstance(value, str) and pd.isna(value)):
        return None
    return round(float(value), digits)


def _int(value):
    v = _num(value, 0)
    return None if v is None else int(v)


def _text(value):
    """A clean string, or None for missing values."""
    if value is None or (not isinstance(value, str) and pd.isna(value)):
        return None
    s = str(value).strip()
    return s if s and s.lower() not in ("nan", "none") else None


def _clean(obj):
    """Replace NaN and infinities with None so the bundle is strict JSON."""
    if isinstance(obj, float):
        return obj if math.isfinite(obj) else None
    if isinstance(obj, dict):
        return {str(k): _clean(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_clean(v) for v in obj]
    return obj


def _join(parts: list[str]) -> str:
    if len(parts) <= 2:
        return " and ".join(parts)
    return ", ".join(parts[:-1]) + " and " + parts[-1]


def _plural(n: int, word: str) -> str:
    return f"{n} {word}{'' if n == 1 else 's'}"


def _corr(a: pd.Series, b: pd.Series) -> float:
    m = a.notna() & b.notna()
    if m.sum() < 4:
        return float("nan")
    return float(a[m].corr(b[m]))


def grower_labels(fields: pd.DataFrame) -> dict[str, str]:
    """Grower slug to the short name shown in charts.

    The state name from the boundary table is used (farm.json is not reliable
    here); if two growers share a state the slug is added to keep names unique.
    """
    out: dict[str, str] = {}
    used: set[str] = set()
    for g in sorted(fields["grower"].unique()):
        grp = fields[fields["grower"] == g]
        states = grp["state"].dropna()
        state = str(grp["state"].mode().iat[0]) if len(states) else ""
        label = STATE_NAMES.get(state, g.replace("-", " ").title())
        if label in used:
            label = f"{label} ({g})"
        used.add(label)
        out[g] = label
    return out


def _crop_years(row: dict) -> dict[int, str]:
    """Crop per year from the crop-history record, e.g. 2019-2023."""
    start = _int(row.get("history_start_year"))
    if start is None:
        return {}
    out: dict[int, str] = {}
    for i, crop in enumerate(str(row.get("rotation_sequence") or "").split("->")):
        name = _text(crop)
        if name:
            out[start + i] = name
    return out


def _rotation_years(fields: pd.DataFrame) -> list[dict]:
    """One timeline column per year, shared by every field.

    record     year covered by the crop-history record
    predicted  the crop the pipeline expects next (a heuristic, not an observation)
    reported   latest crop carried by the field boundary record
    """
    start, end = _int(fields["history_start_year"].min()), _int(fields["history_end_year"].max())
    latest = _int(fields["crop_year"].max()) if "crop_year" in fields else None
    years: list[dict] = []
    if start is not None and end is not None:
        years += [{"year": y, "kind": "record"} for y in range(start, end + 1)]
        if latest and latest > end:
            if latest > end + 1:
                years.append({"year": end + 1, "kind": "predicted"})
            years.append({"year": latest, "kind": "reported"})
        else:
            years.append({"year": end + 1, "kind": "predicted"})
    elif latest:
        years.append({"year": latest, "kind": "reported"})
    return years


# ---------------------------------------------------------------- alerts


def issue(key: str, r: dict, ctx: dict) -> tuple[str, str, str, str] | None:
    """(title, detail, action, decision) for an indicator that is losing points.

    The dashboard shows the flag, the evidence and a suggested response; the
    decision is the choice it leaves with the grower. The three belong to the
    issue and not to the indicator: drainage raises "Slow drainage" on wet
    soil and "Rapidly drained soil" on droughty ground, which need opposite
    advice. The page groups fields by title, so a card gives one text to the
    fields it lists.
    """
    if key == "aws":
        return (
            "Low water storage",
            f"The soil holds an estimated {r['total_aws_inches']:.1f} in of plant-available water; the score gives full credit from 8 in.",
            "Dry spells in July and August are the main risk. Choose drought-tolerant hybrids, keep residue in place, and build water-holding organic matter with cover crops or less tillage.",
            "Decide whether these fields should move to more drought-tolerant crops, or whether building water-holding organic matter is worth the investment.",
        )
    if key == "om":
        return (
            "Low organic matter",
            f"Organic matter averages {r['avg_om_pct']:.1f}%; the score gives full credit from 3%.",
            "Build organic matter with cover crops, reduced tillage, and manure or compost where available.",
            "Choose between cover crops, reduced tillage and manure, and which fields to start with.",
        )
    if key == "ph":
        if r["avg_ph"] < 6:
            return (
                "Acid soil",
                f"pH averages {r['avg_ph']:.1f}, below the 6.0 to 7.2 range the score treats as ideal.",
                "Apply lime based on a soil test to bring pH into the 6.0 to 7.2 range.",
                "Take a soil test before applying lime so the rate matches the field.",
            )
        return (
            "Alkaline soil",
            f"pH averages {r['avg_ph']:.1f}, above the 6.0 to 7.2 range the score treats as ideal.",
            "Apply no further lime and check that micronutrients such as zinc and boron are not becoming less available.",
            "Decide whether to stop any further lime on these fields and whether a micronutrient test is worth its cost.",
        )
    if key == "drain":
        cls = str(r["drainage_class"])
        if cls in WET_DRAINAGE:
            return (
                "Slow drainage",
                f"SSURGO drainage class: {cls.lower()}. Wet soils can delay planting and lose nitrogen.",
                "Improve outlets or tile drainage where practical, and split nitrogen applications so less is lost in wet spells.",
                "Weigh the cost of improving drainage against the yield lost in wet years.",
            )
        return (
            "Rapidly drained soil",
            f"SSURGO drainage class: {cls.lower()}. Water leaves the root zone quickly, so dry spells hit harder.",
            "Build water-holding organic matter and plan drought-tolerant crops, or irrigation, on the driest ground.",
            "Decide whether irrigation, or a crop that needs less water, is worth it on the driest ground.",
        )
    if key == "heat":
        return (
            "Heat stress",
            f"About {int(round(r['hot_days']))} days a season above 32 °C ({ctx['weather_years']}, May to September average); the score gives full credit at 5 or fewer.",
            "Choose hybrids rated for heat and plant early so pollination comes before the hottest weeks.",
            "Check that hybrid maturity choices and planting dates still suit the number of hot days these fields now see.",
        )
    if key == "precip":
        if r["precip_mm"] < 350:
            return (
                "Low growing-season rain",
                f"About {int(round(r['precip_mm']))} mm falls from May to September in an average year ({ctx['weather_years']}); the score's ideal range is 350 to 550 mm.",
                "Treat stored water as the main defence: keep residue in place and build organic matter.",
                "Decide how far the yield plan can rest on stored soil water when a season is this dry.",
            )
        return (
            "Wet growing seasons",
            f"About {int(round(r['precip_mm']))} mm falls from May to September in an average year ({ctx['weather_years']}); the score's ideal range is 350 to 550 mm.",
            "Plan for timely fieldwork and make sure drainage outlets can handle heavy rain.",
            "Review fieldwork timing and drainage capacity against the rainfall these fields receive.",
        )
    if key == "rot":
        return (
            "Repeated crop",
            f"{r['repeat_crop']} appears {int(r['max_same_crop_run'])} years in a row in the {int(r['history_start_year'])} to {int(r['history_end_year'])} crop record; alternating crops earn full credit.",
            "Return to a corn-soybean rotation to break pest and disease cycles and protect yield.",
            "Plan a return to rotation where the lease and the market allow.",
        )
    if key == "slope":
        return (
            "Steep ground",
            f"The median slope is {r['slope_percent_p50']:.1f}%; flatter ground earns more points.",
            "Limit erosion with reduced tillage, contour farming and grassed waterways on the steepest parts.",
            "Choose between erosion controls and taking the steepest ground out of row-crop production.",
        )
    return None


def field_alerts(r: dict, ctx: dict) -> list[dict]:
    """Rule-based flags for one field.

    An indicator is flagged when it loses at least 40% (medium) or 60% (high)
    of its points. The rules use fixed thresholds, so flags do not move when
    the reader re-weights the score in the dashboard.
    """
    out: list[dict] = []
    for ind in INDICATORS:
        lost = 1 - int(r[f"s_{ind['key']}"]) / ind["max"]
        level = "high" if lost >= 0.6 else "medium" if lost >= 0.4 else None
        if not level:
            continue
        text = issue(ind["key"], r, ctx)
        if text:
            out.append(
                {
                    "code": ind["key"],
                    "level": level,
                    "title": text[0],
                    "detail": text[1],
                    "action": text[2],
                    "prompt": text[3],
                }
            )
    cv = _num(r.get("ndvi_spatial_cv"))
    if cv is not None and cv >= UNEVEN_CANOPY_CV:
        out.append(
            {
                "code": "cv",
                "level": "note",
                "title": "Uneven canopy",
                "detail": f"Within-field NDVI variability is {cv:.2f} at peak canopy, higher than most fields.",
                "action": "Walk the field or take zone soil samples to find out why some areas underperform; "
                "drainage, compaction and pH are common causes.",
                "prompt": "Find the cause before treating the whole field: zone soil samples or a walk-through "
                "show where the poor areas are.",
            }
        )
    return out


# ---------------------------------------------------------------- NDVI comparisons


def _field_years(records: list[dict], years: list[dict], kinds: tuple[str, ...]) -> list[tuple]:
    """(key, crop, year, peak_ndvi) for every field-year with a known crop and a peak."""
    wanted = set(kinds)
    out = []
    for rec in records:
        for year, crop, kind in zip([y["year"] for y in years], rec["rot"]["crops"], rec["rot"]["kinds"]):
            v = rec["ndvi"]["peaks"].get(str(year))
            if kind in wanted and crop and v is not None:
                out.append((rec["key"], crop, year, v))
    return out


def ndvi_relative(records: list[dict], years: list[dict]) -> dict[str, dict]:
    """Compare each field only with fields that grew the same crop in the same year.

    rel
        Mean over the crop-record years of
        (field peak / average peak of all fields growing that crop that year),
        written as a percentage difference: 0 matches the peers, +8 is 8% above.
    crops
        The field's mean peak per crop.
    """
    field_years = _field_years(records, years, ("record",))
    if not field_years:
        return {}
    groups: dict[tuple[str, int], list[float]] = defaultdict(list)
    for _, crop, year, v in field_years:
        groups[(crop, year)].append(v)
    reference = {k: float(np.mean(v)) for k, v in groups.items()}

    ratios: dict[str, list[float]] = defaultdict(list)
    out: dict[str, dict] = {}
    for rec in records:
        by_crop: dict[str, list[float]] = defaultdict(list)
        for year, crop, kind in zip([y["year"] for y in years], rec["rot"]["crops"], rec["rot"]["kinds"]):
            v = rec["ndvi"]["peaks"].get(str(year))
            if crop and v is not None:
                by_crop[crop].append(v)
                if kind == "record" and reference.get((crop, year)):
                    ratios[rec["key"]].append(v / reference[(crop, year)])
        out[rec["key"]] = {"rel": None, "crops": {c: round(float(np.mean(v)), 3) for c, v in sorted(by_crop.items())}}
    for key, vals in ratios.items():
        out[key]["rel"] = round((float(np.mean(vals)) - 1) * 100, 1)
    return out


# ---------------------------------------------------------------- narrative


def _signed(value: float, digits: int = 0, suffix: str = "") -> str:
    """A number with an explicit sign and a true minus sign, for example +10% or −6%.

    A value that rounds to zero is shown without a sign.
    """
    if round(abs(value), digits) == 0:
        return f"{0:.{digits}f}{suffix}"
    return f"{'+' if value >= 0 else '−'}{abs(value):.{digits}f}{suffix}"


def _count(n: int, one: str, many: str, zero: str | None = None) -> str:
    """Verb agreement for counts: '1 field is', '2 fields are', or a phrase for none."""
    if n == 0 and zero is not None:
        return zero
    return f"{_plural(n, 'field')} {one if n == 1 else many}"


def narrative(fields: pd.DataFrame, records: list[dict], years: list[dict], ndvi: dict) -> list[str]:
    """Short written interpretation. Every number is computed from the data.

    Sentences that need a spread of fields (correlations, crop comparisons) are
    dropped when there are too few fields to support them.
    """
    n = len(fields)
    out: list[str] = []
    label = {rec["key"]: rec["label"] for rec in records}
    alerts = {rec["key"]: rec["alerts"] for rec in records}
    rel = {k: v["rel"] for k, v in ndvi.items()}
    enough = n >= MIN_FIELDS_FOR_COMPARISON

    # 1. The spread of scores.
    counts = {b["name"]: int((fields["grade"] == b["name"]).sum()) for b in BANDS}
    low = fields.loc[fields["score"].idxmin()]
    if n == 1:
        out.append(f"The only field, {label[f'{low['grower']}/{low['field_id']}']}, scores {int(low['score'])} ({low['grade']}) out of 100.")
    elif low["score"] == fields["score"].max():
        out.append(f"Every one of the {_plural(n, 'field')} scores {int(low['score'])} ({low['grade']}).")
    else:
        high_score = int(fields["score"].max())
        clauses = [
            _count(counts["Excellent"] + counts["Good"], "rates", "rate") + " Good or Excellent",
            _count(counts["Watch"], "is", "are", zero="none is") + " on Watch",
            _count(counts["Act Now"], "needs", "need", zero="no field")
            + (" is rated Act Now" if not counts["Act Now"] else " action now"),
        ]
        out.append(
            f"Field Health Scores run from {int(low['score'])} ({label[f'{low['grower']}/{low['field_id']}']}) to {high_score}, "
            f"averaging {fields['score'].mean():.0f} across {_plural(n, 'field')}. {_join(clauses)}."
        )

    # 2. What the leading fields have in common: only traits that hold for all of them.
    high = fields.nlargest(min(3, n), "score")
    aws_mean = high["total_aws_inches"].mean()
    traits = [
        f"soil that holds an estimated {aws_mean:.1f} in of plant-available water storage"
        if len(high) == 1
        else f"an average of {aws_mean:.1f} in of plant-available water storage"
    ]
    if (high["max_same_crop_run"] == 1).all():
        traits.append("a corn-soybean rotation with no repeated crop")
    if high["drainage_class"].isin(WELL_DRAINED).all():
        traits.append("soil that drains well or moderately well")
    top = [f"{label[f'{r.grower}/{r.field_id}']} ({int(r.score)})" for r in high.itertuples()]
    share = {1: "It has", 2: "Both share", 3: "All three share"}[len(top)]
    if n > 1:
        lead = "tops the list" if len(top) == 1 else "lead the list"
        out.append(f"{_join(top)} {lead}. {share} {_join(traits)}.")

    # 3. The weakest fields, with the indicators that cost them the most points.
    weak = fields[fields["grade"].isin(["Watch", "Act Now"])].sort_values("score")
    n_weak = len(weak)
    for i, w in enumerate(weak.head(3).itertuples()):
        lost = sorted(
            (
                (ind["max"] - int(getattr(w, f"s_{ind['key']}")), ind["short"])
                for ind in INDICATORS
                if getattr(w, f"s_{ind['key']}") < ind["max"]
            ),
            key=lambda t: -t[0],
        )[:3]
        parts = _join([f"{name.lower()} ({pts} point{'s' if pts != 1 else ''})" for pts, name in lost])
        where = ""
        if i == 0:
            where = ", the only field below Good" if n_weak == 1 else ", the lowest score of all fields"
        out.append(
            f"{label[f'{w.grower}/{w.field_id}']} scores {int(w.score)} ({w.grade}){where}. "
            f"It loses the most points on {parts}."
        )
    if n_weak > 3:
        out.append(f"A further {n_weak - 3} fields are on Watch or Act Now; select any field to see its full profile.")

    # 4. How conditions vary between farms.
    names = grower_labels(fields)
    named = fields.assign(_name=fields["grower"].map(names))
    for name, grp in named.groupby("_name", sort=True):
        lo, hi = grp["slope_percent_p50"].min(), grp["slope_percent_p50"].max()
        slope = f"a median slope of {lo:.1f}%" if round(lo, 1) == round(hi, 1) else f"median slopes from {lo:.1f}% to {hi:.1f}%"
        holder = "Fields hold" if len(grp) > 1 else "Its soil holds"
        out.append(
            f"{name} ({_plural(len(grp), 'field')}, {grp['area_acres'].sum():,.0f} acres) has an average Field Health Score of {grp['score'].mean():.0f}. "
            f"{holder} {grp['total_aws_inches'].mean():.1f} in of water storage and {grp['avg_om_pct'].mean():.1f}% organic matter, "
            f"with {slope} and {grp['hot_days'].mean():.0f} hot days a season."
        )
    scores = named.groupby("_name")[[f"s_{ind['key']}" for ind in INDICATORS]].mean()
    if len(scores) >= 2:
        hi, lo = scores.sum(axis=1).idxmax(), scores.sum(axis=1).idxmin()
        short = {f"s_{ind['key']}": ind["short"].lower() for ind in INDICATORS}
        gap = (scores.loc[hi] - scores.loc[lo]).rename(short)

        def points_text(items: pd.Series) -> str:
            return _join([f"{name} ({_signed(v)})" for name, v in items.items()])

        main = gap[gap.abs() >= 1]
        gains, losses = main[main > 0].sort_values(ascending=False), main[main < 0].sort_values()
        total = float(gap.sum())
        if total >= 1:
            lead = f"{hi} averages {total:.0f} point{'s' if round(total) != 1 else ''} more than {lo}."
            if len(gains) and len(losses):
                detail = (
                    f" Averaged over each farm's fields, the main differences are {points_text(gains)}, "
                    f"set against {points_text(losses)}; the other indicators nearly cancel out."
                )
            elif len(gains):
                detail = f" The difference comes from {points_text(gains)} points on average."
            else:
                detail = " The gap is spread across small differences on several indicators."
            out.append(lead + detail)
        else:
            out.append(f"{hi} and {lo} average similar scores despite different conditions.")

    # 5. NDVI: the year and crop effects come straight from the data.
    frame = pd.DataFrame(_field_years(records, years, ("record",)), columns=["key", "crop", "year", "peak"])
    per_year = frame.groupby("year")["peak"].mean() if len(frame) else None
    if per_year is not None and len(per_year) >= 2:
        subject = "The average field peak was" if n > 1 else "Its peak was"
        out.append(f"Peak NDVI moves with the season. {subject} " + _join([f"{v:.2f} in {y}" for y, v in per_year.items()]) + ".")
    if len(frame) >= MIN_FIELD_YEARS_FOR_CROP:
        by_crop = frame.groupby("crop")["peak"].agg(["mean", "count"]).sort_values("mean", ascending=False)
        if len(by_crop) >= 2:
            crops_text = _join([f"{crop.lower()} {row['mean']:.2f}" for crop, row in by_crop.iterrows()])
            gap = float(by_crop["mean"].iloc[0] - by_crop["mean"].iloc[-1])
            lead = "the crop also matters" if gap >= 0.03 else "the crop matters less than the season here"
            out.append(f"Across those years {lead}: mean peaks were {crops_text}. Either way, fields are compared only with fields that grew the same crop in the same year.")
    ranked = sorted(((v, k) for k, v in rel.items() if v is not None), key=lambda t: -t[0])
    if len(ranked) >= 4:
        best = _join([f"{label[k]} ({_signed(v, 0, '%')})" for v, k in ranked[:2]])
        worst = _join([f"{label[k]} ({_signed(v, 0, '%')})" for v, k in ranked[-2:][::-1]])
        out.append(f"Measured against same-crop, same-year peers, {best} grew the most vigorous canopies and {worst} the least vigorous.")

    # 6. Which measured conditions travel with canopy vigour. Within-field NDVI
    #    variability is itself a canopy measure, so it is reported apart.
    if enough:
        vigour = pd.Series([rel.get(f"{r.grower}/{r.field_id}") for r in fields.itertuples()], index=fields.index, dtype="float64")
        drivers = {
            "water storage": fields["total_aws_inches"],
            "organic matter": fields["avg_om_pct"],
            "soil pH": fields["avg_ph"],
            "median slope": fields["slope_percent_p50"],
            "hot days": fields["hot_days"],
            "growing-season rain": fields["precip_mm"],
        }
        cors = sorted(
            ((_corr(vigour, s), name, s) for name, s in drivers.items()),
            key=lambda t: -(abs(t[0]) if not math.isnan(t[0]) else -1),
        )
        strong = [c for c in cors if not math.isnan(c[0]) and abs(c[0]) >= 0.3][:2]
        if strong:
            # A driver that differs mainly between farms is also a marker of place.
            farm = fields["grower"].map(names)
            notes = []
            for _, name, s in strong:
                groups = [g.dropna() for _, g in s.groupby(farm)]
                spreads = [g.var() for g in groups if len(g) > 1]
                within = float(np.mean(spreads)) if spreads else float("nan")
                between = float(np.var([g.mean() for g in groups]))
                if within > 0 and between / (between + within) > 0.5:
                    notes.append(name)
            caveat = f"With {n} fields these are associations across fields, not proof of cause"
            if notes:
                caveat += f"; {_join(notes)} differ{'s' if len(notes) == 1 else ''} mainly between farms"
            out.append(
                "Canopy vigour relative to same-crop peers is most closely associated with "
                + _join([f"{name} (r = {_signed(r, 2)})" for r, name, _ in strong])
                + f". {caveat}."
            )
        elif vigour.notna().sum():
            out.append("No single measured condition stands out: canopy vigour relative to same-crop peers shows only weak associations (all |r| below 0.30), so it reflects several conditions acting together.")
        r_cv = _corr(vigour, fields["ndvi_spatial_cv"])
        if not math.isnan(r_cv) and abs(r_cv) >= 0.3:
            more, higher = ("more", "higher") if r_cv < 0 else ("less", "lower")
            out.append(
                f"Fields with a {more} even canopy at peak growth also reach a {higher} peak relative to their peers "
                f"(r = {_signed(r_cv, 2)} between relative peak and within-field NDVI variability)."
            )

    # 7. The most widespread issues, from the fixed alert rules.
    flagged: dict[str, list[str]] = defaultdict(list)
    for key, items in alerts.items():
        for a in items:
            if a["level"] in ("high", "medium"):
                flagged[a["title"]].append(key)
    common = sorted(flagged.items(), key=lambda kv: (-len(kv[1]), kv[0]))[:3]
    if common:
        text = _join([f"{title.lower()} ({_plural(len(keys), 'field')})" for title, keys in common])
        n_high = sum(1 for items in alerts.values() if any(a["level"] == "high" for a in items))
        out.append(
            f"By the score's thresholds, the most widespread {'issue is' if len(common) == 1 else 'issues are'} {text}. "
            + _count(n_high, "carries", "carry", zero="No field carries")
            + " a high-priority flag. The Actions section groups fields by issue and lists a response for each."
        )
    return out


# ---------------------------------------------------------------- payload


def weather_payload(weather: pd.DataFrame) -> dict:
    """Monthly rain (mm) and mean temperature (°C) per field, plus cumulative
    growing degree days (°F-days) from 1 April, sampled every 14 days."""
    d = weather.copy()
    d["year"] = d["date"].dt.year
    d["month"] = d["date"].dt.month
    per_field = d.groupby(["grower", "field_id", "year", "month"]).agg(
        rain=("PRECTOTCORR", "sum"), temp=("T2M", "mean")
    ).reset_index()
    years = sorted(int(y) for y in per_field["year"].unique())

    d = d.sort_values(["grower", "field_id", "year", "date"])
    daily = pd.Series(
        np.where(d["month"] >= 4, daily_gdd_f(d["T2M_MAX"], d["T2M_MIN"]), 0.0),
        index=d.index,
    )
    d["cum"] = daily.groupby([d["grower"], d["field_id"], d["year"]], sort=False).cumsum()
    d["offset"] = (d["date"] - pd.to_datetime(d["year"].astype(str) + "-04-01")).dt.days
    on_grid = (d["offset"] >= 0) & (d["offset"] < 213) & (d["offset"] % 14 == 0)
    gdd = d[on_grid | (d["offset"] == 213)][["grower", "field_id", "year", "offset", "cum"]]

    out: dict[str, dict] = {}
    for (g, fid), grp in per_field.groupby(["grower", "field_id"]):
        rain = grp.pivot_table(index="year", columns="month", values="rain")
        temp = grp.pivot_table(index="year", columns="month", values="temp")
        mine = gdd[(gdd["grower"] == g) & (gdd["field_id"] == fid)]
        cum = mine.pivot_table(index="year", columns="offset", values="cum")

        def grid(table: pd.DataFrame, month: int, digits: int):
            return [
                [_num(table.loc[y, m], digits) if y in table.index and m in table.columns else None for m in range(1, month)]
                for y in years
            ]

        out[f"{g}/{fid}"] = {
            "rain": grid(rain, 13, 1),
            "temp": grid(temp, 13, 2),
            "gdd": [
                [[int(o), int(round(float(cum.loc[y, o])))] for o in sorted(cum.columns) if y in cum.index and not pd.isna(cum.loc[y, o])]
                for y in years
            ],
        }
    return {"years": years, "fields": out}


def sustainability_indicators(fields: pd.DataFrame) -> list[dict]:
    """Yes/no indicators shown in the overview, each with the fields that meet it.

    Every test is written on the indicator points the score already assigns, so
    it has no thresholds of its own. `criterion` restates the test in words and
    must be kept in step with the rule text in INDICATORS.
    """
    start, end = int(fields["history_start_year"].min()), int(fields["history_end_year"].max())
    tests = [
        ("rotation", "Diversified rotation", f"no crop repeated in the {start} to {end} crop record", "s_rot >= 15"),
        ("organic", "Soil organic matter", "organic matter of 2% or more", "s_om >= 7"),
        ("water", "Water storage", "at least 6 in of plant-available water", "s_aws >= 20"),
        ("drainage", "Drainage", "soil that drains well or moderately well", "s_drain >= 8"),
        ("erosion", "Erosion control", "median slope of 5% or less", "s_slope >= 8"),
        ("heat", "Heat exposure", "15 or fewer days above 32 °C in a season", "s_heat >= 8"),
    ]
    out = []
    for key, label, criterion, test in tests:
        keep = fields.eval(test)
        out.append(
            {
                "key": key,
                "label": label,
                "criterion": criterion,
                "keys": [f"{g}/{f}" for g, f in zip(fields["grower"][keep], fields["field_id"][keep])],
            }
        )
    return out


def quick_queries(records: list[dict]) -> list[dict]:
    """One-click filters (dynamic queries), each with the fields it keeps.

    Most reuse the alert rules, so they share the score's thresholds. A query
    is only offered when it separates fields, that is when it keeps some but
    not all of them.
    """
    levels = ("high", "medium")

    def flagged(*codes: str, levels: tuple = levels) -> list[str]:
        """Fields carrying an alert with one of `codes` at one of `levels`."""
        return [r["key"] for r in records if any(a["code"] in codes and a["level"] in levels for a in r["alerts"])]

    def above_mean(value) -> list[str]:
        vals = [value(r) for r in records]
        known = [v for v in vals if v is not None]
        if not known:
            return []
        mean = sum(known) / len(known)
        return [r["key"] for r, v in zip(records, vals) if v is not None and v > mean]

    out = [
        {"id": "aws", "label": "Low water storage", "group": "Soil", "keys": flagged("aws")},
        {"id": "drain", "label": "Drainage flagged", "group": "Soil", "keys": flagged("drain")},
        {"id": "om", "label": "Low organic matter", "group": "Soil", "keys": flagged("om")},
        {"id": "ph", "label": "pH outside the ideal range", "group": "Soil", "keys": flagged("ph")},
        {"id": "slope", "label": "Steep ground", "group": "Terrain", "keys": flagged("slope")},
        {"id": "heat", "label": "Heat stress", "group": "Weather", "keys": flagged("heat")},
        {"id": "precip", "label": "Rain outside the ideal range", "group": "Weather", "keys": flagged("precip")},
        {"id": "rot", "label": "Repeated crop", "group": "Rotation", "keys": flagged("rot")},
        {"id": "cv", "label": "Uneven canopy", "group": "Canopy", "keys": flagged("cv", levels=("note",))},
        {
            "id": "peers",
            "label": "Below same-crop peers",
            "group": "Canopy",
            "keys": [r["key"] for r in records if r["ndvi"]["rel"] is not None and r["ndvi"]["rel"] < 0],
        },
        {
            "id": "cons",
            "label": "Conservation priority above average",
            "group": "Conservation",
            "keys": above_mean(lambda r: r["cons"]["total"]),
        },
        {"id": "large", "label": "Larger than the average field", "group": "Field", "keys": above_mean(lambda r: r["acres"])},
    ]
    return [q for q in out if 0 < len(q["keys"]) < len(records)]


def crop_list(records: list[dict]) -> list[dict]:
    """Every crop named in the data, with the colour used for it in the page."""
    others = ["#8a96a3", "#5c6b7a", "#b0b8c0", "#4f5b66"]
    names = sorted({c for rec in records for c in rec["rot"]["crops"] + [rec["crop"]] if c})
    color = {n: CROP_COLORS[n] for n in names if n in CROP_COLORS}
    uncoloured = [n for n in names if n not in color]
    color.update({n: others[i % len(others)] for i, n in enumerate(uncoloured)})
    return [{"name": n, "color": color[n]} for n in names]


def build_payload(fields: pd.DataFrame, farms, skipped: list) -> dict:
    """One JSON-ready bundle describing every field, the map and the weather."""
    peaks = pd.concat([peak_ndvi_by_year(fd.ndvi_scenes) for fd in farms], ignore_index=True)
    weather = pd.concat([fd.weather for fd in farms], ignore_index=True)
    years = _rotation_years(fields)
    wx_years = sorted(int(y) for y in weather["date"].dt.year.unique())
    ctx = {"weather_years": f"{wx_years[0]} to {wx_years[-1]}" if wx_years else "the weather record"}

    peak_by: dict[str, dict[int, float]] = defaultdict(dict)
    for r in peaks.itertuples():
        peak_by[f"{r.grower}/{r.field_id}"][int(r.year)] = round(float(r.peak_ndvi), 3)

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        points = pd.concat(
            [
                fd.boundaries.geometry.representative_point()
                .to_frame("pt")
                .assign(grower=fd.grower, field_id=fd.boundaries["field_id"].astype(str))
                for fd in farms
            ],
            ignore_index=True,
        )
        points["lat"] = points["pt"].y
        points["lon"] = points["pt"].x
    points["field_id"] = points["field_id"].astype(str)
    table = fields.copy()
    table["field_id"] = table["field_id"].astype(str)
    rows = table.merge(points[["grower", "field_id", "lat", "lon"]], on=["grower", "field_id"], how="left").to_dict("records")

    names = grower_labels(fields)
    id_counts: dict[str, int] = defaultdict(int)
    for fid in table["field_id"]:
        id_counts[fid] += 1

    records = []
    for r in rows:
        key = f"{r['grower']}/{r['field_id']}"
        reported = _text(r.get("crop")) if _int(r.get("crop_year")) else None
        record_years = _crop_years(r)
        predicted = _text(r.get("predicted_next_crop"))
        crops = [predicted if y["kind"] == "predicted" else record_years.get(y["year"]) for y in years]
        if reported and years and years[-1]["kind"] == "reported":
            crops[-1] = reported
        pk = peak_by[key]

        records.append(
            {
                "key": key,
                "id": r["field_id"],
                "label": r["field_id"] if id_counts[r["field_id"]] == 1 else f"{names[r['grower']]} {r['field_id']}",
                "grower": r["grower"],
                "state": _text(r.get("state")) or "",
                "county": _text(r.get("county")) or "",
                "acres": float(r["area_acres"]),
                "crop": reported,
                "cropYear": _int(r.get("crop_year")),
                "lat": _num(r.get("lat"), 5),
                "lon": _num(r.get("lon"), 5),
                "base": int(r["score"]),
                "baseBand": r["grade"],
                "pts": {ind["key"]: int(r[f"s_{ind['key']}"]) for ind in INDICATORS},
                "raw": {
                    "aws": _num(r["total_aws_inches"]),
                    "om": _num(r["avg_om_pct"]),
                    "ph": _num(r["avg_ph"]),
                    "drain": _text(r["drainage_class"]),
                    "heat": _int(r["hot_days"]),
                    "precip": _int(r["precip_mm"]),
                    "run": _int(r["max_same_crop_run"]),
                    "repeat": _text(r["repeat_crop"]),
                    "slope": _num(r["slope_percent_p50"]),
                },
                "cons": {c["key"]: int(r[f"c_{c['key']}"]) for c in CONSERVATION} | {"total": int(r["conservation_priority"])},
                "rot": {"crops": crops, "kinds": [y["kind"] for y in years]},
                "ndvi": {"peak": _num(r.get("peak_ndvi"), 3), "cv": _num(r.get("ndvi_spatial_cv"), 3), "peaks": {str(y): v for y, v in sorted(pk.items())}},
                "soil": {
                    "dominant": _text(r.get("dominant_soil")),
                    "erosion": _text(r.get("erosion_risk")),
                    "clay": _num(r.get("avg_clay_pct"), 1),
                    "sand": _num(r.get("avg_sand_pct"), 1),
                    "cec": _num(r.get("avg_cec"), 1),
                    "elev": [_num(r.get("elevation_min_m"), 1), _num(r.get("elevation_max_m"), 1)],
                },
                "alerts": field_alerts(r, ctx),
            }
        )

    ndvi = ndvi_relative(records, years)
    for rec in records:
        rec["ndvi"]["rel"] = ndvi.get(rec["key"], {}).get("rel")
        rec["ndvi"]["byCrop"] = ndvi.get(rec["key"], {}).get("crops", {})

    growers = []
    for i, g in enumerate(sorted(fields["grower"].unique())):
        grp = fields[fields["grower"] == g]
        growers.append(
            {
                "id": g,
                "label": names[g],
                "color": GROWER_COLORS[i % len(GROWER_COLORS)],
                "fields": int(len(grp)),
                "acres": float(grp["area_acres"].sum()),
                "avgScore": round(float(grp["score"].mean()), 1),
            }
        )

    features = []
    for fd in farms:
        bounds = fd.boundaries
        bounds["field_id"] = bounds["field_id"].astype(str)
        by_id = bounds.set_index("field_id").geometry
        for ft in json.loads(bounds.to_json())["features"]:
            fid = str(ft["properties"]["field_id"])
            minx, miny, maxx, maxy = by_id.loc[fid].bounds
            # Outlines counter-clockwise and holes clockwise (RFC 7946), which
            # the map library uses to tell one from the other.
            geometry = mapping(orient(shape(ft["geometry"]), 1.0))
            features.append(
                {
                    "type": "Feature",
                    "properties": {
                        "key": f"{fd.grower}/{fid}",
                        "id": fid,
                        "grower": fd.grower,
                        "bounds": [round(v, 5) for v in (minx, miny, maxx, maxy)],
                    },
                    "geometry": _clean(geometry),
                }
            )

    series: dict[str, list] = {}
    for fd in farms:
        if fd.ndvi_scenes.empty:
            continue
        scenes = fd.ndvi_scenes.sort_values(["field_id", "date"])
        for fid, grp in scenes.groupby("field_id"):
            series[f"{fd.grower}/{fid}"] = [
                [d.strftime("%Y-%m-%d"), round(float(v), 3), _int(c)]
                for d, v, c in zip(grp["date"], grp["ndvi"], grp["cloud"])
            ]

    return {
        "meta": {
            "generated": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
            "nFields": int(len(fields)),
            "acres": float(fields["area_acres"].sum()),
            "weatherYears": wx_years,
            "rotationYears": years,
            "ndviYears": sorted({int(y) for rec in records for y in rec["ndvi"]["peaks"]}),
            "skipped": [f"{g}/{f} (missing {', '.join(m)})" for g, f, m in skipped],
            "findings": narrative(fields, records, years, ndvi),
        },
        "bands": BANDS,
        "indicators": INDICATORS,
        "conservation": CONSERVATION,
        "growers": growers,
        "crops": crop_list(records),
        "sustainability": sustainability_indicators(fields),
        "queries": quick_queries(records),
        "fields": records,
        "weather": weather_payload(weather),
        "series": series,
        "geojson": {"type": "FeatureCollection", "features": features},
    }


def write_csv(fields: pd.DataFrame, ndvi: dict, path: Path) -> None:
    """One row per field: scores, the values behind them, and the NDVI measures."""
    rows = []
    for r in fields.itertuples():
        key = f"{r.grower}/{r.field_id}"
        row = {
            "field_id": r.field_id,
            "grower": r.grower,
            "state": r.state,
            "county": r.county,
            "crop_latest": r.crop,
            "acres": round(float(r.area_acres), 1),
            "health_score": int(r.score),
            "band": r.grade,
        }
        values = {
            "aws": r.total_aws_inches,
            "om": r.avg_om_pct,
            "ph": r.avg_ph,
            "drain": r.drainage_class,
            "heat": r.hot_days,
            "precip": r.precip_mm,
            "rot": r.max_same_crop_run,
            "slope": r.slope_percent_p50,
        }
        for ind in INDICATORS:
            value = values[ind["key"]]
            row[f"{ind['key']}_points"] = int(getattr(r, f"s_{ind['key']}"))
            row[f"{ind['key']}_value"] = value if isinstance(value, str) else _num(value, 2)
        row.update(
            {
                "peak_ndvi": _num(r.peak_ndvi, 3),
                "peak_ndvi_vs_same_crop_peers_pct": ndvi.get(key, {}).get("rel"),
                "ndvi_within_field_variability": _num(r.ndvi_spatial_cv, 3),
                "conservation_priority": int(r.conservation_priority),
            }
        )
        rows.append(row)
    pd.DataFrame(rows).to_csv(path, index=False)
    print(f"  score CSV   {path}")


def state_outlines(root: Path, states: list[str], tolerance: float = 0.01) -> dict[str, list]:
    """Simplified outline of each state the fields sit in, for map context.

    The intelligence page draws its fields on a plain background. A state
    outline tells the reader where those fields are. The outline is read from
    the shared geoadmin file and thinned with shapely, so only the states that
    actually hold fields are added and only a few hundred points each. A
    missing file, a missing library or an unknown state code simply leaves the
    outline empty; the build then writes the page without it.
    """
    codes = sorted({s for s in states if s})
    if not codes:
        return {}
    path = root / "shared" / "geoadmin" / "l1_states" / "states_usa.geojson"
    if not path.exists():
        return {}
    try:
        from shapely.geometry import shape
    except Exception:
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return {}
    wanted = set(codes)
    out: dict[str, list] = {}
    for feature in data.get("features", []):
        code = (feature.get("properties") or {}).get("state_code")
        if code not in wanted:
            continue
        geom = shape(feature["geometry"]).simplify(tolerance, preserve_topology=True)
        polys = geom.geoms if geom.geom_type == "MultiPolygon" else [geom]
        rings = []
        for poly in polys:
            ring = [[round(x, 5), round(y, 5)] for x, y in poly.exterior.coords]
            if len(ring) >= 4:
                rings.append(ring)
        if rings:
            out[code] = rings
    return out


def _app_script_for(template_path: Path) -> Path:
    """The page script that belongs to the shell.

    ``intelligence_template.html`` pairs with ``intelligence_app.js``, so the
    shell keeps its own script beside it.
    """
    stem = template_path.stem
    if stem.endswith("_template"):
        stem = stem[: -len("_template")]
    return template_path.with_name(f"{stem}_app.js")


def render_html(payload: dict, template_path: Path, title: str) -> str:
    import plotly

    body = json.dumps(_clean(payload), ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    # Keep the bundle from closing the <script> element or opening an HTML comment.
    for bad, good in (("</", "<\\/"), ("<!--", "<\\u0021--"), ("\u2028", "\\u2028"), ("\u2029", "\\u2029")):
        body = body.replace(bad, good)

    html = template_path.read_text(encoding="utf-8")

    def fill(text: str, tokens: dict[str, str]) -> str:
        for key, value in tokens.items():
            if key not in text:
                raise SystemExit(f"template placeholder is missing: {key}")
            text = text.replace(key, value)
        return text

    meta = payload["meta"]
    farms = [g["label"] for g in payload["growers"]]
    where = f" on {len(farms)} farms in {_join(farms)}" if len(farms) > 1 else f" on one farm in {farms[0]}" if farms else ""

    # Short text tokens first and the two large blocks last, so no pass
    # rescans content that was already inserted.
    html = fill(
        html,
        {
            "__TITLE__": title,
            "__LEDE__": f"{meta['nFields']} fields, {meta['acres']:,.0f} acres{where}",
            "__GENERATED__": meta["generated"],
        },
    )
    app = _app_script_for(template_path).read_text(encoding="utf-8")
    # The script is inlined, so it must not close the script element early.
    for bad in ("</script", "<!--"):
        if bad in app:
            raise SystemExit(f"{_app_script_for(template_path).name} must not contain {bad!r}")

    html = fill(html, {"__APP_JS__": app})
    html = fill(html, {"__PAYLOAD__": body, "__PLOTLY_JS__": plotly.offline.get_plotlyjs()})
    return html


def main() -> None:
    p = argparse.ArgumentParser(description="Build the Row Crop Intelligence dashboard HTML")
    p.add_argument("--grower", "-g", action="append", help="Grower slug to include (repeatable); default is all")
    p.add_argument("--output", "-o", default=None, help="Output HTML path")
    p.add_argument("--skip-csv", action="store_true", help="Do not write the companion scores CSV")
    args = p.parse_args()

    template_path = Path(__file__).resolve().parent / TEMPLATE

    root = runtime_root()
    complete, skipped = scan_farms(root, args.grower)
    for g, f, missing in skipped:
        print(f"skip  {g}/{f}: missing {', '.join(missing)}")
    if not complete:
        print("No farms have the full set of inputs (soil, weather, crop history, terrain, boundaries).")
        sys.exit(1)

    farms = []
    for grower, farm, farm_dir in complete:
        print(f"load  {grower}/{farm}")
        farms.append(load_farm(root, grower, farm, farm_dir))
    for fd in farms:
        if fd.missing_ndvi:
            print(f"  note: {len(fd.missing_ndvi)} field(s) without NDVI scenes: {', '.join(fd.missing_ndvi)}")

    fields = compute_scores(pd.concat([fd.fields for fd in farms], ignore_index=True))
    payload = build_payload(fields, farms, skipped)
    # The map draws a state outline behind the fields.
    payload["stateOutlines"] = state_outlines(root, [rec["state"] for rec in payload["fields"]])
    ndvi = {rec["key"]: {"rel": rec["ndvi"]["rel"]} for rec in payload["fields"]}

    if args.output:
        out = Path(args.output)
    else:
        out = root / "shared" / "reports" / DEFAULT_OUTPUT
    out.parent.mkdir(parents=True, exist_ok=True)

    html = render_html(payload, template_path, PAGE_TITLE)
    out.write_text(html, encoding="utf-8")
    if not args.skip_csv:
        write_csv(fields, ndvi, out.with_suffix(".csv"))

    meta = payload["meta"]
    print(f"dashboard   {out} ({len(html) / 1024:,.0f} KB)")
    print(f"  fields    {meta['nFields']} from {', '.join(g['id'] for g in payload['growers'])}")
    print(f"  skipped   {', '.join(meta['skipped']) or 'none'}")
    for line in meta["findings"]:
        print(f"  - {line}")


if __name__ == "__main__":
    main()
