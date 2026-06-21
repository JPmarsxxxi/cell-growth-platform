"""FastAPI control service for the device: runs the streaming loop in the
background and exposes status + pause/resume, for remote operation."""
import threading
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI

from device import (
    build_reading,
    send_reading,
    image_series,
    WELLS,
    INTERVAL_SECONDS,
    PASSAGE_THRESHOLD,
)

# Shared state the API reads and the loop writes.
state = {"running": True, "cycle": 0, "latest": {}}


def streaming_loop():
    series = {w: image_series(w) for w in WELLS}
    length = min(len(s) for s in series.values())
    while True:
        state["cycle"] += 1
        for i in range(length):
            while not state["running"]:      # paused: wait until resumed
                time.sleep(0.5)
            for well in WELLS:
                saved = send_reading(build_reading(series[well][i], well))
                state["latest"][well] = saved["confluence"]
            time.sleep(INTERVAL_SECONDS)


@asynccontextmanager
async def lifespan(app: FastAPI):
    threading.Thread(target=streaming_loop, daemon=True).start()
    yield


app = FastAPI(lifespan=lifespan)


@app.get("/status")
def status():
    """Current device state: running, which growth cycle, latest confluences."""
    return {
        "running": state["running"],
        "cycle": state["cycle"],
        "passageThreshold": PASSAGE_THRESHOLD,
        "wells": state["latest"],
    }


@app.post("/pause")
def pause():
    state["running"] = False
    return {"running": False}


@app.post("/resume")
def resume():
    state["running"] = True
    return {"running": True}
