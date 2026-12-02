import crypto from 'crypto';
import express, { Response } from 'express';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma';
import { requireAuth, requireRole, AuthRequest, setAuthCookie } from '../middleware/auth';
import { logAction } from '../utils/audit';
import { resolveSchoolMode, getModulesForSchoolMode } from '../utils/school-mode';

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET as string;

router.use(requireAuth, requireRole('SUPER_ADMIN'));

async function getSuperAdminSubRole(userId: string): Promise<string> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { superAdminRole: true } });
  return u?.superAdminRole || 'Owner';
}

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'school';
}

/**
 * @route   GET /api/super-admin/schools
 * @desc    List schools with search and filters (status, plan, city)
 */
router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const search = String(req.query.search || '').trim();
    const status = String(req.query.status || 'All');
    const planId = String(req.query.planId || '');
    const city = String(req.query.city || '').trim();

    const where: any = {};
    if (status !== 'All') {
      where.status = { equals: status, mode: 'insensitive' };
    }
    if (planId) where.planId = planId;
    if (city) where.city = { contains: city, mode: 'insensitive' };
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { code: { contains: search, mode: 'insensitive' } },
        { subdomain: { contains: search, mode: 'insensitive' } },
        { city: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } }
      ];
    }

    const [schools, plans] = await Promise.all([
      prisma.school.findMany({
        where,
        include: {
          plan: { select: { id: true, name: true, priceMonthly: true } },
          saasSubscriptions: { orderBy: { createdAt: 'desc' }, take: 1 },
          users: {
            where: { role: 'SCHOOL_ADMIN' },
            select: { id: true, name: true, email: true, status: true },
            take: 1
          },
          _count: { select: { students: true, teachers: true } }
        },
        orderBy: { createdAt: 'desc' },
        take: 200
      }),
      prisma.plan.findMany({
        where: { isActive: true },
        select: { id: true, name: true, priceMonthly: true },
        orderBy: { priceMonthly: 'asc' }
      })
    ]);

    const items = schools.map(s => ({
      id: s.id,
      code: s.code,
      name: s.name,
      subdomain: s.subdomain || s.slug || null,
      city: s.city || null,
      country: s.country || 'Zimbabwe',
      email: s.email,
      phone: s.phone,
      logoUrl: s.logoUrl || ((s.branding as Record<string, any>)?.logo || null),
      status: s.status,
      plan: s.plan,
      studentsCount: s._count.students,
      teachersCount: s._count.teachers,
      trialEndsAt: s.trialEndsAt,
      trialExtendedOnce: s.trialExtendedOnce,
      expiryDate: s.saasSubscriptions[0]?.endDate || s.trialEndsAt || null,
      adminUser: s.users[0] || null,
      createdAt: s.createdAt
    }));

    res.json({ items, plans });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to list schools' });
  }
});

/**
 * @route   POST /api/super-admin/schools
 * @desc    Add School directly (Super Admin only; creates School + Subscription + Invited Admin + 24h Invite)
 */
router.post('/', async (req: AuthRequest, res: Response) => {
  try {
    const subRole = await getSuperAdminSubRole(req.user!.id);
    if (subRole === 'Support') {
      return res.status(403).json({ error: 'Support role cannot create schools.' });
    }

    const { name, subdomain: rawSub, city, planId, status = 'Trial', trialDays = 14, adminName, adminEmail, adminPhone, schoolType = 'secondary', boardingMode = 'day' } = req.body || {};
    const resolvedMode = resolveSchoolMode(boardingMode);
    const modeModules = getModulesForSchoolMode(resolvedMode);
    if (!name?.trim() || !adminName?.trim() || !adminEmail?.trim()) {
      return res.status(400).json({ error: 'School name, admin name, and admin email are required.' });
    }

    const subdomain = slugify(rawSub || name);
    const email = String(adminEmail).trim().toLowerCase();

    const [dupSchool, dupUser] = await Promise.all([
      prisma.school.findFirst({ where: { OR: [{ subdomain }, { slug: subdomain }, { email }] } }),
      prisma.user.findUnique({ where: { email } })
    ]);
    if (dupSchool) return res.status(409).json({ error: 'Subdomain or school email already exists.' });
    if (dupUser) return res.status(409).json({ error: 'A user with this email already exists.' });

    let plan = planId ? await prisma.plan.findUnique({ where: { id: String(planId) } }) : await prisma.plan.findFirst({ where: { name: 'Pro' } });
    if (!plan) plan = await prisma.plan.findFirst();
    if (!plan) return res.status(400).json({ error: 'No subscription plan configured.' });

    const now = new Date();
    const isTrial = String(status).toLowerCase() === 'trial';
    const endDate = new Date(now.getTime() + (isTrial ? Math.max(1, Number(trialDays) || 14) : 30) * 24 * 60 * 60 * 1000);
    const inviteToken = crypto.randomBytes(16).toString('hex');
    const schoolCode = `AX-${subdomain.replace(/[^a-z0-9]/g, '').toUpperCase().slice(0, 6)}${Math.floor(10 + Math.random() * 89)}`;

    const result = await prisma.$transaction(async (tx) => {
      const school = await tx.school.create({
        data: {
          code: schoolCode,
          name: String(name).trim(),
          slug: subdomain,
          subdomain,
          city: city ? String(city).trim() : null,
          country: 'Zimbabwe',
          email,
          phone: adminPhone ? String(adminPhone).trim() : null,
          type: String(schoolType).toLowerCase(),
          status: isTrial ? 'Trial' : 'Active',
          planId: plan!.id,
          trialEndsAt: isTrial ? endDate : null,
          transportEnabled: modeModules.transport,
          subscription: {
            plan: plan!.name,
            status: isTrial ? 'Trial' : 'Active',
            boardingMode: resolvedMode,
            modules: { ...modeModules }
          },
          createdBy: req.user!.id
        }
      });

      const subscription = await tx.saasSubscription.create({
        data: {
          schoolId: school.id,
          planId: plan!.id,
          startDate: now,
          endDate,
          status: isTrial ? 'Trial' : 'Active',
          amountPaid: isTrial ? 0 : plan!.priceMonthly
        }
      });

      const adminUser = await tx.user.create({
        data: {
          email,
          password: `INVITED_PENDING_${crypto.randomBytes(24).toString('hex')}`,
          name: String(adminName).trim(),
          phone: adminPhone ? String(adminPhone).trim() : null,
          role: 'SCHOOL_ADMIN',
          status: 'Invited',
          schoolId: school.id,
          createdBy: req.user!.id
        }
      });

      const invite = await tx.invite.create({
        data: {
          schoolId: school.id,
          email,
          role: 'SCHOOL_ADMIN',
          token: inviteToken,
          status: 'Pending',
          expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
          createdBy: req.user!.id
        }
      });

      await tx.auditLog.create({
        data: {
          action: 'CREATED_SCHOOL',
          entityType: 'School',
          entityId: school.id,
          actorId: req.user!.id,
          schoolId: school.id,
          ipAddress: req.ip || 'unknown',
          details: { name: school.name, subdomain, plan: plan!.name, adminEmail: email }
        }
      });

      return { school, subscription, adminUser, invite };
    });

    const frontendBase = process.env.FRONTEND_URL || 'http://localhost:5173';
    res.status(201).json({
      success: true,
      school: result.school,
      inviteUrl: `${frontendBase}/accept-invite?token=${inviteToken}`
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to create school' });
  }
});

/**
 * @route   PATCH /api/super-admin/schools/:id/status
 * @desc    Suspend or Activate a school (Owner / Finance only; Support & Sales blocked)
 */
router.patch('/:id/status', async (req: AuthRequest, res: Response) => {
  try {
    const subRole = await getSuperAdminSubRole(req.user!.id);
    if (subRole === 'Support' || subRole === 'Sales') {
      return res.status(403).json({ error: `${subRole} role is not permitted to suspend or change school status.` });
    }

    const id = String(req.params.id);
    const newStatus = String(req.body?.status || '').trim();
    const reason = req.body?.reason ? String(req.body.reason).trim() : '';
    const allowed = ['Trial', 'Active', 'Overdue', 'Suspended', 'Blocked', 'Cancelled'];
    if (!allowed.includes(newStatus)) {
      return res.status(400).json({ error: `Invalid status. Allowed: ${allowed.join(', ')}` });
    }

    const existing = await prisma.school.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'School not found' });

    const updated = await prisma.school.update({
      where: { id },
      data: { status: newStatus }
    });

    const action = newStatus === 'Suspended' ? 'SUSPENDED_SCHOOL' : newStatus === 'Active' ? 'ACTIVATED_SCHOOL' : 'UPDATED_SCHOOL_STATUS';
    await logAction(req, action, 'School', id, {
      oldStatus: existing.status,
      newStatus,
      reason
    }, 'SUCCESS', id);

    res.json({ success: true, school: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update school status' });
  }
});

/**
 * @route   PUT /api/super-admin/schools/:id
 * @desc    Update full school profile, subdomain, plan, status, and enabled modules
 */
router.put('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const subRole = await getSuperAdminSubRole(req.user!.id);
    if (subRole === 'Support' || subRole === 'Sales') {
      return res.status(403).json({ error: `${subRole} role cannot edit school configuration.` });
    }

    const id = String(req.params.id);
    const existing = await prisma.school.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'School not found' });

    const {
      name,
      subdomain: rawSub,
      city,
      address,
      phone,
      email,
      type,
      status,
      planId,
      logoUrl,
      transportEnabled,
      transportTier,
      modules
    } = req.body || {};

    const normalizedSub = rawSub ? slugify(String(rawSub)) : undefined;
    if (normalizedSub && normalizedSub !== existing.subdomain) {
      const dup = await prisma.school.findFirst({
        where: { id: { not: id }, OR: [{ subdomain: normalizedSub }, { slug: normalizedSub }] },
        select: { id: true }
      });
      if (dup) return res.status(409).json({ error: `Subdomain "${normalizedSub}" is already in use.` });
    }

    const currentSubJson = (existing.subscription as Record<string, any>) || {};
    const currentModules = (currentSubJson.modules as Record<string, any>) || {};
    const mergedModules = modules && typeof modules === 'object' ? { ...currentModules, ...modules } : currentModules;

    const updated = await prisma.school.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name: String(name).trim() } : {}),
        ...(normalizedSub !== undefined ? { subdomain: normalizedSub, slug: normalizedSub } : {}),
        ...(city !== undefined ? { city: String(city).trim() || null } : {}),
        ...(address !== undefined ? { address: String(address).trim() || null } : {}),
        ...(phone !== undefined ? { phone: String(phone).trim() || null } : {}),
        ...(email !== undefined ? { email: String(email).trim().toLowerCase() } : {}),
        ...(type !== undefined ? { type: String(type).trim().toLowerCase() } : {}),
        ...(status !== undefined ? { status: String(status).trim() } : {}),
        ...(planId ? { planId: String(planId) } : {}),
        ...(logoUrl !== undefined ? { logoUrl: String(logoUrl).trim() || null } : {}),
        ...(transportEnabled !== undefined ? { transportEnabled: Boolean(transportEnabled) } : {}),
        ...(transportTier && ['basic', 'standard', 'premium'].includes(String(transportTier)) ? { transportTier: String(transportTier) } : {}),
        subscription: {
          ...currentSubJson,
          modules: {
            ...mergedModules,
            ...(transportEnabled !== undefined ? { transport: Boolean(transportEnabled) } : {})
          }
        }
      },
      include: { plan: true }
    });

    await logAction(req, 'UPDATED_SCHOOL_PROFILE', 'School', id, {
      name: updated.name,
      subdomain: updated.subdomain,
      planId: updated.planId,
      status: updated.status
    }, 'SUCCESS', id);

    res.json({ success: true, school: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update school profile' });
  }
});

/**
 * @route   POST /api/super-admin/schools/:id/extend-trial
 * @desc    Extend trial by +7 days (one time only)
 */
router.post('/:id/extend-trial', async (req: AuthRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const school = await prisma.school.findUnique({ where: { id } });
    if (!school) return res.status(404).json({ error: 'School not found' });
    if (school.trialExtendedOnce) {
      return res.status(400).json({ error: 'Trial has already been extended once (one-time +7 days maximum).' });
    }

    const baseDate = school.trialEndsAt && school.trialEndsAt > new Date() ? school.trialEndsAt : new Date();
    const newTrialEnd = new Date(baseDate.getTime() + 7 * 24 * 60 * 60 * 1000);

    const updated = await prisma.$transaction(async (tx) => {
      const sc = await tx.school.update({
        where: { id },
        data: {
          status: 'Trial',
          trialEndsAt: newTrialEnd,
          trialExtendedOnce: true
        }
      });
      await tx.saasSubscription.updateMany({
        where: { schoolId: id, status: { in: ['Trial', 'Expired', 'Suspended'] } },
        data: { status: 'Trial', endDate: newTrialEnd }
      });
      return sc;
    });

    await logAction(req, 'EXTENDED_TRIAL_7_DAYS', 'School', id, {
      oldTrialEnd: school.trialEndsAt,
      newTrialEnd
    }, 'SUCCESS', id);

    res.json({ success: true, school: updated, newTrialEnd });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to extend trial' });
  }
});

/**
 * @route   POST /api/super-admin/schools/:id/impersonate
 * @desc    Login As School — generates impersonation token and logs LOGIN_AS_SCHOOL in AuditLog
 */
router.post('/:id/impersonate', async (req: AuthRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const adminUser = await prisma.user.findFirst({
      where: { schoolId: id, role: 'SCHOOL_ADMIN' },
      include: { school: true }
    });
    if (!adminUser) {
      return res.status(404).json({ error: 'No School Admin user found for this school.' });
    }

    const token = jwt.sign(
      {
        id: adminUser.id,
        email: adminUser.email,
        name: adminUser.name,
        role: adminUser.role,
        secondaryRoles: adminUser.secondaryRoles || [],
        schoolId: adminUser.schoolId,
        schoolCode: adminUser.school?.code,
        isImpersonated: true,
        impersonatorId: req.user!.id
      },
      JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );

    setAuthCookie(res, token, 60 * 60 * 1000);

    await logAction(req, 'LOGIN_AS_SCHOOL', 'School', id, {
      impersonatedUserId: adminUser.id,
      impersonatedEmail: adminUser.email
    }, 'SUCCESS', id);

    res.json({
      success: true,
      token,
      user: {
        id: adminUser.id,
        name: adminUser.name,
        email: adminUser.email,
        role: adminUser.role,
        schoolId: adminUser.schoolId,
        schoolName: adminUser.school?.name,
        schoolCode: adminUser.school?.code,
        isImpersonated: true,
        impersonatorId: req.user!.id
      }
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to start impersonation session' });
  }
});

/**
 * @route   DELETE /api/super-admin/schools/:id
 * @desc    Delete/Cancel School — OWNER ONLY
 */
router.delete('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const subRole = await getSuperAdminSubRole(req.user!.id);
    if (subRole !== 'Owner') {
      return res.status(403).json({ error: 'Only Platform Owners can delete a school.' });
    }

    const id = String(req.params.id);
    const existing = await prisma.school.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'School not found' });

    await prisma.school.update({
      where: { id },
      data: { status: 'Cancelled' }
    });

    await logAction(req, 'DELETED_SCHOOL', 'School', id, {
      oldStatus: existing.status,
      newStatus: 'Cancelled',
      schoolName: existing.name
    }, 'WARNING', id);

    res.json({ success: true, message: `School "${existing.name}" has been cancelled (data preserved).` });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to delete school' });
  }
});

export default router;

