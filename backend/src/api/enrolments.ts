import crypto from 'crypto';
import express, { Response } from 'express';
import prisma from '../lib/prisma';
import { requireAuth, requireRole, AuthRequest } from '../middleware/auth';
import { logAction } from '../utils/audit';

const router = express.Router();

router.use(requireAuth);

// Helper: ensure Academic Calendar has been set before creating classes or enrolling students
async function requireCalendarConfigured(schoolId: string): Promise<{ ok: boolean; currentYear?: any; error?: string }> {
  const [setting, currentYear] = await Promise.all([
    prisma.schoolSetting.findUnique({ where: { schoolId }, select: { calendarCompleted: true } }),
    prisma.academicYear.findFirst({ where: { schoolId, isCurrent: true } })
  ]);
  if (!setting?.calendarCompleted || !currentYear) {
    return {
      ok: false,
      error: 'Please complete Step 2 (Set Your Academic Calendar) before adding classes or enrolling students.'
    };
  }
  return { ok: true, currentYear };
}

/**
 * @route   GET /api/enrolments/classes
 * @desc    List classes for this school filtered by optional academicYearId / programId
 */
router.get('/classes', requireRole('SCHOOL_ADMIN', 'TEACHER', 'BURSAR', 'SECRETARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const academicYearId = req.query.academicYearId ? String(req.query.academicYearId) : undefined;
    const programId = req.query.programId ? String(req.query.programId) : undefined;

    const [classes, years] = await Promise.all([
      prisma.schoolClass.findMany({
        where: {
          schoolId,
          ...(academicYearId ? { academicYearId } : {}),
          ...(programId ? { programId } : {})
        },
        include: {
          academicYear: { select: { id: true, name: true, status: true } },
          teacher: { include: { user: { select: { id: true, name: true } } } },
          _count: { select: { enrolments: { where: { status: 'Active' } } } }
        },
        orderBy: [{ formLevel: 'asc' }, { name: 'asc' }]
      }),
      prisma.academicYear.findMany({ where: { schoolId }, orderBy: { startDate: 'desc' } })
    ]);

    res.json({ classes, years });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load classes' });
  }
});

/**
 * @route   POST /api/enrolments/classes
 * @desc    Create a class linked to an AcademicYear, formLevel (1-6), programId (ZIMSEC/Cambridge/ECD), capacity
 */
router.post('/classes', requireRole('SCHOOL_ADMIN', 'SECRETARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const cal = await requireCalendarConfigured(schoolId);
    if (!cal.ok) return res.status(400).json({ error: cal.error, code: 'CALENDAR_REQUIRED' });

    const { name, level, formLevel, programId = 'ZIMSEC', academicYearId, capacity, teacherId } = req.body || {};
    if (!name?.trim()) return res.status(400).json({ error: 'Class name is required (e.g. Form 1A, Grade 7).' });

    const resolvedYearId = academicYearId ? String(academicYearId) : cal.currentYear!.id;
    const targetYear = await prisma.academicYear.findFirst({ where: { id: resolvedYearId, schoolId } });
    if (!targetYear) return res.status(404).json({ error: 'Academic year not found for this school.' });

    const created = await prisma.schoolClass.create({
      data: {
        schoolId,
        academicYearId: targetYear.id,
        name: String(name).trim(),
        level: String(level || (formLevel ? `Level ${formLevel}` : name)).trim(),
        formLevel: formLevel !== undefined && formLevel !== '' ? Number(formLevel) : null,
        programId: String(programId || 'ZIMSEC').trim(),
        capacity: capacity ? Number(capacity) : null,
        teacherId: teacherId ? String(teacherId) : null
      },
      include: { academicYear: { select: { id: true, name: true } } }
    });

    await logAction(req, 'CREATED_CLASS', 'SchoolClass', created.id, { name: created.name, formLevel: created.formLevel, programId: created.programId, academicYear: targetYear.name }, 'SUCCESS', schoolId);
    res.status(201).json({ success: true, schoolClass: created });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to create class' });
  }
});

/**
 * @route   GET /api/enrolments/students
 * @desc    List students in this school with their active enrolment and full enrolment history
 */
router.get('/students', requireRole('SCHOOL_ADMIN', 'TEACHER', 'BURSAR', 'SECRETARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const search = String(req.query.search || '').trim();
    const classId = req.query.classId ? String(req.query.classId) : undefined;
    const status = req.query.status ? String(req.query.status) : undefined;

    const students = await prisma.student.findMany({
      where: {
        schoolId,
        ...(status && status !== 'All' ? { currentStatus: status } : {}),
        ...(search ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { studentId: { contains: search, mode: 'insensitive' } }
          ]
        } : {}),
        ...(classId ? {
          OR: [
            { classId },
            { enrolments: { some: { classId, status: 'Active' } } }
          ]
        } : {})
      },
      include: {
        class: { select: { id: true, name: true, level: true, formLevel: true, programId: true, academicYearId: true } },
        enrolments: {
          include: {
            schoolClass: { select: { id: true, name: true, formLevel: true, programId: true } },
            academicYear: { select: { id: true, name: true, status: true } }
          },
          orderBy: { startDate: 'desc' }
        },
        moduleEnrolments: { orderBy: { createdAt: 'desc' } }
      },
      orderBy: { name: 'asc' },
      take: 1000
    });

    res.json({ students });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load students & enrolments' });
  }
});

/**
 * @route   POST /api/enrolments/students
 * @desc    Create a permanent Student (unique immutable admission number) + initial Active Enrolment in ONE transaction
 */
router.post('/students', requireRole('SCHOOL_ADMIN', 'SECRETARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const cal = await requireCalendarConfigured(schoolId);
    if (!cal.ok) return res.status(400).json({ error: cal.error, code: 'CALENDAR_REQUIRED' });

    const { firstName, lastName, dob, gender, classId, programId, admissionNumber, studentEmail } = req.body || {};
    if (!firstName?.trim() || !lastName?.trim() || !classId) {
      return res.status(400).json({ error: 'First name, last name, and class are required.' });
    }

    const normalizedStudentEmail = studentEmail?.trim() ? String(studentEmail).trim().toLowerCase() : null;
    if (normalizedStudentEmail) {
      const dupUser = await prisma.user.findUnique({ where: { email: normalizedStudentEmail } });
      if (dupUser) return res.status(409).json({ error: 'A user with this student email already exists.' });
    }

    const schoolClass = await prisma.schoolClass.findFirst({ where: { id: String(classId), schoolId } });
    if (!schoolClass) return res.status(404).json({ error: 'Class not found for this school.' });

    // Capacity check
    if (schoolClass.capacity) {
      const enrolledCount = await prisma.enrolment.count({ where: { schoolId, classId: schoolClass.id, status: 'Active' } });
      if (enrolledCount >= schoolClass.capacity) {
        return res.status(400).json({ error: `Class "${schoolClass.name}" is at full capacity (${schoolClass.capacity}).` });
      }
    }

    const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { code: true, subdomain: true } });
    const count = await prisma.student.count({ where: { schoolId } });
    const prefix = (school?.code || 'STU').replace(/[^A-Z0-9]/gi, '').slice(0, 6).toUpperCase();
    const finalAdmissionNo = admissionNumber?.trim()
      ? String(admissionNumber).trim().toUpperCase()
      : `${prefix}-${String(count + 1).padStart(4, '0')}`;

    const dup = await prisma.student.findFirst({ where: { schoolId, studentId: finalAdmissionNo } });
    if (dup) return res.status(409).json({ error: `Admission number "${finalAdmissionNo}" already exists.` });

    const fullName = `${String(firstName).trim()} ${String(lastName).trim()}`;
    const academicYearId = schoolClass.academicYearId || cal.currentYear!.id;

    const inviteToken = normalizedStudentEmail ? crypto.randomBytes(16).toString('hex') : null;

    const result = await prisma.$transaction(async (tx) => {
      let studentUserId: string | null = null;
      if (normalizedStudentEmail) {
        const stuUser = await tx.user.create({
          data: {
            email: normalizedStudentEmail,
            password: `INVITED_PENDING_${crypto.randomBytes(24).toString('hex')}`,
            name: fullName,
            role: 'STUDENT',
            status: 'Invited',
            schoolId,
            createdBy: req.user!.id
          }
        });
        studentUserId = stuUser.id;
      }

      const student = await tx.student.create({
        data: {
          schoolId,
          studentId: finalAdmissionNo,
          name: fullName,
          email: normalizedStudentEmail,
          userId: studentUserId,
          dob: dob ? new Date(dob) : null,
          gender: gender ? String(gender) : null,
          classId: schoolClass.id,
          status: 'Enrolled',
          currentStatus: 'Active Student'
        }
      });

      if (studentUserId && inviteToken && normalizedStudentEmail) {
        await tx.user.update({ where: { id: studentUserId }, data: { linkedStudentId: student.id } });
        await tx.invite.create({
          data: {
            schoolId,
            email: normalizedStudentEmail,
            role: 'STUDENT',
            token: inviteToken,
            status: 'Pending',
            expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000),
            createdBy: req.user!.id,
            linkedStudentId: student.id
          }
        });
      }

      const enrolment = await tx.enrolment.create({
        data: {
          studentId: student.id,
          schoolId,
          academicYearId,
          classId: schoolClass.id,
          programId: String(programId || schoolClass.programId || 'ZIMSEC'),
          status: 'Active',
          startDate: new Date()
        }
      });

      await tx.auditLog.create({
        data: {
          action: 'ENROLLED_NEW_STUDENT',
          entityType: 'Student',
          entityId: student.id,
          actorId: req.user!.id,
          schoolId,
          ipAddress: req.ip || 'unknown',
          details: { admissionNumber: finalAdmissionNo, name: fullName, classId: schoolClass.id, academicYearId, invitedEmail: normalizedStudentEmail }
        }
      });

      return { student, enrolment };
    });

    const frontendBase = process.env.FRONTEND_URL || 'http://localhost:5173';
    const studentInviteUrl = inviteToken
      ? `${frontendBase}/accept-invite?token=${inviteToken}${school?.subdomain ? `&subdomain=${school.subdomain}` : ''}`
      : null;

    res.status(201).json({ success: true, ...result, studentInviteUrl });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to enrol student' });
  }
});

/**
 * @route   POST /api/enrolments/modules
 * @desc    Tertiary: enrol student in a module or mark status (Passed/Failed/Repeat/Carry Over)
 */
router.post('/modules', requireRole('SCHOOL_ADMIN', 'SECRETARY', 'TEACHER'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const { studentId, academicPeriodId, moduleCode, moduleName, status = 'Enrolled', grade } = req.body || {};
    if (!studentId || !academicPeriodId || !moduleCode?.trim() || !moduleName?.trim()) {
      return res.status(400).json({ error: 'Student, academic period, module code, and module name are required.' });
    }

    const [student, period] = await Promise.all([
      prisma.student.findFirst({ where: { id: String(studentId), schoolId } }),
      prisma.academicPeriod.findFirst({ where: { id: String(academicPeriodId), schoolId } })
    ]);
    if (!student) return res.status(404).json({ error: 'Student not found in your school.' });
    if (!period) return res.status(404).json({ error: 'Academic period not found in your school.' });

    const mod = await prisma.moduleEnrolment.create({
      data: {
        studentId: student.id,
        schoolId,
        academicPeriodId: period.id,
        moduleCode: String(moduleCode).trim().toUpperCase(),
        moduleName: String(moduleName).trim(),
        status: String(status),
        grade: grade ? String(grade) : null
      }
    });

    res.status(201).json({ success: true, moduleEnrolment: mod });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to save module enrolment' });
  }
});

/**
 * @route   POST /api/enrolments/modules/:id/repeat
 * @desc    Tertiary: if a student fails one module, repeat ONLY that module in the target period
 */
router.post('/modules/:id/repeat', requireRole('SCHOOL_ADMIN', 'SECRETARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const id = String(req.params.id);
    const nextAcademicPeriodId = String(req.body?.nextAcademicPeriodId || '');
    if (!nextAcademicPeriodId) return res.status(400).json({ error: 'Target academic period is required.' });

    const [failedMod, targetPeriod] = await Promise.all([
      prisma.moduleEnrolment.findFirst({ where: { id, schoolId } }),
      prisma.academicPeriod.findFirst({ where: { id: nextAcademicPeriodId, schoolId } })
    ]);
    if (!failedMod) return res.status(404).json({ error: 'Module enrolment not found for this school.' });
    if (!targetPeriod) return res.status(404).json({ error: 'Target academic period not found for this school.' });

    const repeated = await prisma.$transaction(async (tx) => {
      await tx.moduleEnrolment.update({ where: { id: failedMod.id }, data: { status: 'Failed' } });
      return tx.moduleEnrolment.create({
        data: {
          studentId: failedMod.studentId,
          schoolId,
          academicPeriodId: targetPeriod.id,
          moduleCode: failedMod.moduleCode,
          moduleName: failedMod.moduleName,
          status: 'Repeat'
        }
      });
    });

    res.status(201).json({ success: true, repeatedModule: repeated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to schedule module repeat' });
  }
});

export default router;

