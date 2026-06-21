import "dotenv/config"
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3"
import { PrismaClient } from "./generated/prisma/client"

// Prisma 7 connects through a driver adapter that points at the database file.
const adapter = new PrismaBetterSqlite3({ url: process.env.DATABASE_URL! })
const prisma = new PrismaClient({ adapter })

async function main() {
  try {
    // Save one reading into the database.
    const created = await prisma.reading.create({
      data: {
        well: "A6-1",
        confluence: 15.3,
        temperature: 37.0,
        co2: 5.0,
        ph: 7.4,
      },
    })
    console.log("Saved reading:", created)

    // Read every reading back out of the database.
    const all = await prisma.reading.findMany()
    console.log("All readings in DB:", all)
  } finally {
    // Close the database connection so the script can exit.
    await prisma.$disconnect()
  }
}

main()
