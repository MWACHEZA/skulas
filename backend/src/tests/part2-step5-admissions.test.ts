import assert from 'assert';
import express from 'express';
import http from 'http';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma';
import admissionsRouter from '../api/admissions';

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

async function runPart2Step5Tests() {
  console.log('Running Part 2 Module 5 — Admissions Security & Atomic Enrolment Tests...');

  const app = express();
  app.use(express.json());
  app.use('/api/admissions', admissionsRouter);

  const server = await new Promise<http.Server>(resolve => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = (server.address() as any).port;

  const plan = await prisma.plan.findFirst();
  assert(plan);

  const stamp = Date.now();
  const school = await prisma.school.create({
    data: {
      code: `AX-A${String(stamp).slice(-5)}`,
      name: `Admissions School ${stamp}`,
      slug: `adm-${stamp}`,
      subdomain: `adm-${stamp}`,
      email: `adm.${stamp}@school.zw`,
      type: 'secondary',
      status: 'Active',
      planId: plan.id
    }
  });
  const admin = await prisma.user.create({
    data: { email: `aadm.${stamp}@school.zw`, password: 'hash', name: 'Adm Admin', role: 'SCHOOL_ADMIN', status: 'Active', schoolId: school.id }
  });
  const adminToken = jwt.sign({ id: admin.id, email: admin.email, name: admin.name, role: 'SCHOOL_ADMIN', schoolId: school.id, secondaryRoles: [] }, process.env.JWT_SECRET as string, { expiresIn: '1h' });

  const yr = await prisma.academicYear.create({
    data: { schoolId: school.id, name: '2027', startDate: new Date('2027-01-12'), endDate: new Date('2027-12-04'), status: 'Upcoming', isCurrent: false }
  });
  const cls = await prisma.schoolClass.create({
    data: { schoolId: school.id, academicYearId: yr.id, name: 'Form 1A', level: 'Form 1', formLevel: 1, programId: 'ZIMSEC' }
  });
  await prisma.admissionSetting.create({
    data: { schoolId: school.id, academicYearId: yr.id, isOpen: true, applicationFee: 0, requiresExam: true, passMark: 60 }
  });

  const parentPhone = `+26377${String(stamp).slice(-7)}`;
  const parentEmail = `aparent.${stamp}@mail.zw`;

  try {
    // 1. Public Apply (NO LOGIN) -> creates AdmissionApplication ONLY; 0 Students created!
    const applyRes = await requestJson(port, 'POST', `/api/admissions/public/${school.code}/apply`, {
      academicYearId: yr.id,
      classAppliedFor: 'Form 1',
      childFirstName: 'Chipo',
      childSurname: 'Moyo',
      parentName: 'Mrs Moyo',
      parentPhone,
      parentEmail
    });
    assert.strictEqual(applyRes.status, 201, `Apply failed: ${JSON.stringify(applyRes.data)}`);
    assert.strictEqual(await prisma.student.count({ where: { schoolId: school.id } }), 0, 'Parent apply must NEVER create a Student');
    const appId = applyRes.data.application.id;
    const appNo = applyRes.data.applicationNumber;

    // 2. Duplicate application blocked (409)
    const dupRes = await requestJson(port, 'POST', `/api/admissions/public/${school.code}/apply`, {
      academicYearId: yr.id,
      classAppliedFor: 'Form 1',
      childFirstName: 'Chipo',
      childSurname: 'Moyo',
      parentName: 'Mrs Moyo',
      parentPhone,
      parentEmail
    });
    assert.strictEqual(dupRes.status, 409);

    // 3. School records exam (Pass) & Offers Place ($100 acceptance fee)
    const examRes = await requestJson(port, 'PATCH', `/api/admissions/applications/${appId}/action`, { action: 'Record Exam', examScore: 82 }, adminToken);
    assert.strictEqual(examRes.data.application.examResult, 'Pass');
    const offerRes = await requestJson(port, 'PATCH', `/api/admissions/applications/${appId}/action`, { action: 'Offer Place', acceptanceFeeAmount: 100 }, adminToken);
    assert.strictEqual(offerRes.data.application.status, 'Offered Place');

    // 4. Parent accepts offer & submits Acceptance Fee proof (NO LOGIN) -> STILL 0 Students!
    const acceptRes = await requestJson(port, 'POST', '/api/admissions/public/respond-offer', {
      applicationNumber: appNo,
      parentPhone,
      decision: 'Accept',
      method: 'EcoCash',
      transactionCode: `EC-ACC-${stamp}`
    });
    assert.strictEqual(acceptRes.status, 200);
    assert.strictEqual(await prisma.student.count({ where: { schoolId: school.id } }), 0, 'Student must NOT exist before acceptance fee is verified');
    const paymentId = acceptRes.data.payment.id;

    // 5. School verifies Acceptance Fee -> Student + Enrolment + Invited Student & Parent created atomically!
    const verifyRes = await requestJson(port, 'POST', `/api/admissions/payments/${paymentId}/verify`, {
      decision: 'Approve',
      classId: cls.id
    }, adminToken);
    assert.strictEqual(verifyRes.status, 200, `Verify failed: ${JSON.stringify(verifyRes.data)}`);
    assert.strictEqual(verifyRes.data.application.status, 'Enrolled');
    assert(verifyRes.data.student.studentId, 'Expected auto-generated admission number');
    assert.strictEqual(await prisma.student.count({ where: { schoolId: school.id } }), 1);

    console.log('PASS: All Part 2 Module 5 Admissions security & enrolment tests passed!');
  } finally {
    await prisma.notificationQueue.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.auditLog.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.invite.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    const pIds = (await prisma.parent.findMany({ where: { user: { schoolId: school.id } }, select: { id: true } })).map(p => p.id);
    if (pIds.length) {
      await prisma.parentStudent.deleteMany({ where: { parentId: { in: pIds } } }).catch(() => {});
      await prisma.parent.deleteMany({ where: { id: { in: pIds } } }).catch(() => {});
    }
    await prisma.enrolment.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.student.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.admissionPayment.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.admissionApplication.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.admissionSetting.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.schoolClass.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.academicYear.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.user.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.school.delete({ where: { id: school.id } }).catch(() => {});
    server.close();
    await prisma.$disconnect();
  }
}

runPart2Step5Tests().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});

