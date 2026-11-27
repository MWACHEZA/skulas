import crypto from 'crypto';
import express, { Request, Response } from 'express';
import prisma from '../lib/prisma';
import { requireAuth, requireRole, AuthRequest } from '../middleware/auth';
import { logAction } from '../utils/audit';
import { NotificationService } from '../services/notifications';

const router = express.Router();

const FRIENDLY_STATUS_MESSAGES: Record<string, string> = {
  Submitted: 'Your application has been received and is awaiting document verification.',
  'Documents Pending': 'Some required documents need attention. Please contact the admissions office.',
  'Under Review': 'Our admissions team is currently reviewing your application.',
  Shortlisted: 'Congratulations! Your child has been shortlisted for entrance assessment / interview.',
  'Exam Done': 'Entrance assessment completed. Results are being finalised.',
  'Offered Place': 'Congratulations! A place has been offered. Please accept and pay the acceptance fee before the deadline.',
  'Offer Accepted - Awaiting Payment': 'Offer accepted! Please submit your acceptance fee payment proof to complete enrolment.',
  Enrolled: 'Welcome! Your child is officially enrolled. Check your email/WhatsApp for your Student & Parent portal invite links.',
  Rejected: 'We regret we could not offer a place at this time.',
  'Waiting List': 'Your child is on our waiting list. We will notify you immediately if a place opens.',
  Withdrawn: 'This application has been withdrawn.'
};

async function findSchoolBySlugOrCode(identifier: string) {
  const clean = identifier.trim();
  return prisma.school.findFirst({
    where: {
      OR: [
        { code: { equals: clean, mode: 'insensitive' } },
        { subdomain: { equals: clean, mode: 'insensitive' } },
        { slug: { equals: clean, mode: 'insensitive' } }
      ]
    },
    select: { id: true, name: true, code: true, subdomain: true }
  });
}

// ═════════════════════════════════════════════════════════════════════════════
// PUBLIC ROUTES (NO LOGIN REQUIRED — NEVER CREATES STUDENT OR USER!)
// ═════════════════════════════════════════════════════════════════════════════

router.get('/public/:schoolCode/config', async (req: Request, res: Response) => {
  try {
    const school = await findSchoolBySlugOrCode(String(req.params.schoolCode));
    if (!school) return res.status(404).json({ error: 'School not found' });

    const targetYear = await prisma.academicYear.findFirst({
      where: { schoolId: school.id, status: { in: ['Upcoming', 'Current'] } },
      orderBy: { startDate: 'desc' }
    });
    if (!targetYear) {
      return res.json({ school, isOpen: false, message: 'Applications are currently closed. Please contact school.' });
    }

    const setting = await prisma.admissionSetting.findUnique({
      where: { schoolId_academicYearId: { schoolId: school.id, academicYearId: targetYear.id } }
    });

    const now = new Date();
    const isWithinWindow =
      Boolean(setting?.isOpen) &&
      (!setting?.openDate || now >= setting.openDate) &&
      (!setting?.closeDate || now <= setting.closeDate);

    if (!setting || !isWithinWindow) {
      return res.json({
        school,
        academicYear: targetYear,
        isOpen: false,
        message: `Applications for ${targetYear.name} are closed. Please contact school.`
      });
    }

    res.json({
      school,
      academicYear: targetYear,
      isOpen: true,
      setting
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load admissions info' });
  }
});

router.post('/public/:schoolCode/apply', async (req: Request, res: Response) => {
  try {
    const school = await findSchoolBySlugOrCode(String(req.params.schoolCode));
    if (!school) return res.status(404).json({ error: 'School not found' });

    const {
      academicYearId,
      classAppliedFor,
      programId = 'ZIMSEC',
      boardingType = 'Day',
      childFirstName,
      childSurname,
      childDob,
      childGender,
      previousSchool,
      previousGrade,
      medicalNotes,
      parentName,
      parentRelationship = 'Parent',
      parentPhone,
      parentEmail,
      parentIdNumber,
      parentAddress,
      documents = [],
      applicationFeeMethod,
      applicationFeeTxCode,
      applicationFeeProofUrl
    } = req.body || {};

    if (!classAppliedFor?.trim() || !childFirstName?.trim() || !childSurname?.trim() || !parentName?.trim() || !parentPhone?.trim() || !parentEmail?.trim()) {
      return res.status(400).json({ error: 'Child details, class applied for, parent name, phone, and email are required.' });
    }

    const year = academicYearId
      ? await prisma.academicYear.findFirst({ where: { id: String(academicYearId), schoolId: school.id } })
      : await prisma.academicYear.findFirst({ where: { schoolId: school.id }, orderBy: { startDate: 'desc' } });
    if (!year) return res.status(400).json({ error: 'No active intake year configured for this school.' });

    const setting = await prisma.admissionSetting.findUnique({
      where: { schoolId_academicYearId: { schoolId: school.id, academicYearId: year.id } }
    });
    if (!setting || !setting.isOpen) {
      return res.status(403).json({ error: `Applications for ${year.name} are closed. Please contact school.` });
    }

    // Block duplicate applications (same child + parent phone for same year)
    const normalizedPhone = String(parentPhone).replace(/[\s-]/g, '').trim();
    const dup = await prisma.admissionApplication.findFirst({
      where: {
        schoolId: school.id,
        academicYearId: year.id,
        childFirstName: { equals: String(childFirstName).trim(), mode: 'insensitive' },
        childSurname: { equals: String(childSurname).trim(), mode: 'insensitive' },
        parentPhone: normalizedPhone,
        status: { not: 'Withdrawn' }
      }
    });
    if (dup) {
      return res.status(409).json({ error: `An application for ${childFirstName} ${childSurname} already exists (${dup.applicationNumber}).` });
    }

    const prefix = (school.code || 'APP').replace(/[^A-Z0-9]/gi, '').slice(0, 6).toUpperCase();
    const seq = String((await prisma.admissionApplication.count({ where: { schoolId: school.id } })) + 1).padStart(5, '0');
    const applicationNumber = `${prefix}-APP-${year.name.slice(0, 4)}-${seq}-${Math.floor(10 + Math.random() * 89)}`;

    // Creates ONLY AdmissionApplication (+ optional AdmissionPayment). NEVER creates Student or User!
    const created = await prisma.$transaction(async (tx) => {
      const app = await tx.admissionApplication.create({
        data: {
          applicationNumber,
          schoolId: school.id,
          academicYearId: year.id,
          classAppliedFor: String(classAppliedFor).trim(),
          programId: String(programId),
          boardingType: String(boardingType),
          childFirstName: String(childFirstName).trim(),
          childSurname: String(childSurname).trim(),
          childDob: childDob ? new Date(childDob) : null,
          childGender: childGender ? String(childGender) : null,
          previousSchool: previousSchool ? String(previousSchool).trim() : null,
          previousGrade: previousGrade ? String(previousGrade).trim() : null,
          medicalNotes: medicalNotes ? String(medicalNotes).trim() : null,
          parentName: String(parentName).trim(),
          parentRelationship: String(parentRelationship),
          parentPhone: normalizedPhone,
          parentEmail: String(parentEmail).trim().toLowerCase(),
          parentIdNumber: parentIdNumber ? String(parentIdNumber).trim() : null,
          parentAddress: parentAddress ? String(parentAddress).trim() : null,
          documentsJson: documents,
          status: 'Submitted',
          studentIdCreated: null
        }
      });

      if (setting.applicationFee > 0 && applicationFeeTxCode?.trim()) {
        await tx.admissionPayment.create({
          data: {
            applicationId: app.id,
            schoolId: school.id,
            amount: setting.applicationFee,
            type: 'Application Fee',
            method: String(applicationFeeMethod || 'EcoCash'),
            transactionCode: String(applicationFeeTxCode).trim(),
            proofImageUrl: applicationFeeProofUrl ? String(applicationFeeProofUrl) : null,
            status: 'Pending'
          }
        });
      }

      return app;
    });

    const msg = `Application received for ${created.childFirstName} ${created.childSurname} at ${school.name}! Tracking Number: ${created.applicationNumber}. Track status online using your application number & phone.`;
    void NotificationService.enqueue({
      type: 'Email',
      schoolId: school.id,
      senderId: 'PUBLIC_ADMISSIONS',
      recipientEmail: created.parentEmail,
      payload: { subject: `Application Received - ${created.applicationNumber}`, body: msg }
    }).catch(() => {});
    void NotificationService.enqueue({
      type: 'WhatsApp',
      schoolId: school.id,
      senderId: 'PUBLIC_ADMISSIONS',
      recipientPhone: created.parentPhone,
      payload: { message: msg }
    }).catch(() => {});

    res.status(201).json({
      success: true,
      applicationNumber: created.applicationNumber,
      application: created
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to submit application' });
  }
});

router.post('/public/track', async (req: Request, res: Response) => {
  try {
    const appNo = String(req.body?.applicationNumber || '').trim();
    const phone = String(req.body?.parentPhone || '').replace(/[\s-]/g, '').trim();
    if (!appNo || !phone) return res.status(400).json({ error: 'Application number and parent phone are required.' });

    const application = await prisma.admissionApplication.findFirst({
      where: { applicationNumber: appNo, parentPhone: phone },
      include: { payments: { orderBy: { createdAt: 'desc' } } }
    });
    if (!application) return res.status(404).json({ error: 'No matching application found. Check your application number and phone.' });

    res.json({
      application,
      friendlyMessage: FRIENDLY_STATUS_MESSAGES[application.status] || application.status
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to track application' });
  }
});

router.post('/public/respond-offer', async (req: Request, res: Response) => {
  try {
    const appNo = String(req.body?.applicationNumber || '').trim();
    const phone = String(req.body?.parentPhone || '').replace(/[\s-]/g, '').trim();
    const decision = String(req.body?.decision || '').trim(); // Accept | Decline
    const { method = 'EcoCash', transactionCode, proofImageUrl } = req.body || {};

    const app = await prisma.admissionApplication.findFirst({ where: { applicationNumber: appNo, parentPhone: phone } });
    if (!app) return res.status(404).json({ error: 'Application not found.' });
    if (app.status !== 'Offered Place' && app.status !== 'Offer Accepted - Awaiting Payment') {
      return res.status(400).json({ error: `Cannot respond to offer when status is "${app.status}".` });
    }

    if (decision === 'Decline') {
      const updated = await prisma.admissionApplication.update({ where: { id: app.id }, data: { status: 'Withdrawn' } });
      return res.json({ success: true, application: updated });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const nextApp = await tx.admissionApplication.update({
        where: { id: app.id },
        data: { status: 'Offer Accepted - Awaiting Payment' }
      });

      let payment = null;
      if (transactionCode?.trim()) {
        payment = await tx.admissionPayment.create({
          data: {
            applicationId: app.id,
            schoolId: app.schoolId,
            amount: app.acceptanceFeeAmount || 0,
            type: 'Acceptance Fee',
            method: String(method),
            transactionCode: String(transactionCode).trim(),
            proofImageUrl: proofImageUrl ? String(proofImageUrl) : null,
            status: 'Pending'
          }
        });
      }

      return { nextApp, payment };
    });

    res.json({ success: true, application: updated.nextApp, payment: updated.payment });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to respond to offer' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// SCHOOL SIDE (SCHOOL_ADMIN, SECRETARY, BURSAR — STRICT schoolId ISOLATION)
// ═════════════════════════════════════════════════════════════════════════════

router.get('/settings', requireAuth, requireRole('SCHOOL_ADMIN', 'SECRETARY', 'BURSAR'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const [years, settings] = await Promise.all([
      prisma.academicYear.findMany({ where: { schoolId }, orderBy: { startDate: 'desc' } }),
      prisma.admissionSetting.findMany({ where: { schoolId } })
    ]);
    res.json({ years, settings });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load admission settings' });
  }
});

router.put('/settings', requireAuth, requireRole('SCHOOL_ADMIN', 'SECRETARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { academicYearId, isOpen = true, openDate, closeDate, applicationFee = 0, requiresExam = false, passMark = 50, placesByGradeJson, requiredDocsJson, examDate, examVenue } = req.body || {};
    if (!academicYearId) return res.status(400).json({ error: 'academicYearId is required.' });

    const setting = await prisma.admissionSetting.upsert({
      where: { schoolId_academicYearId: { schoolId, academicYearId: String(academicYearId) } },
      update: {
        isOpen: Boolean(isOpen),
        openDate: openDate ? new Date(openDate) : null,
        closeDate: closeDate ? new Date(closeDate) : null,
        applicationFee: Number(applicationFee) || 0,
        requiresExam: Boolean(requiresExam),
        passMark: Number(passMark) || 50,
        placesByGradeJson: placesByGradeJson || undefined,
        requiredDocsJson: requiredDocsJson || undefined,
        examDate: examDate ? new Date(examDate) : null,
        examVenue: examVenue ? String(examVenue) : null
      },
      create: {
        schoolId,
        academicYearId: String(academicYearId),
        isOpen: Boolean(isOpen),
        openDate: openDate ? new Date(openDate) : null,
        closeDate: closeDate ? new Date(closeDate) : null,
        applicationFee: Number(applicationFee) || 0,
        requiresExam: Boolean(requiresExam),
        passMark: Number(passMark) || 50,
        placesByGradeJson: placesByGradeJson || { 'Form 1': 60 },
        requiredDocsJson: requiredDocsJson || ['Birth Certificate', 'Previous Report', 'Parent ID'],
        examDate: examDate ? new Date(examDate) : null,
        examVenue: examVenue ? String(examVenue) : null
      }
    });

    res.json({ success: true, setting });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to save admission settings' });
  }
});

router.get('/applications', requireAuth, requireRole('SCHOOL_ADMIN', 'SECRETARY', 'BURSAR'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const status = req.query.status ? String(req.query.status) : 'All';
    const search = String(req.query.search || '').trim();

    const applications = await prisma.admissionApplication.findMany({
      where: {
        schoolId,
        ...(status !== 'All' ? { status } : {}),
        ...(search ? {
          OR: [
            { applicationNumber: { contains: search, mode: 'insensitive' } },
            { childFirstName: { contains: search, mode: 'insensitive' } },
            { childSurname: { contains: search, mode: 'insensitive' } },
            { parentPhone: { contains: search, mode: 'insensitive' } }
          ]
        } : {})
      },
      include: { payments: { orderBy: { createdAt: 'desc' } } },
      orderBy: { createdAt: 'desc' },
      take: 200
    });

    const summary = {
      total: applications.length,
      pendingReview: applications.filter(a => ['Submitted', 'Under Review', 'Documents Pending'].includes(a.status)).length,
      shortlisted: applications.filter(a => ['Shortlisted', 'Exam Done'].includes(a.status)).length,
      offered: applications.filter(a => ['Offered Place', 'Offer Accepted - Awaiting Payment'].includes(a.status)).length,
      enrolled: applications.filter(a => a.status === 'Enrolled').length,
      rejected: applications.filter(a => a.status === 'Rejected').length
    };

    res.json({ summary, applications });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load applications' });
  }
});

router.patch('/applications/:id/action', requireAuth, requireRole('SCHOOL_ADMIN', 'SECRETARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const id = String(req.params.id);
    const { action, examScore, acceptanceFeeAmount, offerDeadlineDays = 7, notes } = req.body || {};

    const app = await prisma.admissionApplication.findFirst({ where: { id, schoolId } });
    if (!app) return res.status(404).json({ error: 'Application not found for this school.' });

    const data: any = { reviewedBy: req.user!.id };
    if (notes !== undefined) data.notes = String(notes);

    if (action === 'Verify Documents') data.status = 'Under Review';
    else if (action === 'Shortlist') data.status = 'Shortlisted';
    else if (action === 'Record Exam') {
      const setting = await prisma.admissionSetting.findUnique({
        where: { schoolId_academicYearId: { schoolId, academicYearId: app.academicYearId } }
      });
      const passMark = setting?.passMark ?? 50;
      const score = Number(examScore) || 0;
      data.examScore = score;
      data.examResult = score >= passMark ? 'Pass' : 'Fail';
      data.status = 'Exam Done';
    } else if (action === 'Offer Place') {
      data.status = 'Offered Place';
      data.offerDate = new Date();
      data.offerDeadline = new Date(Date.now() + Math.max(1, Number(offerDeadlineDays) || 7) * 24 * 60 * 60 * 1000);
      data.acceptanceFeeAmount = Number(acceptanceFeeAmount) || 0;
    } else if (action === 'Waiting List') {
      const wlCount = await prisma.admissionApplication.count({ where: { schoolId, academicYearId: app.academicYearId, status: 'Waiting List' } });
      data.status = 'Waiting List';
      data.waitingListNumber = wlCount + 1;
    } else if (action === 'Reject') {
      data.status = 'Rejected';
    } else {
      return res.status(400).json({ error: 'Invalid admissions action.' });
    }

    const updated = await prisma.admissionApplication.update({ where: { id: app.id }, data });
    await logAction(req, `ADMISSION_${String(action).toUpperCase().replace(/\s+/g, '_')}`, 'AdmissionApplication', app.id, { status: updated.status }, 'SUCCESS', schoolId);

    res.json({ success: true, application: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update application' });
  }
});

router.get('/payments', requireAuth, requireRole('SCHOOL_ADMIN', 'BURSAR', 'SECRETARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const payments = await prisma.admissionPayment.findMany({
      where: { schoolId },
      include: { application: true },
      orderBy: { createdAt: 'desc' },
      take: 150
    });
    res.json({ payments });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load admission payments' });
  }
});

/**
 * @route   POST /api/admissions/payments/:paymentId/verify
 * @desc    Verify Acceptance Fee payment -> in ONE atomic transaction creates Student + Enrolment + Invited Student & Parent
 */
router.post('/payments/:paymentId/verify', requireAuth, requireRole('SCHOOL_ADMIN', 'BURSAR'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const paymentId = String(req.params.paymentId);
    const { decision, rejectionReason, classId } = req.body || {}; // Approve | Reject

    const payment = await prisma.admissionPayment.findFirst({
      where: { id: paymentId, schoolId },
      include: { application: true }
    });
    if (!payment) return res.status(404).json({ error: 'Payment not found for this school.' });
    if (payment.status !== 'Pending') return res.status(400).json({ error: `Payment already ${payment.status}.` });

    if (decision === 'Reject') {
      const rejected = await prisma.admissionPayment.update({
        where: { id: payment.id },
        data: { status: 'Rejected', rejectionReason: String(rejectionReason || 'Verification failed'), reviewedBy: req.user!.id }
      });
      return res.json({ success: true, payment: rejected });
    }

    const app = payment.application;
    if (payment.type !== 'Acceptance Fee') {
      const approved = await prisma.admissionPayment.update({
        where: { id: payment.id },
        data: { status: 'Approved', reviewedBy: req.user!.id }
      });
      return res.json({ success: true, payment: approved });
    }

    // Acceptance Fee Approved -> Execute all 7 steps in ONE atomic transaction!
    const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { code: true, name: true } });
    const targetClass = classId
      ? await prisma.schoolClass.findFirst({ where: { id: String(classId), schoolId } })
      : await prisma.schoolClass.findFirst({ where: { schoolId, academicYearId: app.academicYearId } }) || await prisma.schoolClass.findFirst({ where: { schoolId } });

    if (!targetClass) {
      return res.status(400).json({ error: 'Please create at least one class before enrolling admitted students.' });
    }

    const stuCount = await prisma.student.count({ where: { schoolId } });
    const prefix = (school?.code || 'STU').replace(/[^A-Z0-9]/gi, '').slice(0, 6).toUpperCase();
    const admissionNumber = `${prefix}-${String(stuCount + 1).padStart(4, '0')}`;
    const fullName = `${app.childFirstName} ${app.childSurname}`;
    const studentToken = crypto.randomBytes(16).toString('hex');
    const parentToken = crypto.randomBytes(16).toString('hex');
    const studentEmail = `${admissionNumber.toLowerCase()}@${(school?.code || 'school').toLowerCase()}.acadex.local`;

    const result = await prisma.$transaction(async (tx) => {
      // 1. Mark payment Approved
      await tx.admissionPayment.update({
        where: { id: payment.id },
        data: { status: 'Approved', reviewedBy: req.user!.id }
      });

      // 2. Create Student user (Invited)
      const studentUser = await tx.user.create({
        data: {
          email: studentEmail,
          password: `INVITED_PENDING_${crypto.randomBytes(24).toString('hex')}`,
          name: fullName,
          role: 'STUDENT',
          status: 'Invited',
          schoolId,
          createdBy: req.user!.id
        }
      });

      // 3. Create permanent Student record
      const student = await tx.student.create({
        data: {
          schoolId,
          studentId: admissionNumber,
          name: fullName,
          email: studentEmail,
          dob: app.childDob,
          gender: app.childGender,
          prevSchool: app.previousSchool,
          userId: studentUser.id,
          classId: targetClass.id,
          status: 'Enrolled',
          currentStatus: 'Active Student'
        }
      });

      // 4. Create Active Enrolment
      const enrolment = await tx.enrolment.create({
        data: {
          studentId: student.id,
          schoolId,
          academicYearId: app.academicYearId,
          classId: targetClass.id,
          programId: app.programId,
          status: 'Active',
          startDate: new Date()
        }
      });

      // 5. Create Student Invite (72h)
      await tx.invite.create({
        data: {
          schoolId,
          email: studentEmail,
          role: 'STUDENT',
          token: studentToken,
          status: 'Pending',
          expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000),
          createdBy: req.user!.id,
          linkedStudentId: student.id
        }
      });

      // 6. Create Parent user (Invited, linked to this student) if email doesn't already exist
      const existingParentUser = await tx.user.findUnique({ where: { email: app.parentEmail.toLowerCase() } });
      let parentInviteCreated = false;
      if (!existingParentUser) {
        const pUser = await tx.user.create({
          data: {
            email: app.parentEmail.toLowerCase(),
            password: `INVITED_PENDING_${crypto.randomBytes(24).toString('hex')}`,
            name: app.parentName,
            phone: app.parentPhone,
            role: 'PARENT',
            status: 'Invited',
            schoolId,
            linkedStudentId: student.id,
            createdBy: req.user!.id
          }
        });
        const pRec = await tx.parent.create({ data: { userId: pUser.id, phone: app.parentPhone } });
        await tx.parentStudent.create({ data: { parentId: pRec.id, studentId: student.id } });
        await tx.invite.create({
          data: {
            schoolId,
            email: app.parentEmail.toLowerCase(),
            role: 'PARENT',
            token: parentToken,
            status: 'Pending',
            expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000),
            createdBy: req.user!.id,
            linkedStudentId: student.id
          }
        });
        parentInviteCreated = true;
      }

      // 7. Update Application = Enrolled + studentIdCreated + AuditLog
      const enrolledApp = await tx.admissionApplication.update({
        where: { id: app.id },
        data: { status: 'Enrolled', acceptanceFeePaid: true, studentIdCreated: student.id, reviewedBy: req.user!.id }
      });

      await tx.auditLog.create({
        data: {
          action: 'ADMISSION_ENROLLED_STUDENT',
          entityType: 'AdmissionApplication',
          entityId: app.id,
          actorId: req.user!.id,
          schoolId,
          ipAddress: req.ip || 'unknown',
          details: { applicationNumber: app.applicationNumber, admissionNumber, studentId: student.id }
        }
      });

      return { student, enrolment, enrolledApp, parentInviteCreated };
    });

    const frontendBase = process.env.FRONTEND_URL || 'http://localhost:5173';
    const welcomeMsg = `Welcome to ${school?.name || 'ACADEX'}! ${fullName} is enrolled (Admission No: ${admissionNumber}). Parent invite: ${frontendBase}/accept-invite?token=${parentToken}`;
    void NotificationService.enqueue({
      type: 'Email',
      schoolId,
      senderId: req.user!.id,
      recipientEmail: app.parentEmail,
      payload: { subject: `Enrolment Confirmed - ${admissionNumber}`, body: welcomeMsg }
    }).catch(() => {});

    res.json({
      success: true,
      student: result.student,
      enrolment: result.enrolment,
      application: result.enrolledApp,
      parentInviteUrl: result.parentInviteCreated ? `${frontendBase}/accept-invite?token=${parentToken}` : null
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to verify admission payment' });
  }
});

export default router;

