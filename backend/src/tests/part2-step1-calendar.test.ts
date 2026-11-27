import assert from 'assert';
import express from 'express';
import http from 'http';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma';
import academicCalendarRouter from '../api/academic-calendar';

function requestJson(port: number, method: string, path: string, body?: any, token?: string): Promise<{ status: number; data: any }> {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : undefined;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {})
        }
      },
      res => {
        let raw = '';
        res.on('data', chunk => (raw += chunk));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode || 500, data: JSON.parse(raw || '{}') });
          } catch {
            resolve({ status: res.statusCode || 500, data: { raw } });
          }
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runPart2Step1Tests() {
  console.log('Running Part 2 Module 1 — Academic Calendar Security & Validation Tests...');

  const app = express();
  app.use(express.json());
  app.use('/api/academic-calendar', academicCalendarRouter);

  const server = await new Promise<http.Server>(resolve => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = (server.address() as any).port;

  const plan = await prisma.plan.findFirst();
  const owner = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN', status: 'Active' } });
  assert(plan && owner, 'Expected seeded Plan and Owner Super Admin');

  const stamp = Date.now();
  const [schoolA, schoolB] = await Promise.all([
    prisma.school.create({
      data: {
        code: `AX-CA${String(stamp).slice(-4)}`,
        name: `Calendar School A ${stamp}`,
        slug: `cal-a-${stamp}`,
        subdomain: `cal-a-${stamp}`,
        email: `cala.${stamp}@school.zw`,
        type: 'secondary',
        status: 'Active',
        planId: plan.id
      }
    }),
    prisma.school.create({
      data: {
        code: `AX-CB${String(stamp).slice(-4)}`,
        name: `Calendar School B ${stamp}`,
        slug: `cal-b-${stamp}`,
        subdomain: `cal-b-${stamp}`,
        email: `calb.${stamp}@school.zw`,
        type: 'secondary',
        status: 'Active',
        planId: plan.id
      }
    })
  ]);

  const [adminA, adminB, stuUserA] = await Promise.all([
    prisma.user.create({
      data: { email: `adma.${stamp}@school.zw`, password: 'hash', name: 'Admin A', role: 'SCHOOL_ADMIN', status: 'Active', schoolId: schoolA.id }
    }),
    prisma.user.create({
      data: { email: `admb.${stamp}@school.zw`, password: 'hash', name: 'Admin B', role: 'SCHOOL_ADMIN', status: 'Active', schoolId: schoolB.id }
    }),
    prisma.user.create({
      data: { email: `stua.${stamp}@school.zw`, password: 'hash', name: 'Student A', role: 'STUDENT', status: 'Active', schoolId: schoolA.id }
    })
  ]);

  const tokenA = jwt.sign({ id: adminA.id, email: adminA.email, name: adminA.name, role: 'SCHOOL_ADMIN', schoolId: schoolA.id, secondaryRoles: [] }, process.env.JWT_SECRET as string, { expiresIn: '1h' });
  const tokenB = jwt.sign({ id: adminB.id, email: adminB.email, name: adminB.name, role: 'SCHOOL_ADMIN', schoolId: schoolB.id, secondaryRoles: [] }, process.env.JWT_SECRET as string, { expiresIn: '1h' });
  const ownerToken = jwt.sign({ id: owner.id, email: owner.email, name: owner.name, role: 'SUPER_ADMIN', secondaryRoles: [] }, process.env.JWT_SECRET as string, { expiresIn: '1h' });

  try {
    // 1. Overlapping periods rejected (400)
    const overlapRes = await requestJson(port, 'POST', '/api/academic-calendar/setup', {
      schoolType: 'Secondary',
      yearName: '2026',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      periods: [
        { name: 'Term 1', periodType: 'Term', startDate: '2026-01-13', endDate: '2026-04-20' },
        { name: 'Term 2', periodType: 'Term', startDate: '2026-04-15', endDate: '2026-08-07' }
      ]
    }, tokenA);
    assert.strictEqual(overlapRes.status, 400);

    // 2. Valid setup creates Year (Current) + 3 Periods (Period 1 Active/Current, others Upcoming) + BillingCycles
    const setupRes = await requestJson(port, 'POST', '/api/academic-calendar/setup', {
      schoolType: 'Secondary',
      calendarTemplate: 'zim_govt_3_terms',
      yearName: '2026',
      startDate: '2026-01-13',
      endDate: '2026-12-05',
      billingModel: 'Per Term/Semester',
      promotionModel: 'Per Year',
      periods: [
        { name: 'Term 1', periodType: 'Term', startDate: '2026-01-13', endDate: '2026-04-09' },
        { name: 'Term 2', periodType: 'Term', startDate: '2026-05-12', endDate: '2026-08-07' },
        { name: 'Term 3', periodType: 'Term', startDate: '2026-09-08', endDate: '2026-12-05' }
      ]
    }, tokenA);
    assert.strictEqual(setupRes.status, 201, `Setup failed: ${JSON.stringify(setupRes.data)}`);
    const term1Id = setupRes.data.periods[0].id;
    const term2Id = setupRes.data.periods[1].id;

    // 3. Cross-school isolation: School B cannot edit School A's period
    const crossSchoolRes = await requestJson(port, 'PUT', `/api/academic-calendar/periods/${term2Id}`, {
      name: 'Hacked Term'
    }, tokenB);
    assert.strictEqual(crossSchoolRes.status, 404);

    // 4. Closed period CANNOT be edited (403)
    await prisma.academicPeriod.update({ where: { id: term1Id }, data: { status: 'Closed' } });
    const editClosed = await requestJson(port, 'PUT', `/api/academic-calendar/periods/${term1Id}`, {
      name: 'Edited Closed Term'
    }, tokenA);
    assert.strictEqual(editClosed.status, 403);
    assert.strictEqual(editClosed.data.code, 'PERIOD_CLOSED_LOCKED');

    // 5. Add first student -> School Admin CANNOT change billingModel without Super Admin approval (403)
    await prisma.student.create({
      data: { studentId: `CAL-${stamp}`, name: 'Student A', email: `stua.${stamp}@school.zw`, userId: stuUserA.id, schoolId: schoolA.id }
    });
    const adminModelChange = await requestJson(port, 'PATCH', '/api/academic-calendar/settings', {
      billingModel: 'Per Month'
    }, tokenA);
    assert.strictEqual(adminModelChange.status, 403);
    assert.strictEqual(adminModelChange.data.code, 'MODEL_LOCKED_AFTER_STUDENTS');

    // Super Admin CAN approve/change billingModel (200)
    const superModelChange = await requestJson(port, 'PATCH', '/api/academic-calendar/settings', {
      schoolId: schoolA.id,
      billingModel: 'Per Month'
    }, ownerToken);
    assert.strictEqual(superModelChange.status, 200);

    console.log('PASS: All Part 2 Module 1 Academic Calendar tests passed!');
  } finally {
    await prisma.auditLog.deleteMany({ where: { schoolId: { in: [schoolA.id, schoolB.id] } } }).catch(() => {});
    await prisma.billingCycle.deleteMany({ where: { schoolId: { in: [schoolA.id, schoolB.id] } } }).catch(() => {});
    await prisma.academicPeriod.deleteMany({ where: { schoolId: { in: [schoolA.id, schoolB.id] } } }).catch(() => {});
    await prisma.academicYear.deleteMany({ where: { schoolId: { in: [schoolA.id, schoolB.id] } } }).catch(() => {});
    await prisma.schoolSetting.deleteMany({ where: { schoolId: { in: [schoolA.id, schoolB.id] } } }).catch(() => {});
    await prisma.student.deleteMany({ where: { schoolId: { in: [schoolA.id, schoolB.id] } } }).catch(() => {});
    await prisma.user.deleteMany({ where: { schoolId: { in: [schoolA.id, schoolB.id] } } }).catch(() => {});
    await prisma.school.deleteMany({ where: { id: { in: [schoolA.id, schoolB.id] } } }).catch(() => {});
    server.close();
    await prisma.$disconnect();
  }
}

runPart2Step1Tests().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});

