import crypto from 'crypto';
import express, { Response } from 'express';
import prisma from '../lib/prisma';
import { requireAuth, requireRole, AuthRequest } from '../middleware/auth';
import { logAction } from '../utils/audit';
import { NotificationService } from '../services/notifications';

const router = express.Router();
router.use(requireAuth);

/**
 * @route   POST /api/student-lifecycle/transfer
 * @desc    Transfer ONE student within the SAME academic year & SAME program
 */
router.post('/transfer', requireRole('SCHOOL_ADMIN', 'SECRETARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const { studentId, toClassId, reason = 'Class Balancing', effectiveDate, keepFeesBalance = true } = req.body || {};
    if (!studentId || !toClassId) return res.status(400).json({ error: 'Student and destination class are required.' });

    const [student, currentEnrolment, toClass, currentYear] = await Promise.all([
      prisma.student.findFirst({ where: { id: String(studentId), schoolId } }),
      prisma.enrolment.findFirst({
        where: { studentId: String(studentId), schoolId, status: 'Active' },
        include: { schoolClass: true }
      }),
      prisma.schoolClass.findFirst({ where: { id: String(toClassId), schoolId } }),
      prisma.academicYear.findFirst({ where: { schoolId, isCurrent: true } })
    ]);

    if (!student) return res.status(404).json({ error: 'Student not found in your school.' });
    if (!toClass) return res.status(404).json({ error: 'Destination class not found.' });

    const currentClassId = currentEnrolment?.classId || student.classId;
    if (toClass.id === currentClassId) return res.status(400).json({ error: 'Student is already in that class.' });

    if (currentEnrolment && toClass.academicYearId && toClass.academicYearId !== currentEnrolment.academicYearId) {
      return res.status(400).json({ error: 'Class transfer must be within the same academic year. Use Promotion for next year.' });
    }
    if (currentEnrolment && toClass.programId && toClass.programId !== currentEnrolment.programId) {
      return res.status(400).json({ error: 'Destination class belongs to a different program. Use Change Program instead.' });
    }

    const effDate = effectiveDate ? new Date(effectiveDate) : new Date();
    const resolvedYearId = currentEnrolment?.academicYearId || toClass.academicYearId || currentYear?.id || null;
    const resolvedProgramId = currentEnrolment?.programId || toClass.programId || 'ZIMSEC';

    const result = await prisma.$transaction(async (tx) => {
      if (currentEnrolment) {
        await tx.enrolment.update({
          where: { id: currentEnrolment.id },
          data: { status: 'Transferred', endDate: effDate, promotionReason: String(reason) }
        });
      }

      const newEnrolment = resolvedYearId
        ? await tx.enrolment.create({
            data: {
              studentId: student.id,
              schoolId,
              academicYearId: resolvedYearId,
              classId: toClass.id,
              programId: resolvedProgramId,
              status: 'Active',
              startDate: effDate,
              promotionReason: String(reason)
            }
          })
        : null;

      // Keep student record & admission number untouched; only update current class pointer
      await tx.student.update({
        where: { id: student.id },
        data: { classId: toClass.id }
      });

      await tx.auditLog.create({
        data: {
          action: 'TRANSFERRED_STUDENT',
          entityType: 'Student',
          entityId: student.id,
          actorId: req.user!.id,
          schoolId,
          ipAddress: req.ip || 'unknown',
          details: {
            admissionNumber: student.studentId,
            fromClassId: currentClassId,
            toClassId: toClass.id,
            reason,
            keepFeesBalance: Boolean(keepFeesBalance)
          }
        }
      });

      return newEnrolment;
    });

    res.json({ success: true, newEnrolment: result, admissionNumber: student.studentId });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to transfer student' });
  }
});

/**
 * @route   POST /api/student-lifecycle/promote-single
 * @desc    Promote, repeat, or skip-level (accelerated) a single student
 */
router.post('/promote-single', requireRole('SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const { studentId, toClassId, action = 'Promote', reason, confirmSkip = false } = req.body || {};
    if (!studentId || !toClassId) return res.status(400).json({ error: 'Student and target class are required.' });

    const [student, currentEnrolment, toClass] = await Promise.all([
      prisma.student.findFirst({ where: { id: String(studentId), schoolId } }),
      prisma.enrolment.findFirst({
        where: { studentId: String(studentId), schoolId, status: 'Active' },
        include: { schoolClass: true }
      }),
      prisma.schoolClass.findFirst({ where: { id: String(toClassId), schoolId } })
    ]);

    if (!student || !currentEnrolment || !toClass) {
      return res.status(404).json({ error: 'Student, active enrolment, or target class not found.' });
    }

    const fromLevel = currentEnrolment.schoolClass?.formLevel || 0;
    const toLevel = toClass.formLevel || 0;
    if (action === 'Promote' && fromLevel > 0 && toLevel - fromLevel >= 2 && !confirmSkip) {
      return res.status(400).json({
        error: `This will skip Level ${fromLevel + 1}. Are you sure? Pass confirmSkip=true to confirm.`,
        code: 'CONFIRM_ACCELERATED_SKIP'
      });
    }

    const targetYearId = toClass.academicYearId || currentEnrolment.academicYearId;
    const closedStatus = action === 'Repeat' ? 'Repeated' : 'Promoted';

    const newEnrolment = await prisma.$transaction(async (tx) => {
      await tx.enrolment.update({
        where: { id: currentEnrolment.id },
        data: { status: closedStatus, endDate: new Date(), promotionReason: reason ? String(reason) : action }
      });

      const created = await tx.enrolment.create({
        data: {
          studentId: student.id,
          schoolId,
          academicYearId: targetYearId,
          classId: toClass.id,
          programId: toClass.programId || currentEnrolment.programId,
          status: 'Active',
          startDate: new Date(),
          promotionReason: reason ? String(reason) : action
        }
      });

      await tx.student.update({ where: { id: student.id }, data: { classId: toClass.id } });
      return created;
    });

    await logAction(req, 'PROMOTED_SINGLE_STUDENT', 'Student', student.id, { action, toClassId: toClass.id, admissionNumber: student.studentId }, 'SUCCESS', schoolId);
    res.json({ success: true, newEnrolment, admissionNumber: student.studentId });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to promote student' });
  }
});

/**
 * @route   POST /api/student-lifecycle/promote-bulk
 * @desc    Bulk end-of-year promotion in ONE transaction — blocked if next year's classes do not exist
 */
router.post('/promote-bulk', requireRole('SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const { fromYearId, toYearId, decisions, closeOldYear = true } = req.body || {};
    if (!fromYearId || !toYearId || !Array.isArray(decisions) || decisions.length === 0) {
      return res.status(400).json({ error: 'Source year, target year, and at least one promotion decision are required.' });
    }

    const [fromYear, toYear, nextYearClassCount] = await Promise.all([
      prisma.academicYear.findFirst({ where: { id: String(fromYearId), schoolId } }),
      prisma.academicYear.findFirst({ where: { id: String(toYearId), schoolId } }),
      prisma.schoolClass.count({
        where: {
          schoolId,
          OR: [{ academicYearId: String(toYearId) }, { academicYearId: null }]
        }
      })
    ]);

    if (!fromYear || !toYear) {
      return res.status(404).json({ error: 'Source or target academic year not found for this school.' });
    }

    // Security Test: Block bulk promotion if next year's classes do not exist
    if (nextYearClassCount === 0) {
      return res.status(400).json({
        error: `Create ${toYear.name} classes first`,
        code: 'NEXT_YEAR_CLASSES_MISSING'
      });
    }

    const summary = { promoted: 0, repeated: 0, notPromoted: 0, graduated: 0 };

    await prisma.$transaction(async (tx) => {
      for (const d of decisions) {
        const stuId = String(d.studentId);
        const action = String(d.action || 'Promote');
        const activeEnr = await tx.enrolment.findFirst({
          where: { studentId: stuId, schoolId, academicYearId: fromYear.id, status: 'Active' },
          include: { schoolClass: true }
        });
        const studentRow = !activeEnr
          ? await tx.student.findFirst({ where: { id: stuId, schoolId }, include: { class: true } })
          : null;
        if (!activeEnr && !studentRow) continue;

        if (action === 'Promote' || action === 'Repeat') {
          if (!d.toClassId) throw new Error(`Missing destination class for student ${stuId}`);
          const destClass = await tx.schoolClass.findFirst({
            where: {
              id: String(d.toClassId),
              schoolId,
              OR: [{ academicYearId: toYear.id }, { academicYearId: null }]
            }
          });
          if (!destClass) throw new Error(`Destination class ${d.toClassId} not found in school`);

          if (activeEnr) {
            await tx.enrolment.update({
              where: { id: activeEnr.id },
              data: { status: action === 'Repeat' ? 'Repeated' : 'Promoted', endDate: new Date(), promotionReason: action }
            });
          }

          await tx.enrolment.create({
            data: {
              studentId: stuId,
              schoolId,
              academicYearId: toYear.id,
              classId: destClass.id,
              programId: destClass.programId || activeEnr?.programId || studentRow?.class?.programId || 'ZIMSEC',
              status: 'Active',
              startDate: toYear.startDate,
              promotionReason: action
            }
          });

          await tx.student.update({ where: { id: stuId }, data: { classId: destClass.id } });
          if (action === 'Repeat') summary.repeated++;
          else summary.promoted++;
        } else if (action === 'Do Not Promote') {
          if (activeEnr) {
            await tx.enrolment.update({
              where: { id: activeEnr.id },
              data: { status: 'Dropped', endDate: new Date(), promotionReason: 'Do Not Promote' }
            });
          }
          await tx.student.update({ where: { id: stuId }, data: { currentStatus: 'Inactive', status: 'Inactive' } });
          summary.notPromoted++;
        } else if (action === 'Graduate') {
          if (activeEnr) {
            await tx.enrolment.update({
              where: { id: activeEnr.id },
              data: { status: 'Graduated', endDate: new Date(), promotionReason: 'Graduated' }
            });
          }
          await tx.student.update({ where: { id: stuId }, data: { currentStatus: 'Alumni', status: 'Graduated' } });
          summary.graduated++;
        }
      }

      if (closeOldYear) {
        await tx.academicYear.update({ where: { id: fromYear.id }, data: { status: 'Closed', isCurrent: false } });
        await tx.academicPeriod.updateMany({ where: { academicYearId: fromYear.id }, data: { status: 'Closed', isCurrent: false } });
        await tx.academicYear.update({ where: { id: toYear.id }, data: { status: 'Current', isCurrent: true } });
        const firstNextPeriod = await tx.academicPeriod.findFirst({ where: { academicYearId: toYear.id }, orderBy: { periodNumber: 'asc' } });
        if (firstNextPeriod) {
          await tx.academicPeriod.update({ where: { id: firstNextPeriod.id }, data: { status: 'Active', isCurrent: true } });
        }
      }

      await tx.auditLog.create({
        data: {
          action: 'BULK_PROMOTION_COMPLETED',
          entityType: 'AcademicYear',
          entityId: fromYear.id,
          actorId: req.user!.id,
          schoolId,
          ipAddress: req.ip || 'unknown',
          details: { fromYear: fromYear.name, toYear: toYear.name, ...summary }
        }
      });
    });

    res.json({ success: true, summary });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Bulk promotion failed (transaction rolled back).' });
  }
});

/**
 * @route   POST /api/student-lifecycle/change-program
 * @desc    Change student program (e.g. ZIMSEC -> Cambridge), archive old enrolment, optional balance-difference invoice
 */
router.post('/change-program', requireRole('SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const { studentId, toClassId, newProgramId, feeDifference = 0 } = req.body || {};
    if (!studentId || !toClassId || !newProgramId?.trim()) {
      return res.status(400).json({ error: 'Student, destination class, and new program are required.' });
    }

    const [student, activeEnr, toClass] = await Promise.all([
      prisma.student.findFirst({ where: { id: String(studentId), schoolId } }),
      prisma.enrolment.findFirst({ where: { studentId: String(studentId), schoolId, status: 'Active' } }),
      prisma.schoolClass.findFirst({ where: { id: String(toClassId), schoolId } })
    ]);
    if (!student || !activeEnr || !toClass) return res.status(404).json({ error: 'Student, active enrolment, or target class not found.' });

    const diff = Number(feeDifference) || 0;

    const result = await prisma.$transaction(async (tx) => {
      await tx.enrolment.update({
        where: { id: activeEnr.id },
        data: { status: 'Program Changed', endDate: new Date(), promotionReason: `Changed to ${newProgramId}` }
      });

      const nextEnr = await tx.enrolment.create({
        data: {
          studentId: student.id,
          schoolId,
          academicYearId: activeEnr.academicYearId,
          classId: toClass.id,
          programId: String(newProgramId).trim(),
          status: 'Active',
          startDate: new Date(),
          promotionReason: `Program Change from ${activeEnr.programId}`
        }
      });

      await tx.student.update({ where: { id: student.id }, data: { classId: toClass.id } });

      let feeInvoice = null;
      if (diff > 0) {
        feeInvoice = await tx.fee.create({
          data: {
            studentId: student.id,
            schoolId,
            term: 'Term 1',
            year: new Date().getFullYear(),
            description: `Program Change Difference (${activeEnr.programId} -> ${newProgramId})`,
            amount: diff,
            dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
            status: 'unpaid'
          }
        });
      }

      return { nextEnr, feeInvoice };
    });

    await logAction(req, 'CHANGED_STUDENT_PROGRAM', 'Student', student.id, { oldProgram: activeEnr.programId, newProgram: newProgramId, feeDifference: diff }, 'SUCCESS', schoolId);
    res.json({ success: true, ...result });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to change student program' });
  }
});

/**
 * @route   POST /api/student-lifecycle/graduate
 * @desc    Graduate single student or entire class -> Alumni record, deactivate Student login, create Alumni invite
 */
router.post('/graduate', requireRole('SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const { studentId, classId, graduationYear, reason = 'Graduated', contactEmail, contactPhone } = req.body || {};
    if (!studentId && !classId) return res.status(400).json({ error: 'Provide either studentId or classId to graduate.' });

    const targetStudents = studentId
      ? await prisma.student.findMany({
          where: { id: String(studentId), schoolId },
          include: { user: true, class: true, enrolments: { where: { status: 'Active' }, include: { schoolClass: true } } }
        })
      : await prisma.student.findMany({
          where: {
            schoolId,
            OR: [
              { enrolments: { some: { classId: String(classId), status: 'Active' } } },
              { classId: String(classId), currentStatus: { notIn: ['Alumni', 'Graduated'] } }
            ]
          },
          include: { user: true, class: true, enrolments: { where: { status: 'Active' }, include: { schoolClass: true } } }
        });

    if (targetStudents.length === 0) return res.status(404).json({ error: 'No active students found to graduate.' });

    const gradYear = String(graduationYear || new Date().getFullYear());
    const frontendBase = process.env.FRONTEND_URL || 'http://localhost:5173';
    const graduatedList: Array<{ studentId: string; admissionNumber: string; alumniEmail: string | null; inviteUrl: string | null }> = [];

    await prisma.$transaction(async (tx) => {
      for (const stu of targetStudents) {
        const activeEnr = stu.enrolments[0];
        if (activeEnr) {
          await tx.enrolment.update({
            where: { id: activeEnr.id },
            data: { status: 'Graduated', endDate: new Date(), promotionReason: String(reason) }
          });
        }

        await tx.student.update({
          where: { id: stu.id },
          data: { currentStatus: 'Alumni', status: 'Graduated' }
        });

        // Deactivate Student login & revoke active sessions
        let alumniEmail = (contactEmail ? String(contactEmail) : stu.email || stu.user?.email || '').trim().toLowerCase() || null;
        if (stu.userId) {
          const archivedEmail = `graduated.${stu.id}@archived.acadex.local`;
          await tx.user.update({
            where: { id: stu.userId },
            data: {
              status: 'Deactivated',
              isLocked: true,
              ...(alumniEmail && stu.user?.email?.toLowerCase() === alumniEmail ? { email: archivedEmail } : {})
            }
          });
          await tx.userSession.updateMany({ where: { userId: stu.userId }, data: { isValid: false } });
        }

        await tx.alumniProfile.upsert({
          where: { studentId: stu.id },
          update: {
            graduationYear: gradYear,
            finalClass: activeEnr?.schoolClass?.name || stu.class?.name || null,
            finalProgram: activeEnr?.programId || stu.class?.programId || null,
            contactEmail: alumniEmail,
            contactPhone: contactPhone ? String(contactPhone) : stu.phone || null,
            currentStatus: 'Alumni - Active',
            alumniPortalAccess: true
          },
          create: {
            studentId: stu.id,
            schoolId,
            graduationYear: gradYear,
            finalClass: activeEnr?.schoolClass?.name || stu.class?.name || null,
            finalProgram: activeEnr?.programId || stu.class?.programId || null,
            contactEmail: alumniEmail,
            contactPhone: contactPhone ? String(contactPhone) : stu.phone || null,
            currentStatus: 'Alumni - Active',
            alumniPortalAccess: true
          }
        });

        let inviteUrl: string | null = null;
        if (alumniEmail) {
          const existingEmailUser = await tx.user.findUnique({ where: { email: alumniEmail } });
          if (!existingEmailUser) {
            const token = crypto.randomBytes(16).toString('hex');
            await tx.user.create({
              data: {
                email: alumniEmail,
                password: `INVITED_PENDING_${crypto.randomBytes(24).toString('hex')}`,
                name: stu.name,
                phone: contactPhone ? String(contactPhone) : stu.phone || null,
                role: 'ALUMNI',
                status: 'Invited',
                schoolId,
                linkedStudentId: stu.id,
                createdBy: req.user!.id
              }
            });
            await tx.invite.create({
              data: {
                schoolId,
                email: alumniEmail,
                role: 'ALUMNI',
                token,
                status: 'Pending',
                expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000),
                createdBy: req.user!.id,
                linkedStudentId: stu.id
              }
            });
            inviteUrl = `${frontendBase}/accept-invite?token=${token}`;
          }
        }

        graduatedList.push({ studentId: stu.id, admissionNumber: stu.studentId, alumniEmail, inviteUrl });
      }

      await tx.auditLog.create({
        data: {
          action: 'GRADUATED_TO_ALUMNI',
          entityType: 'AlumniProfile',
          entityId: classId ? String(classId) : String(studentId),
          actorId: req.user!.id,
          schoolId,
          ipAddress: req.ip || 'unknown',
          details: { count: graduatedList.length, graduationYear: gradYear, reason }
        }
      });
    });

    for (const g of graduatedList) {
      if (g.alumniEmail && g.inviteUrl) {
        void NotificationService.enqueue({
          type: 'Email',
          schoolId,
          senderId: req.user!.id,
          recipientEmail: g.alumniEmail,
          payload: {
            subject: `Welcome to the Alumni Portal (Class of ${gradYear})`,
            body: `Congratulations on graduating! Activate your Alumni Portal account within 72 hours:\n${g.inviteUrl}`
          }
        }).catch(() => {});
      }
    }

    res.json({ success: true, graduatedCount: graduatedList.length, graduated: graduatedList });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to graduate student(s)' });
  }
});

/**
 * @route   GET /api/student-lifecycle/alumni
 * @desc    [SCHOOL_ADMIN] List school alumni directory
 */
router.get('/alumni', requireRole('SCHOOL_ADMIN', 'SECRETARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const alumni = await prisma.alumniProfile.findMany({
      where: { schoolId },
      include: { student: { select: { id: true, studentId: true, name: true, dob: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200
    });
    res.json({ alumni });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load alumni' });
  }
});

/**
 * @route   POST /api/student-lifecycle/alumni/resend-invite
 * @desc    [SCHOOL_ADMIN] Lost access recovery: verify Admission Number + Date of Birth -> Resend Invite
 */
router.post('/alumni/resend-invite', requireRole('SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { admissionNumber, dateOfBirth } = req.body || {};
    if (!admissionNumber?.trim() || !dateOfBirth) {
      return res.status(400).json({ error: 'Admission number and date of birth are required to verify identity.' });
    }

    const student = await prisma.student.findFirst({
      where: { schoolId, studentId: String(admissionNumber).trim() },
      include: { alumniProfile: true }
    });
    if (!student || !student.alumniProfile) {
      return res.status(404).json({ error: 'Alumni record not found for that admission number.' });
    }

    const dobExpected = student.dob ? student.dob.toISOString().slice(0, 10) : '';
    const dobProvided = String(dateOfBirth).slice(0, 10);
    if (!dobExpected || dobExpected !== dobProvided) {
      return res.status(403).json({ error: 'Date of birth verification failed.' });
    }

    const email = student.alumniProfile.contactEmail;
    if (!email) return res.status(400).json({ error: 'No contact email on file for this alumni.' });

    const token = crypto.randomBytes(16).toString('hex');
    await prisma.invite.create({
      data: {
        schoolId,
        email,
        role: 'ALUMNI',
        token,
        status: 'Pending',
        expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000),
        createdBy: req.user!.id,
        linkedStudentId: student.id
      }
    });

    const frontendBase = process.env.FRONTEND_URL || 'http://localhost:5173';
    res.json({ success: true, inviteUrl: `${frontendBase}/accept-invite?token=${token}` });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to resend alumni invite' });
  }
});

/**
 * @route   GET /api/student-lifecycle/alumni/me
 * @desc    [ALUMNI] Strictly shows ONLY their own history & certificates — NO current students, NO fees
 */
router.get('/alumni/me', requireRole('ALUMNI'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const user = await prisma.user.findUnique({ where: { id: req.user!.id }, select: { linkedStudentId: true } });
    if (!user?.linkedStudentId) return res.status(403).json({ error: 'No alumni student record linked.' });

    const [profile, enrolments, grades] = await Promise.all([
      prisma.alumniProfile.findFirst({ where: { studentId: user.linkedStudentId, schoolId }, include: { student: { select: { studentId: true, name: true } } } }),
      prisma.enrolment.findMany({
        where: { studentId: user.linkedStudentId, schoolId },
        include: { schoolClass: { select: { name: true } }, academicYear: { select: { name: true } } },
        orderBy: { startDate: 'desc' }
      }),
      prisma.grade.findMany({
        where: { studentId: user.linkedStudentId, schoolId },
        include: { subject: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 100
      })
    ]);

    res.json({ profile, enrolments, resultsHistory: grades });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load alumni portal' });
  }
});

export default router;

