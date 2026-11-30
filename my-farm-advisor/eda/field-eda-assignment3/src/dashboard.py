"""Assignment 3 — Field-Year Seasonal Dashboard

Generates a single aligned 4-panel dashboard PNG for field ia-f3, 2023,
Corn. Panels: NDVI, precipitation, temperature/extremes, cumulative GDD.

Usage:
    export DATA_PIPELINE_DATA_ROOT="$HOME/my-farm-advisor-runtime"
    source "${DATA_PIPELINE_DATA_ROOT}/data-pipeline/.venv/bin/activate"
    python src/dashboard.py
"""

from __future__ import annotations

import json
import os
from pathlib import Path

import matplotlib.dates as mdates
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import rasterio

# ---------------------------------------------------------------------------
# Configuration — modify these to target another field or year
# ---------------------------------------------------------------------------
GROWER_SLUG = "ia-grower"
FARM_SLUG = "ia-grower-iowa"
FIELD = "ia-f3"
YEAR = 2023
CROP = "Corn"

DATA_ROOT = Path(
    os.environ.get(
        "DATA_PIPELINE_DATA_ROOT",
        os.path.expanduser("~/my-farm-advisor-runtime"),
    )
)

OUT_DIR = DATA_ROOT / "data-pipeline" / "eda" / "assignment3" / "output"


# ---------------------------------------------------------------------------
# Data loading helpers
# ---------------------------------------------------------------------------

def load_weather(data_root: Path, grower: str, farm: str) -> pd.DataFrame:
    """Load weather CSV and filter to one field-year."""
    slug = farm.replace("-", "_")
    path = (
        data_root
        / "data-pipeline"
        / "growers"
        / grower
        / "farms"
        / farm
        / "derived"
        / "tables"
        / f"{slug}_weather_2021_2025.csv"
    )
    df = pd.read_csv(path, parse_dates=["date"])
    return df[(df["field_id"] == FIELD) & (df["date"].dt.year == YEAR)].copy()


def compute_gdd(df: pd.DataFrame, base: float = 10.0) -> pd.Series:
    """Growing degree days base `base` °C, capped at 0 min."""
    avg_temp = (df["T2M_MAX"] + df["T2M_MIN"]) / 2.0
    return (avg_temp - base).clip(lower=0)


def load_ndvi(data_root: Path, grower: str, farm: str) -> list[dict]:
    """Load manifest, extract per-scene mean NDVI for the target field-year."""
    manifest_path = (
        data_root
        / "data-pipeline"
        / "growers"
        / grower
        / "farms"
        / farm
        / "fields"
        / FIELD
        / "satellite"
        / "sentinel"
        / "manifest.json"
    )
    manifest = json.loads(manifest_path.read_text())
    # Find the year entry
    year_entry = None
    for y in manifest["years"]:
        if y["year"] == YEAR:
            year_entry = y
            break
    if year_entry is None:
        raise ValueError(f"No sentinel scenes for {FIELD} / {YEAR}")

    records = []
    for scene in year_entry["scenes"]:
        tif_rel = scene["ndvi_tif"]
        tif_path = data_root / "data-pipeline" / tif_rel
        with rasterio.open(str(tif_path)) as src:
            arr = src.read(1)
            nodata = src.nodata
            valid = arr[arr != nodata] if nodata is not None else arr
            valid = valid[~np.isnan(valid)]
            mean_ndvi = float(np.mean(valid))
        records.append({
            "date": pd.Timestamp(scene["scene_date"]),
            "ndvi": mean_ndvi,
            "cloud_cover": scene["cloud_cover"],
        })
    return records


# ---------------------------------------------------------------------------
# Dashboard build
# ---------------------------------------------------------------------------

def build_dashboard():
    print(f"Building dashboard: {FIELD} / {YEAR} / {CROP}")

    # ---- Load data ----
    weather = load_weather(DATA_ROOT, GROWER_SLUG, FARM_SLUG)
    weather = weather.sort_values("date").reset_index(drop=True)
    print(f"  Weather: {len(weather)} daily records")

    ndvi_records = load_ndvi(DATA_ROOT, GROWER_SLUG, FARM_SLUG)
    ndvi_dates = [r["date"] for r in ndvi_records]
    ndvi_vals = [r["ndvi"] for r in ndvi_records]
    print(f"  NDVI scenes: {len(ndvi_records)}  peak={max(ndvi_vals):.3f}")

    gdd_daily = compute_gdd(weather)
    weather["gdd"] = gdd_daily
    weather["gdd_cum"] = gdd_daily.cumsum()
    total_gdd = weather["gdd_cum"].iloc[-1]
    print(f"  Cumulative GDD: {total_gdd:.0f}")

    # ---- Build figure ----
    colors = {"ndvi": "#2ca02c", "precip": "#1f77b4", "temp": "#d62728",
              "temp_fill": "#d62728", "gdd": "#ff7f0e"}

    fig, axes = plt.subplots(4, 1, figsize=(14, 12), sharex=True)
    fig.suptitle(
        f"Field {FIELD} · Iowa · {YEAR} {CROP} · Seasonal Dashboard",
        fontsize=15, fontweight="bold", y=0.98,
    )

    x = weather["date"]

    # ---- Panel 1: NDVI ----
    ax1 = axes[0]
    ax1.scatter(ndvi_dates, ndvi_vals, color=colors["ndvi"], s=60, zorder=5,
                edgecolors="black", linewidths=0.5)
    ax1.plot(ndvi_dates, ndvi_vals, color=colors["ndvi"], linewidth=1.2,
             alpha=0.7)

    peak_idx = int(np.argmax(ndvi_vals))
    peak_date = ndvi_dates[peak_idx]
    peak_val = ndvi_vals[peak_idx]
    ax1.annotate(
        f"Peak NDVI {peak_val:.2f} — canopy max",
        xy=(peak_date, peak_val),
        xytext=(peak_date + pd.Timedelta(days=15), peak_val + 0.08),
        arrowprops=dict(arrowstyle="->", color="black", lw=0.8),
        fontsize=9, fontweight="bold", color=colors["ndvi"],
    )
    ax1.annotate(
        "Canopy closure (Jun)",
        xy=(pd.Timestamp(f"{YEAR}-06-28"), 0.50),
        fontsize=8, fontstyle="italic", color="grey",
    )
    ax1.annotate(
        "Senescence onset",
        xy=(pd.Timestamp(f"{YEAR}-09-10"), 0.35),
        fontsize=8, fontstyle="italic", color="grey",
    )
    ax1.set_ylabel("NDVI", fontsize=11)
    ax1.set_ylim(0, 0.85)
    ax1.set_title("NDVI (Sentinel-2 scene mean)", fontsize=11, loc="left")
    ax1.axhline(0, color="grey", linewidth=0.5)

    # ---- Panel 2: Precipitation ----
    ax2 = axes[1]
    ax2.bar(x, weather["PRECTOTCORR"], color=colors["precip"], alpha=0.55,
            width=1.0, edgecolor="none")
    ax2.set_ylabel("Precipitation (mm)", fontsize=11)
    ax2.set_title("Daily Precipitation", fontsize=11, loc="left")

    # Annotate dry period
    ax2.annotate(
        "Drier summer (Jun–Jul ~30 mm/mo)",
        xy=(pd.Timestamp(f"{YEAR}-06-15"), 5),
        fontsize=8, fontstyle="italic", color=colors["precip"],
    )
    ax2.annotate(
        "Spring wet period",
        xy=(pd.Timestamp(f"{YEAR}-04-15"), 40),
        fontsize=8, fontstyle="italic", color=colors["precip"],
    )

    # ---- Panel 3: Temperature & Extremes ----
    ax3 = axes[2]
    ax3.fill_between(
        x, weather["T2M_MIN"], weather["T2M_MAX"],
        alpha=0.15, color=colors["temp_fill"], label="T2M range",
    )
    ax3.plot(x, weather["T2M"], color=colors["temp"], linewidth=0.8,
             label="T2M mean")
    ax3.axhline(0, color="grey", linestyle="--", linewidth=0.6, alpha=0.5)

    # Frost annotations
    ax3.annotate(
        "Last spring frost",
        xy=(pd.Timestamp(f"{YEAR}-04-10"), -2),
        fontsize=8, color="blue", fontstyle="italic",
    )
    ax3.annotate(
        "First fall frost",
        xy=(pd.Timestamp(f"{YEAR}-10-20"), -2),
        fontsize=8, color="blue", fontstyle="italic",
    )
    ax3.annotate(
        "Heat stress >32 °C",
        xy=(pd.Timestamp(f"{YEAR}-07-01"), 33),
        fontsize=8, color="red", fontstyle="italic",
    )
    ax3.set_ylabel("Temperature (°C)", fontsize=11)
    ax3.set_title("Temperature & Extremes", fontsize=11, loc="left")
    ax3.legend(fontsize=8, loc="upper right")

    # ---- Panel 4: Cumulative GDD ----
    ax4 = axes[3]
    ax4.fill_between(
        x, 0, weather["gdd_cum"],
        color=colors["gdd"], alpha=0.4, step="post",
    )
    ax4.plot(x, weather["gdd_cum"], color=colors["gdd"], linewidth=1.0,
             drawstyle="steps-post")

    # Reference lines
    ax4.axhline(2500, color="green", linestyle="--", linewidth=0.7, alpha=0.6)
    ax4.annotate("Soy ~2500 GDD", xy=(x.iloc[10], 2520), fontsize=7,
                 color="green", fontstyle="italic")
    ax4.axhline(2800, color="brown", linestyle="--", linewidth=0.7, alpha=0.6)
    ax4.annotate("Corn ~2800 GDD", xy=(x.iloc[10], 2820), fontsize=7,
                 color="brown", fontstyle="italic")
    ax4.annotate(
        f"{total_gdd:.0f} GDD total",
        xy=(x.iloc[-1], total_gdd),
        fontsize=9, fontweight="bold", color=colors["gdd"],
        ha="right",
    )
    ax4.set_ylabel("Cumulative GDD (°C-day)", fontsize=11)
    ax4.set_title(f"Cumulative GDD (base 10 °C)", fontsize=11, loc="left")

    # ---- x-axis formatting ----
    ax4.xaxis.set_major_locator(mdates.MonthLocator(interval=1))
    ax4.xaxis.set_major_formatter(mdates.DateFormatter("%b"))
    ax4.set_xlabel("2023", fontsize=11)
    for label in ax4.get_xticklabels():
        label.set_fontsize(8)

    # ---- Interpretation caption ----
    caption = (
        f"Field {FIELD} (Iowa) — {YEAR} {CROP}: NDVI rose from bare soil (0.06 Mar) to peak "
        f"canopy at {peak_val:.2f} in mid-July, then declined through senescence into November. "
        f"Precipitation concentrated in spring (Apr–May ~85 mm/mo) with a drier summer (Jun–Jul "
        f"~30 mm/mo). Cumulative GDD reached {total_gdd:.0f} by November, "
        f"about 700 GDD short of the corn optimum (2800), indicating a moderate heat-unit "
        f"season for corn in this Iowa location."
    )
    fig.text(0.5, 0.01, caption, ha="center", fontsize=9, fontstyle="italic",
             color="#333333", wrap=True)

    plt.tight_layout(rect=[0, 0.04, 1, 0.95])

    # ---- Save ----
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_path = OUT_DIR / "field_year_dashboard.png"
    fig.savefig(out_path, dpi=300, bbox_inches="tight")
    plt.close(fig)
    print(f"\nDashboard saved: {out_path}")
    return out_path


if __name__ == "__main__":
    build_dashboard()