import crypto from 'crypto';
import express, { Request, Response } from 'express';
import prisma from '../lib/prisma';
import { requireAuth, requireRole, AuthRequest } from '../middleware/auth';
import { logAction } from '../utils/audit';
import { NotificationService } from '../services/notifications';
import { resolveSchoolMode, getModulesForSchoolMode } from '../utils/school-mode';

const router = express.Router();

const REJECTION_REASONS = [
  'Fake School',
  'Duplicate Request',
  'Incomplete Info',
  'Not In Zimbabwe',
  'Spam'
];

function slugifySubdomain(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'school';
}

function buildInviteMessages(params: {
  schoolName: string;
  subdomain: string;
  trialDays: number;
  trialEndsAt: Date;
  inviteUrl: string;
}) {
  const portalUrl = `https://${params.subdomain}.acadex.co.zw`;
  const endDateStr = params.trialEndsAt.toISOString().slice(0, 10);
  const supportWhatsApp = process.env.ACADEX_SUPPORT_WHATSAPP || '+263 77 000 0000';

  const subject = `Your ACADEX Trial Is Approved - ${params.schoolName}`;
  const emailBody = [
    `Congratulations! Your ACADEX Trial Is Approved - ${params.schoolName}.`,
    ``,
    `Portal URL: ${portalUrl}`,
    `Trial Details: ${params.trialDays}-day Pro Trial (up to 50 students)`,
    `Trial End Date: ${endDateStr}`,
    `Activate Your Admin Account (valid 24 hours): ${params.inviteUrl}`,
    ``,
    `Next Steps:`,
    `1. Click the invite link above and set your password.`,
    `2. Upload your school logo and set up your current term.`,
    `3. Add teachers, classes, and students.`,
    ``,
    `Need help? WhatsApp ACADEX Support on ${supportWhatsApp}.`
  ].join('\n');

  const whatsappBody = `Your ACADEX Trial Is Approved - ${params.schoolName}! Portal: ${portalUrl} | Trial ends: ${endDateStr} (${params.trialDays} days, up to 50 students). Set your admin password within 24h: ${params.inviteUrl} | Support WhatsApp: ${supportWhatsApp}`;

  return { subject, emailBody, whatsappBody, portalUrl };
}

/**
 * @route   POST /api/trial-requests
 * @desc    PUBLIC — Submit a school trial request (saves to TrialRequest only, never creates School or User)
 */
router.post('/', async (req: Request, res: Response) => {
  try {
    const {
      schoolName,
      city,
      province,
      contactName,
      contactPhone,
      contactEmail,
      numberOfStudents,
      schoolType,
      message,
      source
    } = req.body || {};

    if (!schoolName?.trim() || !city?.trim() || !contactName?.trim() || !contactPhone?.trim() || !contactEmail?.trim()) {
      return res.status(400).json({ error: 'School name, city, contact name, phone, and email are required.' });
    }

    const normalizedEmail = String(contactEmail).trim().toLowerCase();
    const normalizedPhone = String(contactPhone).replace(/[\s-]/g, '').trim();

    // Rule: one email = one active request. If already Pending, show exact message.
    const existing = await prisma.trialRequest.findFirst({
      where: {
        OR: [
          { contactEmail: normalizedEmail },
          { contactPhone: normalizedPhone }
        ]
      }
    });

    if (existing) {
      if (existing.status === 'Pending') {
        return res.status(409).json({
          error: 'You already requested, we will contact you',
          code: 'DUPLICATE_PENDING_REQUEST'
        });
      }
      return res.status(409).json({
        error: `A trial request with this email or phone already exists (Status: ${existing.status}). Please contact ACADEX support.`,
        code: 'DUPLICATE_REQUEST'
      });
    }

    const created = await prisma.trialRequest.create({
      data: {
        schoolName: String(schoolName).trim(),
        city: String(city).trim(),
        province: province ? String(province).trim() : null,
        contactName: String(contactName).trim(),
        contactPhone: normalizedPhone,
        contactEmail: normalizedEmail,
        numberOfStudents: Math.max(1, Number(numberOfStudents) || 100),
        schoolType: schoolType ? String(schoolType).trim() : 'Secondary',
        message: message ? String(message).trim() : null,
        source: source ? String(source).trim() : 'website',
        status: 'Pending'
      }
    });

    res.status(201).json({
      success: true,
      message: 'Your trial request has been received. Our ACADEX team will review and contact you shortly.',
      request: created
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to submit trial request' });
  }
});

/**
 * @route   GET /api/trial-requests/check-subdomain
 * @desc    [SUPER_ADMIN] Live uniqueness check for subdomain in Approve popup
 */
router.get('/check-subdomain', requireAuth, requireRole('SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const raw = String(req.query.subdomain || '');
    const normalized = slugifySubdomain(raw);
    if (!normalized || normalized.length < 3) {
      return res.json({ available: false, normalized, reason: 'Subdomain must be at least 3 characters' });
    }
    const existing = await prisma.school.findFirst({
      where: { OR: [{ subdomain: normalized }, { slug: normalized }] },
      select: { id: true }
    });
    res.json({ available: !existing, normalized });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to check subdomain' });
  }
});

/**
 * @route   GET /api/trial-requests
 * @desc    [SUPER_ADMIN] List trial requests with status filter and search
 */
router.get('/', requireAuth, requireRole('SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const status = String(req.query.status || 'All');
    const search = String(req.query.search || '').trim();

    const where: any = {};
    if (status !== 'All') {
      where.status = status;
    }
    if (search) {
      where.OR = [
        { schoolName: { contains: search, mode: 'insensitive' } },
        { contactPhone: { contains: search, mode: 'insensitive' } },
        { contactEmail: { contains: search, mode: 'insensitive' } },
        { city: { contains: search, mode: 'insensitive' } }
      ];
    }

    const [items, counts, plans] = await Promise.all([
      prisma.trialRequest.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 100
      }),
      prisma.trialRequest.groupBy({
        by: ['status'],
        _count: { _all: true }
      }),
      prisma.plan.findMany({
        where: { isActive: true },
        orderBy: { priceMonthly: 'asc' },
        select: { id: true, name: true, priceMonthly: true }
      })
    ]);

    const statusCounts: Record<string, number> = { All: 0, Pending: 0, Approved: 0, Rejected: 0, Converted: 0 };
    for (const row of counts) {
      statusCounts[row.status] = row._count._all;
      statusCounts.All += row._count._all;
    }

    res.json({ items, counts: statusCounts, plans });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load trial requests' });
  }
});

/**
 * @route   GET /api/trial-requests/:id
 * @desc    [SUPER_ADMIN] Trial request detail with timeline
 */
router.get('/:id', requireAuth, requireRole('SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const request = await prisma.trialRequest.findUnique({ where: { id } });
    if (!request) return res.status(404).json({ error: 'Trial request not found' });

    const timeline: Array<{ label: string; timestamp: Date; detail: string }> = [
      {
        label: 'Request Submitted',
        timestamp: request.createdAt,
        detail: `${request.contactName} (${request.contactEmail}) requested a trial for ${request.schoolName} (${request.city}).`
      }
    ];
    if (request.reviewedAt) {
      timeline.push({
        label: `Marked ${request.status}`,
        timestamp: request.reviewedAt,
        detail: request.status === 'Approved'
          ? `Approved and provisioned school ID ${request.schoolIdCreated || 'N/A'}.`
          : `Reason: ${request.rejectionReason || 'Rejected'}`
      });
    }

    res.json({ request, timeline });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load trial request details' });
  }
});

/**
 * @route   POST /api/trial-requests/:id/approve
 * @desc    [SUPER_ADMIN] Atomic 7-step transaction approving a trial request
 */
router.post('/:id/approve', requireAuth, requireRole('SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const adminId = req.user!.id;

    const trialReq = await prisma.trialRequest.findUnique({ where: { id } });
    if (!trialReq) return res.status(404).json({ error: 'Trial request not found' });
    if (trialReq.status !== 'Pending') {
      return res.status(400).json({ error: `Cannot approve request with status "${trialReq.status}".` });
    }

    const schoolName = String(req.body?.schoolName || trialReq.schoolName).trim();
    const subdomain = slugifySubdomain(String(req.body?.subdomain || schoolName));
    const city = String(req.body?.city || trialReq.city).trim();
    const trialDays = Math.max(1, Math.min(60, Number(req.body?.trialDays) || 14));
    const maxStudents = Math.max(1, Number(req.body?.maxStudents) || 50);
    const adminName = String(req.body?.adminName || trialReq.contactName).trim();
    const adminEmail = String(req.body?.adminEmail || trialReq.contactEmail).trim().toLowerCase();
    const adminPhone = String(req.body?.adminPhone || trialReq.contactPhone).trim();
    const sendEmail = req.body?.sendEmail !== false;
    const sendWhatsApp = req.body?.sendWhatsApp !== false;

    // Resolve plan (default Pro)
    const requestedPlanId = req.body?.planId ? String(req.body.planId) : undefined;
    let plan = requestedPlanId
      ? await prisma.plan.findUnique({ where: { id: requestedPlanId } })
      : await prisma.plan.findFirst({ where: { name: { in: ['Pro', 'Professional'] } } });
    if (!plan) {
      plan = await prisma.plan.findFirst();
    }
    if (!plan) {
      return res.status(400).json({ error: 'No subscription plans exist. Run seed-saas-plans-owner first.' });
    }

    // Check subdomain & email uniqueness before transaction
    const [existingSchool, existingUser] = await Promise.all([
      prisma.school.findFirst({
        where: { OR: [{ subdomain }, { slug: subdomain }, { email: adminEmail }] },
        select: { id: true, subdomain: true, email: true }
      }),
      prisma.user.findUnique({ where: { email: adminEmail }, select: { id: true } })
    ]);

    if (existingSchool) {
      return res.status(409).json({ error: `A school with subdomain "${subdomain}" or email "${adminEmail}" already exists.` });
    }
    if (existingUser) {
      return res.status(409).json({ error: `A user account with email "${adminEmail}" already exists.` });
    }

    const now = new Date();
    const trialEndsAt = new Date(now.getTime() + trialDays * 24 * 60 * 60 * 1000);
    const inviteExpiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000); // 24 hours for School Admin
    const inviteToken = crypto.randomBytes(16).toString('hex'); // 32 random chars
    const schoolCode = `AX-${subdomain.replace(/[^a-z0-9]/g, '').toUpperCase().slice(0, 6)}${Math.floor(10 + Math.random() * 89)}`;

    const schoolMode = resolveSchoolMode(req.body?.boardingMode || trialReq.schoolType);
    const modeModules = getModulesForSchoolMode(schoolMode);

    // Execute Steps 1–6 atomically in ONE database transaction
    const result = await prisma.$transaction(async (tx) => {
      // 1. Create School (Status = Trial, trialEndsAt = today + trialDays)
      const school = await tx.school.create({
        data: {
          code: schoolCode,
          name: schoolName,
          slug: subdomain,
          subdomain,
          city,
          country: 'Zimbabwe',
          email: adminEmail,
          phone: adminPhone,
          type: (trialReq.schoolType || 'secondary').toLowerCase(),
          status: 'Trial',
          planId: plan!.id,
          trialEndsAt,
          transportEnabled: modeModules.transport,
          createdBy: adminId,
          subscription: {
            plan: plan!.name,
            status: 'Trial',
            boardingMode: schoolMode,
            trialLimits: {
              maxStudents,
              maxSms: 100,
              officialStampReportExport: false
            },
            modules: { ...modeModules }
          }
        }
      });

      // 2. Create Subscription (Status = Trial)
      const subscription = await tx.saasSubscription.create({
        data: {
          schoolId: school.id,
          planId: plan!.id,
          startDate: now,
          endDate: trialEndsAt,
          status: 'Trial',
          autoRenew: false,
          amountPaid: 0
        }
      });

      // 3. Create School Admin user (Status = Invited, unusable password until invite accepted)
      const adminUser = await tx.user.create({
        data: {
          email: adminEmail,
          password: `INVITED_PENDING_${crypto.randomBytes(24).toString('hex')}`,
          name: adminName,
          phone: adminPhone,
          role: 'SCHOOL_ADMIN',
          status: 'Invited',
          schoolId: school.id,
          createdBy: adminId
        }
      });

      // 4. Create Invite (32-char token, expires in 24 hours, one-time use)
      const invite = await tx.invite.create({
        data: {
          schoolId: school.id,
          email: adminEmail,
          role: 'SCHOOL_ADMIN',
          token: inviteToken,
          status: 'Pending',
          expiresAt: inviteExpiresAt,
          createdBy: adminId
        }
      });

      // 5. Update TrialRequest (Approved, reviewedBy, schoolIdCreated)
      const updatedRequest = await tx.trialRequest.update({
        where: { id },
        data: {
          status: 'Approved',
          reviewedBy: adminId,
          reviewedAt: now,
          schoolIdCreated: school.id
        }
      });

      // 6. Write AuditLog APPROVED_TRIAL_REQUEST
      await tx.auditLog.create({
        data: {
          action: 'APPROVED_TRIAL_REQUEST',
          entityType: 'TrialRequest',
          entityId: id,
          actorId: adminId,
          schoolId: school.id,
          ipAddress: req.ip || 'unknown',
          details: {
            oldStatus: trialReq.status,
            newStatus: 'Approved',
            schoolName,
            subdomain,
            plan: plan!.name,
            trialDays,
            maxStudents,
            adminEmail
          }
        }
      });

      return { school, subscription, adminUser, invite, updatedRequest };
    });

    // 7. Send invite email + WhatsApp (outside DB tx so email outage doesn't lose audit/school, or log delivery)
    const frontendBase = process.env.FRONTEND_URL || 'http://localhost:5173';
    const inviteUrl = `${frontendBase}/accept-invite?token=${inviteToken}`;
    const messages = buildInviteMessages({
      schoolName,
      subdomain,
      trialDays,
      trialEndsAt,
      inviteUrl
    });

    if (sendEmail) {
      void NotificationService.enqueue({
        type: 'Email',
        schoolId: result.school.id,
        senderId: adminId,
        recipientEmail: adminEmail,
        payload: { subject: messages.subject, body: messages.emailBody }
      }).catch(() => {});
    }
    if (sendWhatsApp && adminPhone) {
      void NotificationService.enqueue({
        type: 'WhatsApp',
        schoolId: result.school.id,
        senderId: adminId,
        recipientPhone: adminPhone,
        payload: { message: messages.whatsappBody }
      }).catch(() => {});
    }

    res.json({
      success: true,
      school: result.school,
      subscription: result.subscription,
      invite: {
        token: result.invite.token,
        expiresAt: result.invite.expiresAt,
        inviteUrl
      },
      messages: {
        subject: messages.subject,
        emailBody: messages.emailBody,
        whatsappBody: messages.whatsappBody,
        portalUrl: messages.portalUrl
      }
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to approve trial request' });
  }
});

/**
 * @route   POST /api/trial-requests/:id/reject
 * @desc    [SUPER_ADMIN] Reject a trial request with reason & optional note
 */
router.post('/:id/reject', requireAuth, requireRole('SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const reason = String(req.body?.reason || '').trim();
    const note = req.body?.note ? String(req.body.note).trim() : '';

    if (!reason || !REJECTION_REASONS.includes(reason)) {
      return res.status(400).json({ error: `Invalid rejection reason. Choose one of: ${REJECTION_REASONS.join(', ')}` });
    }

    const trialReq = await prisma.trialRequest.findUnique({ where: { id } });
    if (!trialReq) return res.status(404).json({ error: 'Trial request not found' });

    const fullReason = note ? `${reason}: ${note}` : reason;
    const updated = await prisma.trialRequest.update({
      where: { id },
      data: {
        status: 'Rejected',
        rejectionReason: fullReason,
        reviewedBy: req.user!.id,
        reviewedAt: new Date()
      }
    });

    await logAction(req, 'REJECTED_TRIAL_REQUEST', 'TrialRequest', id, {
      oldStatus: trialReq.status,
      newStatus: 'Rejected',
      reason: fullReason
    });

    void NotificationService.enqueue({
      type: 'Email',
      schoolId: 'system',
      senderId: req.user!.id,
      recipientEmail: trialReq.contactEmail,
      payload: {
        subject: `Update on Your ACADEX Trial Request - ${trialReq.schoolName}`,
        body: `Hello ${trialReq.contactName},\n\nThank you for your interest in ACADEX. We are unable to approve your trial request for ${trialReq.schoolName} at this time.\nReason: ${fullReason}\n\nIf you believe this was a mistake, please reply or contact ACADEX Support.`
      }
    }).catch(() => {});

    res.json({ success: true, request: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to reject trial request' });
  }
});

/**
 * @route   POST /api/trial-requests/:id/spam
 * @desc    [SUPER_ADMIN] Quick "Mark as Spam" action
 */
router.post('/:id/spam', requireAuth, requireRole('SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const trialReq = await prisma.trialRequest.findUnique({ where: { id } });
    if (!trialReq) return res.status(404).json({ error: 'Trial request not found' });

    const updated = await prisma.trialRequest.update({
      where: { id },
      data: {
        status: 'Rejected',
        rejectionReason: 'Spam',
        reviewedBy: req.user!.id,
        reviewedAt: new Date()
      }
    });

    await logAction(req, 'MARKED_TRIAL_REQUEST_SPAM', 'TrialRequest', id, { oldStatus: trialReq.status });
    res.json({ success: true, request: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to mark as spam' });
  }
});

export default router;

