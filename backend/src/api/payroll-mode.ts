import express, { Response } from 'express';
import prisma from '../lib/prisma';
import { requireAuth, requireRole, AuthRequest } from '../middleware/auth';
import { logAction } from '../utils/audit';

const router = express.Router();
router.use(requireAuth);

const STAFF_ROLES = ['SCHOOL_ADMIN', 'TEACHER', 'BURSAR', 'SECRETARY', 'LIBRARIAN', 'CLINIC', 'ANCILLARY'];

function computeZimbabwePaye(grossMonthly: number): number {
  // Simple progressive USD monthly tax band approximation for optional PAYE toggle
  if (grossMonthly <= 100) return 0;
  if (grossMonthly <= 300) return Math.round((grossMonthly - 100) * 0.2 * 100) / 100;
  if (grossMonthly <= 1000) return Math.round((40 + (grossMonthly - 300) * 0.25) * 100) / 100;
  return Math.round((215 + (grossMonthly - 1000) * 0.3) * 100) / 100;
}

function sumValues(obj?: Record<string, any> | null): number {
  if (!obj || typeof obj !== 'object') return 0;
  return Object.values(obj).reduce((sum, v) => sum + (Number(v) || 0), 0);
}

/**
 * @route   GET /api/payroll-mode/overview
 * @desc    [SCHOOL_ADMIN, BURSAR, SUPER_ADMIN (read-only)] Payroll mode, govt-paid vs school-paid staff, and payslips
 */
router.get('/overview', requireRole('SCHOOL_ADMIN', 'BURSAR', 'SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const isSuperAdmin = req.user!.role === 'SUPER_ADMIN';
    const schoolId = isSuperAdmin && req.query.schoolId ? String(req.query.schoolId) : req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const [school, staffUsers, periods, payslips] = await Promise.all([
      prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, name: true, payrollMode: true, schoolType: true } }),
      prisma.user.findMany({
        where: { schoolId, role: { in: STAFF_ROLES }, status: { not: 'Deactivated' } },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          staffId: true,
          employmentType: true,
          payrollSource: true,
          isOnSchoolPayroll: true,
          salaryAmount: true,
          ecNumber: true
        },
        orderBy: { name: 'asc' }
      }),
      prisma.academicPeriod.findMany({
        where: { schoolId },
        orderBy: { startDate: 'desc' },
        take: 12
      }),
      prisma.staffPayslip.findMany({
        where: { schoolId, staff: { isOnSchoolPayroll: true } },
        include: { staff: { select: { id: true, name: true, role: true, employmentType: true } } },
        orderBy: { createdAt: 'desc' },
        take: 150
      })
    ]);

    if (!school) return res.status(404).json({ error: 'School not found' });

    // Strict separation: Govt-paid staff NEVER expose salaryAmount
    const govtPaidStaff = staffUsers
      .filter(s => s.payrollSource === 'Government' || !s.isOnSchoolPayroll)
      .map(s => ({
        id: s.id,
        name: s.name,
        email: s.email,
        role: s.role,
        employmentType: s.employmentType || 'Govt Permanent',
        payrollSource: 'Government',
        isOnSchoolPayroll: false,
        ecNumber: s.ecNumber || null,
        salaryDisplay: 'Managed by Government'
      }));

    const schoolPaidStaff = staffUsers
      .filter(s => s.payrollSource === 'School' && s.isOnSchoolPayroll)
      .map(s => ({
        id: s.id,
        name: s.name,
        email: s.email,
        role: s.role,
        employmentType: s.employmentType || 'School Permanent',
        payrollSource: 'School',
        isOnSchoolPayroll: true,
        salaryAmount: s.salaryAmount || 0,
        isIntern: (s.employmentType || '').toLowerCase() === 'intern'
      }));

    res.json({
      school,
      readOnly: isSuperAdmin, // Super Admin can ONLY view payroll, never edit or generate payslips
      govtPaidStaff,
      schoolPaidStaff,
      periods,
      payslips
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load payroll overview' });
  }
});

/**
 * @route   PATCH /api/payroll-mode/school-mode
 * @desc    Update school payrollMode (Govt Only | School Only | Mixed). Changing from Govt/Mixed needs Super Admin.
 */
router.patch('/school-mode', requireRole('SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const isSuperAdmin = req.user!.role === 'SUPER_ADMIN';
    const schoolId = isSuperAdmin && req.body?.schoolId ? String(req.body.schoolId) : req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const mode = String(req.body?.payrollMode || '').trim();
    if (!['Govt Only', 'School Only', 'Mixed'].includes(mode)) {
      return res.status(400).json({ error: 'Invalid payrollMode. Must be Govt Only, School Only, or Mixed.' });
    }

    const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { payrollMode: true } });
    if (!school) return res.status(404).json({ error: 'School not found' });

    if (!isSuperAdmin && (school.payrollMode === 'Govt Only' || school.payrollMode === 'Mixed')) {
      return res.status(403).json({
        error: 'Changing payroll mode for government/mixed schools requires Super Admin approval.',
        code: 'SUPER_ADMIN_APPROVAL_REQUIRED'
      });
    }

    const updated = await prisma.school.update({
      where: { id: schoolId },
      data: { payrollMode: mode }
    });

    await logAction(req, 'UPDATED_PAYROLL_MODE', 'School', schoolId, { oldMode: school.payrollMode, newMode: mode }, 'SUCCESS', schoolId);
    res.json({ success: true, payrollMode: updated.payrollMode });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update payroll mode' });
  }
});

/**
 * @route   PATCH /api/payroll-mode/staff/:userId
 * @desc    [SCHOOL_ADMIN, BURSAR ONLY] Configure staff employmentType, payrollSource, EC number, or school-paid salary
 */
router.patch('/staff/:userId', requireRole('SCHOOL_ADMIN', 'BURSAR'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const userId = String(req.params.userId);
    const { employmentType, payrollSource, isOnSchoolPayroll, salaryAmount, ecNumber } = req.body || {};

    const target = await prisma.user.findFirst({ where: { id: userId, schoolId } });
    if (!target) return res.status(404).json({ error: 'Staff member not found in your school.' });

    const isGovt = payrollSource === 'Government' || isOnSchoolPayroll === false || employmentType === 'Govt Permanent';

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(employmentType ? { employmentType: String(employmentType) } : {}),
        payrollSource: isGovt ? 'Government' : 'School',
        isOnSchoolPayroll: !isGovt,
        // NEVER store salary for government-paid staff
        salaryAmount: isGovt ? null : (salaryAmount !== undefined ? Number(salaryAmount) || 0 : target.salaryAmount),
        ...(ecNumber !== undefined ? { ecNumber: ecNumber ? String(ecNumber).trim() : null } : {})
      },
      select: { id: true, name: true, employmentType: true, payrollSource: true, isOnSchoolPayroll: true, salaryAmount: true, ecNumber: true }
    });

    await logAction(req, 'UPDATED_STAFF_PAYROLL_PROFILE', 'User', userId, { payrollSource: updated.payrollSource, isOnSchoolPayroll: updated.isOnSchoolPayroll }, 'SUCCESS', schoolId);
    res.json({ success: true, staff: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update staff payroll profile' });
  }
});

/**
 * @route   POST /api/payroll-mode/payslips
 * @desc    [SCHOOL_ADMIN, BURSAR ONLY] Generate payslip — API-level block for Govt-paid staff & Govt Only schools
 */
router.post('/payslips', requireRole('SCHOOL_ADMIN', 'BURSAR'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const {
      staffId,
      academicPeriodId,
      periodLabel,
      basicSalary,
      allowances = {},
      deductions = {},
      calculateNssaPaye = false,
      paymentMethod = 'EcoCash',
      status = 'Paid'
    } = req.body || {};

    if (!staffId) return res.status(400).json({ error: 'Staff member is required.' });

    const [school, staff] = await Promise.all([
      prisma.school.findUnique({ where: { id: schoolId }, select: { payrollMode: true } }),
      prisma.user.findFirst({ where: { id: String(staffId), schoolId } })
    ]);

    if (!school) return res.status(404).json({ error: 'School not found' });
    if (school.payrollMode === 'Govt Only') {
      return res.status(403).json({
        error: 'Payslips are disabled for Government Only schools.',
        code: 'GOVT_ONLY_SCHOOL'
      });
    }
    if (!staff) return res.status(404).json({ error: 'Staff member not found in your school.' });

    // Security Test #4: Govt-paid staff can NEVER get a school payslip (enforced at API level!)
    if (staff.payrollSource === 'Government' || !staff.isOnSchoolPayroll) {
      return res.status(403).json({
        error: 'Government-paid staff cannot receive a school payslip.',
        code: 'GOVT_PAID_BLOCKED'
      });
    }

    const base = basicSalary !== undefined ? Number(basicSalary) : (staff.salaryAmount || 0);
    const totalAllowances = sumValues(allowances);
    const totalDeductions = sumValues(deductions);
    const gross = base + totalAllowances;
    const nssaDeduction = calculateNssaPaye ? Math.round(gross * 0.045 * 100) / 100 : 0;
    const payeDeduction = calculateNssaPaye ? computeZimbabwePaye(gross - nssaDeduction) : 0;
    const netPay = Math.max(0, Math.round((gross - totalDeductions - nssaDeduction - payeDeduction) * 100) / 100);

    const payslip = await prisma.staffPayslip.create({
      data: {
        staffId: staff.id,
        schoolId,
        academicPeriodId: academicPeriodId ? String(academicPeriodId) : null,
        periodLabel: String(periodLabel || new Date().toISOString().slice(0, 7)),
        basicSalary: base,
        allowancesJson: allowances,
        deductionsJson: deductions,
        nssaDeduction,
        payeDeduction,
        netPay,
        paymentMethod: String(paymentMethod),
        status: String(status),
        isInternAllowance: (staff.employmentType || '').toLowerCase() === 'intern',
        createdBy: req.user!.id
      },
      include: { staff: { select: { id: true, name: true, role: true, employmentType: true } } }
    });

    await logAction(req, 'GENERATED_PAYSLIP', 'StaffPayslip', payslip.id, {
      staffId: staff.id,
      periodLabel: payslip.periodLabel,
      netPay
    }, 'SUCCESS', schoolId);

    res.status(201).json({ success: true, payslip });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to generate payslip' });
  }
});

/**
 * @route   POST /api/payroll-mode/payslips/bulk
 * @desc    [SCHOOL_ADMIN, BURSAR ONLY] Bulk generate monthly payslips for ALL school-paid staff only
 */
router.post('/payslips/bulk', requireRole('SCHOOL_ADMIN', 'BURSAR'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { periodLabel, calculateNssaPaye = false, paymentMethod = 'Bank' } = req.body || {};

    const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { payrollMode: true } });
    if (school?.payrollMode === 'Govt Only') {
      return res.status(403).json({ error: 'Payslips are disabled for Government Only schools.' });
    }

    // Strict query filter: isOnSchoolPayroll = true AND schoolId = my school
    const eligibleStaff = await prisma.user.findMany({
      where: {
        schoolId,
        isOnSchoolPayroll: true,
        payrollSource: 'School',
        role: { in: STAFF_ROLES },
        status: { not: 'Deactivated' }
      }
    });

    const label = String(periodLabel || new Date().toISOString().slice(0, 7));
    const created = await prisma.$transaction(async (tx) => {
      const list = [];
      for (const s of eligibleStaff) {
        const base = s.salaryAmount || 0;
        const nssa = calculateNssaPaye ? Math.round(base * 0.045 * 100) / 100 : 0;
        const paye = calculateNssaPaye ? computeZimbabwePaye(base - nssa) : 0;
        const net = Math.max(0, Math.round((base - nssa - paye) * 100) / 100);
        const ps = await tx.staffPayslip.create({
          data: {
            staffId: s.id,
            schoolId,
            periodLabel: label,
            basicSalary: base,
            nssaDeduction: nssa,
            payeDeduction: paye,
            netPay: net,
            paymentMethod: String(paymentMethod),
            status: 'Paid',
            isInternAllowance: (s.employmentType || '').toLowerCase() === 'intern',
            createdBy: req.user!.id
          }
        });
        list.push(ps);
      }
      return list;
    });

    await logAction(req, 'BULK_GENERATED_PAYSLIPS', 'StaffPayslip', label, { count: created.length, periodLabel: label }, 'SUCCESS', schoolId);
    res.status(201).json({ success: true, count: created.length });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to bulk generate payslips' });
  }
});

export default router;

