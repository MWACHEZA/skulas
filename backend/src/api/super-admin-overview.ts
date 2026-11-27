import crypto from 'crypto';
import express, { Response } from 'express';
import bcrypt from 'bcryptjs';
import prisma from '../lib/prisma';
import { requireAuth, requireRole, AuthRequest } from '../middleware/auth';
import { logAction } from '../utils/audit';
import { NotificationService } from '../services/notifications';

const router = express.Router();
router.use(requireAuth, requireRole('SUPER_ADMIN'));

async function getSubRole(userId: string): Promise<string> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { superAdminRole: true } });
  return u?.superAdminRole || 'Owner';
}

function resolveNextBillingDate(
  billingInterval: string | null | undefined,
  upcomingPeriodStart: Date | null | undefined,
  subEndDate: Date | null | undefined,
  now: Date
): { date: Date | null; source: string } {
  const interval = billingInterval || 'Monthly';
  if (interval === 'Monthly') {
    return { date: new Date(now.getFullYear(), now.getMonth() + 1, 1), source: 'monthly_first' };
  }
  if (upcomingPeriodStart) {
    return { date: upcomingPeriodStart, source: 'academic_period_start' };
  }
  return { date: subEndDate || null, source: 'subscription_end' };
}

/**
 * @route   GET /api/super-admin/overview/dashboard
 * @desc    Super Admin executive dashboard (Row 1 & Row 2 cards, Need Your Attention queue, filtered schools with next billing date, recent payments, audit feed)
 */
router.get('/dashboard', async (req: AuthRequest, res: Response) => {
  try {
    const subRole = await getSubRole(req.user!.id);
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const fifteenMinAgo = new Date(now.getTime() - 15 * 60 * 1000);
    const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
    const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

    // Optional filters for schools table
    const filterStatus = String(req.query.status || 'All').trim();
    const filterType = String(req.query.schoolType || 'All').trim();
    const filterPlanId = String(req.query.planId || '').trim();
    const filterProvince = String(req.query.province || '').trim();

    const schoolWhere: any = { status: { not: 'Cancelled' } };
    if (filterStatus && filterStatus !== 'All') {
      schoolWhere.status = { equals: filterStatus, mode: 'insensitive' };
    }
    if (filterType && filterType !== 'All') {
      schoolWhere.OR = [
        { schoolType: { equals: filterType, mode: 'insensitive' } },
        { type: { equals: filterType, mode: 'insensitive' } }
      ];
    }
    if (filterPlanId) {
      schoolWhere.planId = filterPlanId;
    }
    if (filterProvince) {
      schoolWhere.AND = [
        ...(schoolWhere.AND || []),
        {
          OR: [
            { city: { contains: filterProvince, mode: 'insensitive' } },
            { address: { contains: filterProvince, mode: 'insensitive' } }
          ]
        }
      ];
    }

    const [
      allSchoolsStatus,
      activeStudents,
      totalTeachers,
      usersOnline,
      paidThisMonth,
      paidLastMonth,
      overdueSchools,
      overdueInvoices,
      pendingTrials,
      staleTrialRequests,
      pendingProofsAgg,
      expiringSchools,
      lockedAdmins,
      longSuspendedSchools,
      openTicketsCount,
      urgentTicketsCount,
      filteredSchools,
      recentPaymentProofs,
      plans,
      failedLoginsToday,
      recentAuditLogs
    ] = await Promise.all([
      prisma.school.findMany({
        where: { status: { not: 'Cancelled' } },
        select: { id: true, status: true }
      }),
      prisma.student.count(),
      prisma.user.count({ where: { role: 'TEACHER', status: { not: 'Deactivated' } } }),
      prisma.userSession.count({ where: { isValid: true, lastActiveAt: { gte: fifteenMinAgo } } }),
      prisma.saasInvoice.aggregate({
        where: { status: 'Paid', paidAt: { gte: startOfMonth } },
        _sum: { amount: true }
      }),
      prisma.saasInvoice.aggregate({
        where: { status: 'Paid', paidAt: { gte: startOfLastMonth, lt: startOfMonth } },
        _sum: { amount: true }
      }),
      prisma.school.findMany({
        where: { status: { in: ['Overdue', 'overdue'] } },
        include: { plan: { select: { name: true, priceMonthly: true } } },
        take: 20
      }),
      prisma.saasInvoice.aggregate({
        where: { status: { in: ['Overdue', 'Unpaid'] }, dueDate: { lte: now } },
        _sum: { amount: true }
      }),
      prisma.trialRequest.count({ where: { status: 'Pending' } }),
      prisma.trialRequest.findMany({
        where: { status: 'Pending', createdAt: { lte: twoDaysAgo } },
        orderBy: { createdAt: 'asc' },
        take: 5
      }),
      prisma.paymentProof.aggregate({
        where: { status: 'Pending' },
        _count: { id: true },
        _sum: { amount: true }
      }),
      prisma.school.findMany({
        where: {
          status: { in: ['Trial', 'trial', 'Active', 'active'] },
          OR: [
            { trialEndsAt: { gte: now, lte: in7Days } },
            { saasSubscriptions: { some: { endDate: { gte: now, lte: in7Days }, status: { in: ['Trial', 'Active'] } } } }
          ]
        },
        select: {
          id: true,
          code: true,
          name: true,
          status: true,
          trialEndsAt: true,
          saasSubscriptions: { orderBy: { createdAt: 'desc' }, take: 1, select: { endDate: true } }
        },
        take: 10
      }),
      prisma.user.findMany({
        where: { role: 'SCHOOL_ADMIN', isLocked: true, schoolId: { not: null } },
        select: { id: true, name: true, email: true, school: { select: { id: true, code: true, name: true } } },
        take: 5
      }),
      prisma.school.findMany({
        where: { status: { in: ['Suspended', 'suspended'] }, updatedAt: { lte: fourteenDaysAgo } },
        select: { id: true, code: true, name: true, updatedAt: true },
        take: 5
      }),
      prisma.supportTicket.count({ where: { status: { in: ['open', 'in_progress'] } } }),
      prisma.supportTicket.count({ where: { status: { in: ['open', 'in_progress'] }, priority: 'urgent' } }),
      prisma.school.findMany({
        where: schoolWhere,
        orderBy: { createdAt: 'desc' },
        take: 25,
        include: {
          plan: { select: { id: true, name: true } },
          saasSubscriptions: { orderBy: { createdAt: 'desc' }, take: 1 },
          academicPeriods: {
            where: { startDate: { gt: now } },
            orderBy: { startDate: 'asc' },
            take: 1
          },
          _count: { select: { students: true, academicYears: true } }
        }
      }),
      prisma.paymentProof.findMany({
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: {
          school: { select: { id: true, name: true, code: true } },
          invoice: { select: { invoiceNumber: true } }
        }
      }),
      prisma.plan.findMany({
        where: { isActive: true },
        select: { id: true, name: true },
        orderBy: { priceMonthly: 'asc' }
      }),
      prisma.loginHistory.count({ where: { success: false, createdAt: { gte: startOfToday } } }),
      subRole === 'Sales'
        ? Promise.resolve([])
        : prisma.auditLog.findMany({
            orderBy: { createdAt: 'desc' },
            take: 15,
            include: { actor: { select: { name: true, email: true } }, school: { select: { name: true } } }
          })
    ]);

    const activeSchoolsCount = allSchoolsStatus.filter(s => s.status.toLowerCase() === 'active').length;
    const trialSchoolsCount = allSchoolsStatus.filter(s => s.status.toLowerCase() === 'trial').length;
    const suspendedSchoolsCount = allSchoolsStatus.filter(s => ['suspended', 'overdue', 'blocked'].includes(s.status.toLowerCase())).length;

    const monthlyRevenue = paidThisMonth._sum.amount || 0;
    const lastMonthRevenue = paidLastMonth._sum.amount || 0;
    const revenueDeltaPct =
      lastMonthRevenue > 0
        ? Math.round(((monthlyRevenue - lastMonthRevenue) / lastMonthRevenue) * 100)
        : monthlyRevenue > 0
        ? 100
        : 0;

    const pendingProofsCount = pendingProofsAgg._count.id || 0;
    const pendingProofsAmount = pendingProofsAgg._sum.amount || 0;

    // Build "Need Your Attention" priority queue
    const attentionItems: Array<{
      id: string;
      priority: 'Urgent' | 'High' | 'Medium';
      category: string;
      title: string;
      detail: string;
      schoolId?: string;
      schoolName?: string;
      link: string;
      actionLabel: string;
    }> = [];

    if (pendingProofsCount > 0) {
      attentionItems.push({
        id: 'pending-proofs',
        priority: 'Urgent',
        category: 'Billing',
        title: `${pendingProofsCount} payment proof${pendingProofsCount === 1 ? '' : 's'} waiting for verification`,
        detail: `Total submitted amount: $${pendingProofsAmount.toFixed(2)}`,
        link: '/acadex/billing',
        actionLabel: 'Verify Payments'
      });
    }

    for (const admin of lockedAdmins) {
      attentionItems.push({
        id: `locked-${admin.id}`,
        priority: 'Urgent',
        category: 'Security',
        title: `Locked-out School Admin: ${admin.name}`,
        detail: `${admin.email} (${admin.school?.name || 'School'})`,
        schoolId: admin.school?.id,
        schoolName: admin.school?.name,
        link: admin.school ? `/acadex/schools/${admin.school.code}` : '/acadex/users',
        actionLabel: 'Unlock / Reset'
      });
    }

    for (const tr of staleTrialRequests) {
      const ageDays = Math.max(2, Math.floor((now.getTime() - tr.createdAt.getTime()) / (24 * 60 * 60 * 1000)));
      attentionItems.push({
        id: `trial-${tr.id}`,
        priority: 'High',
        category: 'Trials',
        title: `Trial request pending ${ageDays} days: ${tr.schoolName}`,
        detail: `Contact: ${tr.contactName} (${tr.contactEmail})`,
        link: '/acadex/trial-requests',
        actionLabel: 'Review Request'
      });
    }

    for (const s of expiringSchools) {
      const exp = s.saasSubscriptions[0]?.endDate || s.trialEndsAt;
      const daysLeft = exp ? Math.max(0, Math.ceil((exp.getTime() - now.getTime()) / (24 * 60 * 60 * 1000))) : 0;
      attentionItems.push({
        id: `expiring-${s.id}`,
        priority: 'High',
        category: 'Renewal',
        title: `${s.name} expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`,
        detail: `Current status: ${s.status}`,
        schoolId: s.id,
        schoolName: s.name,
        link: `/acadex/schools/${s.code}`,
        actionLabel: 'Open School'
      });
    }

    for (const s of longSuspendedSchools) {
      const days = Math.floor((now.getTime() - s.updatedAt.getTime()) / (24 * 60 * 60 * 1000));
      attentionItems.push({
        id: `suspended-${s.id}`,
        priority: 'Medium',
        category: 'Retention',
        title: `${s.name} suspended for ${days} days`,
        detail: `Follow up with school administration or archive.`,
        schoolId: s.id,
        schoolName: s.name,
        link: `/acadex/schools/${s.code}`,
        actionLabel: 'Manage School'
      });
    }

    res.json({
      subRole,
      cards: {
        totalSchools: allSchoolsStatus.length,
        activeSchools: activeSchoolsCount,
        trialSchools: trialSchoolsCount,
        suspendedSchools: suspendedSchoolsCount,
        activeStudents,
        totalTeachers,
        usersOnline,
        monthlyRevenue,
        lastMonthRevenue,
        revenueDeltaPct,
        overdueSchoolsCount: overdueSchools.length,
        overdueAmountOwed: overdueInvoices._sum.amount || 0,
        pendingTrials,
        pendingProofs: pendingProofsCount,
        pendingProofsAmount,
        expiringIn7Days: expiringSchools.length,
        openSupportTickets: openTicketsCount,
        urgentSupportTickets: urgentTicketsCount
      },
      badges: {
        trialRequests: pendingTrials,
        paymentsToVerify: pendingProofsCount,
        supportTickets: openTicketsCount,
        attentionCount: attentionItems.length
      },
      attentionItems,
      plans,
      systemHealth: {
        serverStatus: 'Healthy',
        failedLoginsToday,
        timestamp: now.toISOString()
      },
      recentSchools: filteredSchools.map(s => {
        const sub = s.saasSubscriptions[0];
        const nextBilling = resolveNextBillingDate(
          sub?.billingInterval,
          s.academicPeriods[0]?.startDate || null,
          sub?.endDate || s.trialEndsAt || null,
          now
        );
        return {
          id: s.id,
          name: s.name,
          code: s.code,
          city: s.city || '—',
          schoolType: s.schoolType || s.type || 'Secondary',
          payrollMode: s.payrollMode || 'Mixed',
          plan: s.plan?.name || '—',
          planId: s.plan?.id || '',
          students: s._count.students,
          hasCalendar: s._count.academicYears > 0,
          nextBillingDate: nextBilling.date,
          nextBillingSource: nextBilling.source,
          status: s.status,
          createdAt: s.createdAt
        };
      }),
      recentPayments: recentPaymentProofs.map(p => ({
        id: p.id,
        schoolId: p.school.id,
        schoolName: p.school.name,
        schoolCode: p.school.code,
        invoiceNumber: p.invoice.invoiceNumber,
        amount: p.amount,
        method: p.paymentMethod,
        reference: p.transactionCode,
        status: p.status,
        createdAt: p.createdAt
      })),
      overdueSchools: overdueSchools.map(s => ({
        id: s.id,
        name: s.name,
        code: s.code,
        email: s.email,
        plan: s.plan?.name || '—',
        status: s.status
      })),
      recentAuditLogs
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load dashboard' });
  }
});

/**
 * @route   GET /api/super-admin/overview/schools/:identifier/full
 * @desc    Full 6-tab school detail payload for Super Admin (Overview, Academic Calendar, Users, Billing & Invoices, Support Tickets)
 */
router.get('/schools/:identifier/full', async (req: AuthRequest, res: Response) => {
  try {
    const identifier = String(req.params.identifier || '').trim();
    const now = new Date();

    const school = await prisma.school.findFirst({
      where: {
        OR: [{ code: identifier.toUpperCase() }, { id: identifier }]
      },
      include: {
        plan: true,
        schoolSetting: true
      }
    });

    if (!school) return res.status(404).json({ error: 'School not found' });

    const [
      totalStudents,
      activeStudents,
      totalTeachers,
      totalDepartments,
      totalClasses,
      users,
      academicYears,
      subscriptions,
      invoices,
      paymentProofs,
      supportTickets,
      recentLogs
    ] = await Promise.all([
      prisma.student.count({ where: { schoolId: school.id } }),
      prisma.student.count({
        where: { schoolId: school.id, status: { in: ['Enrolled', 'Active', 'enrolled', 'active'] } }
      }),
      prisma.user.count({ where: { schoolId: school.id, role: 'TEACHER', status: { not: 'Deactivated' } } }),
      prisma.department.count({ where: { schoolId: school.id } }),
      prisma.schoolClass.count({ where: { schoolId: school.id } }),
      prisma.user.findMany({
        where: { schoolId: school.id },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          status: true,
          isLocked: true,
          lastLoginAt: true,
          createdAt: true
        },
        orderBy: [{ role: 'asc' }, { createdAt: 'desc' }],
        take: 150
      }),
      prisma.academicYear.findMany({
        where: { schoolId: school.id },
        include: {
          periods: { orderBy: { periodNumber: 'asc' } }
        },
        orderBy: { startDate: 'desc' }
      }),
      prisma.saasSubscription.findMany({
        where: { schoolId: school.id },
        include: { plan: { select: { id: true, name: true, priceMonthly: true } } },
        orderBy: { createdAt: 'desc' },
        take: 10
      }),
      prisma.saasInvoice.findMany({
        where: { schoolId: school.id },
        orderBy: { createdAt: 'desc' },
        take: 50
      }),
      prisma.paymentProof.findMany({
        where: { schoolId: school.id },
        include: { invoice: { select: { invoiceNumber: true } } },
        orderBy: { createdAt: 'desc' },
        take: 30
      }),
      prisma.supportTicket.findMany({
        where: { schoolId: school.id },
        include: { requester: { select: { id: true, name: true, email: true, role: true } } },
        orderBy: { createdAt: 'desc' },
        take: 50
      }),
      prisma.auditLog.findMany({
        where: { schoolId: school.id },
        include: { actor: { select: { name: true, role: true } } },
        orderBy: { createdAt: 'desc' },
        take: 20
      })
    ]);

    const latestSub = subscriptions[0] || null;
    const nextPeriod = academicYears
      .flatMap(y => y.periods)
      .filter(p => new Date(p.startDate) > now)
      .sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime())[0];

    const nextBilling = resolveNextBillingDate(
      latestSub?.billingInterval,
      nextPeriod?.startDate || null,
      latestSub?.endDate || school.trialEndsAt || null,
      now
    );

    const openTicketsCount = supportTickets.filter(t => ['open', 'in_progress'].includes(t.status)).length;
    const monthlyPlatformBill = activeStudents * 2.0;

    res.json({
      school: {
        id: school.id,
        code: school.code,
        name: school.name,
        subdomain: school.subdomain || school.slug || null,
        city: school.city,
        logoUrl: school.logoUrl,
        type: school.type,
        schoolType: school.schoolType || school.type || 'Secondary',
        payrollMode: school.payrollMode || 'Mixed',
        country: school.country || 'Zimbabwe',
        address: school.address,
        phone: school.phone,
        email: school.email,
        website: school.website,
        status: school.status,
        trialEndsAt: school.trialEndsAt,
        transportEnabled: school.transportEnabled,
        transportTier: school.transportTier,
        subscription: school.subscription,
        plan: school.plan,
        branding: school.branding,
        createdAt: school.createdAt,
        updatedAt: school.updatedAt
      },
      stats: {
        totalStudents,
        activeStudents,
        totalTeachers,
        totalDepartments,
        totalClasses,
        totalUsers: users.length,
        supportTickets: supportTickets.length,
        openSupportTickets: openTicketsCount,
        maxStorageMb: school.plan?.maxStorageMb || 2048
      },
      billing: {
        ratePerStudent: 2.0,
        activeStudents,
        monthlyPlatformBill,
        annualPlatformBill: monthlyPlatformBill * 12,
        currency: 'USD',
        status: school.status,
        billingInterval: latestSub?.billingInterval || 'Monthly',
        nextBillingDate: nextBilling.date,
        nextBillingSource: nextBilling.source,
        subscriptions,
        invoices,
        paymentProofs
      },
      calendar: {
        hasCalendar: academicYears.length > 0,
        setting: school.schoolSetting
          ? {
              billingModel: school.schoolSetting.billingModel,
              promotionModel: school.schoolSetting.promotionModel,
              calendarTemplate: school.schoolSetting.calendarTemplate
            }
          : null,
        academicYears
      },
      users,
      administrators: users.filter(u => ['SCHOOL_ADMIN', 'PRINCIPAL'].includes(u.role)),
      supportTickets,
      recentLogs: recentLogs.map(l => ({
        id: l.id,
        timestamp: l.createdAt,
        action: l.action,
        actor: l.actor ? `${l.actor.name} (${l.actor.role})` : 'System',
        status: l.status || 'SUCCESS',
        details: l.details
      }))
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load full school profile' });
  }
});

/**
 * @route   POST /api/super-admin/overview/schools/:schoolId/remind-calendar
 * @desc    Send Academic Calendar setup reminder to the school's administrators
 */
router.post('/schools/:schoolId/remind-calendar', async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = String(req.params.schoolId);
    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, name: true, email: true }
    });
    if (!school) return res.status(404).json({ error: 'School not found' });

    const admins = await prisma.user.findMany({
      where: { schoolId, role: { in: ['SCHOOL_ADMIN', 'PRINCIPAL'] }, status: { not: 'Deactivated' } },
      select: { id: true, name: true, email: true }
    });

    const recipients = admins.length > 0 ? admins.map(a => a.email) : [school.email];

    for (const recipientEmail of recipients) {
      await NotificationService.enqueue({
        type: 'Email',
        schoolId,
        senderId: req.user!.id,
        recipientEmail,
        payload: {
          subject: `Action Required: Set Your Academic Calendar — ${school.name}`,
          message: `Hello ${school.name} Administration,\n\nPlease complete Step 2 of your ACADEX onboarding by setting your Academic Calendar (terms/semesters, billing model, and promotion model) under Settings → Academic Calendar.\n\nClasses, enrolments, and term billing depend on this configuration.`
        }
      });
    }

    await logAction(req, 'SENT_CALENDAR_REMINDER', 'School', schoolId, { recipients }, 'SUCCESS', schoolId);
    res.json({ success: true, notifiedCount: recipients.length, message: `Reminder queued for ${recipients.length} recipient(s).` });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to send calendar reminder' });
  }
});

/**
 * @route   PATCH /api/super-admin/overview/support-tickets/:ticketId
 * @desc    Update support ticket status (Owner / Support)
 */
router.patch('/support-tickets/:ticketId', async (req: AuthRequest, res: Response) => {
  try {
    const subRole = await getSubRole(req.user!.id);
    if (subRole === 'Sales' || subRole === 'Finance') {
      return res.status(403).json({ error: `${subRole} role cannot update support tickets.` });
    }

    const ticketId = String(req.params.ticketId);
    const status = String(req.body?.status || '').trim();
    if (!['open', 'in_progress', 'resolved', 'closed'].includes(status)) {
      return res.status(400).json({ error: 'Status must be open, in_progress, resolved, or closed.' });
    }

    const existing = await prisma.supportTicket.findUnique({ where: { id: ticketId } });
    if (!existing) return res.status(404).json({ error: 'Support ticket not found.' });

    const updated = await prisma.supportTicket.update({
      where: { id: ticketId },
      data: { status, assignedTo: req.user!.id }
    });

    await logAction(
      req,
      'UPDATED_SUPPORT_TICKET',
      'SupportTicket',
      ticketId,
      { oldStatus: existing.status, newStatus: status },
      'SUCCESS',
      existing.schoolId
    );
    res.json({ success: true, ticket: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update support ticket' });
  }
});

/**
 * @route   GET /api/super-admin/overview/users
 * @desc    Search all users across all schools
 */
router.get('/users', async (req: AuthRequest, res: Response) => {
  try {
    const search = String(req.query.search || '').trim();
    const role = String(req.query.role || 'ALL');

    const where: any = {};
    if (role !== 'ALL') where.role = role;
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search, mode: 'insensitive' } }
      ];
    }

    const users = await prisma.user.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        superAdminRole: true,
        status: true,
        isLocked: true,
        lastLoginAt: true,
        createdAt: true,
        school: { select: { id: true, name: true, code: true } }
      },
      orderBy: { createdAt: 'desc' },
      take: 150
    });

    res.json({ users });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to list users' });
  }
});

/**
 * @route   POST /api/super-admin/overview/users/:userId/reset-password
 * @desc    Reset any user's password and unlock account
 */
router.post('/users/:userId/reset-password', async (req: AuthRequest, res: Response) => {
  try {
    const subRole = await getSubRole(req.user!.id);
    if (subRole === 'Sales') {
      return res.status(403).json({ error: 'Sales role cannot reset user passwords.' });
    }

    const userId = String(req.params.userId);
    const newPassword = String(req.body?.newPassword || '');
    if (!/^(?=.*[A-Z])(?=.*\d).{8,}$/.test(newPassword)) {
      return res.status(400).json({ error: 'Password must be at least 8 characters with 1 uppercase letter and 1 number.' });
    }

    const target = await prisma.user.findUnique({ where: { id: userId } });
    if (!target) return res.status(404).json({ error: 'User not found' });

    const hash = await bcrypt.hash(newPassword, 10);
    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: {
          password: hash,
          passwordLastChanged: new Date(),
          mustChangePassword: true,
          isLocked: false,
          failedLoginAttempts: 0,
          lockedUntil: null
        }
      }),
      prisma.userSession.updateMany({ where: { userId }, data: { isValid: false } })
    ]);

    await logAction(req, 'ADMIN_RESET_PASSWORD', 'User', userId, { email: target.email }, 'SUCCESS', target.schoolId || undefined);
    res.json({ success: true, message: `Password reset for ${target.email}` });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to reset password' });
  }
});

/**
 * @route   PATCH /api/super-admin/overview/users/:userId/status
 * @desc    Enable / Suspend / Deactivate a user
 */
router.patch('/users/:userId/status', async (req: AuthRequest, res: Response) => {
  try {
    const subRole = await getSubRole(req.user!.id);
    if (subRole === 'Sales') return res.status(403).json({ error: 'Sales role cannot modify user status.' });

    const userId = String(req.params.userId);
    const status = String(req.body?.status || '').trim();
    if (!['Active', 'Suspended', 'Deactivated'].includes(status)) {
      return res.status(400).json({ error: 'Status must be Active, Suspended, or Deactivated.' });
    }

    const target = await prisma.user.findUnique({ where: { id: userId } });
    if (!target) return res.status(404).json({ error: 'User not found' });

    await prisma.user.update({
      where: { id: userId },
      data: { status, isLocked: status !== 'Active' }
    });

    await logAction(req, 'UPDATED_USER_STATUS', 'User', userId, { email: target.email, oldStatus: target.status, newStatus: status }, 'WARNING', target.schoolId || undefined);
    res.json({ success: true, status });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update user status' });
  }
});

/**
 * @route   POST /api/super-admin/overview/super-admins/invite
 * @desc    OWNER ONLY — Invite another Super Admin (Owner / Support / Finance / Sales, 24h link)
 */
router.post('/super-admins/invite', async (req: AuthRequest, res: Response) => {
  try {
    const subRole = await getSubRole(req.user!.id);
    if (subRole !== 'Owner') {
      return res.status(403).json({ error: 'Only Platform Owners can invite new Super Admins.' });
    }

    const { fullName, email, phone, superAdminRole = 'Support' } = req.body || {};
    if (!fullName?.trim() || !email?.trim()) {
      return res.status(400).json({ error: 'Full name and email are required.' });
    }
    if (!['Owner', 'Support', 'Finance', 'Sales'].includes(superAdminRole)) {
      return res.status(400).json({ error: 'Super Admin role must be Owner, Support, Finance, or Sales.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const dup = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (dup) return res.status(409).json({ error: 'A user with this email already exists.' });

    const token = crypto.randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await prisma.$transaction(async (tx) => {
      await tx.user.create({
        data: {
          email: normalizedEmail,
          password: `INVITED_PENDING_${crypto.randomBytes(24).toString('hex')}`,
          name: String(fullName).trim(),
          phone: phone ? String(phone).trim() : null,
          role: 'SUPER_ADMIN',
          superAdminRole,
          status: 'Invited',
          schoolId: null,
          createdBy: req.user!.id
        }
      });

      await tx.invite.create({
        data: {
          schoolId: null,
          email: normalizedEmail,
          role: 'SUPER_ADMIN',
          token,
          status: 'Pending',
          expiresAt,
          createdBy: req.user!.id
        }
      });
    });

    await logAction(req, 'INVITED_SUPER_ADMIN', 'User', normalizedEmail, { superAdminRole });
    const frontendBase = process.env.FRONTEND_URL || 'http://localhost:5173';
    res.status(201).json({
      success: true,
      inviteUrl: `${frontendBase}/accept-invite?token=${token}`
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to invite Super Admin' });
  }
});

/**
 * @route   GET /api/super-admin/overview/audit-logs
 * @desc    Audit logs & Login history (Sales role blocked per spec)
 */
router.get('/audit-logs', async (req: AuthRequest, res: Response) => {
  try {
    const subRole = await getSubRole(req.user!.id);
    if (subRole === 'Sales') {
      return res.status(403).json({ error: 'Sales role is not permitted to view audit logs.' });
    }

    const [auditLogs, loginHistory] = await Promise.all([
      prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 150,
        include: {
          actor: { select: { id: true, name: true, email: true, role: true } },
          school: { select: { id: true, name: true, code: true } }
        }
      }),
      prisma.loginHistory.findMany({
        orderBy: { createdAt: 'desc' },
        take: 150
      })
    ]);

    res.json({ auditLogs, loginHistory });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load audit logs' });
  }
});

export default router;
