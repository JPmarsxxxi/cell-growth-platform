# Cell Culture Monitoring & Image Analysis Platform

A miniature, end-to-end model of an automated cell-manufacturing system: a device
grows cells on-site, analyses microscope images to measure growth, streams data to
the cloud, and presents it to scientists on a dashboard.

Built to explore the architecture and stack used in real cell-automation products.

![The dashboard: live confluence, sensor readouts, growth analysis, and passage-due alerts across four wells](dashboard.gif)

## Architecture

```
DEVICE (Python)              BACKEND (Node + TS)            FRONTEND (React + TS)
- read cell image            - subscribe over MQTT          - live confluence + sensors
- image analysis (OpenCV):   - store via Prisma -> SQLite   - cell image per well
  texture -> confluence %    - GraphQL API (graphql-yoga)   - growth analysis panel:
- growth analysis:           - growth analysis:               reproducibility + doubling
  doubling time, repro CV      doubling time, inter-well CV  - passage + out-of-range alerts
- read sensors    --MQTT-->                     --GraphQL-->  - dark / light themes
  (temp, CO2, pH)              cells/readings      :3000
```

Each layer talks to the next only through a defined contract (MQTT, then GraphQL),
so the three layers can be developed and reasoned about independently.

## Layers

| Layer | Folder | Stack |
|-------|--------|-------|
| Device + image analysis | `device/` | Python, OpenCV, NumPy, SciPy, paho-mqtt, FastAPI |
| Cloud backend | `backend/` | Node.js, TypeScript, Prisma, SQLite, GraphQL (graphql-yoga), MQTT |
| Frontend dashboard | `frontend/` | React, TypeScript, Vite, Recharts |

## Device (`device/`)

- **`image_analysis.py`** — measures **confluence %** (fraction of the surface
  covered by cells) from a grayscale microscope image. Cells are textured and the
  background is smooth, so it uses local standard deviation to highlight cells,
  Otsu thresholding to separate them, and morphology to clean up the mask. Also
  produces a green cell-detection overlay.
- **`device.py`** — the streaming loop: for each well it measures confluence,
  reads simulated sensors (temp ~37 °C, CO₂ ~5 %, pH ~7.4), attaches the overlay,
  and **publishes a reading over MQTT** (`cells/readings`). Flags a passage when a
  well crosses the confluence threshold.
- **`device_api.py`** — a FastAPI control service exposing device status and
  pause/resume, for remote operation.
- **`validate.py`** — offline growth analysis over the image series:
  Savitzky-Golay smoothing, an exponential **doubling-time** fit on a chosen growth
  window (plus a two-point gradient), and **inter-well reproducibility** (the
  coefficient of variation across replicate wells). Saves
  `validation_reproducibility.png`.

## Backend (`backend/`)

- Subscribes to `cells/readings` over MQTT and stores each reading in **SQLite via
  Prisma**. Also accepts readings over HTTP (`POST /readings`).
- Serves a **GraphQL API** (`/graphql`): `readings`, `readingsByWell`, and
  `growthStats(windowStart, windowEnd)`.
- **`src/growth.ts`** ports the growth analysis to TypeScript: it recovers the real
  experiment timeline from the image filenames, fits doubling time (exponential fit
  and two-point gradient) over a client-supplied window, and computes inter-well
  reproducibility — so the dashboard can show the analysis live.
- Stores cell images on disk and serves them at `/images/<file>`.

## Frontend (`frontend/`)

A live dashboard that polls the GraphQL API:

- One card per well: latest cell image, confluence %, a confluence trend sparkline,
  and the temp / CO₂ / pH / doubling-time readouts.
- A **growth-analysis panel** with the reproducibility figure plus controls that
  mirror the offline analysis: an editable growth window and a **Fit / Measure (two-point)** toggle.
  Changing them re-queries and recomputes the doubling times live.
- **Alerts:** a "passage due" badge when a well crosses the threshold, and amber
  highlighting when a sensor drifts out of its nominal range.
- **Dark / light** theme toggle.

## Data

Real microscope images from the [LIVECell dataset](https://sartorius-research.github.io/LIVECell/)
(label-free phase-contrast images of cultured cells — A172 line). Images live in
`device/data/` and are not committed to git.

## Running it

**Backend** (port 3000):
```
cd backend
npm install
npx prisma generate && npx prisma db push
npm run dev
```

**Frontend** (port 5173):
```
cd frontend
npm install
npm run dev
```

**Live device streaming** — needs an MQTT broker on `localhost:1883` (e.g.
Mosquitto), then:
```
python device/device.py
```

**Offline growth analysis** (no broker needed):
```
python device/validate.py     # -> device/validation_reproducibility.png
```

## Status

Working end to end: device image analysis + MQTT streaming, backend ingest +
GraphQL + growth analysis, and a live React dashboard with reproducibility,
doubling-time controls, and alerts. See `docs/architecture.md` for the design.
