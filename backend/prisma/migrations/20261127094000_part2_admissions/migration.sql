-- Part 2, Module 5: Admissions Module

CREATE TABLE IF NOT EXISTS "AdmissionSetting" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "academicYearId" TEXT NOT NULL,
  "isOpen" BOOLEAN NOT NULL DEFAULT true,
  "openDate" TIMESTAMP(3),
  "closeDate" TIMESTAMP(3),
  "applicationFee" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "requiresExam" BOOLEAN NOT NULL DEFAULT false,
  "passMark" DOUBLE PRECISION DEFAULT 50,
  "placesByGradeJson" JSONB,
  "requiredDocsJson" JSONB,
  "examDate" TIMESTAMP(3),
  "examVenue" TEXT,
  "customQuestionsJson" JSONB,
  "reviewersJson" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdmissionSetting_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "AdmissionSetting_schoolId_academicYearId_key" ON "AdmissionSetting"("schoolId", "academicYearId");

CREATE TABLE IF NOT EXISTS "AdmissionApplication" (
  "id" TEXT NOT NULL,
  "applicationNumber" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "academicYearId" TEXT NOT NULL,
  "classAppliedFor" TEXT NOT NULL,
  "programId" TEXT NOT NULL DEFAULT 'ZIMSEC',
  "boardingType" TEXT NOT NULL DEFAULT 'Day',
  "childFirstName" TEXT NOT NULL,
  "childSurname" TEXT NOT NULL,
  "childDob" TIMESTAMP(3),
  "childGender" TEXT,
  "previousSchool" TEXT,
  "previousGrade" TEXT,
  "medicalNotes" TEXT,
  "parentName" TEXT NOT NULL,
  "parentRelationship" TEXT DEFAULT 'Parent',
  "parentPhone" TEXT NOT NULL,
  "parentEmail" TEXT NOT NULL,
  "parentIdNumber" TEXT,
  "parentAddress" TEXT,
  "documentsJson" JSONB,
  "status" TEXT NOT NULL DEFAULT 'Submitted',
  "examScore" DOUBLE PRECISION,
  "examResult" TEXT,
  "offerDate" TIMESTAMP(3),
  "offerDeadline" TIMESTAMP(3),
  "acceptanceFeeAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "acceptanceFeePaid" BOOLEAN NOT NULL DEFAULT false,
  "studentIdCreated" TEXT,
  "reviewedBy" TEXT,
  "waitingListNumber" INTEGER,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdmissionApplication_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "AdmissionApplication_applicationNumber_key" ON "AdmissionApplication"("applicationNumber");
CREATE INDEX IF NOT EXISTS "AdmissionApplication_schoolId_academicYearId_idx" ON "AdmissionApplication"("schoolId", "academicYearId");

CREATE TABLE IF NOT EXISTS "AdmissionPayment" (
  "id" TEXT NOT NULL,
  "applicationId" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "amount" DOUBLE PRECISION NOT NULL,
  "type" TEXT NOT NULL,
  "method" TEXT NOT NULL,
  "transactionCode" TEXT NOT NULL,
  "proofImageUrl" TEXT,
  "status" TEXT NOT NULL DEFAULT 'Pending',
  "reviewedBy" TEXT,
  "rejectionReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdmissionPayment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "AdmissionPayment_schoolId_status_idx" ON "AdmissionPayment"("schoolId", "status");

