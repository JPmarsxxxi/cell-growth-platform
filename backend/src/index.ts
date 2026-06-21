import "dotenv/config"
import fs from "fs"
import path from "path"
import express from "express"
import cors from "cors"
import mqtt from "mqtt"
import { createYoga, createSchema } from "graphql-yoga"
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3"
import { PrismaClient } from "./generated/prisma/client"

// Connect to the database.
const adapter = new PrismaBetterSqlite3({ url: process.env.DATABASE_URL! })
const prisma = new PrismaClient({ adapter })

const app = express()
const PORT = 3000

// Folder where uploaded cell images are stored (stands in for cloud storage).
const UPLOADS_DIR = path.join(__dirname, "..", "uploads")
fs.mkdirSync(UPLOADS_DIR, { recursive: true })

// Allow the browser dashboard (different port) to call this API.
app.use(cors())

// --- GraphQL endpoint (one endpoint; client asks for exactly the fields it wants) ---
const yoga = createYoga({
  schema: createSchema({
    typeDefs: /* GraphQL */ `
      type Reading {
        id: Int!
        timestamp: String!
        well: String!
        confluence: Float!
        temperature: Float!
        co2: Float!
        ph: Float!
        imageUrl: String
      }
      type Query {
        readings: [Reading!]!
        readingsByWell(well: String!): [Reading!]!
      }
    `,
    resolvers: {
      Reading: {
        timestamp: (r: { timestamp: Date }) => r.timestamp.toISOString(),
      },
      Query: {
        readings: () => prisma.reading.findMany({ orderBy: { timestamp: "desc" } }),
        readingsByWell: (_: unknown, args: { well: string }) =>
          prisma.reading.findMany({ where: { well: args.well }, orderBy: { timestamp: "asc" } }),
      },
    },
  }),
  graphqlEndpoint: "/graphql",
})
app.use(yoga.graphqlEndpoint, yoga)

// Allow larger JSON bodies so base64-encoded images fit.
app.use(express.json({ limit: "15mb" }))

// Serve stored images at http://localhost:3000/images/<filename>
app.use("/images", express.static(UPLOADS_DIR))

// Health check.
app.get("/health", (req, res) => {
  res.json({ status: "ok", message: "Backend is running" })
})

// Shared: turn an incoming reading (from HTTP or MQTT) into a stored row.
async function saveReading(data: any) {
  const { well, confluence, temperature, co2, ph, imageBase64, imageName } = data
  let imageUrl: string | null = null
  if (imageBase64 && imageName) {
    fs.writeFileSync(path.join(UPLOADS_DIR, imageName), Buffer.from(imageBase64, "base64"))
    imageUrl = `/images/${imageName}`
  }
  return prisma.reading.create({
    data: { well, confluence, temperature, co2, ph, imageUrl },
  })
}

// POST /readings: device can send a reading over HTTP.
app.post("/readings", async (req, res) => {
  const reading = await saveReading(req.body)
  res.json(reading)
})

// MQTT: the device also publishes readings to a topic; we subscribe and store them.
const mqttClient = mqtt.connect("mqtt://localhost:1883")
mqttClient.on("connect", () => {
  mqttClient.subscribe("mytos/readings")
  console.log("Subscribed to 'mytos/readings' over MQTT")
})
mqttClient.on("message", async (_topic, payload) => {
  try {
    await saveReading(JSON.parse(payload.toString()))
  } catch (err) {
    console.error("Failed to handle MQTT reading:", err)
  }
})

// GET /readings: return all readings, newest first.
app.get("/readings", async (req, res) => {
  const readings = await prisma.reading.findMany({
    orderBy: { timestamp: "desc" },
  })
  res.json(readings)
})

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`)
})
