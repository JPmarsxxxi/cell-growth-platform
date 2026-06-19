# Architecture & Design

## Goal

Model a slice of an automated cell-manufacturing system end to end, mirroring the
real stack: an on-premise device that grows and images cells, a cloud backend that
stores and serves the data, and a dashboard for scientists.

## The three layers

### Layer 1 — Device (Python)
Represents the on-premise machine. Responsibilities:
- Load a real microscope image of the cell culture.
- **Image analysis (computer vision):** measure confluence % — the fraction of the
  surface covered by cells. This is the core measurement scientists care about
  (80-90% confluence = time to passage / split the cells).
- Read sensors: temperature (~37C), CO2 (~5%), pH (~7.4).
- Bundle everything into a single timestamped "reading" and publish it.

### Layer 2 — Backend (Node.js + TypeScript)
Represents the cloud. Responsibilities:
- Subscribe to device readings over MQTT.
- Persist readings to PostgreSQL via the Prisma ORM (typed DB access).
- Expose a GraphQL API so the frontend can query readings.
- Validate readings (data integrity) and flag out-of-range values (alerting).

### Layer 3 — Frontend (React + TypeScript)
Represents the scientist's dashboard. Responsibilities:
- Query the backend over GraphQL.
- Show live charts of temperature, CO2, pH, and confluence over time.
- Show the latest cell image alongside its measured confluence.
- Surface alerts when a value leaves the safe range.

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

1. Device image analysis (confluence from a real image)  <-- current
2. Sensors + reading bundle
3. Backend: Prisma + PostgreSQL + ingest
4. MQTT wiring device -> backend
5. GraphQL API
6. React dashboard
7. Reliability: heartbeat, alerting, tests
