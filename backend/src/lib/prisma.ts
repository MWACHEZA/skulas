import { PrismaClient, Prisma } from '../generated/client';
import { AsyncLocalStorage } from 'async_hooks';

// Storage for the current institution's context (schoolId)
export const tenantStorage = new AsyncLocalStorage<{ schoolId: string; isSystem?: boolean }>();

/**
 * Explicitly run a system-level operation outside tenant scoping (e.g. login, webhooks, cron).
 */
export const runAsSystem = <T>(fn: () => Promise<T>): Promise<T> =>
  tenantStorage.run({ schoolId: '', isSystem: true }, fn);

const basePrisma = new PrismaClient();

// Dynamically discover EVERY Prisma model with a `schoolId` column from generated DMMF
// so newly added models are never silently missed by a manual allowlist.
const TENANT_SCOPED_MODELS: Set<string> = new Set(
  ((Prisma as any).dmmf?.datamodel?.models || [])
    .filter((m: any) => Array.isArray(m.fields) && m.fields.some((f: any) => f.name === 'schoolId'))
    .map((m: any) => m.name)
);

const UNIQUE_WHERE_OPS = new Set([
  'findUnique', 'findUniqueOrThrow', 'update', 'delete', 'upsert'
]);

const GENERAL_WHERE_OPS = new Set([
  'findFirst', 'findFirstOrThrow', 'findMany', 'updateMany', 'deleteMany', 'count', 'aggregate', 'groupBy'
]);

/**
 * ACADEX Zero-Trust Tenant Extension
 * Automatically injects schoolId filters into all queries for every tenant-scoped model.
 */
const prisma = basePrisma.$extends({
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        const context = tenantStorage.getStore();

        if (context?.schoolId && !context.isSystem && TENANT_SCOPED_MODELS.has(model)) {
          const a = (args || {}) as any;

          if (UNIQUE_WHERE_OPS.has(operation)) {
            a.where = {
              ...(a.where || {}),
              schoolId: context.schoolId
            };
          } else if (GENERAL_WHERE_OPS.has(operation)) {
            a.where = a.where
              ? { AND: [a.where, { schoolId: context.schoolId }] }
              : { schoolId: context.schoolId };
          }

          // Force schoolId on creation / upsert
          if (operation === 'create') {
            a.data = { ...(a.data || {}), schoolId: context.schoolId };
          } else if (operation === 'upsert') {
            a.create = { ...(a.create || {}), schoolId: context.schoolId };
            a.update = { ...(a.update || {}), schoolId: context.schoolId };
          } else if (operation === 'createMany' || operation === 'createManyAndReturn') {
            if (Array.isArray(a.data)) {
              a.data = a.data.map((item: any) => ({
                ...item,
                schoolId: context.schoolId
              }));
            } else if (a.data && typeof a.data === 'object') {
              a.data = { ...a.data, schoolId: context.schoolId };
            }
          }

          return query(a);
        }

        return query(args);
      }
    }
  }
});

export { TENANT_SCOPED_MODELS, basePrisma };

/**
 * Prisma-safe PostgreSQL Row-Level Security (RLS) transaction wrapper.
 * Sets transaction-local `app.school_id` via `set_config(..., true)` (equivalent to `SET LOCAL`),
 * guaranteeing zero session variable leakage across pooled PgBouncer/Prisma connections.
 */
export async function withTenantRLS<T>(
  schoolId: string,
  fn: (tx: Omit<typeof basePrisma, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>) => Promise<T>
): Promise<T> {
  if (!schoolId || typeof schoolId !== 'string') {
    throw new Error('withTenantRLS requires a non-empty schoolId');
  }
  return tenantStorage.run({ schoolId }, () =>
    basePrisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.bypass_rls', 'off', true), set_config('app.school_id', ${schoolId}, true)`;
      return fn(tx);
    })
  );
}

/**
 * Prisma-safe system-level RLS bypass wrapper for cross-tenant platform routines
 * (e.g., login lookup, webhook verification, scheduled billing/retention jobs).
 */
export async function withSystemRLS<T>(
  fn: (tx: Omit<typeof basePrisma, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>) => Promise<T>
): Promise<T> {
  return tenantStorage.run({ schoolId: '', isSystem: true }, () =>
    basePrisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.bypass_rls', 'on', true)`;
      return fn(tx);
    })
  );
}

export default prisma as unknown as typeof basePrisma;
