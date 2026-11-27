-- Phase 5: Transport Billing Tier Flag (basic | standard | premium)
ALTER TABLE "School" ADD COLUMN IF NOT EXISTS "transportTier" TEXT NOT NULL DEFAULT 'basic';

