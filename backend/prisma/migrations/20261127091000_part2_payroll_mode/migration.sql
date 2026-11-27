-- Part 2, Module 4: Payroll Mode & School-Paid Payslips

ALTER TABLE "School"
  ADD COLUMN IF NOT EXISTS "payrollMode" TEXT NOT NULL DEFAULT 'Mixed';

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "employmentType" TEXT DEFAULT 'School Permanent',
  ADD COLUMN IF NOT EXISTS "payrollSource" TEXT NOT NULL DEFAULT 'School',
  ADD COLUMN IF NOT EXISTS "isOnSchoolPayroll" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "salaryAmount" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "ecNumber" TEXT;

CREATE TABLE IF NOT EXISTS "StaffPayslip" (
  "id" TEXT NOT NULL,
  "staffId" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "academicPeriodId" TEXT,
  "periodLabel" TEXT NOT NULL,
  "basicSalary" DOUBLE PRECISION NOT NULL,
  "allowancesJson" JSONB,
  "deductionsJson" JSONB,
  "nssaDeduction" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "payeDeduction" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "netPay" DOUBLE PRECISION NOT NULL,
  "paymentMethod" TEXT NOT NULL DEFAULT 'EcoCash',
  "status" TEXT NOT NULL DEFAULT 'Paid',
  "isInternAllowance" BOOLEAN NOT NULL DEFAULT false,
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StaffPayslip_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "StaffPayslip_schoolId_staffId_idx" ON "StaffPayslip"("schoolId", "staffId");
CREATE INDEX IF NOT EXISTS "StaffPayslip_schoolId_createdAt_idx" ON "StaffPayslip"("schoolId", "createdAt");

