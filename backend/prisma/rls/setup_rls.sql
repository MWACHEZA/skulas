-- =============================================================================
-- ACADEX PostgreSQL Defense-in-Depth: NOBYPASSRLS Runtime Role & Tenant RLS
-- Auto-generated from Prisma DMMF (245 tenant-scoped tables)
-- =============================================================================
-- Apply using your migrator/superuser account:
--   psql "$DATABASE_MIGRATE_URL" -v app_password="'$POSTGRES_APP_PASSWORD'" -f backend/prisma/rls/setup_rls.sql
-- =============================================================================

\set ON_ERROR_STOP on

BEGIN;

-- 1. Create dedicated non-superuser, NOBYPASSRLS runtime role (`acadex_app`)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'acadex_app') THEN
    CREATE ROLE acadex_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
  ELSE
    ALTER ROLE acadex_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
  END IF;
END
$$;

-- Set password from psql variable `-v app_password="'...'"`
ALTER ROLE acadex_app WITH PASSWORD :app_password;

-- Protect DB availability against runaway queries & leaked idle transactions
ALTER ROLE acadex_app SET statement_timeout = '15s';
ALTER ROLE acadex_app SET idle_in_transaction_session_timeout = '30s';

-- 2. Grant least-privilege DML permissions (no DDL / DROP / ALTER privileges)
GRANT USAGE ON SCHEMA public TO acadex_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO acadex_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO acadex_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO acadex_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO acadex_app;

-- 3. Enable & FORCE Row-Level Security across all 245 tenant tables
-- Policy requires transaction-local `set_config('app.school_id', <schoolId>, true)`
-- or explicit system override `set_config('app.bypass_rls', 'on', true)` (e.g. login/webhooks).

ALTER TABLE "public"."AcademicPeriod" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AcademicPeriod" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."AcademicPeriod";
CREATE POLICY "acadex_tenant_isolation" ON "public"."AcademicPeriod"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."AcademicReport" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AcademicReport" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."AcademicReport";
CREATE POLICY "acadex_tenant_isolation" ON "public"."AcademicReport"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."AcademicYear" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AcademicYear" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."AcademicYear";
CREATE POLICY "acadex_tenant_isolation" ON "public"."AcademicYear"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."AccountCategory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AccountCategory" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."AccountCategory";
CREATE POLICY "acadex_tenant_isolation" ON "public"."AccountCategory"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."AccountingPeriod" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AccountingPeriod" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."AccountingPeriod";
CREATE POLICY "acadex_tenant_isolation" ON "public"."AccountingPeriod"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."AdmissionApplication" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AdmissionApplication" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."AdmissionApplication";
CREATE POLICY "acadex_tenant_isolation" ON "public"."AdmissionApplication"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."AdmissionInquiry" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AdmissionInquiry" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."AdmissionInquiry";
CREATE POLICY "acadex_tenant_isolation" ON "public"."AdmissionInquiry"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."AdmissionPayment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AdmissionPayment" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."AdmissionPayment";
CREATE POLICY "acadex_tenant_isolation" ON "public"."AdmissionPayment"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."AdmissionSetting" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AdmissionSetting" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."AdmissionSetting";
CREATE POLICY "acadex_tenant_isolation" ON "public"."AdmissionSetting"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."alumni_chapter_members" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."alumni_chapter_members" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."alumni_chapter_members";
CREATE POLICY "acadex_tenant_isolation" ON "public"."alumni_chapter_members"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "school_id" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "school_id" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."alumni_chapters" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."alumni_chapters" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."alumni_chapters";
CREATE POLICY "acadex_tenant_isolation" ON "public"."alumni_chapters"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "school_id" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "school_id" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."alumni_donations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."alumni_donations" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."alumni_donations";
CREATE POLICY "acadex_tenant_isolation" ON "public"."alumni_donations"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "school_id" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "school_id" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."alumni_event_rsvps" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."alumni_event_rsvps" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."alumni_event_rsvps";
CREATE POLICY "acadex_tenant_isolation" ON "public"."alumni_event_rsvps"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "school_id" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "school_id" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."alumni_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."alumni_events" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."alumni_events";
CREATE POLICY "acadex_tenant_isolation" ON "public"."alumni_events"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "school_id" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "school_id" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."alumni_jobs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."alumni_jobs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."alumni_jobs";
CREATE POLICY "acadex_tenant_isolation" ON "public"."alumni_jobs"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "school_id" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "school_id" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."alumni_mentorships" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."alumni_mentorships" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."alumni_mentorships";
CREATE POLICY "acadex_tenant_isolation" ON "public"."alumni_mentorships"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "school_id" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "school_id" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."alumni_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."alumni_records" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."alumni_records";
CREATE POLICY "acadex_tenant_isolation" ON "public"."alumni_records"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "school_id" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "school_id" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."alumni_stories" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."alumni_stories" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."alumni_stories";
CREATE POLICY "acadex_tenant_isolation" ON "public"."alumni_stories"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "school_id" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "school_id" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."AlumniProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AlumniProfile" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."AlumniProfile";
CREATE POLICY "acadex_tenant_isolation" ON "public"."AlumniProfile"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Announcement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Announcement" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Announcement";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Announcement"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Application" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Application" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Application";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Application"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Approval" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Approval" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Approval";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Approval"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."assessment_questions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."assessment_questions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."assessment_questions";
CREATE POLICY "acadex_tenant_isolation" ON "public"."assessment_questions"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."assessment_types" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."assessment_types" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."assessment_types";
CREATE POLICY "acadex_tenant_isolation" ON "public"."assessment_types"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."assessments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."assessments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."assessments";
CREATE POLICY "acadex_tenant_isolation" ON "public"."assessments"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Asset" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Asset" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Asset";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Asset"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."AssetDepreciation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AssetDepreciation" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."AssetDepreciation";
CREATE POLICY "acadex_tenant_isolation" ON "public"."AssetDepreciation"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."AssetIncident" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AssetIncident" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."AssetIncident";
CREATE POLICY "acadex_tenant_isolation" ON "public"."AssetIncident"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."AssetMaintenance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AssetMaintenance" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."AssetMaintenance";
CREATE POLICY "acadex_tenant_isolation" ON "public"."AssetMaintenance"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Assignment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Assignment" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Assignment";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Assignment"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."AssignmentSubmission" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AssignmentSubmission" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."AssignmentSubmission";
CREATE POLICY "acadex_tenant_isolation" ON "public"."AssignmentSubmission"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Attendance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Attendance" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Attendance";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Attendance"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."attendance_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."attendance_sessions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."attendance_sessions";
CREATE POLICY "acadex_tenant_isolation" ON "public"."attendance_sessions"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."AttendanceRegister" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AttendanceRegister" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."AttendanceRegister";
CREATE POLICY "acadex_tenant_isolation" ON "public"."AttendanceRegister"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AuditLog" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."AuditLog";
CREATE POLICY "acadex_tenant_isolation" ON "public"."AuditLog"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Award" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Award" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Award";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Award"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."AwardConfig" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AwardConfig" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."AwardConfig";
CREATE POLICY "acadex_tenant_isolation" ON "public"."AwardConfig"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."BankStatement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."BankStatement" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."BankStatement";
CREATE POLICY "acadex_tenant_isolation" ON "public"."BankStatement"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."BillingCycle" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."BillingCycle" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."BillingCycle";
CREATE POLICY "acadex_tenant_isolation" ON "public"."BillingCycle"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."biometric_raw_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."biometric_raw_logs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."biometric_raw_logs";
CREATE POLICY "acadex_tenant_isolation" ON "public"."biometric_raw_logs"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."BoardingLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."BoardingLog" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."BoardingLog";
CREATE POLICY "acadex_tenant_isolation" ON "public"."BoardingLog"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."BoardingRollCall" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."BoardingRollCall" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."BoardingRollCall";
CREATE POLICY "acadex_tenant_isolation" ON "public"."BoardingRollCall"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Book" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Book" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Book";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Book"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."BookLoan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."BookLoan" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."BookLoan";
CREATE POLICY "acadex_tenant_isolation" ON "public"."BookLoan"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."BookLoanFine" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."BookLoanFine" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."BookLoanFine";
CREATE POLICY "acadex_tenant_isolation" ON "public"."BookLoanFine"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."BookReservation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."BookReservation" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."BookReservation";
CREATE POLICY "acadex_tenant_isolation" ON "public"."BookReservation"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Budget" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Budget" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Budget";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Budget"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."BursaryType" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."BursaryType" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."BursaryType";
CREATE POLICY "acadex_tenant_isolation" ON "public"."BursaryType"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."CalendarEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."CalendarEvent" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."CalendarEvent";
CREATE POLICY "acadex_tenant_isolation" ON "public"."CalendarEvent"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."CashupDenomination" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."CashupDenomination" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."CashupDenomination";
CREATE POLICY "acadex_tenant_isolation" ON "public"."CashupDenomination"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."CashupPayment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."CashupPayment" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."CashupPayment";
CREATE POLICY "acadex_tenant_isolation" ON "public"."CashupPayment"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."CateringRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."CateringRequest" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."CateringRequest";
CREATE POLICY "acadex_tenant_isolation" ON "public"."CateringRequest"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."CbtExam" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."CbtExam" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."CbtExam";
CREATE POLICY "acadex_tenant_isolation" ON "public"."CbtExam"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."CBTExam" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."CBTExam" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."CBTExam";
CREATE POLICY "acadex_tenant_isolation" ON "public"."CBTExam"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ChaplaincyEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ChaplaincyEvent" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ChaplaincyEvent";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ChaplaincyEvent"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ChartOfAccount" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ChartOfAccount" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ChartOfAccount";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ChartOfAccount"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ClinicAccessAudit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ClinicAccessAudit" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ClinicAccessAudit";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ClinicAccessAudit"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ClinicAdmission" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ClinicAdmission" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ClinicAdmission";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ClinicAdmission"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ClinicAppointment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ClinicAppointment" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ClinicAppointment";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ClinicAppointment"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ClinicBed" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ClinicBed" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ClinicBed";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ClinicBed"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ClinicComplaint" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ClinicComplaint" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ClinicComplaint";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ClinicComplaint"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ClinicDiagnosis" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ClinicDiagnosis" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ClinicDiagnosis";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ClinicDiagnosis"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ClinicDispensingLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ClinicDispensingLog" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ClinicDispensingLog";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ClinicDispensingLog"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ClinicEmergency" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ClinicEmergency" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ClinicEmergency";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ClinicEmergency"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ClinicEmergencyLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ClinicEmergencyLog" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ClinicEmergencyLog";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ClinicEmergencyLog"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ClinicHospitalization" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ClinicHospitalization" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ClinicHospitalization";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ClinicHospitalization"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ClinicImmunization" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ClinicImmunization" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ClinicImmunization";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ClinicImmunization"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ClinicInventoryItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ClinicInventoryItem" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ClinicInventoryItem";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ClinicInventoryItem"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ClinicMonitoringLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ClinicMonitoringLog" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ClinicMonitoringLog";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ClinicMonitoringLog"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ClinicPatient" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ClinicPatient" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ClinicPatient";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ClinicPatient"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ClinicPrescription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ClinicPrescription" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ClinicPrescription";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ClinicPrescription"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ClinicReferral" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ClinicReferral" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ClinicReferral";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ClinicReferral"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ClinicSetting" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ClinicSetting" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ClinicSetting";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ClinicSetting"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ClinicVisit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ClinicVisit" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ClinicVisit";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ClinicVisit"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ClinicVital" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ClinicVital" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ClinicVital";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ClinicVital"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Club" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Club" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Club";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Club"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."CommunicationLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."CommunicationLog" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."CommunicationLog";
CREATE POLICY "acadex_tenant_isolation" ON "public"."CommunicationLog"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Course" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Course" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Course";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Course"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."CreditNote" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."CreditNote" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."CreditNote";
CREATE POLICY "acadex_tenant_isolation" ON "public"."CreditNote"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."CreditNoteLine" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."CreditNoteLine" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."CreditNoteLine";
CREATE POLICY "acadex_tenant_isolation" ON "public"."CreditNoteLine"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Department" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Department" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Department";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Department"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."DigitalResource" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."DigitalResource" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."DigitalResource";
CREATE POLICY "acadex_tenant_isolation" ON "public"."DigitalResource"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."DiningHallReport" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."DiningHallReport" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."DiningHallReport";
CREATE POLICY "acadex_tenant_isolation" ON "public"."DiningHallReport"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."DiningPantryItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."DiningPantryItem" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."DiningPantryItem";
CREATE POLICY "acadex_tenant_isolation" ON "public"."DiningPantryItem"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."DiningRecipe" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."DiningRecipe" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."DiningRecipe";
CREATE POLICY "acadex_tenant_isolation" ON "public"."DiningRecipe"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."DisciplineRecord" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."DisciplineRecord" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."DisciplineRecord";
CREATE POLICY "acadex_tenant_isolation" ON "public"."DisciplineRecord"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."DocumentSequence" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."DocumentSequence" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."DocumentSequence";
CREATE POLICY "acadex_tenant_isolation" ON "public"."DocumentSequence"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."EmployeeProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."EmployeeProfile" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."EmployeeProfile";
CREATE POLICY "acadex_tenant_isolation" ON "public"."EmployeeProfile"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Enrolment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Enrolment" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Enrolment";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Enrolment"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."exam_timetables" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."exam_timetables" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."exam_timetables";
CREATE POLICY "acadex_tenant_isolation" ON "public"."exam_timetables"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ExchangeRate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ExchangeRate" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ExchangeRate";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ExchangeRate"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Exeat" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Exeat" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Exeat";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Exeat"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Expense" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Expense" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Expense";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Expense"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ExtensionRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ExtensionRequest" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ExtensionRequest";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ExtensionRequest"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."FacilitiesRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."FacilitiesRequest" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."FacilitiesRequest";
CREATE POLICY "acadex_tenant_isolation" ON "public"."FacilitiesRequest"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Faculty" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Faculty" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Faculty";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Faculty"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."FarmCropCycle" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."FarmCropCycle" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."FarmCropCycle";
CREATE POLICY "acadex_tenant_isolation" ON "public"."FarmCropCycle"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."FarmInventoryItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."FarmInventoryItem" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."FarmInventoryItem";
CREATE POLICY "acadex_tenant_isolation" ON "public"."FarmInventoryItem"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."FarmLivestockBatch" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."FarmLivestockBatch" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."FarmLivestockBatch";
CREATE POLICY "acadex_tenant_isolation" ON "public"."FarmLivestockBatch"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Fee" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Fee" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Fee";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Fee"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."FeeGroup" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."FeeGroup" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."FeeGroup";
CREATE POLICY "acadex_tenant_isolation" ON "public"."FeeGroup"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."FeeReminderLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."FeeReminderLog" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."FeeReminderLog";
CREATE POLICY "acadex_tenant_isolation" ON "public"."FeeReminderLog"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."FiscalDevice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."FiscalDevice" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."FiscalDevice";
CREATE POLICY "acadex_tenant_isolation" ON "public"."FiscalDevice"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."FiscalDeviceSecret" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."FiscalDeviceSecret" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."FiscalDeviceSecret";
CREATE POLICY "acadex_tenant_isolation" ON "public"."FiscalDeviceSecret"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."FiscalInvoice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."FiscalInvoice" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."FiscalInvoice";
CREATE POLICY "acadex_tenant_isolation" ON "public"."FiscalInvoice"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."FrontOfficeComplaint" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."FrontOfficeComplaint" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."FrontOfficeComplaint";
CREATE POLICY "acadex_tenant_isolation" ON "public"."FrontOfficeComplaint"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Gallery" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Gallery" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Gallery";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Gallery"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."gate_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."gate_logs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."gate_logs";
CREATE POLICY "acadex_tenant_isolation" ON "public"."gate_logs"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."GoodsReceivedNote" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."GoodsReceivedNote" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."GoodsReceivedNote";
CREATE POLICY "acadex_tenant_isolation" ON "public"."GoodsReceivedNote"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Grade" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Grade" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Grade";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Grade"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."GradingScale" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."GradingScale" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."GradingScale";
CREATE POLICY "acadex_tenant_isolation" ON "public"."GradingScale"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Holiday" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Holiday" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Holiday";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Holiday"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Hostel" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Hostel" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Hostel";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Hostel"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."HostelBedAllocation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."HostelBedAllocation" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."HostelBedAllocation";
CREATE POLICY "acadex_tenant_isolation" ON "public"."HostelBedAllocation"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."HostelCategory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."HostelCategory" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."HostelCategory";
CREATE POLICY "acadex_tenant_isolation" ON "public"."HostelCategory"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."HostelRoom" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."HostelRoom" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."HostelRoom";
CREATE POLICY "acadex_tenant_isolation" ON "public"."HostelRoom"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."hr_tardiness_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."hr_tardiness_logs" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."hr_tardiness_logs";
CREATE POLICY "acadex_tenant_isolation" ON "public"."hr_tardiness_logs"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Income" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Income" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Income";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Income"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Invite" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Invite" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Invite";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Invite"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Invoice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Invoice" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Invoice";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Invoice"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."JobApplication" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."JobApplication" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."JobApplication";
CREATE POLICY "acadex_tenant_isolation" ON "public"."JobApplication"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."JournalEntry" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."JournalEntry" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."JournalEntry";
CREATE POLICY "acadex_tenant_isolation" ON "public"."JournalEntry"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."JournalEntryLine" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."JournalEntryLine" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."JournalEntryLine";
CREATE POLICY "acadex_tenant_isolation" ON "public"."JournalEntryLine"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."LeadershipAssignment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."LeadershipAssignment" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."LeadershipAssignment";
CREATE POLICY "acadex_tenant_isolation" ON "public"."LeadershipAssignment"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."LeaveBalance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."LeaveBalance" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."LeaveBalance";
CREATE POLICY "acadex_tenant_isolation" ON "public"."LeaveBalance"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."lesson_plan_resources" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."lesson_plan_resources" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."lesson_plan_resources";
CREATE POLICY "acadex_tenant_isolation" ON "public"."lesson_plan_resources"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."lesson_plans" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."lesson_plans" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."lesson_plans";
CREATE POLICY "acadex_tenant_isolation" ON "public"."lesson_plans"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Liability" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Liability" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Liability";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Liability"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."LibraryCategory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."LibraryCategory" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."LibraryCategory";
CREATE POLICY "acadex_tenant_isolation" ON "public"."LibraryCategory"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."LibraryDigitalResource" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."LibraryDigitalResource" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."LibraryDigitalResource";
CREATE POLICY "acadex_tenant_isolation" ON "public"."LibraryDigitalResource"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."LibrarySetting" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."LibrarySetting" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."LibrarySetting";
CREATE POLICY "acadex_tenant_isolation" ON "public"."LibrarySetting"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."LiveClass" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."LiveClass" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."LiveClass";
CREATE POLICY "acadex_tenant_isolation" ON "public"."LiveClass"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."medical_consents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."medical_consents" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."medical_consents";
CREATE POLICY "acadex_tenant_isolation" ON "public"."medical_consents"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."MeetingMinutes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."MeetingMinutes" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."MeetingMinutes";
CREATE POLICY "acadex_tenant_isolation" ON "public"."MeetingMinutes"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Message" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Message" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Message";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Message"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ModuleEnrolment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ModuleEnrolment" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ModuleEnrolment";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ModuleEnrolment"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."News" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."News" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."News";
CREATE POLICY "acadex_tenant_isolation" ON "public"."News"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Noticeboard" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Noticeboard" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Noticeboard";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Noticeboard"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."NotificationQueue" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."NotificationQueue" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."NotificationQueue";
CREATE POLICY "acadex_tenant_isolation" ON "public"."NotificationQueue"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."PaymentMethod" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PaymentMethod" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."PaymentMethod";
CREATE POLICY "acadex_tenant_isolation" ON "public"."PaymentMethod"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."PaymentPlan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PaymentPlan" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."PaymentPlan";
CREATE POLICY "acadex_tenant_isolation" ON "public"."PaymentPlan"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."PaymentProof" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PaymentProof" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."PaymentProof";
CREATE POLICY "acadex_tenant_isolation" ON "public"."PaymentProof"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."PayrollAllowance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PayrollAllowance" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."PayrollAllowance";
CREATE POLICY "acadex_tenant_isolation" ON "public"."PayrollAllowance"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."PayrollDeduction" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PayrollDeduction" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."PayrollDeduction";
CREATE POLICY "acadex_tenant_isolation" ON "public"."PayrollDeduction"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."PayrollEntry" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PayrollEntry" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."PayrollEntry";
CREATE POLICY "acadex_tenant_isolation" ON "public"."PayrollEntry"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."PayrollRun" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PayrollRun" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."PayrollRun";
CREATE POLICY "acadex_tenant_isolation" ON "public"."PayrollRun"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."PharmacyBatch" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PharmacyBatch" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."PharmacyBatch";
CREATE POLICY "acadex_tenant_isolation" ON "public"."PharmacyBatch"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."PharmacyDispense" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PharmacyDispense" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."PharmacyDispense";
CREATE POLICY "acadex_tenant_isolation" ON "public"."PharmacyDispense"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."PharmacyStock" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PharmacyStock" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."PharmacyStock";
CREATE POLICY "acadex_tenant_isolation" ON "public"."PharmacyStock"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."PhoneCallLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PhoneCallLog" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."PhoneCallLog";
CREATE POLICY "acadex_tenant_isolation" ON "public"."PhoneCallLog"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."PhysicalProduct" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PhysicalProduct" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."PhysicalProduct";
CREATE POLICY "acadex_tenant_isolation" ON "public"."PhysicalProduct"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."PhysicalProductConsumption" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PhysicalProductConsumption" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."PhysicalProductConsumption";
CREATE POLICY "acadex_tenant_isolation" ON "public"."PhysicalProductConsumption"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."PrefectDuty" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PrefectDuty" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."PrefectDuty";
CREATE POLICY "acadex_tenant_isolation" ON "public"."PrefectDuty"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."PrefectMeeting" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PrefectMeeting" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."PrefectMeeting";
CREATE POLICY "acadex_tenant_isolation" ON "public"."PrefectMeeting"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."PrefectReport" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PrefectReport" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."PrefectReport";
CREATE POLICY "acadex_tenant_isolation" ON "public"."PrefectReport"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ProgressReport" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ProgressReport" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ProgressReport";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ProgressReport"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ProjectFunding" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ProjectFunding" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ProjectFunding";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ProjectFunding"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."PurchaseOrder" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PurchaseOrder" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."PurchaseOrder";
CREATE POLICY "acadex_tenant_isolation" ON "public"."PurchaseOrder"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Question" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Question" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Question";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Question"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."question_bank" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."question_bank" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."question_bank";
CREATE POLICY "acadex_tenant_isolation" ON "public"."question_bank"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."QuestionPaper" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."QuestionPaper" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."QuestionPaper";
CREATE POLICY "acadex_tenant_isolation" ON "public"."QuestionPaper"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Receipt" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Receipt" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Receipt";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Receipt"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ReportTemplate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ReportTemplate" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ReportTemplate";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ReportTemplate"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Requisition" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Requisition" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Requisition";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Requisition"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."RevenueAllocation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."RevenueAllocation" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."RevenueAllocation";
CREATE POLICY "acadex_tenant_isolation" ON "public"."RevenueAllocation"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."SaasInvoice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."SaasInvoice" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."SaasInvoice";
CREATE POLICY "acadex_tenant_isolation" ON "public"."SaasInvoice"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."SaasSubscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."SaasSubscription" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."SaasSubscription";
CREATE POLICY "acadex_tenant_isolation" ON "public"."SaasSubscription"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."SalaryStub" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."SalaryStub" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."SalaryStub";
CREATE POLICY "acadex_tenant_isolation" ON "public"."SalaryStub"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."scheme_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."scheme_items" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."scheme_items";
CREATE POLICY "acadex_tenant_isolation" ON "public"."scheme_items"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."schemes_of_work" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."schemes_of_work" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."schemes_of_work";
CREATE POLICY "acadex_tenant_isolation" ON "public"."schemes_of_work"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."SchoolClass" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."SchoolClass" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."SchoolClass";
CREATE POLICY "acadex_tenant_isolation" ON "public"."SchoolClass"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."SchoolEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."SchoolEvent" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."SchoolEvent";
CREATE POLICY "acadex_tenant_isolation" ON "public"."SchoolEvent"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."SchoolSequence" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."SchoolSequence" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."SchoolSequence";
CREATE POLICY "acadex_tenant_isolation" ON "public"."SchoolSequence"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."SchoolSetting" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."SchoolSetting" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."SchoolSetting";
CREATE POLICY "acadex_tenant_isolation" ON "public"."SchoolSetting"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."SchoolSupplier" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."SchoolSupplier" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."SchoolSupplier";
CREATE POLICY "acadex_tenant_isolation" ON "public"."SchoolSupplier"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."SchoolTransport" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."SchoolTransport" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."SchoolTransport";
CREATE POLICY "acadex_tenant_isolation" ON "public"."SchoolTransport"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."SchoolVehicle" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."SchoolVehicle" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."SchoolVehicle";
CREATE POLICY "acadex_tenant_isolation" ON "public"."SchoolVehicle"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Section" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Section" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Section";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Section"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."SecurityIncident" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."SecurityIncident" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."SecurityIncident";
CREATE POLICY "acadex_tenant_isolation" ON "public"."SecurityIncident"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."ShiftAssignment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ShiftAssignment" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."ShiftAssignment";
CREATE POLICY "acadex_tenant_isolation" ON "public"."ShiftAssignment"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Sport" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Sport" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Sport";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Sport"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."SportingEquipment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."SportingEquipment" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."SportingEquipment";
CREATE POLICY "acadex_tenant_isolation" ON "public"."SportingEquipment"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."SportsEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."SportsEvent" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."SportsEvent";
CREATE POLICY "acadex_tenant_isolation" ON "public"."SportsEvent"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."staff_attendance_daily" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."staff_attendance_daily" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."staff_attendance_daily";
CREATE POLICY "acadex_tenant_isolation" ON "public"."staff_attendance_daily"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."staff_qr_codes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."staff_qr_codes" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."staff_qr_codes";
CREATE POLICY "acadex_tenant_isolation" ON "public"."staff_qr_codes"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."StaffAttendance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StaffAttendance" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."StaffAttendance";
CREATE POLICY "acadex_tenant_isolation" ON "public"."StaffAttendance"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."StaffAward" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StaffAward" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."StaffAward";
CREATE POLICY "acadex_tenant_isolation" ON "public"."StaffAward"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."StaffLeave" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StaffLeave" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."StaffLeave";
CREATE POLICY "acadex_tenant_isolation" ON "public"."StaffLeave"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."StaffPayslip" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StaffPayslip" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."StaffPayslip";
CREATE POLICY "acadex_tenant_isolation" ON "public"."StaffPayslip"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."StockMovement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StockMovement" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."StockMovement";
CREATE POLICY "acadex_tenant_isolation" ON "public"."StockMovement"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Student" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Student" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Student";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Student"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."student_assessments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."student_assessments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."student_assessments";
CREATE POLICY "acadex_tenant_isolation" ON "public"."student_assessments"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."student_qr_codes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."student_qr_codes" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."student_qr_codes";
CREATE POLICY "acadex_tenant_isolation" ON "public"."student_qr_codes"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."StudentAllowedItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StudentAllowedItem" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."StudentAllowedItem";
CREATE POLICY "acadex_tenant_isolation" ON "public"."StudentAllowedItem"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."StudentAward" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StudentAward" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."StudentAward";
CREATE POLICY "acadex_tenant_isolation" ON "public"."StudentAward"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."StudentBursary" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StudentBursary" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."StudentBursary";
CREATE POLICY "acadex_tenant_isolation" ON "public"."StudentBursary"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."StudentClearance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StudentClearance" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."StudentClearance";
CREATE POLICY "acadex_tenant_isolation" ON "public"."StudentClearance"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."StudentHealthProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StudentHealthProfile" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."StudentHealthProfile";
CREATE POLICY "acadex_tenant_isolation" ON "public"."StudentHealthProfile"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."StudentHouse" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StudentHouse" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."StudentHouse";
CREATE POLICY "acadex_tenant_isolation" ON "public"."StudentHouse"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."StudentInvoice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StudentInvoice" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."StudentInvoice";
CREATE POLICY "acadex_tenant_isolation" ON "public"."StudentInvoice"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."StudentPayment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StudentPayment" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."StudentPayment";
CREATE POLICY "acadex_tenant_isolation" ON "public"."StudentPayment"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."StudentTransportAllocation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StudentTransportAllocation" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."StudentTransportAllocation";
CREATE POLICY "acadex_tenant_isolation" ON "public"."StudentTransportAllocation"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."StudyMaterial" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StudyMaterial" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."StudyMaterial";
CREATE POLICY "acadex_tenant_isolation" ON "public"."StudyMaterial"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Subject" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Subject" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Subject";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Subject"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."SupervisorAssignment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."SupervisorAssignment" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."SupervisorAssignment";
CREATE POLICY "acadex_tenant_isolation" ON "public"."SupervisorAssignment"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."SupportTicket" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."SupportTicket" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."SupportTicket";
CREATE POLICY "acadex_tenant_isolation" ON "public"."SupportTicket"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."syllabi" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."syllabi" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."syllabi";
CREATE POLICY "acadex_tenant_isolation" ON "public"."syllabi"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."TaxBand" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."TaxBand" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."TaxBand";
CREATE POLICY "acadex_tenant_isolation" ON "public"."TaxBand"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."TaxBracket" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."TaxBracket" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."TaxBracket";
CREATE POLICY "acadex_tenant_isolation" ON "public"."TaxBracket"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."TaxTable" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."TaxTable" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."TaxTable";
CREATE POLICY "acadex_tenant_isolation" ON "public"."TaxTable"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Teacher" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Teacher" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Teacher";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Teacher"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."tenant_keys" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."tenant_keys" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."tenant_keys";
CREATE POLICY "acadex_tenant_isolation" ON "public"."tenant_keys"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Tender" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Tender" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Tender";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Tender"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."TermlyComment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."TermlyComment" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."TermlyComment";
CREATE POLICY "acadex_tenant_isolation" ON "public"."TermlyComment"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."TillSession" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."TillSession" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."TillSession";
CREATE POLICY "acadex_tenant_isolation" ON "public"."TillSession"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."TimetableSlot" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."TimetableSlot" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."TimetableSlot";
CREATE POLICY "acadex_tenant_isolation" ON "public"."TimetableSlot"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."TransportDailyOverride" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."TransportDailyOverride" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."TransportDailyOverride";
CREATE POLICY "acadex_tenant_isolation" ON "public"."TransportDailyOverride"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."TransportDriver" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."TransportDriver" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."TransportDriver";
CREATE POLICY "acadex_tenant_isolation" ON "public"."TransportDriver"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."TransportPickupPin" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."TransportPickupPin" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."TransportPickupPin";
CREATE POLICY "acadex_tenant_isolation" ON "public"."TransportPickupPin"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."TransportRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."TransportRequest" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."TransportRequest";
CREATE POLICY "acadex_tenant_isolation" ON "public"."TransportRequest"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."TransportRoute" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."TransportRoute" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."TransportRoute";
CREATE POLICY "acadex_tenant_isolation" ON "public"."TransportRoute"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."TransportRouteStop" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."TransportRouteStop" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."TransportRouteStop";
CREATE POLICY "acadex_tenant_isolation" ON "public"."TransportRouteStop"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."TransportSmsUsage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."TransportSmsUsage" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."TransportSmsUsage";
CREATE POLICY "acadex_tenant_isolation" ON "public"."TransportSmsUsage"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."TransportTrip" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."TransportTrip" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."TransportTrip";
CREATE POLICY "acadex_tenant_isolation" ON "public"."TransportTrip"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."TransportTripEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."TransportTripEvent" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."TransportTripEvent";
CREATE POLICY "acadex_tenant_isolation" ON "public"."TransportTripEvent"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."trip_consents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."trip_consents" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."trip_consents";
CREATE POLICY "acadex_tenant_isolation" ON "public"."trip_consents"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."trips" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."trips" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."trips";
CREATE POLICY "acadex_tenant_isolation" ON "public"."trips"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."TuckshopItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."TuckshopItem" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."TuckshopItem";
CREATE POLICY "acadex_tenant_isolation" ON "public"."TuckshopItem"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."TuckshopSale" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."TuckshopSale" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."TuckshopSale";
CREATE POLICY "acadex_tenant_isolation" ON "public"."TuckshopSale"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."UniformCategory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."UniformCategory" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."UniformCategory";
CREATE POLICY "acadex_tenant_isolation" ON "public"."UniformCategory"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."UniformIssuance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."UniformIssuance" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."UniformIssuance";
CREATE POLICY "acadex_tenant_isolation" ON "public"."UniformIssuance"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."UniformItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."UniformItem" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."UniformItem";
CREATE POLICY "acadex_tenant_isolation" ON "public"."UniformItem"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."UniformKit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."UniformKit" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."UniformKit";
CREATE POLICY "acadex_tenant_isolation" ON "public"."UniformKit"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."UniformProduct" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."UniformProduct" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."UniformProduct";
CREATE POLICY "acadex_tenant_isolation" ON "public"."UniformProduct"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."UniformSale" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."UniformSale" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."UniformSale";
CREATE POLICY "acadex_tenant_isolation" ON "public"."UniformSale"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."UniformStockLedger" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."UniformStockLedger" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."UniformStockLedger";
CREATE POLICY "acadex_tenant_isolation" ON "public"."UniformStockLedger"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."UniformStockMovement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."UniformStockMovement" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."UniformStockMovement";
CREATE POLICY "acadex_tenant_isolation" ON "public"."UniformStockMovement"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."UniformStockOrder" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."UniformStockOrder" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."UniformStockOrder";
CREATE POLICY "acadex_tenant_isolation" ON "public"."UniformStockOrder"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."UniformSupplierPayment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."UniformSupplierPayment" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."UniformSupplierPayment";
CREATE POLICY "acadex_tenant_isolation" ON "public"."UniformSupplierPayment"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."User" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."User";
CREATE POLICY "acadex_tenant_isolation" ON "public"."User"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."Vacancy" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Vacancy" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."Vacancy";
CREATE POLICY "acadex_tenant_isolation" ON "public"."Vacancy"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."VisitorLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."VisitorLog" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."VisitorLog";
CREATE POLICY "acadex_tenant_isolation" ON "public"."VisitorLog"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."WebsiteInquiry" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."WebsiteInquiry" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."WebsiteInquiry";
CREATE POLICY "acadex_tenant_isolation" ON "public"."WebsiteInquiry"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."WebsiteSettings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."WebsiteSettings" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."WebsiteSettings";
CREATE POLICY "acadex_tenant_isolation" ON "public"."WebsiteSettings"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

ALTER TABLE "public"."WeeklyMenu" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."WeeklyMenu" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."WeeklyMenu";
CREATE POLICY "acadex_tenant_isolation" ON "public"."WeeklyMenu"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR "schoolId" = current_setting('app.school_id', true)
  );

COMMIT;
