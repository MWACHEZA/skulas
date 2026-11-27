import assert from 'assert';
import prisma from '../lib/prisma';
import { runDailyBillingLifecycleJob } from '../jobs/daily-billing-lifecycle.job';

async function runStep6Tests() {
  console.log('Running Step 6 Daily Trial & Payment Lifecycle Job Tests...');

  const proPlan = await prisma.plan.findFirst({ where: { name: 'Pro' } });
  assert(proPlan, 'Expected seeded Pro plan');

  const stamp = Date.now();
  const now = new Date();
  const DAY = 24 * 60 * 60 * 1000;

  const schoolIds: string[] = [];

  try {
    // 1. Expired trial (no proof) -> should become Suspended
    const s1 = await prisma.school.create({
      data: {
        code: `AX-J1${String(stamp).slice(-4)}`,
        name: `Job Expired Trial ${stamp}`,
        slug: `j1-${stamp}`,
        subdomain: `j1-${stamp}`,
        email: `j1.${stamp}@school.zw`,
        type: 'secondary',
        status: 'Trial',
        planId: proPlan.id,
        trialEndsAt: new Date(now.getTime() - DAY)
      }
    });
    schoolIds.push(s1.id);

    // 2. Expired trial WITH pending payment proof (<24h) -> must NOT be suspended
    const s2 = await prisma.school.create({
      data: {
        code: `AX-J2${String(stamp).slice(-4)}`,
        name: `Job Pending Proof Trial ${stamp}`,
        slug: `j2-${stamp}`,
        subdomain: `j2-${stamp}`,
        email: `j2.${stamp}@school.zw`,
        type: 'secondary',
        status: 'Trial',
        planId: proPlan.id,
        trialEndsAt: new Date(now.getTime() - DAY)
      }
    });
    schoolIds.push(s2.id);
    const inv2 = await prisma.saasInvoice.create({
      data: {
        schoolId: s2.id,
        invoiceNumber: `INV-J2-${stamp}`,
        amount: 99,
        status: 'Unpaid',
        dueDate: now
      }
    });
    await prisma.paymentProof.create({
      data: {
        schoolId: s2.id,
        invoiceId: inv2.id,
        amount: 99,
        paymentMethod: 'EcoCash',
        transactionCode: `TX-${stamp}`,
        status: 'Pending',
        submittedBy: 'TEST'
      }
    });

    // 3. Active subscription past endDate -> becomes Overdue
    const s3 = await prisma.school.create({
      data: {
        code: `AX-J3${String(stamp).slice(-4)}`,
        name: `Job Overdue School ${stamp}`,
        slug: `j3-${stamp}`,
        subdomain: `j3-${stamp}`,
        email: `j3.${stamp}@school.zw`,
        type: 'secondary',
        status: 'Active',
        planId: proPlan.id
      }
    });
    schoolIds.push(s3.id);
    await prisma.saasSubscription.create({
      data: {
        schoolId: s3.id,
        planId: proPlan.id,
        startDate: new Date(now.getTime() - 31 * DAY),
        endDate: new Date(now.getTime() - DAY),
        status: 'Active'
      }
    });

    // 4. Overdue subscription 4 days past endDate -> becomes Suspended
    const s4 = await prisma.school.create({
      data: {
        code: `AX-J4${String(stamp).slice(-4)}`,
        name: `Job Overdue Suspend School ${stamp}`,
        slug: `j4-${stamp}`,
        subdomain: `j4-${stamp}`,
        email: `j4.${stamp}@school.zw`,
        type: 'secondary',
        status: 'Overdue',
        planId: proPlan.id
      }
    });
    schoolIds.push(s4.id);
    await prisma.saasSubscription.create({
      data: {
        schoolId: s4.id,
        planId: proPlan.id,
        startDate: new Date(now.getTime() - 35 * DAY),
        endDate: new Date(now.getTime() - 4 * DAY),
        status: 'Overdue'
      }
    });

    // Run job now
    const summary = await runDailyBillingLifecycleJob(now);

    const [r1, r2, r3, r4] = await Promise.all([
      prisma.school.findUnique({ where: { id: s1.id } }),
      prisma.school.findUnique({ where: { id: s2.id } }),
      prisma.school.findUnique({ where: { id: s3.id } }),
      prisma.school.findUnique({ where: { id: s4.id } })
    ]);

    assert.strictEqual(r1?.status, 'Suspended', 'Expired trial without proof must be Suspended');
    assert.strictEqual(r2?.status, 'Trial', 'Expired trial WITH pending proof must remain Trial');
    assert.strictEqual(r3?.status, 'Overdue', 'Active sub past endDate must become Overdue');
    assert.strictEqual(r4?.status, 'Suspended', 'Overdue sub 3+ days past endDate must become Suspended');

    // Simulate +31 days later -> Suspended school s1 becomes Cancelled (data preserved)
    const future31 = new Date(now.getTime() + 31 * DAY);
    await runDailyBillingLifecycleJob(future31);
    const r1Cancelled = await prisma.school.findUnique({ where: { id: s1.id } });
    assert.strictEqual(r1Cancelled?.status, 'Cancelled', 'School suspended 30+ days must become Cancelled (not deleted)');

    console.log('PASS: All Step 6 Daily Trial & Payment Lifecycle Job tests passed!', summary);
  } finally {
    await prisma.notificationQueue.deleteMany({ where: { schoolId: { in: schoolIds } } }).catch(() => {});
    await prisma.paymentProof.deleteMany({ where: { schoolId: { in: schoolIds } } }).catch(() => {});
    await prisma.saasInvoice.deleteMany({ where: { schoolId: { in: schoolIds } } }).catch(() => {});
    await prisma.saasSubscription.deleteMany({ where: { schoolId: { in: schoolIds } } }).catch(() => {});
    await prisma.school.deleteMany({ where: { id: { in: schoolIds } } }).catch(() => {});
    await prisma.$disconnect();
  }
}

runStep6Tests().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});

