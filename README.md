# Mytos-style Cell Culture Monitoring & Image Analysis Platform

A miniature, end-to-end model of an automated cell-manufacturing system: a device
grows cells on-site, analyses microscope images to measure growth, streams data to
the cloud, and presents it to scientists on a dashboard.

Built to explore the architecture and stack used in real cell-automation products.

## Architecture

```
DEVICE (Python)            BACKEND (Node + TS)           FRONTEND (React + TS)
- read cell image          - receive over MQTT           - live metric charts
- image analysis:          - Prisma -> PostgreSQL         - cell image + confluence
  computer vision          - GraphQL API                  - out-of-range alerts
  -> confluence %          - data-integrity checks
- read sensors    --MQTT-->                    --GraphQL-->
  (temp, CO2, pH)
```

Each layer talks to the next only through a defined contract (MQTT, then GraphQL),
so the three layers can be developed and reasoned about independently.

## Layers

| Layer | Folder | Stack |
|-------|--------|-------|
| Device + image analysis | `device/` | Python, OpenCV |
| Cloud backend | `backend/` | Node.js, TypeScript, Prisma, PostgreSQL, GraphQL, MQTT |
| Frontend dashboard | `frontend/` | React, TypeScript, GraphQL |

## Data

Real microscope images from the [LIVECell dataset](https://sartorius-research.github.io/LIVECell/)
(label-free phase-contrast images of cultured cells). Images live in `device/data/`
and are not committed to git.

## Status

In progress — building layer by layer, starting with device image analysis.
See `docs/architecture.md` for the design.
