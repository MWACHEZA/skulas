import assert from 'assert';
import express from 'express';
import http from 'http';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma';
import payrollModeRouter from '../api/payroll-mode';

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

async function runPart2Step4Tests() {
  console.log('Running Part 2 Module 4 — Payroll Mode & Payslips Security Tests...');

  const app = express();
  app.use(express.json());
  app.use('/api/payroll-mode', payrollModeRouter);

  const server = await new Promise<http.Server>(resolve => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = (server.address() as any).port;

  const plan = await prisma.plan.findFirst();
  const owner = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN', status: 'Active' } });
  assert(plan && owner);

  const stamp = Date.now();
  const school = await prisma.school.create({
    data: {
      code: `AX-P${String(stamp).slice(-5)}`,
      name: `Payroll School ${stamp}`,
      slug: `pay-${stamp}`,
      subdomain: `pay-${stamp}`,
      email: `pay.${stamp}@school.zw`,
      type: 'secondary',
      status: 'Active',
      payrollMode: 'Mixed',
      planId: plan.id
    }
  });

  const [bursar, govtTeacher, schoolGroundsman] = await Promise.all([
    prisma.user.create({ data: { email: `bur.${stamp}@school.zw`, password: 'hash', name: 'School Bursar', role: 'BURSAR', status: 'Active', schoolId: school.id, payrollSource: 'School', isOnSchoolPayroll: true, salaryAmount: 600 } }),
    prisma.user.create({ data: { email: `gvt.${stamp}@school.zw`, password: 'hash', name: 'Govt Teacher', role: 'TEACHER', status: 'Active', schoolId: school.id, employmentType: 'Govt Permanent', payrollSource: 'Government', isOnSchoolPayroll: false, salaryAmount: null, ecNumber: 'EC-998877' } }),
    prisma.user.create({ data: { email: `grd.${stamp}@school.zw`, password: 'hash', name: 'Groundsman', role: 'ANCILLARY', status: 'Active', schoolId: school.id, employmentType: 'School Permanent', payrollSource: 'School', isOnSchoolPayroll: true, salaryAmount: 300 } })
  ]);

  const bursarToken = jwt.sign({ id: bursar.id, email: bursar.email, name: bursar.name, role: 'BURSAR', schoolId: school.id, secondaryRoles: [] }, process.env.JWT_SECRET as string, { expiresIn: '1h' });
  const teacherToken = jwt.sign({ id: govtTeacher.id, email: govtTeacher.email, name: govtTeacher.name, role: 'TEACHER', schoolId: school.id, secondaryRoles: [] }, process.env.JWT_SECRET as string, { expiresIn: '1h' });
  const superToken = jwt.sign({ id: owner.id, email: owner.email, name: owner.name, role: 'SUPER_ADMIN', secondaryRoles: [] }, process.env.JWT_SECRET as string, { expiresIn: '1h' });

  try {
    // 1. Security Test #4: Direct API call to generate payslip for Govt-paid staff MUST fail (403)
    const govtBlocked = await requestJson(port, 'POST', '/api/payroll-mode/payslips', {
      staffId: govtTeacher.id,
      periodLabel: '2026-11',
      basicSalary: 500
    }, bursarToken);
    assert.strictEqual(govtBlocked.status, 403);
    assert.strictEqual(govtBlocked.data.code, 'GOVT_PAID_BLOCKED');

    // 2. Security Test #5: Teacher CANNOT open payroll overview or generate payslips (403)
    const teacherView = await requestJson(port, 'GET', '/api/payroll-mode/overview', undefined, teacherToken);
    assert.strictEqual(teacherView.status, 403);

    // 3. Super Admin CAN view payroll (readOnly: true), CANNOT generate payslips (403)
    const superView = await requestJson(port, 'GET', `/api/payroll-mode/overview?schoolId=${school.id}`, undefined, superToken);
    assert.strictEqual(superView.status, 200);
    assert.strictEqual(superView.data.readOnly, true);
    const superGen = await requestJson(port, 'POST', '/api/payroll-mode/payslips', { staffId: schoolGroundsman.id }, superToken);
    assert.strictEqual(superGen.status, 403);

    // 4. School-paid staff payslip succeeds with NSSA 4.5% calculation
    const okSlip = await requestJson(port, 'POST', '/api/payroll-mode/payslips', {
      staffId: schoolGroundsman.id,
      periodLabel: '2026-11',
      basicSalary: 300,
      allowances: { transport: 50 },
      deductions: { advance: 20 },
      calculateNssaPaye: true,
      paymentMethod: 'EcoCash'
    }, bursarToken);
    assert.strictEqual(okSlip.status, 201, `Payslip failed: ${JSON.stringify(okSlip.data)}`);
    assert.strictEqual(okSlip.data.payslip.nssaDeduction, 15.75); // 4.5% of 350

    console.log('PASS: All Part 2 Module 4 Payroll Mode & Payslips security tests passed!');
  } finally {
    await prisma.auditLog.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.staffPayslip.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.user.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
    await prisma.school.delete({ where: { id: school.id } }).catch(() => {});
    server.close();
    await prisma.$disconnect();
  }
}

runPart2Step4Tests().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});

