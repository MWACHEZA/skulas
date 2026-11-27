-- Part 2, Module 1: Flexible Academic Calendar

ALTER TABLE "School"
  ADD COLUMN IF NOT EXISTS "schoolType" TEXT;

ALTER TABLE "SchoolSetting"
  ADD COLUMN IF NOT EXISTS "billingModel" TEXT DEFAULT 'Per Term/Semester',
  ADD COLUMN IF NOT EXISTS "promotionModel" TEXT DEFAULT 'Per Year',
  ADD COLUMN IF NOT EXISTS "calendarTemplate" TEXT,
  ADD COLUMN IF NOT EXISTS "monthlyInstallments" INTEGER DEFAULT 12,
  ADD COLUMN IF NOT EXISTS "chargeRepeatModulesOnly" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "calendarCompleted" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "SaasSubscription"
  ADD COLUMN IF NOT EXISTS "billingInterval" TEXT NOT NULL DEFAULT 'Monthly',
  ADD COLUMN IF NOT EXISTS "academicPeriodId" TEXT;

CREATE TABLE IF NOT EXISTS "AcademicYear" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "startDate" TIMESTAMP(3) NOT NULL,
  "endDate" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'Upcoming',
  "isCurrent" BOOLEAN NOT NULL DEFAULT false,
  "copyForNextYear" BOOLEAN NOT NULL DEFAULT true,
  "createdBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AcademicYear_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "AcademicYear_schoolId_name_key" ON "AcademicYear"("schoolId", "name");
CREATE UNIQUE INDEX IF NOT EXISTS "AcademicYear_one_current_per_school_idx" ON "AcademicYear"("schoolId") WHERE "isCurrent" = true;

CREATE TABLE IF NOT EXISTS "AcademicPeriod" (
  "id" TEXT NOT NULL,
  "academicYearId" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "periodType" TEXT NOT NULL DEFAULT 'Term',
  "periodNumber" INTEGER NOT NULL,
  "startDate" TIMESTAMP(3) NOT NULL,
  "endDate" TIMESTAMP(3) NOT NULL,
  "isCurrent" BOOLEAN NOT NULL DEFAULT false,
  "status" TEXT NOT NULL DEFAULT 'Upcoming',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AcademicPeriod_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "AcademicPeriod_one_current_per_school_idx" ON "AcademicPeriod"("schoolId") WHERE "isCurrent" = true;
CREATE INDEX IF NOT EXISTS "AcademicPeriod_academicYearId_periodNumber_idx" ON "AcademicPeriod"("academicYearId", "periodNumber");

CREATE TABLE IF NOT EXISTS "BillingCycle" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "academicYearId" TEXT NOT NULL,
  "academicPeriodId" TEXT,
  "name" TEXT NOT NULL,
  "billingType" TEXT NOT NULL DEFAULT 'Per Term',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BillingCycle_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "BillingCycle_schoolId_academicYearId_idx" ON "BillingCycle"("schoolId", "academicYearId");

