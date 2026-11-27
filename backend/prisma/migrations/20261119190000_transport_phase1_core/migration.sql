-- Phase 1: Optional Transport & Fleet Core Migration
-- 1. School optional toggle
ALTER TABLE "School" ADD COLUMN IF NOT EXISTS "transportEnabled" BOOLEAN NOT NULL DEFAULT false;

-- 2. Drivers table
CREATE TABLE IF NOT EXISTS "TransportDriver" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "fullName" TEXT NOT NULL,
  "licenceNo" TEXT NOT NULL,
  "licenceExpiry" TIMESTAMP(3),
  "phone" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'Active',
  "userId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TransportDriver_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "TransportDriver_licenceNo_key" ON "TransportDriver"("licenceNo");
CREATE UNIQUE INDEX IF NOT EXISTS "TransportDriver_userId_key" ON "TransportDriver"("userId");
CREATE INDEX IF NOT EXISTS "TransportDriver_schoolId_idx" ON "TransportDriver"("schoolId");

-- 3. Extend SchoolVehicle
ALTER TABLE "SchoolVehicle" ADD COLUMN IF NOT EXISTS "regNo" TEXT;
ALTER TABLE "SchoolVehicle" ADD COLUMN IF NOT EXISTS "type" TEXT NOT NULL DEFAULT 'Bus';
ALTER TABLE "SchoolVehicle" ADD COLUMN IF NOT EXISTS "capacity" INTEGER NOT NULL DEFAULT 30;
ALTER TABLE "SchoolVehicle" ADD COLUMN IF NOT EXISTS "ownerType" TEXT NOT NULL DEFAULT 'School Owned';
ALTER TABLE "SchoolVehicle" ADD COLUMN IF NOT EXISTS "ownerName" TEXT;
ALTER TABLE "SchoolVehicle" ADD COLUMN IF NOT EXISTS "driverId" TEXT;
ALTER TABLE "SchoolVehicle" ADD COLUMN IF NOT EXISTS "insuranceExpiry" TIMESTAMP(3);
ALTER TABLE "SchoolVehicle" ADD COLUMN IF NOT EXISTS "fitnessExpiry" TIMESTAMP(3);
ALTER TABLE "SchoolVehicle" ADD COLUMN IF NOT EXISTS "serviceDue" TIMESTAMP(3);
ALTER TABLE "SchoolVehicle" ADD COLUMN IF NOT EXISTS "photoUrl" TEXT;
ALTER TABLE "SchoolVehicle" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "SchoolVehicle" v
SET "regNo" = CASE
  WHEN sub.rn = 1 THEN v."number"
  ELSE v."number" || '-' || sub.rn
END
FROM (
  SELECT "id", ROW_NUMBER() OVER (PARTITION BY "schoolId", "number" ORDER BY "createdAt", "id") AS rn
  FROM "SchoolVehicle"
  WHERE "regNo" IS NULL AND "number" IS NOT NULL
) sub
WHERE v."id" = sub."id";
CREATE UNIQUE INDEX IF NOT EXISTS "SchoolVehicle_schoolId_regNo_key" ON "SchoolVehicle"("schoolId", "regNo");
CREATE INDEX IF NOT EXISTS "SchoolVehicle_driverId_idx" ON "SchoolVehicle"("driverId");

-- 4. Extend TransportRoute
ALTER TABLE "TransportRoute" ADD COLUMN IF NOT EXISTS "vehicleId" TEXT;
ALTER TABLE "TransportRoute" ADD COLUMN IF NOT EXISTS "driverId" TEXT;
ALTER TABLE "TransportRoute" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'Active';
ALTER TABLE "TransportRoute" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX IF NOT EXISTS "TransportRoute_vehicleId_idx" ON "TransportRoute"("vehicleId");
CREATE INDEX IF NOT EXISTS "TransportRoute_driverId_idx" ON "TransportRoute"("driverId");

-- 5. Route Stops table (fees belong to the STOP, always ordered by stopOrder)
CREATE TABLE IF NOT EXISTS "TransportRouteStop" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "routeId" TEXT NOT NULL,
  "stopName" TEXT NOT NULL,
  "stopOrder" INTEGER NOT NULL,
  "feePerTerm" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "feePerMonth" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TransportRouteStop_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "TransportRouteStop_schoolId_idx" ON "TransportRouteStop"("schoolId");
CREATE INDEX IF NOT EXISTS "TransportRouteStop_routeId_idx" ON "TransportRouteStop"("routeId");
CREATE INDEX IF NOT EXISTS "TransportRouteStop_routeId_stopOrder_idx" ON "TransportRouteStop"("routeId", "stopOrder");

-- 6. Extend StudentTransportAllocation
ALTER TABLE "StudentTransportAllocation" ADD COLUMN IF NOT EXISTS "stopId" TEXT;
ALTER TABLE "StudentTransportAllocation" ADD COLUMN IF NOT EXISTS "vehicleId" TEXT;
ALTER TABLE "StudentTransportAllocation" ADD COLUMN IF NOT EXISTS "tripType" TEXT NOT NULL DEFAULT 'Return';
ALTER TABLE "StudentTransportAllocation" ADD COLUMN IF NOT EXISTS "paymentPlan" TEXT NOT NULL DEFAULT 'Per Term';
ALTER TABLE "StudentTransportAllocation" ADD COLUMN IF NOT EXISTS "transportType" TEXT NOT NULL DEFAULT 'School Bus';
ALTER TABLE "StudentTransportAllocation" ADD COLUMN IF NOT EXISTS "collectedBySchool" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "StudentTransportAllocation" ADD COLUMN IF NOT EXISTS "startDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "StudentTransportAllocation" ADD COLUMN IF NOT EXISTS "endDate" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "StudentTransportAllocation_routeId_idx" ON "StudentTransportAllocation"("routeId");
CREATE INDEX IF NOT EXISTS "StudentTransportAllocation_vehicleId_idx" ON "StudentTransportAllocation"("vehicleId");
CREATE INDEX IF NOT EXISTS "StudentTransportAllocation_studentId_status_idx" ON "StudentTransportAllocation"("studentId", "status");

-- 7. Partial unique index: one ACTIVE transport allocation per student
CREATE UNIQUE INDEX IF NOT EXISTS "StudentTransportAllocation_one_active_per_student_idx"
  ON "StudentTransportAllocation" ("studentId")
  WHERE "status" = 'ACTIVE';
