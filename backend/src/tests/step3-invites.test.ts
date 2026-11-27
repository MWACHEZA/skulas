import assert from 'assert';
import crypto from 'crypto';
import express from 'express';
import http from 'http';
import prisma from '../lib/prisma';
import invitesRouter from '../api/invites';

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

async function runStep3Tests() {
  console.log('Running Step 3 Invite & Accept-Invite Security Tests...');

  const app = express();
  app.use(express.json());
  app.use('/api/invites', invitesRouter);

  const server = await new Promise<http.Server>(resolve => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = (server.address() as any).port;

  const school = await prisma.school.findFirst();
  assert(school, 'Expected at least one school');

  const stamp = Date.now();
  const email = `invitee.${stamp}@acadex.test`;
  const validToken = crypto.randomBytes(16).toString('hex');
  const expiredToken = crypto.randomBytes(16).toString('hex');

  let userId = '';
  const inviteIds: string[] = [];

  try {
    const user = await prisma.user.create({
      data: {
        email,
        password: 'INVITED_PENDING_LOCKED',
        name: 'Invited School Admin',
        role: 'SCHOOL_ADMIN',
        status: 'Invited',
        schoolId: school.id
      }
    });
    userId = user.id;

    const validInvite = await prisma.invite.create({
      data: {
        schoolId: school.id,
        email,
        role: 'SCHOOL_ADMIN',
        token: validToken,
        status: 'Pending',
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        createdBy: 'TEST'
      }
    });
    const expiredInvite = await prisma.invite.create({
      data: {
        schoolId: school.id,
        email,
        role: 'SCHOOL_ADMIN',
        token: expiredToken,
        status: 'Pending',
        expiresAt: new Date(Date.now() - 60 * 1000),
        createdBy: 'TEST'
      }
    });
    inviteIds.push(validInvite.id, expiredInvite.id);

    // 1. Expired invite fails with exact message
    const expRes = await requestJson(port, 'GET', `/api/invites/verify?token=${expiredToken}`);
    assert.strictEqual(expRes.status, 410);
    assert.strictEqual(expRes.data.error, 'Link expired, contact ACADEX support');

    // 2. Weak password fails
    const weakRes = await requestJson(port, 'POST', '/api/invites/accept', {
      token: validToken,
      password: 'weakpassword'
    });
    assert.strictEqual(weakRes.status, 400);
    assert.strictEqual(weakRes.data.code, 'WEAK_PASSWORD');

    // 3. Valid invite accepts & activates user
    const okRes = await requestJson(port, 'POST', '/api/invites/accept', {
      token: validToken,
      password: 'ValidPassword1'
    });
    assert.strictEqual(okRes.status, 200, `Expected 200, got ${okRes.status}: ${JSON.stringify(okRes.data)}`);
    assert.strictEqual(okRes.data.showOnboarding, true);

    const updatedUser = await prisma.user.findUnique({ where: { id: userId } });
    assert.strictEqual(updatedUser?.status, 'Active');
    assert(updatedUser?.emailVerifiedAt, 'Expected emailVerifiedAt to be set');

    // 4. Reusing the same invite fails
    const reuseRes = await requestJson(port, 'POST', '/api/invites/accept', {
      token: validToken,
      password: 'AnotherPassword2'
    });
    assert.strictEqual(reuseRes.status, 410);
    assert.strictEqual(reuseRes.data.error, 'Link already used, login here');

    console.log('PASS: All Step 3 Invite & Accept-Invite security tests passed!');
  } finally {
    await prisma.auditLog.deleteMany({ where: { entityId: { in: inviteIds } } }).catch(() => {});
    await prisma.invite.deleteMany({ where: { id: { in: inviteIds } } }).catch(() => {});
    if (userId) await prisma.user.delete({ where: { id: userId } }).catch(() => {});
    server.close();
    await prisma.$disconnect();
  }
}

runStep3Tests().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});

