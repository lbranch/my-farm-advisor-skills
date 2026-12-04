#!/usr/bin/env python3
"""Build a multi-page PDF report for Assignment 2 field-level EDA.

Uses matplotlib's PdfPages backend — no external PDF library needed.
Each page is one plot with a title, type badge, and description caption.
"""

from __future__ import annotations

import os
from io import BytesIO
from pathlib import Path

import matplotlib.pyplot as plt
from matplotlib.backends.backend_pdf import PdfPages
from PIL import Image

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
DATA_ROOT = Path(
    os.environ.get(
        "DATA_PIPELINE_DATA_ROOT",
        os.path.expanduser("~/my-farm-advisor-runtime"),
    )
)
IMAGE_DIR = DATA_ROOT / "data-pipeline" / "eda" / "assignment2" / "output"
REPO_DIR = Path(__file__).resolve().parent

OUTPUT_PDF = REPO_DIR / "assignment-2-eda-report.pdf"

# ---------------------------------------------------------------------------
# Plot metadata — same order as the report pages
# ---------------------------------------------------------------------------
PLOTS = [
    {
        "file": "field_size_boxplot.png",
        "type": "Statistical Visualization",
        "title": "Field Size Distribution by Grower",
        "level": "Across growers",
        "text": (
            "Horizontal box plot with overlaid strip plot of field area (acres). "
            "Illinois fields (~950 ac median) are smaller and more variable than "
            "Iowa fields (~1,050–1,650 ac). Nebraska fields cluster tightly around "
            "435–522 ac — a signature of uniform center-pivot irrigation layouts."
        ),
    },
    {
        "file": "field_size_rank.png",
        "type": "Statistical Visualization",
        "title": "Field Size Ranking by Grower",
        "level": "Within grower (field ranking)",
        "text": (
            "Sorted horizontal bar chart per grower showing field rank order. "
            "Illinois and Iowa have gradual size slopes; Nebraska's slope is nearly "
            "flat — all fields are essentially the same size, reinforcing the "
            "uniform pivot plot observation."
        ),
    },
    {
        "file": "field_locations_map.png",
        "type": "Geospatial Map",
        "title": "Field Locations Map",
        "level": "Across growers",
        "text": (
            "Three-panel map using local geoadmin vector boundaries (states and "
            "counties). Illinois fields span seven counties from Champaign to Stark. "
            "Iowa fields range from Cass in the southwest to Emmet in the north. "
            "Nebraska fields are all within York County. The 'farm' is a CSB "
            "state-wide sample, not a contiguous agricultural block."
        ),
    },
    {
        "file": "cdl_2023_dominant_crop.png",
        "type": "Statistical Visualization",
        "title": "2023 Dominant Crop per Field by Grower",
        "level": "Across growers",
        "text": (
            "Grouped bar chart counting fields by their majority CDL crop category "
            "in 2023. Illinois is soy-dominant (8 of 10 fields). Iowa splits nearly "
            "evenly (6 corn, 4 soy). Nebraska is corn-dominant (8 of 10 fields). "
            "This confirms the expected Corn Belt gradient from east (soy) to west (corn)."
        ),
    },
    {
        "file": "cdl_corn_years.png",
        "type": "Statistical Visualization",
        "title": "Corn Years (out of 5) per Field",
        "level": "Within grower (field-level rotation)",
        "text": (
            "Histogram of years a field was planted in corn during the 2019–2023 "
            "CDL record. Nebraska fields average 4+ corn years — intense continuous "
            "corn rotations. Iowa fields average 2–3 years. Illinois fields average "
            "1–2 years, reflecting a soybean-dominant rotation pattern."
        ),
    },
    {
        "file": "cdl_corn_proportion_trend.png",
        "type": "Comparison / Correlation",
        "title": "Corn Proportion Over Time (2019–2023)",
        "level": "Across growers x year",
        "text": (
            "Line plot of corn pixel share per year per grower. Illinois is "
            "consistently at ~27% corn. Iowa fluctuates 55–62%. Nebraska spikes "
            "at 90% corn in 2020 vs ~70% in other years — this anomaly warrants "
            "further investigation as either a genuine rotation year or a field "
            "sampling artifact."
        ),
    },
    {
        "file": "weather_regime_scatter.png",
        "type": "Comparison / Correlation",
        "title": "Weather Regimes: Temperature vs Precipitation",
        "level": "Field-year x grower",
        "text": (
            "Scatter plot of annual mean temperature vs total annual precipitation "
            "for each field-year (30 fields x 5 years = 150 points). Three distinct, "
            "non-overlapping clusters emerge: Illinois (cool, wet), Iowa (moderate), "
            "and Nebraska (hot, dry). Linear trend lines confirm that within each "
            "state, warmer years are also drier years (negative slope). r-squared "
            "values range from 0.48 to 0.67."
        ),
    },
    {
        "file": "weather_example_timeseries.png",
        "type": "Statistical Visualization",
        "title": "Daily Temperature and Precipitation — One Field per Grower",
        "level": "Within field (seasonal time series)",
        "text": (
            "Dual-axis time series with daily mean temperature (line) and "
            "precipitation (bars) for one representative field per grower, "
            "2021–2025. Nebraska shows concentrated summer rainfall; Illinois "
            "has more evenly distributed precipitation. No data gaps detected "
            "— all 1,826 days are present per field."
        ),
    },
    {
        "file": "weather_monthly_temperature.png",
        "type": "Comparison / Correlation",
        "title": "Monthly Temperature Distributions",
        "level": "Across growers (monthly climatology)",
        "text": (
            "Box plots of daily mean temperature (T2M) by calendar month, all "
            "years pooled, with a panel per grower. The 0 C line crosses April "
            "for Illinois and Iowa but March for Nebraska, reflecting the "
            "latitudinal frost gradient. Summer medians (Jun–Aug) are highest "
            "in Nebraska and lowest in Illinois."
        ),
    },
]


def make_page(pdf: PdfPages, plot_info: dict, page_num: int, total: int) -> None:
    """Generate one letter-size page with image + caption."""
    img_path = IMAGE_DIR / plot_info["file"]
    if not img_path.exists():
        print(f"  WARNING: missing {img_path}, skipping")
        return

    # Downscale to 800px wide for manageable PDF size
    pil_img = Image.open(img_path)
    w_ratio = 800 / pil_img.width
    new_h = int(pil_img.height * w_ratio)
    pil_img = pil_img.resize((800, new_h), Image.LANCZOS)

    fig = plt.figure(figsize=(8.5, 11))  # letter
    fig.patch.set_facecolor("white")

    # Draw a light header line
    ax_header = fig.add_axes([0, 0, 1, 1], zorder=-1)
    ax_header.axis("off")

    # Badge color
    badge_colors = {
        "Statistical Visualization": "#4c72b0",
        "Comparison / Correlation": "#d55e00",
        "Geospatial Map": "#55a868",
    }
    badge_color = badge_colors.get(plot_info["type"], "#333333")

    # Type badge
    type_ax = fig.add_axes([0.5, 0.93, 0.18, 0.04], facecolor=badge_color)
    type_ax.text(
        0.5, 0.5, plot_info["type"],
        transform=type_ax.transAxes,
        ha="center", va="center",
        color="white", fontsize=9, fontweight="bold",
    )
    type_ax.set_xticks([])
    type_ax.set_yticks([])

    # Level badge
    level_ax = fig.add_axes([0.72, 0.93, 0.18, 0.04], facecolor="#e8e8e8")
    level_ax.text(
        0.5, 0.5, plot_info["level"],
        transform=level_ax.transAxes,
        ha="center", va="center",
        color="#333", fontsize=8, fontstyle="italic",
    )
    level_ax.set_xticks([])
    level_ax.set_yticks([])

    # Title
    fig.suptitle(
        plot_info["title"],
        fontsize=13, fontweight="bold",
        x=0.04, y=0.955, ha="left", va="top",
    )

    # Image
    ax_img = fig.add_axes([0.08, 0.08, 0.84, 0.78])
    ax_img.imshow(pil_img)
    ax_img.axis("off")

    # Caption text at bottom
    fig.text(
        0.08, 0.04, plot_info["text"],
        fontsize=9, va="bottom", ha="left",
        wrap=True,
    )

    # Page number
    fig.text(
        0.92, 0.01, f"{page_num} / {total}",
        fontsize=8, ha="right", va="bottom", color="#666",
    )

    pdf.savefig(fig, dpi=150)
    plt.close(fig)


def make_cover(pdf: PdfPages) -> None:
    """Cover page with dataset scope and comparison levels."""
    fig = plt.figure(figsize=(8.5, 11))
    fig.patch.set_facecolor("white")
    fig.text(0.5, 0.86, "Assignment 2 — Field-Level EDA Report",
             fontsize=20, fontweight="bold", ha="center", va="top",
             transform=fig.transFigure)
    fig.text(0.5, 0.80, "My Farm Advisor  |  field-eda-assignment2  |  Dec 2026",
             fontsize=11, ha="center", va="top", color="#555",
             transform=fig.transFigure)

    # Dataset scope box
    scope_text = (
        "Dataset Scope\n"
        "━━━━━━━━━━━━\n"
        "3 growers, 10 fields each, 30 total\n"
        "Illinois  (10,511 ac)  •  Iowa  (11,898 ac)  •  Nebraska  (4,767 ac)\n\n"
        "Data Layers\n"
        "━━━━━━━━━━━━\n"
        "Boundaries:  USDA CSB 2025  (EPSG:4326)\n"
        "CDL:         USDA NASS 2019–2023  (5 years, per-field)\n"
        "Weather:     NASA POWER 2021–2025  (daily, field centroids)\n\n"
        "Comparison Levels\n"
        "━━━━━━━━━━━━━━━\n"
        "Within field (time)  →  seasonal weather time series\n"
        "Across fields        →  field size ranking, corn-year distribution\n"
        "Across growers       →  field sizes, dominant crop, temperature climatology\n"
        "Field-year × grower  →  weather regime scatter, corn proportion trend"
    )
    fig.text(0.12, 0.68, scope_text,
             fontsize=10, va="top", ha="left",
             family="monospace",
             transform=fig.transFigure)

    # Plot index table
    index_lines = ["PLOT INDEX", "━━━━━━━━━━", ""]
    for i, p in enumerate(PLOTS, 1):
        idx_line = f"{i:2d}. [{p['type'][:4]}]  {p['title']}"
        index_lines.append(idx_line)
    fig.text(0.12, 0.30, "\n".join(index_lines),
             fontsize=9, va="top", ha="left",
             family="monospace",
             transform=fig.transFigure)

    # Soil note
    fig.text(
        0.12, 0.06,
        "Soil analysis was not required for this assignment and was intentionally excluded.",
        fontsize=9, va="bottom", ha="left", color="#999",
        transform=fig.transFigure,
    )

    pdf.savefig(fig, dpi=150)
    plt.close(fig)


def main() -> int:
    output_pdf = OUTPUT_PDF
    output_pdf.parent.mkdir(parents=True, exist_ok=True)

    with PdfPages(output_pdf) as pdf:
        print("Building cover page...")
        make_cover(pdf)

        total = len(PLOTS)
        for i, plot_info in enumerate(PLOTS, 1):
            print(f"  Page {i}/{total}: {plot_info['file']} ...")
            make_page(pdf, plot_info, i, total)

    size_kb = output_pdf.stat().st_size / 1024
    print(f"\nDone: {output_pdf}  ({size_kb:.0f} KB, {total + 1} pages)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())