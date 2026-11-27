import assert from 'assert';
import express from 'express';
import http from 'http';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma';
import trialRequestsRouter from '../api/trial-requests';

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

async function runStep2Tests() {
  console.log('Running Step 2 Trial Request & Atomic Approval Tests...');
  const app = express();
  app.use(express.json());
  app.use('/api/trial-requests', trialRequestsRouter);

  const server = await new Promise<http.Server>(resolve => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = (server.address() as any).port;

  const owner = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN', status: 'Active' } });
  assert(owner, 'Expected seeded Owner Super Admin');

  const token = jwt.sign(
    { id: owner.id, email: owner.email, name: owner.name, role: 'SUPER_ADMIN', secondaryRoles: [] },
    process.env.JWT_SECRET as string,
    { expiresIn: '1h' }
  );

  const stamp = Date.now();
  const reqEmail = `trial.${stamp}@stpatricks.ac.zw`;
  const reqPhone = `+26377${String(stamp).slice(-7)}`;
  const rejectEmail = `reject.${stamp}@fake.test`;
  const rejectPhone = `+26378${String(stamp).slice(-7)}`;
  const sub = `stpatricks-${String(stamp).slice(-5)}`;

  let createdReqId = '';
  let rejectedReqId = '';
  let createdSchoolId = '';

  try {
    // 1. Public Request Trial submission
    const submitRes = await requestJson(port, 'POST', '/api/trial-requests', {
      schoolName: "St Patrick's College",
      city: 'Harare',
      province: 'Harare',
      contactName: 'Mr T. Moyo',
      contactPhone: reqPhone,
      contactEmail: reqEmail,
      numberOfStudents: 420,
      schoolType: 'Secondary'
    });
    assert.strictEqual(submitRes.status, 201, `Expected 201 on trial submit, got ${submitRes.status}: ${JSON.stringify(submitRes.data)}`);
    createdReqId = submitRes.data.request.id;

    // 2. Duplicate Pending request rejected with exact message
    const dupRes = await requestJson(port, 'POST', '/api/trial-requests', {
      schoolName: "St Patrick's College",
      city: 'Harare',
      contactName: 'Mr T. Moyo',
      contactPhone: reqPhone,
      contactEmail: reqEmail
    });
    assert.strictEqual(dupRes.status, 409);
    assert.strictEqual(dupRes.data.error, 'You already requested, we will contact you');

    // 3. Approve in ONE atomic 7-step transaction
    const approveRes = await requestJson(port, 'POST', `/api/trial-requests/${createdReqId}/approve`, {
      schoolName: "St Patrick's College",
      subdomain: sub,
      city: 'Harare',
      trialDays: 14,
      maxStudents: 50,
      adminName: 'Mr T. Moyo',
      adminEmail: reqEmail,
      adminPhone: reqPhone,
      sendEmail: false,
      sendWhatsApp: false
    }, token);
    assert.strictEqual(approveRes.status, 200, `Expected 200 on approve, got ${approveRes.status}: ${JSON.stringify(approveRes.data)}`);
    createdSchoolId = approveRes.data.school.id;

    // Verify all 6 DB artifacts exist atomically
    const [schoolDb, subDb, adminDb, inviteDb, reqDb, auditDb] = await Promise.all([
      prisma.school.findUnique({ where: { id: createdSchoolId } }),
      prisma.saasSubscription.findFirst({ where: { schoolId: createdSchoolId } }),
      prisma.user.findUnique({ where: { email: reqEmail } }),
      prisma.invite.findFirst({ where: { schoolId: createdSchoolId, email: reqEmail } }),
      prisma.trialRequest.findUnique({ where: { id: createdReqId } }),
      prisma.auditLog.findFirst({ where: { action: 'APPROVED_TRIAL_REQUEST', entityId: createdReqId } })
    ]);

    assert.strictEqual(schoolDb?.status, 'Trial');
    assert.strictEqual(schoolDb?.subdomain, sub);
    assert.strictEqual(subDb?.status, 'Trial');
    assert.strictEqual(adminDb?.role, 'SCHOOL_ADMIN');
    assert.strictEqual(adminDb?.status, 'Invited');
    assert.strictEqual(inviteDb?.token.length, 32);
    assert.strictEqual(inviteDb?.status, 'Pending');
    assert.strictEqual(reqDb?.status, 'Approved');
    assert.strictEqual(reqDb?.schoolIdCreated, createdSchoolId);
    assert(auditDb, 'Expected APPROVED_TRIAL_REQUEST audit log');

    // 4. Reject flow
    const submit2 = await requestJson(port, 'POST', '/api/trial-requests', {
      schoolName: 'Spam Academy',
      city: 'Nowhere',
      contactName: 'Bot',
      contactPhone: rejectPhone,
      contactEmail: rejectEmail
    });
    rejectedReqId = submit2.data.request.id;
    const rejectRes = await requestJson(port, 'POST', `/api/trial-requests/${rejectedReqId}/reject`, {
      reason: 'Spam',
      note: 'Automated test spam'
    }, token);
    assert.strictEqual(rejectRes.status, 200);
    assert.strictEqual(rejectRes.data.request.status, 'Rejected');

    console.log('PASS: All Step 2 Trial Request & Atomic Approval tests passed!');
  } finally {
    if (createdSchoolId) {
      await prisma.auditLog.deleteMany({ where: { schoolId: createdSchoolId } }).catch(() => {});
      await prisma.invite.deleteMany({ where: { schoolId: createdSchoolId } }).catch(() => {});
      await prisma.saasSubscription.deleteMany({ where: { schoolId: createdSchoolId } }).catch(() => {});
      await prisma.user.deleteMany({ where: { schoolId: createdSchoolId } }).catch(() => {});
      await prisma.school.delete({ where: { id: createdSchoolId } }).catch(() => {});
    }
    if (createdReqId) await prisma.trialRequest.delete({ where: { id: createdReqId } }).catch(() => {});
    if (rejectedReqId) await prisma.trialRequest.delete({ where: { id: rejectedReqId } }).catch(() => {});
    server.close();
    await prisma.$disconnect();
  }
}

runStep2Tests().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});

