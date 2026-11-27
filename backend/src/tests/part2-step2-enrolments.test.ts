import assert from 'assert';
import express from 'express';
import http from 'http';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma';
import enrolmentsRouter from '../api/enrolments';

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

async function runPart2Step2Tests() {
  console.log('Running Part 2 Module 2 — Classes, Students & Enrolments Tests...');

  const app = express();
  app.use(express.json());
  app.use('/api/enrolments', enrolmentsRouter);

  const server = await new Promise<http.Server>(resolve => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = (server.address() as any).port;

  const plan = await prisma.plan.findFirst();
  assert(plan);

  const stamp = Date.now();
  const school = await prisma.school.create({
    data: {
      code: `AX-E${String(stamp).slice(-5)}`,
      name: `Enrolment School ${stamp}`,
      slug: `enr-${stamp}`,
      subdomain: `enr-${stamp}`,
      email: `enr.${stamp}@school.zw`,
      type: 'secondary',
      status: 'Active',
      planId: plan.id
    }
  });
  const admin = await prisma.user.create({
    data: { email: `eadm.${stamp}@school.zw`, password: 'hash', name: 'Enrol Admin', role: 'SCHOOL_ADMIN', status: 'Active', schoolId: school.id }
  });
  const token = jwt.sign({ id: admin.id, email: admin.email, name: admin.name, role: 'SCHOOL_ADMIN', schoolId: school.id, secondaryRoles: [] }, process.env.JWT_SECRET as string, { expiresIn: '1h' });

  try {
    // 1. Creating a class BEFORE Academic Calendar is set MUST be blocked
    const blockedCls = await requestJson(port, 'POST', '/api/enrolments/classes', {
      name: 'Form 1A',
      formLevel: 1,
      programId: 'ZIMSEC'
    }, token);
    assert.strictEqual(blockedCls.status, 400);
    assert.strictEqual(blockedCls.data.code, 'CALENDAR_REQUIRED');

    // Configure calendar
    const yr = await prisma.academicYear.create({
      data: { schoolId: school.id, name: '2026', startDate: new Date('2026-01-13'), endDate: new Date('2026-12-05'), status: 'Current', isCurrent: true }
    });
    const [p1, p2] = await Promise.all([
      prisma.academicPeriod.create({ data: { academicYearId: yr.id, schoolId: school.id, name: 'Sem 1', periodType: 'Semester', periodNumber: 1, startDate: new Date('2026-02-02'), endDate: new Date('2026-06-12'), isCurrent: true, status: 'Active' } }),
      prisma.academicPeriod.create({ data: { academicYearId: yr.id, schoolId: school.id, name: 'Sem 2', periodType: 'Semester', periodNumber: 2, startDate: new Date('2026-08-03'), endDate: new Date('2026-11-20'), isCurrent: false, status: 'Upcoming' } })
    ]);
    await prisma.schoolSetting.create({ data: { schoolId: school.id, calendarCompleted: true } });

    // 2. Create class with capacity = 1
    const clsRes = await requestJson(port, 'POST', '/api/enrolments/classes', {
      name: 'Form 1A',
      formLevel: 1,
      programId: 'ZIMSEC',
      capacity: 1
    }, token);
    assert.strictEqual(clsRes.status, 201);
    const classId = clsRes.data.schoolClass.id;

    // 3. Enrol permanent student + initial Active enrolment
    const stuRes = await requestJson(port, 'POST', '/api/enrolments/students', {
      firstName: 'Tendai',
      lastName: 'Moyo',
      classId,
      admissionNumber: `STK-${String(stamp).slice(-4)}`
    }, token);
    assert.strictEqual(stuRes.status, 201, `Enrol failed: ${JSON.stringify(stuRes.data)}`);
    assert.strictEqual(stuRes.data.enrolment.status, 'Active');
    const studentId = stuRes.data.student.id;

    // 4. Capacity enforcement blocks 2nd student in capacity=1 class
    const capFail = await requestJson(port, 'POST', '/api/enrolments/students', {
      firstName: 'Rudo',
      lastName: 'Ncube',
      classId
    }, token);
    assert.strictEqual(capFail.status, 400);

    // 5. Tertiary module enrolment + repeat ONLY the failed module in Sem 2
    const modRes = await requestJson(port, 'POST', '/api/enrolments/modules', {
      studentId,
      academicPeriodId: p1.id,
      moduleCode: 'CS101',
      moduleName: 'Intro to Programming'
    }, token);
    assert.strictEqual(modRes.status, 201);

    const repeatRes = await requestJson(port, 'POST', `/api/enrolments/modules/${modRes.data.moduleEnrolment.id}/repeat`, {
      nextAcademicPeriodId: p2.id
    }, token);
    assert.strictEqual(repeatRes.status, 201);
    assert.strictEqual(repeatRes.data.repeatedModule.status, 'Repeat');
    assert.strictEqual(repeatRes.data.repeatedModule.academicPeriodId, p2.id);

    console.log('PASS: All Part 2 Module 2 Classes, Students & Enrolments tests passed!');
  } finally {
    await prisma.auditLog.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.moduleEnrolment.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.enrolment.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.student.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.schoolClass.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.academicPeriod.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.academicYear.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.schoolSetting.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.user.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.school.delete({ where: { id: school.id } }).catch(() => {});
    server.close();
    await prisma.$disconnect();
  }
}

runPart2Step2Tests().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});

