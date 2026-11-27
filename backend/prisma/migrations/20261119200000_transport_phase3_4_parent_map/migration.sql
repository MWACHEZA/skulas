-- Phase 3 & 4: Parent View, Daily Overrides, SMS Cap Tracking & Live Map Telemetry
ALTER TABLE "TransportTrip" ADD COLUMN IF NOT EXISTS "lastStatusLabel" TEXT;
ALTER TABLE "TransportTrip" ADD COLUMN IF NOT EXISTS "lastCheckInStop" TEXT;
ALTER TABLE "TransportTrip" ADD COLUMN IF NOT EXISTS "lastLat" DOUBLE PRECISION;
ALTER TABLE "TransportTrip" ADD COLUMN IF NOT EXISTS "lastLng" DOUBLE PRECISION;
ALTER TABLE "TransportTrip" ADD COLUMN IF NOT EXISTS "lastSpeedKmh" DOUBLE PRECISION;
ALTER TABLE "TransportTrip" ADD COLUMN IF NOT EXISTS "lastGpsAt" TIMESTAMP(3);
ALTER TABLE "TransportTrip" ADD COLUMN IF NOT EXISTS "etaMinutes" INTEGER;

CREATE TABLE IF NOT EXISTS "TransportDailyOverride" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "date" TEXT NOT NULL,
  "overrideType" TEXT NOT NULL,
  "requestedStopId" TEXT,
  "feeDifference" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'APPROVED',
  "requestedBy" TEXT NOT NULL,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TransportDailyOverride_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "TransportDailyOverride_schoolId_idx" ON "TransportDailyOverride"("schoolId");
CREATE INDEX IF NOT EXISTS "TransportDailyOverride_studentId_date_idx" ON "TransportDailyOverride"("studentId", "date");

CREATE TABLE IF NOT EXISTS "TransportSmsUsage" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "termId" TEXT NOT NULL DEFAULT 'term_1',
  "year" INTEGER NOT NULL DEFAULT 2026,
  "smsCount" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TransportSmsUsage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "TransportSmsUsage_schoolId_studentId_termId_year_key" ON "TransportSmsUsage"("schoolId", "studentId", "termId", "year");
CREATE INDEX IF NOT EXISTS "TransportSmsUsage_schoolId_idx" ON "TransportSmsUsage"("schoolId");

