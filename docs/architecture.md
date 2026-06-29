# Architecture & Design

## Goal

Model a slice of an automated cell-manufacturing system end to end, mirroring the
real stack: an on-premise device that grows and images cells, a cloud backend that
stores and serves the data, and a dashboard for scientists.

## The three layers

### Layer 1 — Device (Python)
Represents the on-premise machine. Responsibilities:
- Load a real microscope image of the cell culture.
- **Image analysis (computer vision, OpenCV):** measure confluence % — the fraction
  of the surface covered by cells. This is the core measurement scientists care
  about (80-90% confluence = time to passage / split the cells). Uses local texture
  (standard deviation) + Otsu thresholding + morphology, and emits a detection overlay.
- Read sensors: temperature (~37C), CO2 (~5%), pH (~7.4).
- Bundle everything into a single "reading" and publish it over MQTT.
- **Growth analysis (`validate.py`):** offline, ADA-style analysis over the image
  series — Savitzky-Golay smoothing, exponential doubling-time fit (plus a two-point
  gradient) on a chosen growth window, and inter-well reproducibility (coefficient of
  variation across replicate wells).
- A FastAPI control service (`device_api.py`) exposes device status and pause/resume.

### Layer 2 — Backend (Node.js + TypeScript)
Represents the cloud. Responsibilities:
- Subscribe to device readings over MQTT (also accepts readings over HTTP).
- Persist readings to SQLite via the Prisma ORM (typed DB access).
- Expose a GraphQL API (graphql-yoga) so the frontend can query readings.
- Compute growth analysis server-side (`growth.ts`): doubling time over a
  client-supplied window and inter-well reproducibility, exposed as `growthStats`.
- Store cell images and serve them over HTTP.

### Layer 3 — Frontend (React + TypeScript)
Represents the scientist's dashboard. Responsibilities:
- Query the backend over GraphQL.
- Show per-well cell images, confluence, a confluence trend, and the sensor readouts.
- Show a growth-analysis panel: reproducibility plus an editable growth window and a
  Fit / Measure (two-point) toggle that recompute doubling times live.
- Surface alerts: a "passage due" badge and amber highlighting for out-of-range sensors.
- Dark / light themes.

## Key design decisions

1. **Layer isolation via contracts.** The device communicates only via MQTT; the
   frontend only via GraphQL. No layer reaches into another's internals. This is
   what lets hardware, backend, and frontend work be split across people.

2. **Confluence is computed at the edge (device), not the cloud.** The image never
   needs to leave the device for the core metric to exist — only the resulting
   number is streamed. Mirrors real low-bandwidth, on-premise constraints.

3. **Time-series storage.** Readings are append-only with timestamps, suited to
   monitoring how a culture changes over hours/days.

## Build order

1. Device image analysis (confluence from a real image)  ✓
2. Sensors + reading bundle  ✓
3. Backend: Prisma + SQLite + ingest  ✓
4. MQTT wiring device -> backend  ✓
5. GraphQL API  ✓
6. React dashboard  ✓
7. Growth analysis (doubling time, reproducibility) on device and in the dashboard  ✓
8. Alerting (passage due, out-of-range sensors)  ✓
