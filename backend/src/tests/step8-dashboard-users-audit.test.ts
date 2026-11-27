import assert from 'assert';
import express from 'express';
import http from 'http';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma';
import superAdminOverviewRouter from '../api/super-admin-overview';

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

async function runStep8Tests() {
  console.log('Running Step 8 Super Admin Dashboard, Users & Audit Logs Tests...');

  const app = express();
  app.use(express.json());
  app.use('/api/super-admin/overview', superAdminOverviewRouter);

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
  const salesUser = await prisma.user.create({
    data: {
      email: `sales.${stamp}@acadex.test`,
      password: 'hashed_password_placeholder',
      name: 'Sales Agent',
      role: 'SUPER_ADMIN',
      superAdminRole: 'Sales',
      status: 'Active',
      schoolId: null
    }
  });
  const salesToken = jwt.sign(
    { id: salesUser.id, email: salesUser.email, name: salesUser.name, role: 'SUPER_ADMIN', secondaryRoles: [] },
    process.env.JWT_SECRET as string,
    { expiresIn: '1h' }
  );

  const invitedSuperEmail = `finance.${stamp}@acadex.test`;

  try {
    // 1. Dashboard loads KPIs + system health
    const dash = await requestJson(port, 'GET', '/api/super-admin/overview/dashboard', undefined, ownerToken);
    assert.strictEqual(dash.status, 200);
    assert(typeof dash.data.cards.totalSchools === 'number');
    assert.strictEqual(dash.data.systemHealth.serverStatus, 'Healthy');

    // 2. Global users search
    const usersRes = await requestJson(port, 'GET', `/api/super-admin/overview/users?search=${encodeURIComponent(salesUser.email)}`, undefined, ownerToken);
    assert.strictEqual(usersRes.status, 200);
    assert(usersRes.data.users.length >= 1);

    // 3. Owner resets password cleanly
    const resetRes = await requestJson(port, 'POST', `/api/super-admin/overview/users/${salesUser.id}/reset-password`, {
      newPassword: 'ResetPassword1'
    }, ownerToken);
    assert.strictEqual(resetRes.status, 200);

    // 4. Sales CANNOT view audit logs (403); Owner CAN (200)
    const salesAudit = await requestJson(port, 'GET', '/api/super-admin/overview/audit-logs', undefined, salesToken);
    assert.strictEqual(salesAudit.status, 403);
    const ownerAudit = await requestJson(port, 'GET', '/api/super-admin/overview/audit-logs', undefined, ownerToken);
    assert.strictEqual(ownerAudit.status, 200);

    // 5. Sales CANNOT invite Super Admin (403); Owner CAN (201)
    const salesInvite = await requestJson(port, 'POST', '/api/super-admin/overview/super-admins/invite', {
      fullName: 'Finance Admin',
      email: invitedSuperEmail,
      superAdminRole: 'Finance'
    }, salesToken);
    assert.strictEqual(salesInvite.status, 403);

    const ownerInvite = await requestJson(port, 'POST', '/api/super-admin/overview/super-admins/invite', {
      fullName: 'Finance Admin',
      email: invitedSuperEmail,
      superAdminRole: 'Finance'
    }, ownerToken);
    assert.strictEqual(ownerInvite.status, 201);

    console.log('PASS: All Step 8 Dashboard, Users & Audit Logs tests passed!');
  } finally {
    await prisma.auditLog.deleteMany({ where: { entityId: { in: [salesUser.id, invitedSuperEmail] } } }).catch(() => {});
    await prisma.invite.deleteMany({ where: { email: invitedSuperEmail } }).catch(() => {});
    await prisma.user.deleteMany({ where: { email: { in: [salesUser.email, invitedSuperEmail] } } }).catch(() => {});
    server.close();
    await prisma.$disconnect();
  }
}

runStep8Tests().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});

