-- Step 1: Multi-tenant SaaS Core Schema (Plans, Schools, Users, Subscriptions, Invoices, Payment Proofs, Coupons, Trial Requests, Invites, Login History)

ALTER TABLE "Plan"
  ADD COLUMN IF NOT EXISTS "priceMonthly" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "currency" TEXT NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS "maxStudents" INTEGER NOT NULL DEFAULT 500,
  ADD COLUMN IF NOT EXISTS "maxTeachers" INTEGER NOT NULL DEFAULT 50,
  ADD COLUMN IF NOT EXISTS "maxStorageMb" INTEGER NOT NULL DEFAULT 2048,
  ADD COLUMN IF NOT EXISTS "modulesJson" JSONB,
  ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "School"
  ADD COLUMN IF NOT EXISTS "slug" TEXT,
  ADD COLUMN IF NOT EXISTS "subdomain" TEXT,
  ADD COLUMN IF NOT EXISTS "city" TEXT,
  ADD COLUMN IF NOT EXISTS "logoUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "trialEndsAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "trialExtendedOnce" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "storageUsedMb" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "createdBy" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "School_slug_key" ON "School"("slug") WHERE "slug" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "School_subdomain_key" ON "School"("subdomain") WHERE "subdomain" IS NOT NULL;

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'Active',
  ADD COLUMN IF NOT EXISTS "superAdminRole" TEXT,
  ADD COLUMN IF NOT EXISTS "linkedStudentId" TEXT,
  ADD COLUMN IF NOT EXISTS "emailVerifiedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "lastLoginAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "createdBy" TEXT,
  ADD COLUMN IF NOT EXISTS "failedLoginAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "lockedUntil" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "SaasSubscription" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "startDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endDate" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'Trial',
  "autoRenew" BOOLEAN NOT NULL DEFAULT false,
  "amountPaid" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SaasSubscription_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "SaasSubscription_schoolId_idx" ON "SaasSubscription"("schoolId");

CREATE TABLE IF NOT EXISTS "SaasInvoice" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "subscriptionId" TEXT,
  "invoiceNumber" TEXT NOT NULL,
  "amount" DOUBLE PRECISION NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'Unpaid',
  "paymentMethod" TEXT,
  "paymentReference" TEXT,
  "dueDate" TIMESTAMP(3) NOT NULL,
  "paidAt" TIMESTAMP(3),
  "paidByAdminId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SaasInvoice_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "SaasInvoice_invoiceNumber_key" ON "SaasInvoice"("invoiceNumber");
CREATE INDEX IF NOT EXISTS "SaasInvoice_schoolId_idx" ON "SaasInvoice"("schoolId");

CREATE TABLE IF NOT EXISTS "PaymentProof" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "invoiceId" TEXT NOT NULL,
  "amount" DOUBLE PRECISION NOT NULL,
  "paymentMethod" TEXT NOT NULL,
  "transactionCode" TEXT NOT NULL,
  "proofImageUrl" TEXT,
  "status" TEXT NOT NULL DEFAULT 'Pending',
  "submittedBy" TEXT NOT NULL,
  "reviewedBy" TEXT,
  "rejectionReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PaymentProof_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PaymentProof_schoolId_idx" ON "PaymentProof"("schoolId");
CREATE INDEX IF NOT EXISTS "PaymentProof_status_idx" ON "PaymentProof"("status");

CREATE TABLE IF NOT EXISTS "Coupon" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "discountPercent" DOUBLE PRECISION NOT NULL,
  "maxUses" INTEGER NOT NULL DEFAULT 100,
  "usedCount" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3),
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Coupon_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "Coupon_code_key" ON "Coupon"("code");

CREATE TABLE IF NOT EXISTS "TrialRequest" (
  "id" TEXT NOT NULL,
  "schoolName" TEXT NOT NULL,
  "city" TEXT NOT NULL,
  "province" TEXT,
  "contactName" TEXT NOT NULL,
  "contactPhone" TEXT NOT NULL,
  "contactEmail" TEXT NOT NULL,
  "numberOfStudents" INTEGER NOT NULL DEFAULT 100,
  "schoolType" TEXT NOT NULL DEFAULT 'Secondary',
  "message" TEXT,
  "source" TEXT DEFAULT 'website',
  "status" TEXT NOT NULL DEFAULT 'Pending',
  "rejectionReason" TEXT,
  "reviewedBy" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "schoolIdCreated" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TrialRequest_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "TrialRequest_contactPhone_key" ON "TrialRequest"("contactPhone");
CREATE UNIQUE INDEX IF NOT EXISTS "TrialRequest_contactEmail_key" ON "TrialRequest"("contactEmail");
CREATE INDEX IF NOT EXISTS "TrialRequest_status_idx" ON "TrialRequest"("status");

CREATE TABLE IF NOT EXISTS "Invite" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT,
  "email" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "token" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'Pending',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdBy" TEXT NOT NULL,
  "linkedStudentId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Invite_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "Invite_token_key" ON "Invite"("token");
CREATE INDEX IF NOT EXISTS "Invite_schoolId_idx" ON "Invite"("schoolId");
CREATE INDEX IF NOT EXISTS "Invite_email_idx" ON "Invite"("email");

CREATE TABLE IF NOT EXISTS "LoginHistory" (
  "id" TEXT NOT NULL,
  "userId" TEXT,
  "email" TEXT NOT NULL,
  "ipAddress" TEXT,
  "device" TEXT,
  "portal" TEXT,
  "success" BOOLEAN NOT NULL,
  "failureReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LoginHistory_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "LoginHistory_userId_createdAt_idx" ON "LoginHistory"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "LoginHistory_email_createdAt_idx" ON "LoginHistory"("email", "createdAt");

