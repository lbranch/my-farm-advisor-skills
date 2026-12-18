"""Load grower/farm runtime tables into one field-level frame plus time series.

Everything here reads from ``${DATA_PIPELINE_DATA_ROOT}/data-pipeline/growers``.
Nothing is written. A farm is usable when it has the five derived tables the
health score needs (SSURGO summary, weather, crop rotation, DEM summary) plus a
boundary GeoJSON; NDVI is optional per field.
"""

from __future__ import annotations

import json
import os
import warnings
from dataclasses import dataclass, field
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd

GROWING_SEASON_MONTHS = (5, 6, 7, 8, 9)
PEAK_NDVI_MONTHS = (6, 7, 8, 9)
PEAK_CANOPY_MONTHS = (7, 8)
PEAK_CANOPY_MIN_NDVI = 0.6
MIN_PEAK_SCENES = 3
HOT_DAY_C = 32.0
GDD_BASE_C = 10.0
GDD_CAP_C = 30.0


def runtime_root() -> Path:
    raw = os.environ.get("DATA_PIPELINE_DATA_ROOT")
    if not raw or not Path(raw).is_absolute():
        raise SystemExit(
            "DATA_PIPELINE_DATA_ROOT must be set to the absolute runtime root "
            "(the folder that contains data-pipeline/)."
        )
    return Path(raw) / "data-pipeline"


@dataclass
class FarmData:
    grower: str
    farm: str
    state: str
    fields: pd.DataFrame
    boundaries: gpd.GeoDataFrame
    weather: pd.DataFrame
    ndvi_scenes: pd.DataFrame
    missing_ndvi: list[str]
    warnings: list[str] = field(default_factory=list)


def _table_prefix(farm_slug: str) -> str:
    return farm_slug.replace("-", "_")


def _required_tables(farm_dir: Path, farm_slug: str) -> dict[str, Path]:
    p = _table_prefix(farm_slug)
    t = farm_dir / "derived" / "tables"
    return {
        "ssurgo": t / f"{p}_ssurgo_summary.csv",
        "weather": t / f"{p}_weather_2021_2025.csv",
        "rotation": t / f"{p}_crop_rotation.csv",
        "dem": t / f"{p}_dem_summary.csv",
        "boundary": farm_dir / "boundary" / "field_boundaries.geojson",
    }


def scan_farms(root: Path, growers: list[str] | None = None) -> tuple[list, list]:
    """Return (complete, skipped).

    complete: (grower, farm, farm_dir) for every farm with all required inputs.
    skipped:  (grower, farm, [missing input names]) for farms left out.
    """
    complete: list[tuple[str, str, Path]] = []
    skipped: list[tuple[str, str, list[str]]] = []
    growers_dir = root / "growers"
    if not growers_dir.is_dir():
        raise SystemExit(f"No growers folder found at {growers_dir}.")
    for grower_dir in sorted(p for p in growers_dir.iterdir() if p.is_dir()):
        if growers and grower_dir.name not in growers:
            continue
        for farm_dir in sorted(p for p in (grower_dir / "farms").glob("*") if p.is_dir()):
            missing = [k for k, v in _required_tables(farm_dir, farm_dir.name).items() if not v.exists()]
            if missing:
                skipped.append((grower_dir.name, farm_dir.name, missing))
            else:
                complete.append((grower_dir.name, farm_dir.name, farm_dir))
    return complete, skipped


def _scene_ndvi(root: Path, farm_dir: Path, field_id: str) -> list[dict]:
    """Field-mean NDVI for every downloaded Landsat/Sentinel-2 scene."""
    import rasterio

    rows: list[dict] = []
    for sensor in ("landsat", "sentinel"):
        manifest = farm_dir / "fields" / field_id / "satellite" / sensor / "manifest.json"
        if not manifest.exists():
            continue
        for year in json.loads(manifest.read_text()).get("years", []):
            for scene in year.get("scenes", []):
                tif = root / scene.get("ndvi_tif", "")
                if not scene.get("ndvi_tif") or not tif.exists():
                    continue
                with rasterio.open(tif) as src:
                    arr = src.read(1, masked=True)
                vals = arr.compressed()
                vals = vals[np.isfinite(vals) & (vals >= -0.2) & (vals <= 1)]
                if vals.size < 10:
                    continue
                mean = float(vals.mean())
                rows.append(
                    {
                        "field_id": field_id,
                        "sensor": sensor,
                        "date": scene["scene_date"],
                        "ndvi": mean,
                        "cv": float(vals.std() / mean) if mean > 0.1 else np.nan,
                        "cloud": scene.get("cloud_cover"),
                    }
                )
    return rows


def ndvi_field_summary(ndvi: pd.DataFrame, cdl_years: list[int]) -> dict[str, dict]:
    """Per-field NDVI metrics taken from each field's own scene history.

    peak_ndvi
        Mean of the annual peak (90th percentile of Jun-Sep scene means)
        over the CDL-confirmed crop years, so every field is measured across
        a full corn/soybean rotation rather than a single crop composite.
    ndvi_spatial_cv
        Median within-field pixel spread (std / mean) across Jul-Aug scenes
        at peak canopy (scene mean >= 0.6). Higher means a less even canopy.
    """
    if ndvi.empty:
        return {}
    d = ndvi.copy()
    d["year"] = d["date"].dt.year
    d["month"] = d["date"].dt.month
    out: dict[str, dict] = {}
    for fid, g in d.groupby("field_id"):
        peaks = g[g["month"].isin(PEAK_NDVI_MONTHS)].groupby("year")["ndvi"].quantile(0.9)
        confirmed = [y for y in cdl_years if y in peaks.index]
        canopy = g[g["month"].isin(PEAK_CANOPY_MONTHS) & (g["ndvi"] >= PEAK_CANOPY_MIN_NDVI)]
        cvs = canopy["cv"].dropna()
        out[fid] = {
            "peak_ndvi": float(peaks.loc[confirmed].mean()) if confirmed else np.nan,
            "ndvi_spatial_cv": float(cvs.median()) if len(cvs) >= MIN_PEAK_SCENES else np.nan,
        }
    return out


def _max_consecutive(seq: str) -> tuple[int, str]:
    crops = [c.strip() for c in str(seq).split("->") if c.strip()]
    best, run, best_crop = 0, 0, ""
    for i, crop in enumerate(crops):
        run = run + 1 if i and crop == crops[i - 1] else 1
        if run > best:
            best, best_crop = run, crop
    return best, best_crop


def load_farm(root: Path, grower: str, farm: str, farm_dir: Path) -> FarmData:
    paths = _required_tables(farm_dir, farm)
    soil = pd.read_csv(paths["ssurgo"])
    rotation = pd.read_csv(paths["rotation"])
    dem = pd.read_csv(paths["dem"])[["field_id", "slope_percent_p50", "elevation_min_m", "elevation_max_m"]]

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        bounds = gpd.read_file(paths["boundary"]).to_crs("EPSG:4326")
    raw_bounds = bounds
    bounds = bounds[["field_id", "crop", "county", "state", "area_acres", "geometry"]].copy()
    if "year" in raw_bounds.columns:
        bounds["crop_year"] = raw_bounds["year"]
    state = str(bounds["state"].mode().iat[0]) if "state" in bounds and len(bounds["state"].dropna()) else ""

    weather = pd.read_csv(paths["weather"], parse_dates=["date"])
    weather["grower"] = grower
    gs = weather[weather["date"].dt.month.isin(GROWING_SEASON_MONTHS)]
    n_years = gs["date"].dt.year.nunique() or 1
    wx = (
        gs.groupby("field_id")
        .agg(
            precip_mm=("PRECTOTCORR", "sum"),
            hot_days=("T2M_MAX", lambda s: int((s > HOT_DAY_C).sum())),
            gs_tmean_c=("T2M", "mean"),
        )
        .reset_index()
    )
    wx["precip_mm"] = (wx["precip_mm"] / n_years).round(0).astype(int)
    wx["hot_days"] = (wx["hot_days"] / n_years).round(0).astype(int)

    df = (
        bounds.drop(columns="geometry")
        .merge(soil, on="field_id", how="left")
        .merge(
            rotation[
                [
                    "field_id",
                    "rotation_sequence",
                    "history_start_year",
                    "history_end_year",
                    "predicted_next_crop",
                ]
            ],
            on="field_id",
            how="left",
        )
        .merge(dem, on="field_id", how="left")
        .merge(wx, on="field_id", how="left")
    )
    runs = df["rotation_sequence"].apply(_max_consecutive)
    df["max_same_crop_run"] = [r[0] for r in runs]
    df["repeat_crop"] = [r[1] for r in runs]

    scenes: list[dict] = []
    for fid in df["field_id"]:
        scenes.extend(_scene_ndvi(root, farm_dir, fid))
    ndvi = (
        pd.DataFrame(scenes)
        if scenes
        else pd.DataFrame(columns=["field_id", "sensor", "date", "ndvi", "cv", "cloud"])
    )
    if "date" not in ndvi.columns:
        ndvi["date"] = pd.NaT
    else:
        ndvi["date"] = pd.to_datetime(ndvi["date"])
    first = int(df["history_start_year"].min())
    last = int(df["history_end_year"].max())
    summary = ndvi_field_summary(ndvi, list(range(first, last + 1)))
    df["peak_ndvi"] = df["field_id"].map(lambda f: summary.get(f, {}).get("peak_ndvi"))
    df["ndvi_spatial_cv"] = df["field_id"].map(lambda f: summary.get(f, {}).get("ndvi_spatial_cv"))
    wlist = [f for f in df["field_id"] if f not in summary]

    df.insert(0, "farm_display", farm)
    df.insert(0, "grower", grower)
    bounds.insert(0, "grower", grower)
    if len(ndvi):
        ndvi.insert(0, "grower", grower)
    return FarmData(grower, farm, state, df, bounds, weather, ndvi, wlist)


def peak_ndvi_by_year(ndvi: pd.DataFrame) -> pd.DataFrame:
    """90th percentile of scene-mean NDVI in Jun-Sep, per field and year."""
    if ndvi.empty:
        return pd.DataFrame(columns=["grower", "field_id", "year", "peak_ndvi"])
    peak = ndvi[ndvi["date"].dt.month.isin(PEAK_NDVI_MONTHS)].copy()
    if peak.empty:
        return pd.DataFrame(columns=["grower", "field_id", "year", "peak_ndvi"])
    peak["year"] = peak["date"].dt.year
    return (
        peak.groupby(["grower", "field_id", "year"])["ndvi"]
        .quantile(0.9)
        .rename("peak_ndvi")
        .reset_index()
    )


def daily_gdd_f(tmax_c: pd.Series, tmin_c: pd.Series) -> pd.Series:
    """Modified (86/50 °F) growing degree days, returned in °F-days."""
    tmax = tmax_c.clip(upper=GDD_CAP_C, lower=GDD_BASE_C)
    tmin = tmin_c.clip(upper=GDD_CAP_C, lower=GDD_BASE_C)
    return (((tmax + tmin) / 2) - GDD_BASE_C).clip(lower=0) * 1.8
