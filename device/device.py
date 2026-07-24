import base64
import glob
import json
import random
import time
from pathlib import Path

import cv2
import paho.mqtt.client as mqtt

from image_analysis import load_image, measure_confluence, overlay_cells

DEVICE_DIR = Path(__file__).parent
MQTT_TOPIC = "cells/readings"

# Connect to the MQTT broker once; publish readings to it.
_mqtt = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
_mqtt.connect("localhost", 1883)
_mqtt.loop_start()

WELLS = ["A6-1", "B6-1", "C6-1", "D6-1"]   # 10k density, monitored in parallel
INTERVAL_SECONDS = 2
PASSAGE_THRESHOLD = 34.0                    # demo value; real passaging is ~85%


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
    """Publish a reading to the MQTT broker; the backend subscribes and stores it."""
    _mqtt.publish(MQTT_TOPIC, json.dumps(reading))
    return reading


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
        for i in range(length):
            line = []
            due = []
            for well in WELLS:
                saved = send_reading(build_reading(series[well][i], well=well))
                conf = saved["confluence"]
                line.append(f"{well} {conf:4.1f}%")
                if conf >= PASSAGE_THRESHOLD:
                    due.append(well)
            tag = f"   >>> PASSAGE DUE: {', '.join(due)}" if due else ""
            print("  " + "   ".join(line) + tag)
            time.sleep(INTERVAL_SECONDS)
        print("  --- end of cycle: passaging all wells, resetting. ---")
        time.sleep(INTERVAL_SECONDS * 2)
        cycle += 1


if __name__ == "__main__":
    try:
        stream_forever()
    except KeyboardInterrupt:
        print("\nDevice stopped.")
