import assert from 'assert';
import express from 'express';
import http from 'http';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma';
import schoolInvitesRouter from '../api/school-invites';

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

async function runStep7Tests() {
  console.log('Running Step 7 Teacher & Parent Invites Security Tests...');

  const app = express();
  app.use(express.json());
  app.use('/api/school-invites', schoolInvitesRouter);

  const server = await new Promise<http.Server>(resolve => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = (server.address() as any).port;

  const stamp = Date.now();
  const limitPlan = await prisma.plan.create({
    data: {
      name: `TinyPlan_${stamp}`,
      price: 19,
      priceMonthly: 19,
      maxTeachers: 1,
      maxStudents: 50,
      features: []
    }
  });

  const school = await prisma.school.create({
    data: {
      code: `AX-I${String(stamp).slice(-5)}`,
      name: `Invite Test School ${stamp}`,
      slug: `inv-${stamp}`,
      subdomain: `inv-${stamp}`,
      email: `inv.${stamp}@school.zw`,
      type: 'secondary',
      status: 'Active',
      planId: limitPlan.id
    }
  });

  const [adminUser, stuUserA, stuUserB] = await Promise.all([
    prisma.user.create({
      data: {
        email: `sadmin.${stamp}@school.zw`,
        password: 'hashed_password_placeholder',
        name: 'School Admin',
        role: 'SCHOOL_ADMIN',
        status: 'Active',
        schoolId: school.id
      }
    }),
    prisma.user.create({
      data: {
        email: `stua.${stamp}@school.zw`,
        password: 'hashed_password_placeholder',
        name: 'Student A',
        role: 'STUDENT',
        status: 'Active',
        schoolId: school.id
      }
    }),
    prisma.user.create({
      data: {
        email: `stub.${stamp}@school.zw`,
        password: 'hashed_password_placeholder',
        name: 'Student B',
        role: 'STUDENT',
        status: 'Active',
        schoolId: school.id
      }
    })
  ]);

  const [studentA, studentB] = await Promise.all([
    prisma.student.create({
      data: {
        studentId: `STU-A-${stamp}`,
        name: 'Student A',
        email: `stua.${stamp}@school.zw`,
        userId: stuUserA.id,
        schoolId: school.id
      }
    }),
    prisma.student.create({
      data: {
        studentId: `STU-B-${stamp}`,
        name: 'Student B',
        email: `stub.${stamp}@school.zw`,
        userId: stuUserB.id,
        schoolId: school.id
      }
    })
  ]);

  const adminToken = jwt.sign(
    { id: adminUser.id, email: adminUser.email, name: adminUser.name, role: 'SCHOOL_ADMIN', schoolId: school.id, secondaryRoles: [] },
    process.env.JWT_SECRET as string,
    { expiresIn: '1h' }
  );

  try {
    // 1. School Admin CANNOT invite another School Admin
    const adminDup = await requestJson(port, 'POST', '/api/school-invites/staff', {
      fullName: 'Second Admin',
      email: `admin2.${stamp}@school.zw`,
      role: 'SCHOOL_ADMIN'
    }, adminToken);
    assert.strictEqual(adminDup.status, 403);
    assert.strictEqual(adminDup.data.code, 'ROLE_FORBIDDEN');

    // 2. Invite Teacher #1 succeeds (plan limit = 1)
    const t1 = await requestJson(port, 'POST', '/api/school-invites/staff', {
      fullName: 'Teacher One',
      email: `t1.${stamp}@school.zw`,
      role: 'TEACHER'
    }, adminToken);
    assert.strictEqual(t1.status, 201, `Expected 201, got ${t1.status}: ${JSON.stringify(t1.data)}`);

    // 3. Invite Teacher #2 fails with "Teacher limit reached, upgrade plan"
    const t2 = await requestJson(port, 'POST', '/api/school-invites/staff', {
      fullName: 'Teacher Two',
      email: `t2.${stamp}@school.zw`,
      role: 'TEACHER'
    }, adminToken);
    assert.strictEqual(t2.status, 403);
    assert.strictEqual(t2.data.error, 'Teacher limit reached, upgrade plan');

    // 4. Teacher CANNOT invite anyone
    const teacherUser = await prisma.user.findUnique({ where: { email: `t1.${stamp}@school.zw` } });
    assert(teacherUser);
    await prisma.user.update({ where: { id: teacherUser.id }, data: { status: 'Active' } });
    const teacherToken = jwt.sign(
      { id: teacherUser.id, email: teacherUser.email, name: teacherUser.name, role: 'TEACHER', schoolId: school.id, secondaryRoles: [] },
      process.env.JWT_SECRET as string,
      { expiresIn: '1h' }
    );
    const teacherTryInvite = await requestJson(port, 'POST', '/api/school-invites/staff', {
      fullName: 'Unauthorized Invite',
      email: `unauth.${stamp}@school.zw`,
      role: 'TEACHER'
    }, teacherToken);
    assert.strictEqual(teacherTryInvite.status, 403);

    // 5. Invite Parent linked to Student A
    const pRes = await requestJson(port, 'POST', '/api/school-invites/parent', {
      studentId: studentA.id,
      fullName: 'Parent A',
      email: `parenta.${stamp}@school.zw`,
      phone: '+263771234000'
    }, adminToken);
    assert.strictEqual(pRes.status, 201);

    const parentUser = await prisma.user.findUnique({ where: { email: `parenta.${stamp}@school.zw` } });
    assert(parentUser);
    await prisma.user.update({ where: { id: parentUser.id }, data: { status: 'Active' } });
    const parentToken = jwt.sign(
      { id: parentUser.id, email: parentUser.email, name: parentUser.name, role: 'PARENT', schoolId: school.id, linkedStudentId: studentA.id, secondaryRoles: [] },
      process.env.JWT_SECRET as string,
      { expiresIn: '1h' }
    );

    // 6. Parent CAN view Student A, but changing URL to Student B returns 403 "Not authorized"
    const okChild = await requestJson(port, 'GET', `/api/school-invites/parent/student/${studentA.id}`, undefined, parentToken);
    assert.strictEqual(okChild.status, 200);
    const otherChild = await requestJson(port, 'GET', `/api/school-invites/parent/student/${studentB.id}`, undefined, parentToken);
    assert.strictEqual(otherChild.status, 403);
    assert.strictEqual(otherChild.data.error, 'Not authorized');

    console.log('PASS: All Step 7 Teacher & Parent Invites security tests passed!');
  } finally {
    await prisma.notificationQueue.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.auditLog.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.invite.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    const pIds = (await prisma.parent.findMany({ where: { user: { schoolId: school.id } }, select: { id: true } })).map(p => p.id);
    if (pIds.length) {
      await prisma.parentStudent.deleteMany({ where: { parentId: { in: pIds } } }).catch(() => {});
      await prisma.parent.deleteMany({ where: { id: { in: pIds } } }).catch(() => {});
    }
    await prisma.student.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.user.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.school.delete({ where: { id: school.id } }).catch(() => {});
    await prisma.plan.delete({ where: { id: limitPlan.id } }).catch(() => {});
    server.close();
    await prisma.$disconnect();
  }
}

runStep7Tests().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});

