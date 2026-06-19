import glob
from datetime import datetime
from pathlib import Path

import matplotlib.pyplot as plt

from image_analysis import load_image, measure_confluence

DEVICE_DIR = Path(__file__).parent
WELLS = ["A6-1", "B6-1", "C6-1", "D6-1"]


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
    return hours, confluences


plt.figure(figsize=(10, 5))
for well in WELLS:
    hours, confluences = measure_well(well)
    plt.plot(hours, confluences, marker="o", markersize=3, label=well)
    print(f"{well}: {confluences[0]:5.1f}% -> {confluences[-1]:5.1f}%")

plt.xlabel("Time (hours)")
plt.ylabel("Confluence (%)")
plt.title("A172 10k wells - confluence over time (reproducibility)")
plt.legend()
plt.grid(True, alpha=0.3)
plt.tight_layout()
plt.savefig(DEVICE_DIR / "validation_reproducibility.png", dpi=100)
print("Saved -> validation_reproducibility.png")
