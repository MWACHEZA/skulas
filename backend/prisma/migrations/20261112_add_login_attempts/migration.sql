-- Migration: 20261112_add_login_attempts
-- Creates login_attempts table for server-side login throttling/lockout tracking.
-- Never stores passwords or tokens. RLS enabled with zero public policies (server-only access).

CREATE TABLE IF NOT EXISTS "login_attempts" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "ip_address" TEXT NOT NULL,
    "success" BOOLEAN NOT NULL,
    "attempted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "login_attempts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "login_attempts_email_ip_address_attempted_at_idx"
    ON "login_attempts"("email", "ip_address", "attempted_at");

CREATE INDEX IF NOT EXISTS "login_attempts_email_attempted_at_idx"
    ON "login_attempts"("email", "attempted_at");

-- Enable Row Level Security with no public policies and revoke public grants so only privileged server roles can access it.
ALTER TABLE "login_attempts" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "login_attempts" FROM PUBLIC;
