import "dotenv/config"
import fs from "fs"
import path from "path"
import express from "express"
import cors from "cors"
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

// Allow larger JSON bodies so base64-encoded images fit.
app.use(express.json({ limit: "15mb" }))

// Serve stored images at http://localhost:3000/images/<filename>
app.use("/images", express.static(UPLOADS_DIR))

// Health check.
app.get("/health", (req, res) => {
  res.json({ status: "ok", message: "Backend is running" })
})

// POST /readings: device sends a reading (and optionally its image).
app.post("/readings", async (req, res) => {
  const { well, confluence, temperature, co2, ph, imageBase64, imageName } = req.body

  // If an image was sent, decode and save it, then build its URL.
  let imageUrl: string | null = null
  if (imageBase64 && imageName) {
    const buffer = Buffer.from(imageBase64, "base64")
    fs.writeFileSync(path.join(UPLOADS_DIR, imageName), buffer)
    imageUrl = `/images/${imageName}`
  }

  const reading = await prisma.reading.create({
    data: { well, confluence, temperature, co2, ph, imageUrl },
  })
  res.json(reading)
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
