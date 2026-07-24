import glob
from datetime import datetime
from pathlib import Path

import numpy as np
import matplotlib.pyplot as plt
from scipy.signal import savgol_filter

from image_analysis import load_image, measure_confluence

DEVICE_DIR = Path(__file__).parent
WELLS = ["A6-1", "B6-1", "C6-1", "D6-1"]

# Hand-picked exponential growth phase. Confluence rises cleanly from ~16% to
# ~28% over the first 8 hours, then plateaus, so we fit the rate on 0-8h only.
# This follows standard bioprocess practice, where the scientist selects the
# time range to fit rather than letting the software guess it (which is what
# broke on the full curve).
GROWTH_WINDOW_HOURS = (0, 8)


def measure_well(well: str):
    """Measure confluence over time for one well. Returns (hours, confluences)."""
    paths = sorted(glob.glob(str(DEVICE_DIR / f"data/A172/10k/{well}_*.png")))
    hours, confluences = [], []
    start_time = None
    for path in paths:
        stamp = Path(path).stem.split("_", 1)[1]      # "181024_1315"
        t = datetime.strptime(stamp, "%y%m%d_%H%M")
        if start_time is None:
            start_time = t
        hours.append((t - start_time).total_seconds() / 3600)
        confluences.append(measure_confluence(load_image(path)))
    return np.array(hours), np.array(confluences)


def smooth(values: np.ndarray) -> np.ndarray:
    """Savitzky-Golay smoothing to reduce per-image measurement noise before
    fitting (a standard denoising step for noisy growth-curve data)."""
    if len(values) < 5:
        return values
    window = min((len(values) // 2) * 2 - 1, 7)       # odd, <= len, capped at 7
    window = max(window, 3)
    return savgol_filter(values, window_length=window, polyorder=2)


def growth_metrics(hours: np.ndarray, confluence: np.ndarray,
                   window=GROWTH_WINDOW_HOURS):
    """Specific growth rate and doubling time from the exponential phase.

    By convention, the growth phase is selected by hand (a fixed time window)
    instead of being guessed automatically. During exponential growth
    C(t) = C0 * exp(mu * t), so ln(C) is linear in time and the slope of ln(C)
    vs t is the specific growth rate mu; doubling time = ln(2) / mu.
    """
    smoothed = smooth(confluence)
    lo, hi = window
    sel = (hours >= lo) & (hours <= hi) & (smoothed > 0)
    if sel.sum() < 2:
        return {"smoothed": smoothed, "mu": None, "doubling": None,
                "fit_hours": None, "fit_curve": None}

    slope, intercept = np.polyfit(hours[sel], np.log(smoothed[sel]), 1)
    doubling = np.log(2) / slope if slope > 0 else float("inf")
    fit_hours = hours[sel]
    fit_curve = np.exp(intercept + slope * fit_hours)
    return {"smoothed": smoothed, "mu": slope, "doubling": doubling,
            "fit_hours": fit_hours, "fit_curve": fit_curve}


def two_point_doubling(hours: np.ndarray, confluence: np.ndarray,
                       window=GROWTH_WINDOW_HOURS):
    """Two-point 'Measure' method: the gradient between just two points, no fit.

    We take the first and last point inside the growth window and read the
    log-space slope between only those two: mu = (ln C2 - ln C1) / (t2 - t1),
    doubling time = ln(2) / mu. Quicker than fitting, more noise-sensitive.
    """
    smoothed = smooth(confluence)
    lo, hi = window
    sel = np.where((hours >= lo) & (hours <= hi) & (smoothed > 0))[0]
    if len(sel) < 2:
        return None
    i, j = sel[0], sel[-1]
    mu = (np.log(smoothed[j]) - np.log(smoothed[i])) / (hours[j] - hours[i])
    return np.log(2) / mu if mu > 0 else float("inf")


plt.figure(figsize=(10, 5))
series = {}
for well in WELLS:
    hours, confluence = measure_well(well)
    m = growth_metrics(hours, confluence)
    series[well] = (hours, confluence, m)

    # Raw measurements as faint points; the smoothed curve and exponential fit
    # carry the same colour so each well reads as one series in the legend.
    points, = plt.plot(hours, confluence, marker="o", markersize=3,
                       linestyle="", alpha=0.35, label=well)
    color = points.get_color()
    plt.plot(hours, m["smoothed"], color=color, linewidth=1.5)
    if m["doubling"] is not None and np.isfinite(m["doubling"]):
        plt.plot(m["fit_hours"], m["fit_curve"], color=color,
                 linestyle="--", linewidth=1.0, alpha=0.7)

# Reproducibility headline: how tightly the replicate wells agree at each
# matched timepoint. The wells are seeded identically and imaged on one
# schedule, so we stack their confluence curves and take the per-timepoint
# coefficient of variation (CV) across wells - the standard biology metric.
n = min(len(series[w][1]) for w in WELLS)
ref_hours = series[WELLS[0]][0][:n]
conf_matrix = np.array([series[w][1][:n] for w in WELLS])   # wells x time
mean_t = conf_matrix.mean(axis=0)
sd_t = conf_matrix.std(axis=0, ddof=1)
cv_t = 100 * sd_t / mean_t

# Mean +/- SD band across the replicates.
plt.plot(ref_hours, mean_t, color="black", linewidth=1.5, label="mean of wells")
plt.fill_between(ref_hours, mean_t - sd_t, mean_t + sd_t,
                 color="black", alpha=0.12, label="+/- 1 SD across wells")

def fmt(td):
    return f"{td:5.1f} h" if td is not None and np.isfinite(td) else "   n/a"

for well in WELLS:
    hours, confluence, m = series[well]
    td_2pt = two_point_doubling(hours, confluence)
    print(f"{well}: {confluence[0]:5.1f}% -> {confluence[-1]:5.1f}%   "
          f"doubling time  fit {fmt(m['doubling'])}  /  2-point {fmt(td_2pt)}")

print(f"\nInter-well reproducibility ({len(WELLS)} replicate wells, "
      f"{n} matched timepoints):")
print(f"  confluence CV across wells: mean {cv_t.mean():.1f}%, "
      f"max {cv_t.max():.1f}%")

# Growth rate from the hand-picked 0-8h window. Report both methods (Fit
# and the two-point Measure gradient) with their spread across wells.
fit_td = np.array([m["doubling"] for *_, m in series.values()
                   if m["doubling"] is not None and np.isfinite(m["doubling"])])
two_td = np.array([td for td in (two_point_doubling(*series[w][:2]) for w in WELLS)
                   if td is not None and np.isfinite(td)])
win = f"{GROWTH_WINDOW_HOURS[0]}-{GROWTH_WINDOW_HOURS[1]} h"
if len(fit_td) > 1:
    print(f"  growth phase {win} - Fit method:      "
          f"doubling {fit_td.mean():.1f} +/- {fit_td.std(ddof=1):.1f} h (SD), "
          f"CV {100 * fit_td.std(ddof=1) / fit_td.mean():.1f}%")
if len(two_td) > 1:
    print(f"  growth phase {win} - 2-point method:  "
          f"doubling {two_td.mean():.1f} +/- {two_td.std(ddof=1):.1f} h (SD), "
          f"CV {100 * two_td.std(ddof=1) / two_td.mean():.1f}%")
print("  (0-8h reflects post-seeding spreading + early division, not a "
      "pure proliferation rate)")

plt.xlabel("Time (hours)")
plt.ylabel("Confluence (%)")
plt.title("A172 10k wells - confluence over time (raw, smoothed, mean +/- SD)")
plt.legend()
plt.grid(True, alpha=0.3)
plt.tight_layout()
plt.savefig(DEVICE_DIR / "validation_reproducibility.png", dpi=100)
print("Saved -> validation_reproducibility.png")
