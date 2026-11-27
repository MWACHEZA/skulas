import prisma from '../lib/prisma';
import { NotificationService } from '../services/notifications';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface DailyBillingJobSummary {
  runAt: string;
  trialRemindersSent: number;
  trialsSuspended: number;
  suspendedCancelled: number;
  subRemindersSent: number;
  subsMarkedOverdue: number;
  overdueSuspended: number;
}

function daysBetween(later: Date, earlier: Date): number {
  return Math.ceil((later.getTime() - earlier.getTime()) / MS_PER_DAY);
}

async function notifySchool(school: { id: string; name: string; email: string; phone: string | null }, subject: string, message: string) {
  void NotificationService.enqueue({
    type: 'Email',
    schoolId: school.id,
    senderId: 'SYSTEM_DAILY_JOB',
    recipientEmail: school.email,
    payload: { subject, body: message }
  }).catch(() => {});

  if (school.phone) {
    void NotificationService.enqueue({
      type: 'WhatsApp',
      schoolId: school.id,
      senderId: 'SYSTEM_DAILY_JOB',
      recipientPhone: school.phone,
      payload: { message }
    }).catch(() => {});
  }
}

export async function runDailyBillingLifecycleJob(now: Date = new Date()): Promise<DailyBillingJobSummary> {
  const summary: DailyBillingJobSummary = {
    runAt: now.toISOString(),
    trialRemindersSent: 0,
    trialsSuspended: 0,
    suspendedCancelled: 0,
    subRemindersSent: 0,
    subsMarkedOverdue: 0,
    overdueSuspended: 0
  };

  // 1. TRIAL SCHOOLS: 3-day & 1-day reminders, and auto-suspend when trial ends (unless Pending payment proof exists)
  const trialSchools = await prisma.school.findMany({
    where: { status: { equals: 'Trial', mode: 'insensitive' }, trialEndsAt: { not: null } },
    select: { id: true, name: true, email: true, phone: true, trialEndsAt: true }
  });

  const twentyFourHoursAgo = new Date(now.getTime() - MS_PER_DAY);

  for (const school of trialSchools) {
    const trialEnd = school.trialEndsAt!;
    const daysLeft = daysBetween(trialEnd, now);

    if (daysLeft === 3 || daysLeft === 1) {
      await notifySchool(
        school,
        `ACADEX Trial Ends in ${daysLeft} Day${daysLeft > 1 ? 's' : ''} - ${school.name}`,
        `Hello ${school.name}, your ACADEX trial ends in ${daysLeft} day${daysLeft > 1 ? 's' : ''}. Visit /billing/upgrade to choose a plan and keep uninterrupted access.`
      );
      summary.trialRemindersSent++;
    } else if (trialEnd <= now) {
      // Do NOT suspend trial while a manual payment proof is Pending verification (24h window)
      const pendingProof = await prisma.paymentProof.findFirst({
        where: {
          schoolId: school.id,
          status: 'Pending',
          createdAt: { gte: twentyFourHoursAgo }
        },
        select: { id: true }
      });

      if (!pendingProof) {
        await prisma.$transaction([
          prisma.school.update({ where: { id: school.id }, data: { status: 'Suspended' } }),
          prisma.saasSubscription.updateMany({ where: { schoolId: school.id, status: 'Trial' }, data: { status: 'Expired' } })
        ]);
        await notifySchool(
          school,
          `ACADEX Trial Ended - Account Suspended (${school.name})`,
          `Your ACADEX trial for ${school.name} has ended. Your account is now suspended. Open /billing/upgrade to Pay Now and reactivate immediately.`
        );
        summary.trialsSuspended++;
      }
    }
  }

  // 2. ACTIVE & OVERDUE SUBSCRIPTIONS: 7d & 3d reminders -> Overdue on end day -> Suspended 3 days after Overdue
  const activeOrOverdueSubs = await prisma.saasSubscription.findMany({
    where: { status: { in: ['Active', 'Overdue'] } },
    include: { school: { select: { id: true, name: true, email: true, phone: true, status: true } } }
  });

  for (const sub of activeOrOverdueSubs) {
    if (!sub.school) continue;
    const daysLeft = daysBetween(sub.endDate, now);

    if (sub.status === 'Active') {
      if (daysLeft === 7 || daysLeft === 3) {
        await notifySchool(
          sub.school,
          `ACADEX Subscription Renewal Reminder (${daysLeft} days left)`,
          `Hello ${sub.school.name}, your ACADEX subscription renews in ${daysLeft} days (${sub.endDate.toISOString().slice(0, 10)}). Please settle your invoice on /billing/upgrade.`
        );
        summary.subRemindersSent++;
      } else if (sub.endDate <= now) {
        await prisma.$transaction([
          prisma.saasSubscription.update({ where: { id: sub.id }, data: { status: 'Overdue' } }),
          prisma.school.update({ where: { id: sub.schoolId }, data: { status: 'Overdue' } }),
          prisma.saasInvoice.updateMany({
            where: { schoolId: sub.schoolId, status: 'Unpaid', dueDate: { lte: now } },
            data: { status: 'Overdue' }
          })
        ]);
        summary.subsMarkedOverdue++;
      }
    } else if (sub.status === 'Overdue') {
      const daysPastEnd = Math.floor((now.getTime() - sub.endDate.getTime()) / MS_PER_DAY);
      if (daysPastEnd >= 3) {
        await prisma.$transaction([
          prisma.saasSubscription.update({ where: { id: sub.id }, data: { status: 'Expired' } }),
          prisma.school.update({ where: { id: sub.schoolId }, data: { status: 'Suspended' } })
        ]);
        await notifySchool(
          sub.school,
          `Account Suspended - Pay Now to Reactivate (${sub.school.name})`,
          `Your ACADEX account for ${sub.school.name} is now suspended due to an overdue invoice. You can still open /billing/upgrade to Pay Now and reactivate.`
        );
        summary.overdueSuspended++;
      }
    }
  }

  // 3. SUSPENDED FOR 30+ DAYS -> CANCELLED (keep data, NEVER delete)
  const thirtyDaysAgo = new Date(now.getTime() - 30 * MS_PER_DAY);
  const longSuspendedSchools = await prisma.school.findMany({
    where: {
      status: { equals: 'Suspended', mode: 'insensitive' },
      updatedAt: { lte: thirtyDaysAgo }
    },
    select: { id: true, name: true, email: true, phone: true }
  });

  for (const school of longSuspendedSchools) {
    await prisma.$transaction([
      prisma.school.update({ where: { id: school.id }, data: { status: 'Cancelled' } }),
      prisma.saasSubscription.updateMany({ where: { schoolId: school.id, status: { not: 'Cancelled' } }, data: { status: 'Cancelled' } })
    ]);
    summary.suspendedCancelled++;
  }

  return summary;
}

/**
 * Schedules the daily billing lifecycle job to run every day at 00:00 local server time.
 */
export function startDailyBillingScheduler() {
  const now = new Date();
  const nextMidnight = new Date(now);
  nextMidnight.setHours(24, 0, 0, 0);
  const msUntilMidnight = Math.max(1000, nextMidnight.getTime() - now.getTime());

  setTimeout(() => {
    runDailyBillingLifecycleJob()
      .then(res => console.log('[DailyBillingJob] Completed 00:00 run:', JSON.stringify(res)))
      .catch(err => console.error('[DailyBillingJob] Error:', err));

    setInterval(() => {
      runDailyBillingLifecycleJob()
        .then(res => console.log('[DailyBillingJob] Completed 00:00 run:', JSON.stringify(res)))
        .catch(err => console.error('[DailyBillingJob] Error:', err));
    }, MS_PER_DAY);
  }, msUntilMidnight);

  console.log(`[DailyBillingJob] Scheduled next 00:00 run in ${Math.round(msUntilMidnight / 60000)} minutes.`);
}

