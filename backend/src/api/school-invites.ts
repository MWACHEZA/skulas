import crypto from 'crypto';
import express, { Response } from 'express';
import bcrypt from 'bcryptjs';
import prisma from '../lib/prisma';
import { requireAuth, requireRole, AuthRequest } from '../middleware/auth';
import { logAction } from '../utils/audit';
import { NotificationService } from '../services/notifications';

const router = express.Router();

const ALLOWED_STAFF_ROLES = ['TEACHER', 'BURSAR', 'SECRETARY', 'LIBRARIAN', 'CLINIC', 'ANCILLARY', 'DRIVER'];

/**
 * @route   GET /api/school-invites
 * @desc    [SCHOOL_ADMIN] List invites & staff/parent status for this school only
 */
router.get('/', requireAuth, requireRole('SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const [school, invites, teacherCount, students] = await Promise.all([
      prisma.school.findUnique({ where: { id: schoolId }, include: { plan: true } }),
      prisma.invite.findMany({ where: { schoolId }, orderBy: { createdAt: 'desc' }, take: 200 }),
      prisma.user.count({ where: { schoolId, role: 'TEACHER', status: { not: 'Deactivated' } } }),
      prisma.student.findMany({
        where: { schoolId },
        select: { id: true, studentId: true, name: true, email: true, userId: true, class: { select: { name: true } } },
        orderBy: { name: 'asc' },
        take: 300
      })
    ]);

    const inviteEmails = invites.map(i => i.email.toLowerCase());
    const users = inviteEmails.length > 0
      ? await prisma.user.findMany({
          where: { schoolId, email: { in: inviteEmails } },
          select: { id: true, email: true, name: true, role: true, status: true }
        })
      : [];
    const userMap = new Map(users.map(u => [u.email.toLowerCase(), u]));

    const now = new Date();
    const enriched = invites.map(inv => {
      const effectiveStatus = inv.status === 'Pending' && new Date(inv.expiresAt) < now ? 'Expired' : inv.status;
      return {
        ...inv,
        status: effectiveStatus,
        user: userMap.get(inv.email.toLowerCase()) || null
      };
    });

    res.json({
      invites: enriched,
      teacherCount,
      maxTeachers: school?.plan?.maxTeachers || 50,
      students
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load school invites' });
  }
});

/**
 * @route   POST /api/school-invites/staff
 * @desc    [SCHOOL_ADMIN] Invite Teacher / Bursar / Secretary (48h expiry, checks plan teacher limit, blocks SCHOOL_ADMIN)
 */
router.post('/staff', requireAuth, requireRole('SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const { fullName, email, phone, role = 'TEACHER', classes, subjects } = req.body || {};
    const normalizedRole = String(role).trim().toUpperCase();

    if (normalizedRole === 'SCHOOL_ADMIN' || normalizedRole === 'SUPER_ADMIN') {
      return res.status(403).json({
        error: 'A School Admin can never invite another School Admin or Super Admin.',
        code: 'ROLE_FORBIDDEN'
      });
    }
    if (!ALLOWED_STAFF_ROLES.includes(normalizedRole)) {
      return res.status(400).json({ error: `Role must be one of: ${ALLOWED_STAFF_ROLES.join(', ')}` });
    }
    if (!fullName?.trim() || !email?.trim()) {
      return res.status(400).json({ error: 'Full name and email are required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existingUser = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existingUser) {
      return res.status(409).json({ error: 'A user with this email already exists.' });
    }

    const school = await prisma.school.findUnique({ where: { id: schoolId }, include: { plan: true } });
    if (!school) return res.status(404).json({ error: 'School not found' });

    // Check plan teacher limit
    if (normalizedRole === 'TEACHER') {
      const currentTeachers = await prisma.user.count({
        where: { schoolId, role: 'TEACHER', status: { not: 'Deactivated' } }
      });
      const maxTeachers = school.plan?.maxTeachers || 50;
      if (currentTeachers >= maxTeachers) {
        return res.status(403).json({
          error: 'Teacher limit reached, upgrade plan',
          code: 'TEACHER_LIMIT_REACHED'
        });
      }
    }

    const token = crypto.randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000); // 48 hours

    const result = await prisma.$transaction(async (tx) => {
      const staffSeq = await tx.teacher.count({ where: { schoolId } });
      const staffCode = `STF-${String(staffSeq + 1).padStart(4, '0')}`;

      const user = await tx.user.create({
        data: {
          email: normalizedEmail,
          password: `INVITED_PENDING_${crypto.randomBytes(24).toString('hex')}`,
          name: String(fullName).trim(),
          phone: phone ? String(phone).trim() : null,
          role: normalizedRole,
          status: 'Invited',
          staffId: normalizedRole === 'TEACHER' ? staffCode : null,
          schoolId,
          createdBy: req.user!.id,
          metadata: { classes: classes || null, subjects: subjects || null }
        }
      });

      let teacherProfile = null;
      if (normalizedRole === 'TEACHER') {
        teacherProfile = await tx.teacher.create({
          data: {
            staffId: staffCode,
            userId: user.id,
            schoolId
          }
        });
      }

      const invite = await tx.invite.create({
        data: {
          schoolId,
          email: normalizedEmail,
          role: normalizedRole,
          token,
          status: 'Pending',
          expiresAt,
          createdBy: req.user!.id
        }
      });

      return { user, teacherProfile, invite };
    });

    const frontendBase = process.env.FRONTEND_URL || 'http://localhost:5173';
    const inviteUrl = `${frontendBase}/accept-invite?token=${token}${school.subdomain ? `&subdomain=${school.subdomain}` : ''}`;

    void NotificationService.enqueue({
      type: 'Email',
      schoolId,
      senderId: req.user!.id,
      recipientEmail: normalizedEmail,
      payload: {
        subject: `You Are Invited to ${school.name} on ACADEX (${normalizedRole})`,
        body: `Hello ${fullName},\n\nYou have been invited as ${normalizedRole} at ${school.name}. Activate your account within 48 hours:\n${inviteUrl}`
      }
    }).catch(() => {});

    if (phone) {
      void NotificationService.enqueue({
        type: 'WhatsApp',
        schoolId,
        senderId: req.user!.id,
        recipientPhone: String(phone).trim(),
        payload: { message: `You are invited to ${school.name} on ACADEX as ${normalizedRole}. Activate within 48h: ${inviteUrl}` }
      }).catch(() => {});
    }

    await logAction(req, 'INVITED_STAFF', 'Invite', result.invite.id, { email: normalizedEmail, role: normalizedRole }, 'SUCCESS', schoolId);

    res.status(201).json({
      success: true,
      message: 'Invite sent',
      invite: result.invite,
      inviteUrl
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to send staff invite' });
  }
});

/**
 * @route   POST /api/school-invites/student
 * @desc    [SCHOOL_ADMIN, SECRETARY] Invite an already-enrolled Student to activate their Student Portal (72h expiry, synced to Student record)
 */
router.post('/student', requireAuth, requireRole('SCHOOL_ADMIN', 'SECRETARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const { studentId, email, phone } = req.body || {};
    if (!studentId || !email?.trim()) {
      return res.status(400).json({ error: 'Enrolled student and email are required.' });
    }

    const student = await prisma.student.findFirst({ where: { id: String(studentId), schoolId } });
    if (!student) {
      return res.status(404).json({ error: 'Student not found in your school. Enrol the student first.' });
    }
    if (student.userId) {
      return res.status(409).json({ error: `${student.name} already has a Student Portal user account.` });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existingUser = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existingUser) {
      return res.status(409).json({ error: 'A user with this email already exists.' });
    }

    const school = await prisma.school.findUnique({ where: { id: schoolId } });
    const token = crypto.randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: normalizedEmail,
          password: `INVITED_PENDING_${crypto.randomBytes(24).toString('hex')}`,
          name: student.name,
          phone: phone ? String(phone).trim() : student.phone,
          role: 'STUDENT',
          status: 'Invited',
          schoolId,
          linkedStudentId: student.id,
          createdBy: req.user!.id
        }
      });

      await tx.student.update({
        where: { id: student.id },
        data: {
          userId: user.id,
          email: normalizedEmail,
          ...(phone ? { phone: String(phone).trim() } : {})
        }
      });

      const invite = await tx.invite.create({
        data: {
          schoolId,
          email: normalizedEmail,
          role: 'STUDENT',
          token,
          status: 'Pending',
          expiresAt,
          createdBy: req.user!.id,
          linkedStudentId: student.id
        }
      });

      return { user, invite };
    });

    const frontendBase = process.env.FRONTEND_URL || 'http://localhost:5173';
    const inviteUrl = `${frontendBase}/accept-invite?token=${token}${school?.subdomain ? `&subdomain=${school.subdomain}` : ''}`;

    void NotificationService.enqueue({
      type: 'Email',
      schoolId,
      senderId: req.user!.id,
      recipientEmail: normalizedEmail,
      payload: {
        subject: `Activate Your Student Portal — ${school?.name || 'ACADEX'}`,
        body: `Hello ${student.name},\n\nYour student portal at ${school?.name || 'ACADEX'} is ready (Admission No: ${student.studentId}). Activate within 72 hours:\n${inviteUrl}`
      }
    }).catch(() => {});

    await logAction(req, 'INVITED_STUDENT', 'Invite', result.invite.id, { email: normalizedEmail, studentId: student.id, admissionNo: student.studentId }, 'SUCCESS', schoolId);

    res.status(201).json({
      success: true,
      message: `Student invite sent to ${normalizedEmail}`,
      invite: result.invite,
      inviteUrl
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to send student invite' });
  }
});

/**
 * @route   POST /api/school-invites/supplier
 * @desc    [SCHOOL_ADMIN, BURSAR] Invite a Supplier (72h expiry, creates/links Supplier + APPROVED SchoolSupplier in one transaction)
 */
router.post('/supplier', requireAuth, requireRole('SCHOOL_ADMIN', 'BURSAR'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const { companyName, contactName, email, phone, address } = req.body || {};
    if (!companyName?.trim() || !contactName?.trim() || !email?.trim()) {
      return res.status(400).json({ error: 'Company name, contact name, and email are required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, name: true, code: true, subdomain: true } });
    if (!school) return res.status(404).json({ error: 'School not found' });

    // If supplier already exists globally by email, link them to this school as APPROVED without duplicating
    const existingSupplier = await prisma.supplier.findUnique({ where: { email: normalizedEmail } });
    if (existingSupplier) {
      const existingLink = await prisma.schoolSupplier.findUnique({
        where: { schoolId_supplierId: { schoolId, supplierId: existingSupplier.id } }
      });
      if (existingLink) {
        return res.status(409).json({ error: `${existingSupplier.companyName} is already linked to your school.` });
      }
      await prisma.schoolSupplier.create({
        data: {
          schoolId,
          supplierId: existingSupplier.id,
          status: 'APPROVED',
          schoolSpecificId: `SUP-${school.code}-${Math.floor(1000 + Math.random() * 8999)}`
        }
      });
      await logAction(req, 'LINKED_EXISTING_SUPPLIER', 'Supplier', existingSupplier.id, { email: normalizedEmail, companyName: existingSupplier.companyName }, 'SUCCESS', schoolId);
      return res.status(201).json({
        success: true,
        message: `${existingSupplier.companyName} already has an ACADEX Supplier account and has been linked & approved for your school.`
      });
    }

    const existingUser = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existingUser) {
      return res.status(409).json({ error: 'A user with this email already exists.' });
    }

    const token = crypto.randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: normalizedEmail,
          password: `INVITED_PENDING_${crypto.randomBytes(24).toString('hex')}`,
          name: String(contactName).trim(),
          phone: phone ? String(phone).trim() : null,
          role: 'SUPPLIER',
          status: 'Invited',
          schoolId,
          createdBy: req.user!.id
        }
      });

      const supplier = await tx.supplier.create({
        data: {
          globalId: `SUP-GLB-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
          companyName: String(companyName).trim(),
          contactName: String(contactName).trim(),
          email: normalizedEmail,
          phone: phone ? String(phone).trim() : null,
          address: address ? String(address).trim() : null,
          status: 'active',
          userId: user.id
        }
      });

      await tx.schoolSupplier.create({
        data: {
          schoolId,
          supplierId: supplier.id,
          status: 'APPROVED',
          schoolSpecificId: `SUP-${school.code}-${Math.floor(1000 + Math.random() * 8999)}`
        }
      });

      const invite = await tx.invite.create({
        data: {
          schoolId,
          email: normalizedEmail,
          role: 'SUPPLIER',
          token,
          status: 'Pending',
          expiresAt,
          createdBy: req.user!.id
        }
      });

      return { user, supplier, invite };
    });

    const frontendBase = process.env.FRONTEND_URL || 'http://localhost:5173';
    const inviteUrl = `${frontendBase}/accept-invite?token=${token}${school.subdomain ? `&subdomain=${school.subdomain}` : ''}`;

    void NotificationService.enqueue({
      type: 'Email',
      schoolId,
      senderId: req.user!.id,
      recipientEmail: normalizedEmail,
      payload: {
        subject: `Supplier Portal Invite — ${school.name}`,
        body: `Hello ${contactName} (${companyName}),\n\nYou have been invited as an approved supplier for ${school.name} on ACADEX. Activate your Supplier Portal within 72 hours:\n${inviteUrl}`
      }
    }).catch(() => {});

    await logAction(req, 'INVITED_SUPPLIER', 'Invite', result.invite.id, { email: normalizedEmail, companyName }, 'SUCCESS', schoolId);

    res.status(201).json({
      success: true,
      message: `Supplier invite sent to ${companyName}`,
      invite: result.invite,
      inviteUrl
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to invite supplier' });
  }
});

/**
 * @route   POST /api/school-invites/parent
 * @desc    [SCHOOL_ADMIN] Invite Parent linked strictly to one student in this school (72h expiry)
 */
router.post('/parent', requireAuth, requireRole('SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const { studentId, studentIds, fullName, email, phone } = req.body || {};
    const requestedStudentIds: string[] = Array.isArray(studentIds) && studentIds.length > 0
      ? studentIds.map((id: any) => String(id)).filter(Boolean)
      : (studentId ? [String(studentId)] : []);

    if (requestedStudentIds.length === 0 || !fullName?.trim() || !email?.trim()) {
      return res.status(400).json({ error: 'At least one student, parent full name, and email are required.' });
    }

    const matchedStudents = await prisma.student.findMany({
      where: { id: { in: requestedStudentIds }, schoolId }
    });
    if (matchedStudents.length === 0) {
      return res.status(404).json({ error: 'Student not found in your school. Add the student first.' });
    }
    const student = matchedStudents[0];

    const normalizedEmail = String(email).trim().toLowerCase();
    const existingUser = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existingUser) {
      return res.status(409).json({ error: 'A user with this email already exists.' });
    }

    const school = await prisma.school.findUnique({ where: { id: schoolId } });
    const token = crypto.randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000); // 72 hours for Parent

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: normalizedEmail,
          password: `INVITED_PENDING_${crypto.randomBytes(24).toString('hex')}`,
          name: String(fullName).trim(),
          phone: phone ? String(phone).trim() : null,
          role: 'PARENT',
          status: 'Invited',
          schoolId,
          linkedStudentId: student.id,
          createdBy: req.user!.id
        }
      });

      const parent = await tx.parent.create({
        data: {
          phone: phone ? String(phone).trim() : null,
          userId: user.id
        }
      });

      for (const st of matchedStudents) {
        await tx.parentStudent.create({
          data: {
            parentId: parent.id,
            studentId: st.id
          }
        });
      }

      const invite = await tx.invite.create({
        data: {
          schoolId,
          email: normalizedEmail,
          role: 'PARENT',
          token,
          status: 'Pending',
          expiresAt,
          createdBy: req.user!.id,
          linkedStudentId: student.id
        }
      });

      return { user, invite };
    });

    const frontendBase = process.env.FRONTEND_URL || 'http://localhost:5173';
    const inviteUrl = `${frontendBase}/accept-invite?token=${token}${school?.subdomain ? `&subdomain=${school.subdomain}` : ''}`;

    void NotificationService.enqueue({
      type: 'Email',
      schoolId,
      senderId: req.user!.id,
      recipientEmail: normalizedEmail,
      payload: {
        subject: `Parent Portal Invite for ${student.name} - ${school?.name || 'ACADEX'}`,
        body: `Hello ${fullName},\n\nYou have been invited to view ${student.name}'s progress on ACADEX. Activate within 72 hours:\n${inviteUrl}`
      }
    }).catch(() => {});

    await logAction(req, 'INVITED_PARENT', 'Invite', result.invite.id, { email: normalizedEmail, studentId: student.id }, 'SUCCESS', schoolId);

    res.status(201).json({
      success: true,
      message: 'Parent invite sent',
      invite: result.invite,
      inviteUrl
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to send parent invite' });
  }
});

/**
 * @route   POST /api/school-invites/:id/resend
 * @desc    [SCHOOL_ADMIN] Resend Pending or Expired invite with a fresh token
 */
router.post('/:id/resend', requireAuth, requireRole('SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const id = String(req.params.id);
    const oldInvite = await prisma.invite.findFirst({ where: { id, schoolId } });
    if (!oldInvite) return res.status(404).json({ error: 'Invite not found for this school' });
    if (oldInvite.status === 'Accepted') return res.status(400).json({ error: 'Invite already accepted' });

    const hours = oldInvite.role === 'PARENT' ? 72 : 48;
    const token = crypto.randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);

    await prisma.invite.update({ where: { id }, data: { status: 'Expired' } });
    const fresh = await prisma.invite.create({
      data: {
        schoolId,
        email: oldInvite.email,
        role: oldInvite.role,
        token,
        status: 'Pending',
        expiresAt,
        createdBy: req.user!.id,
        linkedStudentId: oldInvite.linkedStudentId
      }
    });

    const frontendBase = process.env.FRONTEND_URL || 'http://localhost:5173';
    res.json({ success: true, invite: fresh, inviteUrl: `${frontendBase}/accept-invite?token=${token}` });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to resend invite' });
  }
});

/**
 * @route   POST /api/school-invites/:id/cancel
 * @desc    [SCHOOL_ADMIN] Cancel a Pending invite
 */
router.post('/:id/cancel', requireAuth, requireRole('SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const id = String(req.params.id);
    const inv = await prisma.invite.findFirst({ where: { id, schoolId } });
    if (!inv) return res.status(404).json({ error: 'Invite not found' });

    await prisma.$transaction([
      prisma.invite.update({ where: { id }, data: { status: 'Expired' } }),
      prisma.user.updateMany({ where: { email: inv.email, schoolId, status: 'Invited' }, data: { status: 'Deactivated' } })
    ]);
    res.json({ success: true, message: 'Invite cancelled' });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to cancel invite' });
  }
});

/**
 * @route   PATCH /api/school-invites/users/:userId
 * @desc    [SCHOOL_ADMIN] Manage accepted staff/parent (deactivate, change_role, reset_password)
 */
router.patch('/users/:userId', requireAuth, requireRole('SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const userId = String(req.params.userId);
    const { action, newRole, newPassword } = req.body || {};

    const target = await prisma.user.findFirst({ where: { id: userId, schoolId } });
    if (!target) return res.status(404).json({ error: 'User not found in your school' });

    if (action === 'deactivate') {
      await prisma.user.update({ where: { id: userId }, data: { status: 'Deactivated', isLocked: true } });
      await logAction(req, 'DEACTIVATED_SCHOOL_USER', 'User', userId, { email: target.email }, 'WARNING', schoolId);
      return res.json({ success: true, message: 'User deactivated' });
    }

    if (action === 'change_role') {
      const r = String(newRole || '').toUpperCase();
      if (!ALLOWED_STAFF_ROLES.includes(r)) {
        return res.status(403).json({ error: `Role must be one of: ${ALLOWED_STAFF_ROLES.join(', ')}` });
      }
      await prisma.user.update({ where: { id: userId }, data: { role: r } });
      await logAction(req, 'CHANGED_USER_ROLE', 'User', userId, { oldRole: target.role, newRole: r }, 'SUCCESS', schoolId);
      return res.json({ success: true, message: `Role updated to ${r}` });
    }

    if (action === 'reset_password') {
      const pw = String(newPassword || '');
      if (!/^(?=.*[A-Z])(?=.*\d).{8,}$/.test(pw)) {
        return res.status(400).json({ error: 'Password must be at least 8 chars with 1 capital and 1 number.' });
      }
      const hash = await bcrypt.hash(pw, 10);
      await prisma.user.update({ where: { id: userId }, data: { password: hash, passwordLastChanged: new Date(), mustChangePassword: true } });
      await logAction(req, 'RESET_USER_PASSWORD', 'User', userId, { email: target.email }, 'SUCCESS', schoolId);
      return res.json({ success: true, message: 'Password reset successfully' });
    }

    res.status(400).json({ error: 'Invalid action. Use deactivate, change_role, or reset_password.' });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update user' });
  }
});

/**
 * @route   GET /api/school-invites/parent/student/:studentId
 * @desc    [PARENT] Strict child isolation check: filters by student_id = linkedStudentId AND school_id
 */
router.get('/parent/student/:studentId', requireAuth, requireRole('PARENT'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    const requestedStudentId = String(req.params.studentId);
    if (!schoolId) return res.status(403).json({ error: 'Not authorized' });

    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { linkedStudentId: true, schoolId: true }
    });

    if (!user || user.schoolId !== schoolId || user.linkedStudentId !== requestedStudentId) {
      return res.status(403).json({ error: 'Not authorized' });
    }

    const student = await prisma.student.findFirst({
      where: { id: user.linkedStudentId, schoolId },
      select: { id: true, studentId: true, name: true, status: true, class: { select: { name: true } } }
    });
    if (!student) return res.status(403).json({ error: 'Not authorized' });

    res.json({ student });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load student record' });
  }
});

export default router;

