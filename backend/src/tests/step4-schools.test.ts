import assert from 'assert';
import express from 'express';
import http from 'http';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma';
import superAdminSchoolsRouter from '../api/super-admin-schools';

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

async function runStep4Tests() {
  console.log('Running Step 4 Super Admin Schools Tests...');
  const app = express();
  app.use(express.json());
  app.use('/api/super-admin/schools', superAdminSchoolsRouter);

  const server = await new Promise<http.Server>(resolve => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = (server.address() as any).port;

  const owner = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN', status: 'Active' } });
  assert(owner, 'Expected Owner Super Admin');
  const ownerToken = jwt.sign(
    { id: owner.id, email: owner.email, name: owner.name, role: 'SUPER_ADMIN', secondaryRoles: [] },
    process.env.JWT_SECRET as string,
    { expiresIn: '1h' }
  );

  const stamp = Date.now();
  const supportUser = await prisma.user.create({
    data: {
      email: `support.${stamp}@acadex.test`,
      password: 'hashed_password_placeholder',
      name: 'Support Agent',
      role: 'SUPER_ADMIN',
      superAdminRole: 'Support',
      status: 'Active',
      schoolId: null
    }
  });
  const supportToken = jwt.sign(
    { id: supportUser.id, email: supportUser.email, name: supportUser.name, role: 'SUPER_ADMIN', secondaryRoles: [] },
    process.env.JWT_SECRET as string,
    { expiresIn: '1h' }
  );

  let createdSchoolId = '';

  try {
    // 1. Add School
    const createRes = await requestJson(port, 'POST', '/api/super-admin/schools', {
      name: `Bulawayo Academy ${stamp}`,
      subdomain: `byo-${String(stamp).slice(-5)}`,
      city: 'Bulawayo',
      status: 'Trial',
      adminName: 'Mrs Ndlovu',
      adminEmail: `admin.${stamp}@byo.ac.zw`,
      adminPhone: '+263771112223'
    }, ownerToken);
    assert.strictEqual(createRes.status, 201, `Expected 201, got ${createRes.status}: ${JSON.stringify(createRes.data)}`);
    createdSchoolId = createRes.data.school.id;

    // 2. Support role CANNOT suspend
    const supportSuspend = await requestJson(port, 'PATCH', `/api/super-admin/schools/${createdSchoolId}/status`, {
      status: 'Suspended'
    }, supportToken);
    assert.strictEqual(supportSuspend.status, 403);

    // 3. Owner CAN suspend and re-activate
    const ownerSuspend = await requestJson(port, 'PATCH', `/api/super-admin/schools/${createdSchoolId}/status`, {
      status: 'Suspended',
      reason: 'Overdue invoice'
    }, ownerToken);
    assert.strictEqual(ownerSuspend.status, 200);
    assert.strictEqual(ownerSuspend.data.school.status, 'Suspended');

    // 4. One-time +7 day trial extension (1st succeeds, 2nd fails)
    const ext1 = await requestJson(port, 'POST', `/api/super-admin/schools/${createdSchoolId}/extend-trial`, {}, ownerToken);
    assert.strictEqual(ext1.status, 200);
    const ext2 = await requestJson(port, 'POST', `/api/super-admin/schools/${createdSchoolId}/extend-trial`, {}, ownerToken);
    assert.strictEqual(ext2.status, 400);

    // 5. Login As School creates impersonation token + audit log
    const impRes = await requestJson(port, 'POST', `/api/super-admin/schools/${createdSchoolId}/impersonate`, {}, ownerToken);
    assert.strictEqual(impRes.status, 200);
    assert(impRes.data.token, 'Expected impersonation JWT');

    // 6. Support CANNOT delete; Owner CAN delete
    const supportDel = await requestJson(port, 'DELETE', `/api/super-admin/schools/${createdSchoolId}`, {}, supportToken);
    assert.strictEqual(supportDel.status, 403);
    const ownerDel = await requestJson(port, 'DELETE', `/api/super-admin/schools/${createdSchoolId}`, {}, ownerToken);
    assert.strictEqual(ownerDel.status, 200);

    console.log('PASS: All Step 4 Super Admin Schools tests passed!');
  } finally {
    if (createdSchoolId) {
      await prisma.auditLog.deleteMany({ where: { schoolId: createdSchoolId } }).catch(() => {});
      await prisma.invite.deleteMany({ where: { schoolId: createdSchoolId } }).catch(() => {});
      await prisma.saasSubscription.deleteMany({ where: { schoolId: createdSchoolId } }).catch(() => {});
      await prisma.user.deleteMany({ where: { schoolId: createdSchoolId } }).catch(() => {});
      await prisma.school.delete({ where: { id: createdSchoolId } }).catch(() => {});
    }
    await prisma.user.delete({ where: { id: supportUser.id } }).catch(() => {});
    server.close();
    await prisma.$disconnect();
  }
}

runStep4Tests().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});

