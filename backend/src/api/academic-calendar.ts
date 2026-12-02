import express, { Response } from 'express';
import prisma from '../lib/prisma';
import { requireAuth, requireRole, AuthRequest } from '../middleware/auth';
import { logAction } from '../utils/audit';

const router = express.Router();

export interface CalendarTemplatePeriod {
  name: string;
  periodType: 'Term' | 'Semester' | 'Trimester' | 'Winter School' | 'Course';
  periodNumber: number;
  startDate: string; // YYYY-MM-DD or '' for blank private templates
  endDate: string;
}

export interface CalendarTemplate {
  id: string;
  name: string;
  description: string;
  schoolTypes: string[];
  defaultBillingModel: string;
  defaultPromotionModel: string;
  yearName: string;
  yearStart: string;
  yearEnd: string;
  periods: CalendarTemplatePeriod[];
}

export const CALENDAR_TEMPLATES: CalendarTemplate[] = [
  {
    id: 'zim_govt_3_terms',
    name: 'Zimbabwe Govt 3 Terms',
    description: 'Standard Ministry of Primary & Secondary Education 3-term calendar.',
    schoolTypes: ['ECD', 'Primary', 'Secondary', 'Combined'],
    defaultBillingModel: 'Per Term/Semester',
    defaultPromotionModel: 'Per Year',
    yearName: '2026',
    yearStart: '2026-01-13',
    yearEnd: '2026-12-05',
    periods: [
      { name: 'Term 1', periodType: 'Term', periodNumber: 1, startDate: '2026-01-13', endDate: '2026-04-09' },
      { name: 'Term 2', periodType: 'Term', periodNumber: 2, startDate: '2026-05-12', endDate: '2026-08-07' },
      { name: 'Term 3', periodType: 'Term', periodNumber: 3, startDate: '2026-09-08', endDate: '2026-12-05' }
    ]
  },
  {
    id: 'private_3_terms',
    name: 'Private 3 Terms',
    description: 'Private school 3-term structure with customisable term dates.',
    schoolTypes: ['ECD', 'Primary', 'Secondary', 'Combined'],
    defaultBillingModel: 'Per Term/Semester',
    defaultPromotionModel: 'Per Year',
    yearName: '2026',
    yearStart: '2026-01-01',
    yearEnd: '2026-12-31',
    periods: [
      { name: 'Term 1', periodType: 'Term', periodNumber: 1, startDate: '', endDate: '' },
      { name: 'Term 2', periodType: 'Term', periodNumber: 2, startDate: '', endDate: '' },
      { name: 'Term 3', periodType: 'Term', periodNumber: 3, startDate: '', endDate: '' }
    ]
  },
  {
    id: 'private_cambridge_4_terms',
    name: 'Private / Cambridge 4 Terms',
    description: 'Four-term international/Cambridge school calendar with customisable dates.',
    schoolTypes: ['ECD', 'Primary', 'Secondary', 'Combined'],
    defaultBillingModel: 'Per Term/Semester',
    defaultPromotionModel: 'Per Year',
    yearName: '2026',
    yearStart: '2026-01-01',
    yearEnd: '2026-12-31',
    periods: [
      { name: 'Term 1', periodType: 'Term', periodNumber: 1, startDate: '', endDate: '' },
      { name: 'Term 2', periodType: 'Term', periodNumber: 2, startDate: '', endDate: '' },
      { name: 'Term 3', periodType: 'Term', periodNumber: 3, startDate: '', endDate: '' },
      { name: 'Term 4', periodType: 'Term', periodNumber: 4, startDate: '', endDate: '' }
    ]
  },
  {
    id: 'tertiary_2_semesters',
    name: 'Tertiary 2 Semesters',
    description: 'Standard polytechnic / university 2-semester academic year.',
    schoolTypes: ['Tertiary College', 'Tertiary University'],
    defaultBillingModel: 'Per Term/Semester',
    defaultPromotionModel: 'Per Period',
    yearName: '2026',
    yearStart: '2026-02-02',
    yearEnd: '2026-11-20',
    periods: [
      { name: 'Semester 1', periodType: 'Semester', periodNumber: 1, startDate: '2026-02-02', endDate: '2026-06-12' },
      { name: 'Semester 2', periodType: 'Semester', periodNumber: 2, startDate: '2026-08-03', endDate: '2026-11-20' }
    ]
  },
  {
    id: 'tertiary_3_trimesters',
    name: 'Tertiary 3 Trimesters',
    description: 'Accelerated 3-trimester tertiary programme.',
    schoolTypes: ['Tertiary College', 'Tertiary University'],
    defaultBillingModel: 'Per Term/Semester',
    defaultPromotionModel: 'Per Period',
    yearName: '2026',
    yearStart: '2026-01-12',
    yearEnd: '2026-12-04',
    periods: [
      { name: 'Trimester 1', periodType: 'Trimester', periodNumber: 1, startDate: '2026-01-12', endDate: '2026-04-24' },
      { name: 'Trimester 2', periodType: 'Trimester', periodNumber: 2, startDate: '2026-05-11', endDate: '2026-08-21' },
      { name: 'Trimester 3', periodType: 'Trimester', periodNumber: 3, startDate: '2026-09-07', endDate: '2026-12-04' }
    ]
  },
  {
    id: 'tertiary_2_semesters_winter',
    name: 'Tertiary 2 Semesters + Winter School',
    description: 'Two main semesters plus a short winter/block release session.',
    schoolTypes: ['Tertiary College', 'Tertiary University'],
    defaultBillingModel: 'Per Module/Course',
    defaultPromotionModel: 'Per Module',
    yearName: '2026',
    yearStart: '2026-02-02',
    yearEnd: '2026-11-20',
    periods: [
      { name: 'Semester 1', periodType: 'Semester', periodNumber: 1, startDate: '2026-02-02', endDate: '2026-06-12' },
      { name: 'Winter School', periodType: 'Winter School', periodNumber: 2, startDate: '2026-06-22', endDate: '2026-07-24' },
      { name: 'Semester 2', periodType: 'Semester', periodNumber: 3, startDate: '2026-08-03', endDate: '2026-11-20' }
    ]
  },
  {
    id: 'per_course',
    name: 'Per Course (No Fixed Year)',
    description: 'Short courses, bootcamps, or rolling intake cohorts billed per course.',
    schoolTypes: ['Short Courses', 'Tertiary College'],
    defaultBillingModel: 'Per Module/Course',
    defaultPromotionModel: 'Per Module',
    yearName: '2026 Intake',
    yearStart: '2026-01-01',
    yearEnd: '2026-12-31',
    periods: [
      { name: 'Cohort 1', periodType: 'Course', periodNumber: 1, startDate: '', endDate: '' }
    ]
  }
];

function validatePeriods(yearStart: Date, yearEnd: Date, periods: Array<{ name: string; startDate: string; endDate: string; periodType?: string }>) {
  if (isNaN(yearStart.getTime()) || isNaN(yearEnd.getTime())) {
    return 'Valid academic year start and end dates are required.';
  }
  if (yearEnd <= yearStart) {
    return 'Academic year end date must be after the start date.';
  }
  if (!Array.isArray(periods) || periods.length < 1) {
    return 'At least 1 academic period is required.';
  }

  const parsed = periods.map((p, idx) => ({
    idx,
    name: String(p.name || '').trim(),
    start: new Date(p.startDate),
    end: new Date(p.endDate)
  }));

  for (const p of parsed) {
    if (!p.name) return `Period #${p.idx + 1} must have a name.`;
    if (!periods[p.idx].startDate || !periods[p.idx].endDate || isNaN(p.start.getTime()) || isNaN(p.end.getTime())) {
      return `Period "${p.name}" must have valid start and end dates (no blank dates).`;
    }
    if (p.end <= p.start) {
      return `Period "${p.name}" end date must be after its start date.`;
    }
    if (p.start < yearStart || p.end > yearEnd) {
      return `Period "${p.name}" must fall within the academic year dates.`;
    }
  }

  // Sort by start date and verify no overlap
  const sorted = [...parsed].sort((a, b) => a.start.getTime() - b.start.getTime());
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].start <= sorted[i - 1].end) {
      return `Periods "${sorted[i - 1].name}" and "${sorted[i].name}" overlap.`;
    }
  }

  return null;
}

function resolveSchoolScope(req: AuthRequest): string | null {
  if (req.user?.role === 'SUPER_ADMIN' && req.query.schoolId) {
    return String(req.query.schoolId);
  }
  return req.user?.schoolId || null;
}

/**
 * @route   GET /api/academic-calendar/templates
 * @desc    Returns the 7 Zimbabwe & Tertiary calendar templates
 */
router.get('/templates', requireAuth, (_req: AuthRequest, res: Response) => {
  res.json({ templates: CALENDAR_TEMPLATES });
});

/**
 * @route   GET /api/academic-calendar/current
 * @desc    Returns school's current year, all years/periods, billing/promotion settings, and student lock flag
 */
router.get('/current', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = resolveSchoolScope(req);
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const [school, setting, years, studentCount] = await Promise.all([
      prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, name: true, schoolType: true, type: true } }),
      prisma.schoolSetting.findUnique({ where: { schoolId } }),
      prisma.academicYear.findMany({
        where: { schoolId },
        include: { periods: { orderBy: { periodNumber: 'asc' } }, billingCycles: true },
        orderBy: { startDate: 'desc' }
      }),
      prisma.student.count({ where: { schoolId } })
    ]);

    const currentYear = years.find(y => y.isCurrent) || years[0] || null;
    const currentPeriod = currentYear?.periods.find(p => p.isCurrent) || currentYear?.periods[0] || null;

    res.json({
      school,
      setting,
      calendarCompleted: Boolean(setting?.calendarCompleted && currentYear),
      hasStudents: studentCount > 0,
      studentCount,
      currentYear,
      currentPeriod,
      years
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load academic calendar' });
  }
});

/**
 * @route   POST /api/academic-calendar/setup
 * @desc    Onboarding Step 2 — Save school type, academic year, periods, billing & promotion models in ONE transaction
 */
router.post('/setup', requireAuth, requireRole('SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.role === 'SUPER_ADMIN' && req.body?.schoolId ? String(req.body.schoolId) : req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const {
      schoolType,
      calendarTemplate,
      yearName,
      startDate,
      endDate,
      copyForNextYear = true,
      periods,
      billingModel = 'Per Term/Semester',
      promotionModel = 'Per Year',
      monthlyInstallments = 12,
      chargeRepeatModulesOnly = false
    } = req.body || {};

    if (!yearName?.trim()) return res.status(400).json({ error: 'Academic year name is required.' });
    const yStart = new Date(startDate);
    const yEnd = new Date(endDate);

    const validationError = validatePeriods(yStart, yEnd, periods);
    if (validationError) return res.status(400).json({ error: validationError });

    // Lock check: if first student already exists and billing/promotion model changed without SUPER_ADMIN
    const [existingSetting, studentCount] = await Promise.all([
      prisma.schoolSetting.findUnique({ where: { schoolId } }),
      prisma.student.count({ where: { schoolId } })
    ]);

    if (
      studentCount > 0 &&
      req.user!.role !== 'SUPER_ADMIN' &&
      existingSetting?.calendarCompleted &&
      (existingSetting.billingModel !== billingModel || existingSetting.promotionModel !== promotionModel)
    ) {
      return res.status(403).json({
        error: 'Billing model and promotion model cannot be changed after the first student is added without Super Admin approval.',
        code: 'MODEL_LOCKED_AFTER_STUDENTS'
      });
    }

    const sortedPeriods = [...periods].sort((a: any, b: any) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());

    const result = await prisma.$transaction(async (tx) => {
      // Ensure only ONE current academic year and ONE current period per school
      await tx.academicYear.updateMany({
        where: { schoolId, isCurrent: true },
        data: { isCurrent: false, status: 'Closed' }
      });
      await tx.academicPeriod.updateMany({
        where: { schoolId, isCurrent: true },
        data: { isCurrent: false, status: 'Closed' }
      });

      if (schoolType) {
        await tx.school.update({
          where: { id: schoolId },
          data: { schoolType: String(schoolType) }
        });
      }

      const year = await tx.academicYear.create({
        data: {
          schoolId,
          name: String(yearName).trim(),
          startDate: yStart,
          endDate: yEnd,
          status: 'Current',
          isCurrent: true,
          copyForNextYear: Boolean(copyForNextYear),
          createdBy: req.user!.id
        }
      });

      const createdPeriods = [];
      for (let i = 0; i < sortedPeriods.length; i++) {
        const p = sortedPeriods[i];
        const isFirst = i === 0;
        const period = await tx.academicPeriod.create({
          data: {
            academicYearId: year.id,
            schoolId,
            name: String(p.name).trim(),
            periodType: String(p.periodType || 'Term'),
            periodNumber: i + 1,
            startDate: new Date(p.startDate),
            endDate: new Date(p.endDate),
            isCurrent: isFirst,
            status: isFirst ? 'Active' : 'Upcoming'
          }
        });
        createdPeriods.push(period);

        const billingType =
          billingModel === 'Per Month' ? 'Per Month'
            : billingModel === 'Per Year' ? 'Per Year'
              : billingModel === 'Per Module/Course' ? 'Per Course'
                : period.periodType === 'Semester' ? 'Per Semester' : 'Per Term';

        await tx.billingCycle.create({
          data: {
            schoolId,
            academicYearId: year.id,
            academicPeriodId: period.id,
            name: `${period.name} ${year.name} Fees`,
            billingType
          }
        });
      }

      const setting = await tx.schoolSetting.upsert({
        where: { schoolId },
        update: {
          runningSession: year.name,
          billingModel: String(billingModel),
          promotionModel: String(promotionModel),
          calendarTemplate: calendarTemplate ? String(calendarTemplate) : null,
          monthlyInstallments: Number(monthlyInstallments) || 12,
          chargeRepeatModulesOnly: Boolean(chargeRepeatModulesOnly),
          calendarCompleted: true
        },
        create: {
          schoolId,
          runningSession: year.name,
          billingModel: String(billingModel),
          promotionModel: String(promotionModel),
          calendarTemplate: calendarTemplate ? String(calendarTemplate) : null,
          monthlyInstallments: Number(monthlyInstallments) || 12,
          chargeRepeatModulesOnly: Boolean(chargeRepeatModulesOnly),
          calendarCompleted: true
        }
      });

      await tx.auditLog.create({
        data: {
          action: 'CONFIGURED_ACADEMIC_CALENDAR',
          entityType: 'AcademicYear',
          entityId: year.id,
          actorId: req.user!.id,
          schoolId,
          ipAddress: req.ip || 'unknown',
          details: { yearName: year.name, periodCount: createdPeriods.length, billingModel, promotionModel, schoolType }
        }
      });

      return { year, periods: createdPeriods, setting };
    });

    res.status(201).json({ success: true, ...result });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to save academic calendar' });
  }
});

/**
 * @route   POST /api/academic-calendar/years/next
 * @desc    Create Next Academic Year (copies structure from current year or accepts edited dates)
 */
router.post('/years/next', requireAuth, requireRole('SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.role === 'SUPER_ADMIN' && req.body?.schoolId ? String(req.body.schoolId) : req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const { name, startDate, endDate, periods } = req.body || {};
    const trimmedName = String(name || '').trim();
    if (!trimmedName) return res.status(400).json({ error: 'Next academic year name is required.' });

    const existingYear = await prisma.academicYear.findFirst({
      where: { schoolId, name: trimmedName },
      include: { periods: { orderBy: { periodNumber: 'asc' } } }
    });
    if (existingYear) {
      return res.json({
        success: true,
        alreadyExists: true,
        academicYear: existingYear,
        year: existingYear,
        periods: existingYear.periods
      });
    }

    const yStart = new Date(startDate);
    const yEnd = new Date(endDate);
    const validationError = validatePeriods(yStart, yEnd, periods);
    if (validationError) return res.status(400).json({ error: validationError });

    const sortedPeriods = [...periods].sort((a: any, b: any) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());

    const created = await prisma.$transaction(async (tx) => {
      const year = await tx.academicYear.create({
        data: {
          schoolId,
          name: trimmedName,
          startDate: yStart,
          endDate: yEnd,
          status: 'Upcoming',
          isCurrent: false,
          copyForNextYear: true,
          createdBy: req.user!.id
        }
      });

      const createdPeriods = [];
      for (let i = 0; i < sortedPeriods.length; i++) {
        const p = sortedPeriods[i];
        const period = await tx.academicPeriod.create({
          data: {
            academicYearId: year.id,
            schoolId,
            name: String(p.name).trim(),
            periodType: String(p.periodType || 'Term'),
            periodNumber: i + 1,
            startDate: new Date(p.startDate),
            endDate: new Date(p.endDate),
            isCurrent: false,
            status: 'Upcoming'
          }
        });
        createdPeriods.push(period);
      }

      return { year, periods: createdPeriods };
    });

    await logAction(req, 'CREATED_NEXT_ACADEMIC_YEAR', 'AcademicYear', created.year.id, { name: created.year.name }, 'SUCCESS', schoolId);
    res.status(201).json({ success: true, ...created });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to create next academic year' });
  }
});

/**
 * @route   PUT /api/academic-calendar/periods/:id
 * @desc    Edit Upcoming/Active period dates or name — CLOSED PERIODS CANNOT BE EDITED
 */
router.put('/periods/:id', requireAuth, requireRole('SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const schoolId = req.user!.role === 'SUPER_ADMIN' && req.body?.schoolId ? String(req.body.schoolId) : req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const period = await prisma.academicPeriod.findFirst({
      where: { id, schoolId },
      include: { academicYear: true }
    });
    if (!period) return res.status(404).json({ error: 'Academic period not found for this school.' });

    if (period.status === 'Closed' || period.academicYear.status === 'Closed' || period.academicYear.status === 'Archived') {
      return res.status(403).json({
        error: 'Closed periods and closed academic years cannot be edited (results and fees are locked).',
        code: 'PERIOD_CLOSED_LOCKED'
      });
    }

    const nextName = req.body?.name ? String(req.body.name).trim() : period.name;
    const nextStart = req.body?.startDate ? new Date(req.body.startDate) : period.startDate;
    const nextEnd = req.body?.endDate ? new Date(req.body.endDate) : period.endDate;

    if (nextEnd <= nextStart) {
      return res.status(400).json({ error: 'Period end date must be after start date.' });
    }
    if (nextStart < period.academicYear.startDate || nextEnd > period.academicYear.endDate) {
      return res.status(400).json({ error: 'Period dates must stay within the academic year.' });
    }

    // Check overlap against sibling periods in same year
    const siblings = await prisma.academicPeriod.findMany({
      where: { academicYearId: period.academicYearId, id: { not: period.id } }
    });
    for (const s of siblings) {
      if (nextStart <= s.endDate && nextEnd >= s.startDate) {
        return res.status(400).json({ error: `Dates overlap with "${s.name}".` });
      }
    }

    const updated = await prisma.academicPeriod.update({
      where: { id: period.id },
      data: { name: nextName, startDate: nextStart, endDate: nextEnd }
    });

    await logAction(req, 'UPDATED_ACADEMIC_PERIOD', 'AcademicPeriod', period.id, {
      oldName: period.name,
      newName: updated.name,
      startDate: updated.startDate,
      endDate: updated.endDate
    }, 'SUCCESS', schoolId);

    res.json({ success: true, period: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update academic period' });
  }
});

/**
 * @route   PATCH /api/academic-calendar/settings
 * @desc    Update billingModel / promotionModel — locked after first student unless SUPER_ADMIN
 */
router.patch('/settings', requireAuth, requireRole('SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.role === 'SUPER_ADMIN' && req.body?.schoolId ? String(req.body.schoolId) : req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const { billingModel, promotionModel, monthlyInstallments, chargeRepeatModulesOnly } = req.body || {};
    const studentCount = await prisma.student.count({ where: { schoolId } });

    if (studentCount > 0 && req.user!.role !== 'SUPER_ADMIN') {
      return res.status(403).json({
        error: 'Billing model and promotion model cannot be changed after the first student is added without Super Admin approval.',
        code: 'MODEL_LOCKED_AFTER_STUDENTS'
      });
    }

    const updated = await prisma.schoolSetting.upsert({
      where: { schoolId },
      update: {
        ...(billingModel ? { billingModel: String(billingModel) } : {}),
        ...(promotionModel ? { promotionModel: String(promotionModel) } : {}),
        ...(monthlyInstallments !== undefined ? { monthlyInstallments: Number(monthlyInstallments) } : {}),
        ...(chargeRepeatModulesOnly !== undefined ? { chargeRepeatModulesOnly: Boolean(chargeRepeatModulesOnly) } : {})
      },
      create: {
        schoolId,
        billingModel: billingModel ? String(billingModel) : 'Per Term/Semester',
        promotionModel: promotionModel ? String(promotionModel) : 'Per Year'
      }
    });

    await logAction(req, 'UPDATED_CALENDAR_MODELS', 'SchoolSetting', updated.id, { billingModel, promotionModel }, 'SUCCESS', schoolId);
    res.json({ success: true, setting: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update billing/promotion model' });
  }
});

/**
 * @route   GET /api/academic-calendar/next-billing-date
 * @desc    Resolves ACADEX school billing date from academic_periods.start_date (Monthly = 1st of next month)
 */
router.get('/next-billing-date', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = resolveSchoolScope(req);
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const sub = await prisma.saasSubscription.findFirst({
      where: { schoolId },
      orderBy: { createdAt: 'desc' }
    });
    const interval = sub?.billingInterval || 'Monthly';
    const now = new Date();

    if (interval === 'Monthly') {
      const firstOfNextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      return res.json({ billingInterval: interval, nextBillingDate: firstOfNextMonth, source: 'monthly_first' });
    }

    const nextPeriod = await prisma.academicPeriod.findFirst({
      where: { schoolId, startDate: { gt: now } },
      orderBy: { startDate: 'asc' }
    });
    if (nextPeriod) {
      return res.json({
        billingInterval: interval,
        nextBillingDate: nextPeriod.startDate,
        periodName: nextPeriod.name,
        source: 'academic_period_start'
      });
    }

    res.json({ billingInterval: interval, nextBillingDate: sub?.endDate || null, source: 'subscription_end' });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to compute next billing date' });
  }
});

export default router;

