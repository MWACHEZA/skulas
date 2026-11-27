-- Migration: 20261112_add_compliance_and_age_consent
-- Adds explicit terms/privacy acceptance timestamps to User and Application models.
-- Adds parental consent tracking for minors to Student and Application models.

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "termsAcceptedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "privacyPolicyAcceptedAt" TIMESTAMP(3);

ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "parentalConsent" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "parentalConsentBy" TEXT;
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "parentalConsentAt" TIMESTAMP(3);

ALTER TABLE "Application" ADD COLUMN IF NOT EXISTS "termsAcceptedAt" TIMESTAMP(3);
ALTER TABLE "Application" ADD COLUMN IF NOT EXISTS "parentalConsent" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Application" ADD COLUMN IF NOT EXISTS "parentalConsentBy" TEXT;
ALTER TABLE "Application" ADD COLUMN IF NOT EXISTS "parentalConsentAt" TIMESTAMP(3);

