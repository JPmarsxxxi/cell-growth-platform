# Running the platform

Four processes, started in this order. Use four terminals.

## 1. MQTT broker
```
amqtt
```
Leave it running. (Routes readings from device to backend.)

## 2. Backend (Node + TypeScript)
```
cd backend
npx tsx src/index.ts
```
Runs on http://localhost:3000 — REST, GraphQL (/graphql), image serving, and
subscribes to MQTT. Look for "Subscribed to 'mytos/readings' over MQTT".

## 3. Device (Python + FastAPI)
```
cd device
python -m uvicorn device_api:app --port 8000
```
Streams the cell image-analysis readings, publishing them over MQTT.
Control endpoints:
- GET  http://localhost:8000/status   (running, cycle, latest confluence per well)
- POST http://localhost:8000/pause
- POST http://localhost:8000/resume

## 4. Frontend (React + TypeScript)
```
cd frontend
npm run dev
```
Open http://localhost:5173 — the live dashboard.

## Reset the database (optional, for a clean demo)
```
cd backend
rm -f dev.db dev.db-journal uploads/*
npx prisma migrate deploy
```

## Data flow
device (CV + sensors) -> MQTT -> backend (Prisma/SQLite) -> GraphQL -> dashboard
