"""Field Health Score and Conservation Priority Score calculation.

Health Score (100 pts)
----------------------
| KPI               | Max | Description                               |
|-------------------|-----|-------------------------------------------|
| Available Water Storage | 25  | AWS inches: ≥8→25, 6-8→20, 4-6→15, 3-4→8, >0→3 |
| Organic Matter    | 10  | avg_om_pct: ≥3→10, 2-3→7, 1.5-2→5, else→2 |
| pH                | 10  | 6.0-7.2→10, 5.5-6 or 7.2-7.5→6, else→2   |
| Drainage          | 10  | Well→10, Mod well→8, Somewhat excess→6, Excess→5, Somewhat poor→5, Poor→3, V.poor→2, unknown→5 |
| Heat stress       | 10  | Hot days/season: ≤5→10, ≤15→8, ≤25→6, ≤40→4, else→2 |
| Precipitation     | 10  | GS mm: 350-550→10, 250-350/550-650→7, else→4 |
| Rotation          | 15  | No repeated crop→15, no crop record→12, 2-run→8, 3+-run→4 |
| Slope             | 10  | ≤2%→10, ≤5%→8, ≤10%→6, ≤15%→4, else→2    |

Conservation Priority Score (0–100, higher = more urgent)
-----------------------------------------------------------
| Factor            | Max | Thresholds                               |
|-------------------|-----|-------------------------------------------|
| Slope risk        | 35  | >10%→35, 5-10%→20, 2-5%→10, ≤2%→0        |
| Drainage risk     | 25  | Poor/V.poor→25, Somewhat poor→15, Mod well/Excessive/Somewhat excess/unknown→8, Well→0 |
| Rotation risk     | 20  | 3+ same→20, 2 same→10, alternating→0      |
| Low OM            | 10  | om<2→7, om<1.5→10, else→0                 |
| Low AWS           | 10  | aws<4→10, aws<6→5, else→0                 |
"""

from __future__ import annotations

import numpy as np
import pandas as pd


def compute_scores(fields: pd.DataFrame) -> pd.DataFrame:
    df = fields.copy()

    _aws = [25, 20, 15, 8, 3]
    df["s_aws"] = np.select(
        [df.total_aws_inches >= 8, df.total_aws_inches >= 6, df.total_aws_inches >= 4, df.total_aws_inches >= 3, df.total_aws_inches > 0],
        _aws, default=0
    )

    _om = [10, 7, 5, 2]
    df["s_om"] = np.select(
        [df.avg_om_pct >= 3, df.avg_om_pct >= 2, df.avg_om_pct >= 1.5], _om[:3], default=_om[3]
    )

    _ph = [10, 6, 2]
    df["s_ph"] = np.select(
        [
            (df.avg_ph >= 6) & (df.avg_ph <= 7.2),
            ((df.avg_ph >= 5.5) & (df.avg_ph < 6)) | ((df.avg_ph > 7.2) & (df.avg_ph <= 7.5)),
        ],
        _ph[:2], default=_ph[2]
    )

    drain_map = {
        "Excessively drained": 5, "Somewhat excessively drained": 6,
        "Well drained": 10, "Moderately well drained": 8,
        "Somewhat poorly drained": 5, "Poorly drained": 3, "Very poorly drained": 2,
    }
    df["s_drain"] = df.drainage_class.map(drain_map).fillna(5).astype(int)

    _heat = [10, 8, 6, 4, 2]
    df["s_heat"] = np.select(
        [df.hot_days <= 5, df.hot_days <= 15, df.hot_days <= 25, df.hot_days <= 40],
        _heat[:4], default=_heat[4]
    )

    _precip = [10, 7, 4]
    df["s_precip"] = np.select(
        [
            (df.precip_mm >= 350) & (df.precip_mm <= 550),
            ((df.precip_mm >= 250) & (df.precip_mm < 350)) | ((df.precip_mm > 550) & (df.precip_mm <= 650)),
        ],
        _precip[:2], default=_precip[2]
    )

    _rot = [15, 12, 8, 4]
    df["s_rot"] = np.select(
        [df.max_same_crop_run == 1, df.max_same_crop_run == 0, df.max_same_crop_run == 2],
        _rot[:3], default=_rot[3]
    )

    _slope = [10, 8, 6, 4, 2]
    df["s_slope"] = np.select(
        [df.slope_percent_p50 <= 2, df.slope_percent_p50 <= 5, df.slope_percent_p50 <= 10, df.slope_percent_p50 <= 15],
        _slope[:4], default=_slope[4]
    )

    kpi_cols = ["s_aws", "s_om", "s_ph", "s_drain", "s_heat", "s_precip", "s_rot", "s_slope"]
    df["score"] = df[kpi_cols].sum(axis=1).round(0).astype(int)
    df["grade"] = df["score"].apply(
        lambda s: "Excellent" if s >= 85 else "Good" if s >= 70 else "Watch" if s >= 55 else "Act Now"
    )

    # ---- Conservation Priority Score ----
    df["c_slope"] = np.select(
        [df.slope_percent_p50 > 10, df.slope_percent_p50 >= 5, df.slope_percent_p50 >= 2],
        [35, 20, 10], default=0
    )
    drain_risk = {
        "Excessively drained": 8, "Somewhat excessively drained": 8,
        "Well drained": 0, "Moderately well drained": 8,
        "Somewhat poorly drained": 15, "Poorly drained": 25, "Very poorly drained": 25,
    }
    df["c_drain"] = df.drainage_class.map(drain_risk).fillna(8).astype(int)
    df["c_rot"] = np.select(
        [df.max_same_crop_run >= 3, df.max_same_crop_run == 2],
        [20, 10], default=0
    )
    df["c_om"] = np.select([df.avg_om_pct < 1.5, df.avg_om_pct < 2], [10, 7], default=0)
    df["c_aws"] = np.select([df.total_aws_inches < 4, df.total_aws_inches < 6], [10, 5], default=0)

    c_cols = ["c_slope", "c_drain", "c_rot", "c_om", "c_aws"]
    df["conservation_priority"] = df[c_cols].sum(axis=1).clip(upper=100).astype(int)

    return df
