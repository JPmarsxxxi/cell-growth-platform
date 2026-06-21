-- CreateTable
CREATE TABLE "Reading" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "timestamp" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "well" TEXT NOT NULL,
    "confluence" REAL NOT NULL,
    "temperature" REAL NOT NULL,
    "co2" REAL NOT NULL,
    "ph" REAL NOT NULL
);
