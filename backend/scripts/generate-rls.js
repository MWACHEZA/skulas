/**
 * Generates an idempotent PostgreSQL Row-Level Security (RLS) setup script
 * covering EVERY tenant-scoped table discovered dynamically from Prisma DMMF.
 *
 * Usage:
 *   node backend/scripts/generate-rls.js
 *
 * Apply to PostgreSQL (using migrator/superuser role):
 *   psql "$DATABASE_MIGRATE_URL" -v app_password="'YOUR_STRONG_APP_PASSWORD'" -f backend/prisma/rls/setup_rls.sql
 */

const fs = require('fs');
const path = require('path');
const { Prisma } = require('../src/generated/client');

const models = Prisma.dmmf?.datamodel?.models || [];
const tenantTables = [];

for (const model of models) {
  const schoolField = (model.fields || []).find((f) => f.name === 'schoolId' && f.kind === 'scalar');
  if (!schoolField) continue;
  const tableName = model.dbName || model.name;
  const columnName = schoolField.dbName || schoolField.name;
  tenantTables.push({ modelName: model.name, tableName, columnName });
}

tenantTables.sort((a, b) => a.tableName.localeCompare(b.tableName));

const lines = [
  '-- =============================================================================',
  '-- ACADEX PostgreSQL Defense-in-Depth: NOBYPASSRLS Runtime Role & Tenant RLS',
  `-- Auto-generated from Prisma DMMF (${tenantTables.length} tenant-scoped tables)`,
  '-- =============================================================================',
  '-- Apply using your migrator/superuser account:',
  "--   psql \"$DATABASE_MIGRATE_URL\" -v app_password=\"'$POSTGRES_APP_PASSWORD'\" -f backend/prisma/rls/setup_rls.sql",
  '-- =============================================================================',
  '',
  '\\set ON_ERROR_STOP on',
  '',
  'BEGIN;',
  '',
  '-- 1. Create dedicated non-superuser, NOBYPASSRLS runtime role (`acadex_app`)',
  'DO $$',
  'BEGIN',
  "  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'acadex_app') THEN",
  '    CREATE ROLE acadex_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;',
  '  ELSE',
  '    ALTER ROLE acadex_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;',
  '  END IF;',
  'END',
  '$$;',
  '',
  '-- Set password from psql variable `-v app_password="\'...\'"`',
  'ALTER ROLE acadex_app WITH PASSWORD :app_password;',
  '',
  '-- Protect DB availability against runaway queries & leaked idle transactions',
  "ALTER ROLE acadex_app SET statement_timeout = '15s';",
  "ALTER ROLE acadex_app SET idle_in_transaction_session_timeout = '30s';",
  '',
  '-- 2. Grant least-privilege DML permissions (no DDL / DROP / ALTER privileges)',
  'GRANT USAGE ON SCHEMA public TO acadex_app;',
  'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO acadex_app;',
  'GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO acadex_app;',
  'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO acadex_app;',
  'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO acadex_app;',
  '',
  `-- 3. Enable & FORCE Row-Level Security across all ${tenantTables.length} tenant tables`,
  '-- Policy requires transaction-local `set_config(\'app.school_id\', <schoolId>, true)`',
  '-- or explicit system override `set_config(\'app.bypass_rls\', \'on\', true)` (e.g. login/webhooks).',
  '',
];

for (const { tableName, columnName } of tenantTables) {
  const safeTable = tableName.replace(/"/g, '""');
  const safeCol = columnName.replace(/"/g, '""');
  lines.push(`ALTER TABLE "public"."${safeTable}" ENABLE ROW LEVEL SECURITY;`);
  lines.push(`ALTER TABLE "public"."${safeTable}" FORCE ROW LEVEL SECURITY;`);
  lines.push(`DROP POLICY IF EXISTS "acadex_tenant_isolation" ON "public"."${safeTable}";`);
  lines.push(`CREATE POLICY "acadex_tenant_isolation" ON "public"."${safeTable}"`);
  lines.push(`  USING (`);
  lines.push(`    current_setting('app.bypass_rls', true) = 'on'`);
  lines.push(`    OR "${safeCol}" = current_setting('app.school_id', true)`);
  lines.push(`  )`);
  lines.push(`  WITH CHECK (`);
  lines.push(`    current_setting('app.bypass_rls', true) = 'on'`);
  lines.push(`    OR "${safeCol}" = current_setting('app.school_id', true)`);
  lines.push(`  );`);
  lines.push('');
}

lines.push('COMMIT;');
lines.push('');

const outDir = path.join(__dirname, '..', 'prisma', 'rls');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'setup_rls.sql');
fs.writeFileSync(outFile, lines.join('\n'), 'utf8');

console.log(`Generated ${outFile} with RLS policies for ${tenantTables.length} tenant tables.`);

