-- Phase 2: Offline-First Driver App Tables
CREATE TABLE IF NOT EXISTS "TransportTrip" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "routeId" TEXT NOT NULL,
  "vehicleId" TEXT,
  "driverId" TEXT,
  "tripDate" TEXT NOT NULL,
  "tripType" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3),
  "busEmptyChecked" BOOLEAN NOT NULL DEFAULT false,
  "problemType" TEXT,
  "problemNote" TEXT,
  "problemLat" DOUBLE PRECISION,
  "problemLng" DOUBLE PRECISION,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TransportTrip_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "TransportTrip_schoolId_idx" ON "TransportTrip"("schoolId");
CREATE INDEX IF NOT EXISTS "TransportTrip_routeId_idx" ON "TransportTrip"("routeId");
CREATE INDEX IF NOT EXISTS "TransportTrip_driverId_idx" ON "TransportTrip"("driverId");
CREATE INDEX IF NOT EXISTS "TransportTrip_schoolId_tripDate_idx" ON "TransportTrip"("schoolId", "tripDate");

CREATE TABLE IF NOT EXISTS "TransportTripEvent" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "tripId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "confirmedBy" TEXT,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "clientEventId" TEXT NOT NULL,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TransportTripEvent_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "TransportTripEvent_clientEventId_key" ON "TransportTripEvent"("clientEventId");
CREATE INDEX IF NOT EXISTS "TransportTripEvent_schoolId_idx" ON "TransportTripEvent"("schoolId");
CREATE INDEX IF NOT EXISTS "TransportTripEvent_tripId_idx" ON "TransportTripEvent"("tripId");
CREATE INDEX IF NOT EXISTS "TransportTripEvent_studentId_idx" ON "TransportTripEvent"("studentId");

CREATE TABLE IF NOT EXISTS "TransportPickupPin" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "date" TEXT NOT NULL,
  "pinCode" TEXT NOT NULL,
  "used" BOOLEAN NOT NULL DEFAULT false,
  "usedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TransportPickupPin_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "TransportPickupPin_studentId_date_key" ON "TransportPickupPin"("studentId", "date");
CREATE INDEX IF NOT EXISTS "TransportPickupPin_schoolId_idx" ON "TransportPickupPin"("schoolId");
CREATE INDEX IF NOT EXISTS "TransportPickupPin_studentId_idx" ON "TransportPickupPin"("studentId");

