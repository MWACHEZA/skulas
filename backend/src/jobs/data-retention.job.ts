import prisma, { runAsSystem } from '../lib/prisma';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface DataRetentionSummary {
  runAt: string;
  enabled: boolean;
  expiredSessionsDeleted: number;
  biometricRawLogsDeleted: number;
  notificationQueueDeleted: number;
}

function daysAgo(days: number, now: Date): Date {
  return new Date(now.getTime() - Math.max(1, days) * MS_PER_DAY);
}

/**
 * Zimbabwe CDPA / POPIA / GDPR Data Minimization & Retention Hygiene Job.
 *
 * Purges ONLY transient operational PII past its configured retention window:
 *   - Expired / revoked `UserSession` records (default: 30 days)
 *   - Processed `BiometricRawLog` punches (default: 90 days)
 *   - Completed / failed `NotificationQueue` items (default: 180 days)
 *
 * STRICT STATUTORY SAFEGUARD:
 *   This job NEVER deletes financial/accounting ledgers (`JournalEntry`, `StudentPayment`,
 *   `Fee`, `Invoice`, `Receipt`) or `AuditLog` entries, preserving 7-year ZIMRA tax retention
 *   and 12+ month security forensics.
 */
export async function runDataRetentionJob(now: Date = new Date()): Promise<DataRetentionSummary> {
  const enabled = process.env.RETENTION_ENABLED === 'true';
  const summary: DataRetentionSummary = {
    runAt: now.toISOString(),
    enabled,
    expiredSessionsDeleted: 0,
    biometricRawLogsDeleted: 0,
    notificationQueueDeleted: 0,
  };

  if (!enabled) {
    return summary;
  }

  const sessionDays = Number(process.env.RETENTION_EXPIRED_SESSIONS_DAYS || 30);
  const biometricDays = Number(process.env.RETENTION_BIOMETRIC_RAW_DAYS || 90);
  const notificationDays = Number(process.env.RETENTION_NOTIFICATION_LOGS_DAYS || 180);

  await runAsSystem(async () => {
    const [sessionsRes, biometricRes, notificationsRes] = await Promise.all([
      prisma.userSession.deleteMany({
        where: {
          OR: [
            { expiresAt: { lt: daysAgo(sessionDays, now) } },
            { isValid: false, lastActiveAt: { lt: daysAgo(sessionDays, now) } },
          ],
        },
      }),
      prisma.biometricRawLog.deleteMany({
        where: {
          processed: true,
          createdAt: { lt: daysAgo(biometricDays, now) },
        },
      }),
      prisma.notificationQueue.deleteMany({
        where: {
          status: { in: ['Sent', 'Failed', 'Delivered'] },
          createdAt: { lt: daysAgo(notificationDays, now) },
        },
      }),
    ]);

    summary.expiredSessionsDeleted = sessionsRes.count;
    summary.biometricRawLogsDeleted = biometricRes.count;
    summary.notificationQueueDeleted = notificationsRes.count;
  });

  console.log('[DataRetentionJob] Completed:', JSON.stringify(summary));
  return summary;
}

let retentionTimer: ReturnType<typeof setInterval> | null = null;

export function startDataRetentionScheduler(): void {
  if (process.env.NODE_ENV === 'test' || process.env.RETENTION_ENABLED !== 'true') {
    return;
  }
  if (retentionTimer) return;

  // Run once 10 minutes after boot, then every 24 hours
  setTimeout(() => {
    void runDataRetentionJob().catch((err) => console.error('[DataRetentionJob] Run failed:', err?.message || err));
  }, 10 * 60 * 1000).unref();

  retentionTimer = setInterval(() => {
    void runDataRetentionJob().catch((err) => console.error('[DataRetentionJob] Run failed:', err?.message || err));
  }, MS_PER_DAY);
  retentionTimer.unref();
}

