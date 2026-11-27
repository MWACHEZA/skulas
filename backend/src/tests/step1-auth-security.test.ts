import assert from 'assert';
import bcrypt from 'bcryptjs';
import express from 'express';
import http from 'http';
import prisma from '../lib/prisma';
import authRouter from '../api/auth';

function requestJson(port: number, method: string, path: string, body?: any): Promise<{ status: number; data: any }> {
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

async function runStep1SecurityTests() {
  console.log('Running Step 1 Auth & Multi-Tenant Security Tests...');

  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRouter);

  const server = await new Promise<http.Server>(resolve => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = (server.address() as any).port;

  const school = await prisma.school.findFirst();
  assert(school, 'Expected at least one seeded school');

  const passwordPlain = 'TestPass123!';
  const passwordHash = await bcrypt.hash(passwordPlain, 10);
  const stamp = Date.now();

  const teacherEmail = `step1.teacher.${stamp}@acadex.test`;
  const orphanEmail = `step1.orphan.${stamp}@acadex.test`;
  const invitedEmail = `step1.invited.${stamp}@acadex.test`;
  const lockEmail = `step1.lock.${stamp}@acadex.test`;
  const superEmail = `step1.super.${stamp}@acadex.test`;

  const createdUserIds: string[] = [];

  try {
    const [teacher, orphan, invited, lockUser, superUser] = await Promise.all([
      prisma.user.create({
        data: {
          email: teacherEmail,
          password: passwordHash,
          name: 'Step1 Teacher',
          role: 'TEACHER',
          status: 'Active',
          schoolId: school.id,
          emailVerifiedAt: new Date()
        }
      }),
      prisma.user.create({
        data: {
          email: orphanEmail,
          password: passwordHash,
          name: 'Orphan Teacher',
          role: 'TEACHER',
          status: 'Active',
          schoolId: null,
          emailVerifiedAt: new Date()
        }
      }),
      prisma.user.create({
        data: {
          email: invitedEmail,
          password: passwordHash,
          name: 'Invited Teacher',
          role: 'TEACHER',
          status: 'Invited',
          schoolId: school.id
        }
      }),
      prisma.user.create({
        data: {
          email: lockEmail,
          password: passwordHash,
          name: 'Lockout Test User',
          role: 'TEACHER',
          status: 'Active',
          schoolId: school.id,
          emailVerifiedAt: new Date()
        }
      }),
      prisma.user.create({
        data: {
          email: superEmail,
          password: passwordHash,
          name: 'Step1 Super Admin',
          role: 'SUPER_ADMIN',
          superAdminRole: 'Owner',
          status: 'Active',
          schoolId: null,
          emailVerifiedAt: new Date()
        }
      })
    ]);

    createdUserIds.push(teacher.id, orphan.id, invited.id, lockUser.id, superUser.id);

    // 1. Public school sign-up is disabled
    const regRes = await requestJson(port, 'POST', '/api/auth/register', {
      name: 'Fake School',
      email: `fake.${stamp}@school.test`,
      password: passwordPlain
    });
    assert.strictEqual(regRes.status, 403, `Expected 403 on public /register, got ${regRes.status}`);
    assert.strictEqual(regRes.data.code, 'SELF_SIGNUP_DISABLED');

    // 2. Teacher cannot log in on Super Admin portal
    const teacherOnSuper = await requestJson(port, 'POST', '/api/auth/login', {
      email: teacherEmail,
      password: passwordPlain,
      schoolCode: school.code,
      portal: 'super_admin'
    });
    assert.strictEqual(teacherOnSuper.status, 403, `Expected 403 for teacher on super_admin portal, got ${teacherOnSuper.status}`);
    assert.strictEqual(teacherOnSuper.data.code, 'PORTAL_MISMATCH');

    // 3. Super Admin cannot log in on school portal
    const superOnSchool = await requestJson(port, 'POST', '/api/auth/login', {
      email: superEmail,
      password: passwordPlain,
      portal: 'school'
    });
    assert.strictEqual(superOnSchool.status, 403, `Expected 403 for super_admin on school portal, got ${superOnSchool.status}`);
    assert.strictEqual(superOnSchool.data.code, 'PORTAL_MISMATCH');

    // 4. Super Admin CAN log in on super_admin portal
    const superOk = await requestJson(port, 'POST', '/api/auth/login', {
      email: superEmail,
      password: passwordPlain,
      portal: 'super_admin'
    });
    assert.strictEqual(superOk.status, 200, `Expected 200 for super_admin login, got ${superOk.status}: ${JSON.stringify(superOk.data)}`);
    assert(superOk.data.token, 'Expected JWT token');

    // 5. Non-Super Admin with schoolId = NULL is blocked
    const orphanRes = await requestJson(port, 'POST', '/api/auth/login', {
      email: orphanEmail,
      password: passwordPlain,
      schoolCode: school.code,
      portal: 'school'
    });
    assert.strictEqual(orphanRes.status, 403, `Expected 403 for missing schoolId, got ${orphanRes.status}`);
    assert.strictEqual(orphanRes.data.code, 'MISSING_SCHOOL_ID');

    // 6. Invited user sees "Check your email for invite link or Resend Invite"
    const invitedRes = await requestJson(port, 'POST', '/api/auth/login', {
      email: invitedEmail,
      password: passwordPlain,
      schoolCode: school.code,
      portal: 'school'
    });
    assert.strictEqual(invitedRes.status, 403, `Expected 403 for invited user, got ${invitedRes.status}`);
    assert.strictEqual(invitedRes.data.code, 'ACCOUNT_INVITED');

    // 7. 5 wrong passwords in 10 minutes locks the account for 30 minutes
    let lockedStatus = 0;
    for (let i = 1; i <= 5; i++) {
      const failRes = await requestJson(port, 'POST', '/api/auth/login', {
        email: lockEmail,
        password: 'WrongPassword1!',
        schoolCode: school.code,
        portal: 'school'
      });
      lockedStatus = failRes.status;
    }
    assert.strictEqual(lockedStatus, 429, `Expected 429 on 5th wrong password, got ${lockedStatus}`);

    const lockedUserDb = await prisma.user.findUnique({ where: { id: lockUser.id }, select: { lockedUntil: true } });
    assert(lockedUserDb?.lockedUntil && lockedUserDb.lockedUntil > new Date(), 'Expected lockedUntil to be set in future');

    const historyCount = await prisma.loginHistory.count({ where: { userId: lockUser.id, success: false } });
    assert(historyCount >= 5, `Expected >= 5 failed LoginHistory rows, got ${historyCount}`);

    console.log('PASS: All 7 Step 1 security & login tests passed!');
  } finally {
    await prisma.loginHistory.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => {});
    await prisma.userSession.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => {});
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
    server.close();
    await prisma.$disconnect();
  }
}

runStep1SecurityTests().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});

