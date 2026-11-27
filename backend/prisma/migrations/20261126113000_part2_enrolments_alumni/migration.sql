-- Part 2, Module 2 & 3: Classes, Students, Enrolments, Module Enrolments & Alumni

ALTER TABLE "Student"
  ADD COLUMN IF NOT EXISTS "currentStatus" TEXT NOT NULL DEFAULT 'Active Student';

ALTER TABLE "SchoolClass"
  ADD COLUMN IF NOT EXISTS "formLevel" INTEGER,
  ADD COLUMN IF NOT EXISTS "programId" TEXT DEFAULT 'ZIMSEC',
  ADD COLUMN IF NOT EXISTS "academicYearId" TEXT;

CREATE TABLE IF NOT EXISTS "Enrolment" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "academicYearId" TEXT NOT NULL,
  "classId" TEXT NOT NULL,
  "programId" TEXT NOT NULL DEFAULT 'ZIMSEC',
  "status" TEXT NOT NULL DEFAULT 'Active',
  "startDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endDate" TIMESTAMP(3),
  "promotionReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Enrolment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "Enrolment_schoolId_academicYearId_idx" ON "Enrolment"("schoolId", "academicYearId");
CREATE INDEX IF NOT EXISTS "Enrolment_studentId_status_idx" ON "Enrolment"("studentId", "status");
CREATE INDEX IF NOT EXISTS "Enrolment_classId_status_idx" ON "Enrolment"("classId", "status");

CREATE TABLE IF NOT EXISTS "ModuleEnrolment" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "academicPeriodId" TEXT NOT NULL,
  "moduleCode" TEXT NOT NULL,
  "moduleName" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'Enrolled',
  "grade" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ModuleEnrolment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ModuleEnrolment_schoolId_academicPeriodId_idx" ON "ModuleEnrolment"("schoolId", "academicPeriodId");
CREATE INDEX IF NOT EXISTS "ModuleEnrolment_studentId_status_idx" ON "ModuleEnrolment"("studentId", "status");

CREATE TABLE IF NOT EXISTS "AlumniProfile" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "graduationYear" TEXT NOT NULL,
  "finalClass" TEXT,
  "finalProgram" TEXT,
  "contactEmail" TEXT,
  "contactPhone" TEXT,
  "currentStatus" TEXT NOT NULL DEFAULT 'Alumni - Active',
  "alumniPortalAccess" BOOLEAN NOT NULL DEFAULT true,
  "pendingContactEdit" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AlumniProfile_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "AlumniProfile_studentId_key" ON "AlumniProfile"("studentId");
CREATE INDEX IF NOT EXISTS "AlumniProfile_schoolId_graduationYear_idx" ON "AlumniProfile"("schoolId", "graduationYear");

