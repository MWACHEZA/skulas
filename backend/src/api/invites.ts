import crypto from 'crypto';
import express, { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import prisma from '../lib/prisma';
import { NotificationService } from '../services/notifications';

const router = express.Router();

// Password rule: min 8 chars, 1 capital, 1 number
const PASSWORD_POLICY_REGEX = /^(?=.*[A-Z])(?=.*\d).{8,}$/;

export function getInviteExpiryHours(role: string): number {
  const r = role.toUpperCase();
  if (r === 'SUPER_ADMIN' || r === 'SCHOOL_ADMIN') return 24;
  if (r === 'PARENT' || r === 'STUDENT' || r === 'SUPPLIER') return 72;
  return 48; // TEACHER, BURSAR, SECRETARY, LIBRARIAN, CLINIC, ANCILLARY, DRIVER
}

function getLoginPathForRole(role: string): string {
  const r = role.toUpperCase();
  if (r === 'SUPER_ADMIN') return '/acadex/login';
  if (r === 'SCHOOL_ADMIN') return '/admin/login';
  if (r === 'TEACHER') return '/teacher/login';
  if (r === 'BURSAR') return '/bursar/login';
  if (r === 'PARENT') return '/parent/login';
  if (r === 'STUDENT') return '/student/login';
  if (r === 'LIBRARIAN') return '/librarian/login';
  if (r === 'CLINIC') return '/clinic/login';
  if (r === 'ANCILLARY') return '/ancillary/login';
  if (r === 'DRIVER') return '/driver/login';
  if (r === 'SUPPLIER') return '/supplier/login';
  return '/admin/login';
}

/**
 * @route   GET /api/invites/verify
 * @desc    PUBLIC — Validate invite token before showing set-password form
 */
router.get('/verify', async (req: Request, res: Response) => {
  try {
    const token = String(req.query.token || '').trim();
    const subdomain = typeof req.query.subdomain === 'string' ? req.query.subdomain.trim().toLowerCase() : '';

    if (!token) {
      return res.status(400).json({ error: 'Invite token is required.', code: 'MISSING_TOKEN' });
    }

    const invite = await prisma.invite.findUnique({
      where: { token },
      include: {
        school: { select: { id: true, name: true, code: true, subdomain: true, slug: true } }
      }
    });

    if (!invite) {
      return res.status(404).json({ error: 'Invalid invite link.', code: 'INVALID_TOKEN' });
    }

    if (invite.status === 'Accepted') {
      return res.status(410).json({
        error: 'Link already used, login here',
        code: 'INVITE_ALREADY_USED',
        loginPath: getLoginPathForRole(invite.role)
      });
    }

    if (invite.status === 'Expired' || new Date(invite.expiresAt) < new Date()) {
      if (invite.status !== 'Expired') {
        await prisma.invite.update({ where: { id: invite.id }, data: { status: 'Expired' } }).catch(() => {});
      }
      return res.status(410).json({
        error: 'Link expired, contact ACADEX support',
        code: 'INVITE_EXPIRED'
      });
    }

    // Subdomain / school isolation check
    if (subdomain && invite.school) {
      const schoolSub = (invite.school.subdomain || invite.school.slug || '').toLowerCase();
      if (schoolSub && schoolSub !== subdomain) {
        return res.status(403).json({
          error: 'This invite does not belong to this school.',
          code: 'SCHOOL_MISMATCH'
        });
      }
    }

    res.json({
      valid: true,
      email: invite.email,
      role: invite.role,
      schoolId: invite.schoolId,
      schoolName: invite.school?.name || 'ACADEX Platform',
      schoolCode: invite.school?.code || null,
      subdomain: invite.school?.subdomain || null,
      expiresAt: invite.expiresAt
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to verify invite' });
  }
});

/**
 * @route   POST /api/invites/accept
 * @desc    PUBLIC — Set password and activate invited user (one-time token, enforces school_id match)
 */
router.post('/accept', async (req: Request, res: Response) => {
  try {
    const token = String(req.body?.token || '').trim();
    const password = String(req.body?.password || '');
    const subdomain = typeof req.body?.subdomain === 'string' ? req.body.subdomain.trim().toLowerCase() : '';

    if (!token) {
      return res.status(400).json({ error: 'Invite token is required.', code: 'MISSING_TOKEN' });
    }
    if (!PASSWORD_POLICY_REGEX.test(password)) {
      return res.status(400).json({
        error: 'Password must be at least 8 characters and include at least 1 uppercase letter and 1 number.',
        code: 'WEAK_PASSWORD'
      });
    }

    const invite = await prisma.invite.findUnique({
      where: { token },
      include: {
        school: { select: { id: true, name: true, code: true, subdomain: true, slug: true } }
      }
    });

    if (!invite) {
      return res.status(404).json({ error: 'Invalid invite link.', code: 'INVALID_TOKEN' });
    }
    if (invite.status === 'Accepted') {
      return res.status(410).json({
        error: 'Link already used, login here',
        code: 'INVITE_ALREADY_USED',
        loginPath: getLoginPathForRole(invite.role)
      });
    }
    if (invite.status === 'Expired' || new Date(invite.expiresAt) < new Date()) {
      if (invite.status !== 'Expired') {
        await prisma.invite.update({ where: { id: invite.id }, data: { status: 'Expired' } }).catch(() => {});
      }
      return res.status(410).json({
        error: 'Link expired, contact ACADEX support',
        code: 'INVITE_EXPIRED'
      });
    }

    // Strict school_id / subdomain match
    if (subdomain && invite.school) {
      const schoolSub = (invite.school.subdomain || invite.school.slug || '').toLowerCase();
      if (schoolSub && schoolSub !== subdomain) {
        return res.status(403).json({
          error: 'This invite does not belong to this school.',
          code: 'SCHOOL_MISMATCH'
        });
      }
    }

    const user = await prisma.user.findUnique({ where: { email: invite.email.toLowerCase() } });
    if (!user) {
      return res.status(404).json({ error: 'Invited user account not found.' });
    }
    if ((user.schoolId || null) !== (invite.schoolId || null)) {
      return res.status(403).json({
        error: 'Invite school mismatch. Activation blocked.',
        code: 'SCHOOL_MISMATCH'
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const now = new Date();

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          password: hashedPassword,
          status: 'Active',
          emailVerifiedAt: now,
          mustChangePassword: false,
          passwordLastChanged: now,
          isLocked: false,
          failedLoginAttempts: 0,
          lockedUntil: null
        }
      });

      await tx.invite.update({
        where: { id: invite.id },
        data: { status: 'Accepted' }
      });

      await tx.auditLog.create({
        data: {
          action: 'ACCEPTED_INVITE',
          entityType: 'Invite',
          entityId: invite.id,
          actorId: user.id,
          schoolId: invite.schoolId,
          ipAddress: req.ip || 'unknown',
          details: { email: invite.email, role: invite.role }
        }
      });
    });

    res.json({
      success: true,
      message: 'Account activated successfully. You can now log in.',
      role: invite.role,
      schoolName: invite.school?.name || 'ACADEX Platform',
      schoolCode: invite.school?.code || null,
      subdomain: invite.school?.subdomain || null,
      loginPath: getLoginPathForRole(invite.role),
      showOnboarding: invite.role.toUpperCase() === 'SCHOOL_ADMIN'
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to accept invite' });
  }
});

/**
 * @route   POST /api/invites/resend
 * @desc    PUBLIC — Resend invite link for an Invited user
 */
router.post('/resend', async (req: Request, res: Response) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) return res.status(400).json({ error: 'Email is required' });

    const user = await prisma.user.findUnique({
      where: { email },
      include: { school: { select: { id: true, name: true } } }
    });

    if (!user || user.status !== 'Invited') {
      return res.json({ success: true, message: 'If an active invite exists for this email, a new link has been sent.' });
    }

    await prisma.invite.updateMany({
      where: { email, status: 'Pending' },
      data: { status: 'Expired' }
    });

    const token = crypto.randomBytes(16).toString('hex');
    const expiryHours = getInviteExpiryHours(user.role);
    const expiresAt = new Date(Date.now() + expiryHours * 60 * 60 * 1000);

    await prisma.invite.create({
      data: {
        schoolId: user.schoolId,
        email,
        role: user.role,
        token,
        status: 'Pending',
        expiresAt,
        createdBy: user.createdBy || 'RESEND_REQUEST',
        linkedStudentId: user.linkedStudentId || null
      }
    });

    const frontendBase = process.env.FRONTEND_URL || 'http://localhost:5173';
    const inviteUrl = `${frontendBase}/accept-invite?token=${token}`;

    void NotificationService.enqueue({
      type: 'Email',
      schoolId: user.schoolId || 'system',
      senderId: user.id,
      recipientEmail: email,
      payload: {
        subject: `Your New ACADEX Invite Link - ${user.school?.name || 'ACADEX'}`,
        body: `Hello ${user.name},\n\nClick the link below within ${expiryHours} hours to activate your ACADEX account:\n${inviteUrl}`
      }
    }).catch(() => {});

    res.json({ success: true, message: 'A new invite link has been sent to your email.' });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to resend invite' });
  }
});

export default router;

