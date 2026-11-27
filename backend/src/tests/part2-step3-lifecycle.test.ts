import assert from 'assert';
import express from 'express';
import http from 'http';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma';
import studentLifecycleRouter from '../api/student-lifecycle';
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

async function runPart2Step3Tests() {
  console.log('Running Part 2 Module 3 — Transfer, Promotion, Graduation & Alumni Security Tests...');

  const app = express();
  app.use(express.json());
  app.use('/api/student-lifecycle', studentLifecycleRouter);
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
      code: `AX-L${String(stamp).slice(-5)}`,
      name: `Lifecycle School ${stamp}`,
      slug: `lc-${stamp}`,
      subdomain: `lc-${stamp}`,
      email: `lc.${stamp}@school.zw`,
      type: 'secondary',
      status: 'Active',
      planId: plan.id
    }
  });

  const [admin, stuUser] = await Promise.all([
    prisma.user.create({ data: { email: `ladm.${stamp}@school.zw`, password: 'hash', name: 'Admin', role: 'SCHOOL_ADMIN', status: 'Active', schoolId: school.id } }),
    prisma.user.create({ data: { email: `lstu.${stamp}@school.zw`, password: 'hash', name: 'Tinashe Dube', role: 'STUDENT', status: 'Active', schoolId: school.id } })
  ]);

  const adminToken = jwt.sign({ id: admin.id, email: admin.email, name: admin.name, role: 'SCHOOL_ADMIN', schoolId: school.id, secondaryRoles: [] }, process.env.JWT_SECRET as string, { expiresIn: '1h' });

  const [yr2026, yr2027] = await Promise.all([
    prisma.academicYear.create({ data: { schoolId: school.id, name: '2026', startDate: new Date('2026-01-13'), endDate: new Date('2026-12-05'), status: 'Current', isCurrent: true } }),
    prisma.academicYear.create({ data: { schoolId: school.id, name: '2027', startDate: new Date('2027-01-12'), endDate: new Date('2027-12-04'), status: 'Upcoming', isCurrent: false } })
  ]);

  const [f1a, f1b] = await Promise.all([
    prisma.schoolClass.create({ data: { schoolId: school.id, academicYearId: yr2026.id, name: 'Form 1A', level: 'Form 1', formLevel: 1, programId: 'ZIMSEC' } }),
    prisma.schoolClass.create({ data: { schoolId: school.id, academicYearId: yr2026.id, name: 'Form 1B', level: 'Form 1', formLevel: 1, programId: 'ZIMSEC' } })
  ]);

  const originalAdmNo = `STK-${String(stamp).slice(-4)}`;
  const student = await prisma.student.create({
    data: { schoolId: school.id, studentId: originalAdmNo, name: 'Tinashe Dube', email: `lstu.${stamp}@school.zw`, userId: stuUser.id, classId: f1a.id }
  });
  await prisma.enrolment.create({
    data: { studentId: student.id, schoolId: school.id, academicYearId: yr2026.id, classId: f1a.id, programId: 'ZIMSEC', status: 'Active' }
  });

  try {
    // 1. Transfer same year -> closes old enrolment, creates new one, NEVER edits or duplicates student
    const trRes = await requestJson(port, 'POST', '/api/student-lifecycle/transfer', {
      studentId: student.id,
      toClassId: f1b.id,
      reason: 'Class Balancing'
    }, adminToken);
    assert.strictEqual(trRes.status, 200);
    assert.strictEqual(trRes.data.admissionNumber, originalAdmNo);

    // 2. Bulk promotion BLOCKED when 2027 classes do not exist
    const blockedPromo = await requestJson(port, 'POST', '/api/student-lifecycle/promote-bulk', {
      fromYearId: yr2026.id,
      toYearId: yr2027.id,
      decisions: [{ studentId: student.id, action: 'Promote', toClassId: 'missing' }]
    }, adminToken);
    assert.strictEqual(blockedPromo.status, 400);
    assert.strictEqual(blockedPromo.data.code, 'NEXT_YEAR_CLASSES_MISSING');

    // 3. Create 2027 class -> Bulk promotion succeeds, admission number unchanged, student count still 1
    const f2a = await prisma.schoolClass.create({ data: { schoolId: school.id, academicYearId: yr2027.id, name: 'Form 2A', level: 'Form 2', formLevel: 2, programId: 'ZIMSEC' } });
    const okPromo = await requestJson(port, 'POST', '/api/student-lifecycle/promote-bulk', {
      fromYearId: yr2026.id,
      toYearId: yr2027.id,
      decisions: [{ studentId: student.id, action: 'Promote', toClassId: f2a.id }],
      closeOldYear: true
    }, adminToken);
    assert.strictEqual(okPromo.status, 200, `Promo failed: ${JSON.stringify(okPromo.data)}`);
    assert.strictEqual(await prisma.student.count({ where: { schoolId: school.id } }), 1);
    const stuAfter = await prisma.student.findUnique({ where: { id: student.id } });
    assert.strictEqual(stuAfter?.studentId, originalAdmNo);

    // 4. Graduate -> student login deactivated, AlumniProfile + ALUMNI user created, Alumni cannot view current students
    const gradRes = await requestJson(port, 'POST', '/api/student-lifecycle/graduate', {
      studentId: student.id,
      graduationYear: '2027'
    }, adminToken);
    assert.strictEqual(gradRes.status, 200);

    const oldStudentUser = await prisma.user.findUnique({ where: { id: stuUser.id } });
    assert.strictEqual(oldStudentUser?.status, 'Deactivated');
    assert.strictEqual(oldStudentUser?.isLocked, true);

    const alumniUser = await prisma.user.findFirst({ where: { schoolId: school.id, role: 'ALUMNI' } });
    assert(alumniUser, 'Expected ALUMNI user to be created');
    await prisma.user.update({ where: { id: alumniUser.id }, data: { status: 'Active' } });
    const alumniToken = jwt.sign({ id: alumniUser.id, email: alumniUser.email, name: alumniUser.name, role: 'ALUMNI', schoolId: school.id, secondaryRoles: [] }, process.env.JWT_SECRET as string, { expiresIn: '1h' });

    const alumniMe = await requestJson(port, 'GET', '/api/student-lifecycle/alumni/me', undefined, alumniToken);
    assert.strictEqual(alumniMe.status, 200);
    assert.strictEqual(alumniMe.data.profile.graduationYear, '2027');

    // Alumni CANNOT access current students list (403)
    const alumniBlocked = await requestJson(port, 'GET', '/api/enrolments/students', undefined, alumniToken);
    assert.strictEqual(alumniBlocked.status, 403);

    console.log('PASS: All Part 2 Module 3 Transfer, Promotion, Graduation & Alumni tests passed!');
  } finally {
    await prisma.notificationQueue.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.auditLog.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.invite.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.alumniProfile.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.enrolment.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.student.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.schoolClass.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.academicYear.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.user.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.school.delete({ where: { id: school.id } }).catch(() => {});
    server.close();
    await prisma.$disconnect();
  }
}

runPart2Step3Tests().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});

