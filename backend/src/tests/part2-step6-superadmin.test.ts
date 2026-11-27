import 'dotenv/config';
import assert from 'assert';
import express from 'express';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma';
import superAdminOverviewRouter from '../api/super-admin-overview';
import payrollModeRouter from '../api/payroll-mode';

const JWT_SECRET = process.env.JWT_SECRET as string;

function makeToken(user: { id: string; email: string; role: string; schoolId?: string | null }) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, schoolId: user.schoolId ?? null },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
}

async function run() {
  console.log('Running Part 2 Module 6 — Super Admin Dashboard & 6-Tab School Details Tests...');

  const app = express();
  app.use(express.json());
  app.use('/api/super-admin/overview', superAdminOverviewRouter);
  app.use('/api/payroll-mode', payrollModeRouter);

  const server = app.listen(0);
  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const suffix = Date.now().toString().slice(-6);
  let planId = '';
  let schoolId = '';
  let superAdminId = '';
  let schoolAdminId = '';
  let ticketId = '';

  try {
    const plan = await prisma.plan.findFirst();
    assert(plan, 'Expected at least one Plan in DB');
    planId = plan.id;

    const superAdmin = await prisma.user.create({
      data: {
        email: `sa-m6-${suffix}@acadex.test`,
        password: 'hash',
        name: 'Owner M6',
        role: 'SUPER_ADMIN',
        superAdminRole: 'Owner',
        status: 'Active'
      }
    });
    superAdminId = superAdmin.id;

    const school = await prisma.school.create({
      data: {
        code: `AX-M6${suffix}`,
        name: `Module 6 High ${suffix}`,
        type: 'secondary',
        schoolType: 'Secondary',
        payrollMode: 'Mixed',
        city: 'Bulawayo',
        email: `m6-${suffix}@school.test`,
        status: 'Active',
        planId
      }
    });
    schoolId = school.id;

    const schoolAdmin = await prisma.user.create({
      data: {
        email: `admin-m6-${suffix}@school.test`,
        password: 'hash',
        name: 'Locked Admin M6',
        role: 'SCHOOL_ADMIN',
        status: 'Active',
        isLocked: true,
        schoolId
      }
    });
    schoolAdminId = schoolAdmin.id;

    // Create a Per Term subscription + future academic period to verify Next Billing Date resolution
    const nextYear = new Date().getFullYear() + 1;
    const futurePeriodStart = new Date(`${nextYear}-05-12T00:00:00.000Z`);
    await prisma.saasSubscription.create({
      data: {
        schoolId,
        planId,
        startDate: new Date(),
        endDate: new Date(`${nextYear}-12-31T00:00:00.000Z`),
        status: 'Active',
        billingInterval: 'Per Term',
        amountPaid: 100
      }
    });

    const ay = await prisma.academicYear.create({
      data: {
        schoolId,
        name: `${nextYear}`,
        startDate: new Date(`${nextYear}-01-12T00:00:00.000Z`),
        endDate: new Date(`${nextYear}-12-04T00:00:00.000Z`),
        status: 'Current',
        isCurrent: true
      }
    });

    await prisma.academicPeriod.create({
      data: {
        academicYearId: ay.id,
        schoolId,
        name: 'Term 2',
        periodType: 'Term',
        periodNumber: 2,
        startDate: futurePeriodStart,
        endDate: new Date(`${nextYear}-08-07T00:00:00.000Z`),
        status: 'Upcoming',
        isCurrent: false
      }
    });

    const ticket = await prisma.supportTicket.create({
      data: {
        schoolId,
        requesterId: schoolAdminId,
        title: 'Urgent Billing Help',
        description: 'Need invoice copy',
        category: 'software',
        priority: 'urgent',
        status: 'open'
      }
    });
    ticketId = ticket.id;

    const saToken = makeToken({ id: superAdminId, email: superAdmin.email, role: 'SUPER_ADMIN' });
    const adminToken = makeToken({ id: schoolAdminId, email: schoolAdmin.email, role: 'SCHOOL_ADMIN', schoolId });

    // 1. Non-super-admin (and locked school admin) must be blocked (401/403)
    const deniedRes = await fetch(`${baseUrl}/api/super-admin/overview/dashboard`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert([401, 403].includes(deniedRes.status), `SCHOOL_ADMIN must be blocked from Super Admin dashboard (got ${deniedRes.status})`);

    // 2. Super Admin dashboard returns Row 1 & Row 2 cards, Need Your Attention queue, and filtered school with academic_period_start nextBillingDate
    const dashRes = await fetch(`${baseUrl}/api/super-admin/overview/dashboard?province=Bulawayo`, {
      headers: { Authorization: `Bearer ${saToken}` }
    });
    assert.strictEqual(dashRes.status, 200, 'Super Admin dashboard should succeed');
    const dashData: any = await dashRes.json();
    assert.strictEqual(dashData.subRole, 'Owner');
    assert(typeof dashData.cards.totalSchools === 'number');
    assert(typeof dashData.cards.expiringIn7Days === 'number');
    assert(dashData.cards.openSupportTickets >= 1, 'Expected openSupportTickets >= 1');
    assert(dashData.cards.urgentSupportTickets >= 1, 'Expected urgentSupportTickets >= 1');
    assert(
      dashData.attentionItems.some((a: any) => a.id === `locked-${schoolAdminId}` && a.priority === 'Urgent'),
      'Expected locked school admin in Urgent Need Your Attention queue'
    );
    const matchedSchool = dashData.recentSchools.find((s: any) => s.id === schoolId);
    assert(matchedSchool, 'Expected filtered Bulawayo school in recentSchools');
    assert.strictEqual(matchedSchool.nextBillingSource, 'academic_period_start', 'Per Term school should resolve nextBillingDate from academic_periods.start_date');

    // 3. Full 6-tab school details payload
    const fullRes = await fetch(`${baseUrl}/api/super-admin/overview/schools/${school.code}/full`, {
      headers: { Authorization: `Bearer ${saToken}` }
    });
    assert.strictEqual(fullRes.status, 200, 'Full school details endpoint should succeed');
    const fullData: any = await fullRes.json();
    assert.strictEqual(fullData.school.id, schoolId);
    assert.strictEqual(fullData.calendar.hasCalendar, true);
    assert(fullData.users.length >= 1);
    assert(fullData.supportTickets.some((t: any) => t.id === ticketId));
    assert.strictEqual(fullData.billing.nextBillingSource, 'academic_period_start');

    // 4. Payroll Oversight is read-only for Super Admin
    const payrollRes = await fetch(`${baseUrl}/api/payroll-mode/overview?schoolId=${schoolId}`, {
      headers: { Authorization: `Bearer ${saToken}` }
    });
    assert.strictEqual(payrollRes.status, 200);
    const payrollJson: any = await payrollRes.json();
    assert.strictEqual(payrollJson.readOnly, true, 'Payroll Oversight must be read-only for Super Admin');

    // 5. Remind school about calendar queues notification + writes AuditLog
    const remindRes = await fetch(`${baseUrl}/api/super-admin/overview/schools/${schoolId}/remind-calendar`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${saToken}` }
    });
    assert.strictEqual(remindRes.status, 200);
    const remindAudit = await prisma.auditLog.findFirst({
      where: { schoolId, action: 'SENT_CALENDAR_REMINDER' }
    });
    assert(remindAudit, 'Expected SENT_CALENDAR_REMINDER audit log');

    // 6. Update support ticket status
    const ticketRes = await fetch(`${baseUrl}/api/super-admin/overview/support-tickets/${ticketId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${saToken}` },
      body: JSON.stringify({ status: 'resolved' })
    });
    assert.strictEqual(ticketRes.status, 200);
    const ticketData: any = await ticketRes.json();
    assert.strictEqual(ticketData.ticket.status, 'resolved');

    console.log('PASS: All Part 2 Module 6 Super Admin Dashboard & 6-Tab School Details tests passed!');
  } finally {
    server.close();
    if (schoolId) {
      await prisma.notificationQueue.deleteMany({ where: { schoolId } }).catch(() => {});
      await prisma.auditLog.deleteMany({ where: { schoolId } }).catch(() => {});
      await prisma.supportTicket.deleteMany({ where: { schoolId } }).catch(() => {});
      await prisma.academicPeriod.deleteMany({ where: { schoolId } }).catch(() => {});
      await prisma.academicYear.deleteMany({ where: { schoolId } }).catch(() => {});
      await prisma.saasSubscription.deleteMany({ where: { schoolId } }).catch(() => {});
      await prisma.user.deleteMany({ where: { schoolId } }).catch(() => {});
      await prisma.school.delete({ where: { id: schoolId } }).catch(() => {});
    }
    if (superAdminId) {
      await prisma.auditLog.deleteMany({ where: { actorId: superAdminId } }).catch(() => {});
      await prisma.user.delete({ where: { id: superAdminId } }).catch(() => {});
    }
    await prisma.$disconnect();
  }
}

run().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});

