import base64
import glob
import random
import time
from pathlib import Path

import cv2
import requests

from image_analysis import load_image, measure_confluence, overlay_cells

DEVICE_DIR = Path(__file__).parent
BACKEND_URL = "http://localhost:3000/readings"

WELLS = ["A6-1", "B6-1", "C6-1", "D6-1"]   # 10k density, monitored in parallel
INTERVAL_SECONDS = 2
PASSAGE_THRESHOLD = 35.0                    # demo value; real passaging is ~85%


def read_sensors() -> dict:
    """Simulate temperature, CO2 and pH sensors with small realistic noise."""
    return {
        "temperature": round(random.gauss(37.0, 0.2), 2),
        "co2": round(random.gauss(5.0, 0.1), 2),
        "ph": round(random.gauss(7.4, 0.03), 2),
    }


def encode_overlay(image) -> str:
    """Build the cell-detection overlay and return it as base64 PNG text."""
    overlay = overlay_cells(image)
    _, buffer = cv2.imencode(".png", overlay)
    return base64.b64encode(buffer.tobytes()).decode("utf-8")


def build_reading(image_path, well: str) -> dict:
    """Measure confluence, read sensors, and attach the detection overlay."""
    image = load_image(image_path)
    confluence = measure_confluence(image)
    return {
        "well": well,
        "confluence": round(float(confluence), 1),
        **read_sensors(),
        "imageBase64": encode_overlay(image),
        "imageName": Path(image_path).name,
    }


def send_reading(reading: dict) -> dict:
    response = requests.post(BACKEND_URL, json=reading)
    response.raise_for_status()
    return response.json()


def image_series(well: str) -> list:
    """A well's images, time-ordered (filenames sort chronologically)."""
    return sorted(glob.glob(str(DEVICE_DIR / f"data/A172/10k/{well}_*.png")))


def stream_forever():
    """Stream all wells in parallel through their growth. When any well hits
    the passage threshold, alert and reset all wells (a passage / split)."""
    series = {w: image_series(w) for w in WELLS}
    length = min(len(s) for s in series.values())
    cycle = 1
    while True:
        print(f"\n=== Growth cycle {cycle} ===")
        passaged = False
        for i in range(length):
            line = []
            for well in WELLS:
                saved = send_reading(build_reading(series[well][i], well=well))
                conf = saved["confluence"]
                line.append(f"{well} {conf:4.1f}%")
                if conf >= PASSAGE_THRESHOLD:
                    passaged = True
            print("  " + "   ".join(line))
            if passaged:
                print(f"  >>> PASSAGE DUE (>= {PASSAGE_THRESHOLD}%) - splitting cells, resetting wells.")
                break
            time.sleep(INTERVAL_SECONDS)
        cycle += 1
        time.sleep(INTERVAL_SECONDS)


if __name__ == "__main__":
    try:
        stream_forever()
    except KeyboardInterrupt:
        print("\nDevice stopped.")
