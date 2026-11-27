import assert from 'assert';
import express from 'express';
import http from 'http';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma';
import saasBillingRouter from '../api/saas-billing';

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

async function runStep5Tests() {
  console.log('Running Step 5 SaaS Billing & Payment Proof Tests...');

  const app = express();
  app.use(express.json());
  app.use('/api/saas-billing', saasBillingRouter);

  const server = await new Promise<http.Server>(resolve => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = (server.address() as any).port;

  const owner = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN', status: 'Active' } });
  const proPlan = await prisma.plan.findFirst({ where: { name: 'Pro' } });
  assert(owner && proPlan, 'Expected seeded Owner Super Admin and Pro plan');

  const ownerToken = jwt.sign(
    { id: owner.id, email: owner.email, name: owner.name, role: 'SUPER_ADMIN', secondaryRoles: [] },
    process.env.JWT_SECRET as string,
    { expiresIn: '1h' }
  );

  const stamp = Date.now();
  const couponCode = `HARARE50_${String(stamp).slice(-4)}`;
  const testSchool = await prisma.school.create({
    data: {
      code: `AX-B${String(stamp).slice(-5)}`,
      name: `Billing Test School ${stamp}`,
      slug: `billing-${stamp}`,
      subdomain: `billing-${stamp}`,
      email: `billing.${stamp}@school.zw`,
      type: 'secondary',
      status: 'Suspended', // Start Suspended to prove Suspended school can pay AND gets reactivated on approve!
      planId: proPlan.id
    }
  });

  const [schoolAdmin, teacher] = await Promise.all([
    prisma.user.create({
      data: {
        email: `badmin.${stamp}@school.zw`,
        password: 'hashed_password_placeholder',
        name: 'Billing School Admin',
        role: 'SCHOOL_ADMIN',
        status: 'Active',
        schoolId: testSchool.id
      }
    }),
    prisma.user.create({
      data: {
        email: `bteacher.${stamp}@school.zw`,
        password: 'hashed_password_placeholder',
        name: 'Billing Teacher',
        role: 'TEACHER',
        status: 'Active',
        schoolId: testSchool.id
      }
    })
  ]);

  const adminToken = jwt.sign(
    { id: schoolAdmin.id, email: schoolAdmin.email, name: schoolAdmin.name, role: 'SCHOOL_ADMIN', schoolId: testSchool.id, secondaryRoles: [] },
    process.env.JWT_SECRET as string,
    { expiresIn: '1h' }
  );
  const teacherToken = jwt.sign(
    { id: teacher.id, email: teacher.email, name: teacher.name, role: 'TEACHER', schoolId: testSchool.id, secondaryRoles: [] },
    process.env.JWT_SECRET as string,
    { expiresIn: '1h' }
  );

  let couponId = '';

  try {
    // 1. Teacher cannot access billing API (403)
    const teacherRes = await requestJson(port, 'GET', '/api/saas-billing/my-school', undefined, teacherToken);
    assert.strictEqual(teacherRes.status, 403, 'Expected Teacher to be blocked from billing');

    // 2. Suspended school CAN still open Billing / Pay Now
    const suspendedBilling = await requestJson(port, 'GET', '/api/saas-billing/my-school', undefined, adminToken);
    assert.strictEqual(suspendedBilling.status, 200, `Expected Suspended school to access billing, got ${suspendedBilling.status}`);

    // 3. Super Admin creates 50% coupon
    const couponRes = await requestJson(port, 'POST', '/api/saas-billing/admin/coupons', {
      code: couponCode,
      discountPercent: 50
    }, ownerToken);
    assert.strictEqual(couponRes.status, 201);
    couponId = couponRes.data.coupon.id;

    // 4. School checks out Yearly (10 months = $990) with 50% coupon = $495
    const checkoutRes = await requestJson(port, 'POST', '/api/saas-billing/checkout', {
      planId: proPlan.id,
      billingPeriod: 'Yearly',
      couponCode,
      paymentMethod: 'EcoCash'
    }, adminToken);
    assert.strictEqual(checkoutRes.status, 201, `Checkout failed: ${JSON.stringify(checkoutRes.data)}`);
    assert.strictEqual(checkoutRes.data.invoice.amount, 495);

    // 5. School submits "I Have Paid" proof
    const proofRes = await requestJson(port, 'POST', '/api/saas-billing/payment-proofs', {
      invoiceId: checkoutRes.data.invoice.id,
      paymentMethod: 'EcoCash',
      transactionCode: `ECOCASH-${stamp}`
    }, adminToken);
    assert.strictEqual(proofRes.status, 201);
    const proofId = proofRes.data.proof.id;

    // 6. Super Admin approves proof -> invoice Paid, school Active (unsuspended), next invoice created, audit log written
    const approveRes = await requestJson(port, 'POST', `/api/saas-billing/admin/payment-proofs/${proofId}/approve`, {
      durationDays: 365
    }, ownerToken);
    assert.strictEqual(approveRes.status, 200, `Approve failed: ${JSON.stringify(approveRes.data)}`);
    assert.strictEqual(approveRes.data.paidInvoice.status, 'Paid');
    assert.strictEqual(approveRes.data.updatedSchool.status, 'Active');
    assert.strictEqual(approveRes.data.nextInvoice.status, 'Unpaid');

    const audit = await prisma.auditLog.findFirst({ where: { action: 'APPROVED_PAYMENT', entityId: proofId } });
    assert(audit, 'Expected APPROVED_PAYMENT audit log');

    console.log('PASS: All Step 5 SaaS Billing & Payment Proof tests passed!');
  } finally {
    await prisma.auditLog.deleteMany({ where: { schoolId: testSchool.id } }).catch(() => {});
    await prisma.paymentProof.deleteMany({ where: { schoolId: testSchool.id } }).catch(() => {});
    await prisma.saasInvoice.deleteMany({ where: { schoolId: testSchool.id } }).catch(() => {});
    await prisma.saasSubscription.deleteMany({ where: { schoolId: testSchool.id } }).catch(() => {});
    await prisma.user.deleteMany({ where: { schoolId: testSchool.id } }).catch(() => {});
    await prisma.school.delete({ where: { id: testSchool.id } }).catch(() => {});
    if (couponId) await prisma.coupon.delete({ where: { id: couponId } }).catch(() => {});
    server.close();
    await prisma.$disconnect();
  }
}

runStep5Tests().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});

