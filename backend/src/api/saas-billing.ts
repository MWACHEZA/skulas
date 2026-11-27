import express, { Response } from 'express';
import prisma from '../lib/prisma';
import { requireAuth, requireRole, AuthRequest } from '../middleware/auth';
import { logAction } from '../utils/audit';
import { NotificationService } from '../services/notifications';
import { runDailyBillingLifecycleJob } from '../jobs/daily-billing-lifecycle.job';

const router = express.Router();

/**
 * @route   GET /api/saas-billing/public/plans
 * @desc    PUBLIC — Live active subscription plans configured by Super Admin
 */
router.get('/public/plans', async (_req, res: Response) => {
  try {
    const plans = await prisma.plan.findMany({
      where: { isActive: true },
      orderBy: { priceMonthly: 'asc' },
      select: {
        id: true,
        name: true,
        priceMonthly: true,
        currency: true,
        maxStudents: true,
        maxTeachers: true,
        maxStorageMb: true,
        modulesJson: true,
        features: true
      }
    });
    res.json({ plans });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load public plans' });
  }
});

async function generateInvoiceNumber(): Promise<string> {
  const count = await prisma.saasInvoice.count();
  const seq = String(count + 1).padStart(5, '0');
  const suffix = Math.floor(10 + Math.random() * 89);
  return `INV-${seq}-${suffix}`;
}

function getBillingPeriodConfig(period: string): { monthsMultiplier: number; durationDays: number; label: string } {
  const p = (period || 'Monthly').toLowerCase();
  if (p === 'yearly' || p === 'annual') return { monthsMultiplier: 10, durationDays: 365, label: 'Yearly (2 months free)' };
  if (p === 'termly') return { monthsMultiplier: 3, durationDays: 90, label: 'Termly (3 months)' };
  return { monthsMultiplier: 1, durationDays: 30, label: 'Monthly' };
}

// ═════════════════════════════════════════════════════════════════════════════
// SCHOOL-SIDE BILLING & UPGRADE (SCHOOL_ADMIN & BURSAR ONLY — NEVER BLOCKED WHEN SUSPENDED)
// ═════════════════════════════════════════════════════════════════════════════

router.get('/my-school', requireAuth, requireRole('SCHOOL_ADMIN', 'BURSAR'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const [school, plans, subscriptions, invoices, proofs] = await Promise.all([
      prisma.school.findUnique({
        where: { id: schoolId },
        include: { plan: true }
      }),
      prisma.plan.findMany({ where: { isActive: true }, orderBy: { priceMonthly: 'asc' } }),
      prisma.saasSubscription.findMany({ where: { schoolId }, include: { plan: true }, orderBy: { createdAt: 'desc' }, take: 5 }),
      prisma.saasInvoice.findMany({ where: { schoolId }, orderBy: { createdAt: 'desc' }, take: 25 }),
      prisma.paymentProof.findMany({ where: { schoolId }, include: { invoice: true }, orderBy: { createdAt: 'desc' }, take: 25 })
    ]);

    res.json({
      school,
      plans,
      activeSubscription: subscriptions[0] || null,
      invoices,
      paymentProofs: proofs,
      paymentInstructions: {
        ecocash: { merchantName: 'ACADEX ZIMBABWE (PVT) LTD', merchantCode: '418290', phone: '+263 77 000 0000' },
        bankTransfer: { bank: 'CBZ Bank Zimbabwe', accountName: 'ACADEX Solutions', accountNumber: '01123456780019', branch: 'Kwame Nkrumah, Harare' },
        cash: { office: 'ACADEX Office, 45 Samora Machel Ave, Harare (Super Admin marks Paid)' }
      }
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load billing details' });
  }
});

router.post('/validate-coupon', requireAuth, requireRole('SCHOOL_ADMIN', 'BURSAR'), async (req: AuthRequest, res: Response) => {
  try {
    const code = String(req.body?.code || '').trim().toUpperCase();
    if (!code) return res.status(400).json({ error: 'Coupon code is required' });

    const coupon = await prisma.coupon.findUnique({ where: { code } });
    if (!coupon || !coupon.isActive) {
      return res.status(404).json({ error: 'Invalid or inactive coupon code.' });
    }
    if (coupon.expiresAt && new Date(coupon.expiresAt) < new Date()) {
      return res.status(400).json({ error: 'This coupon has expired.' });
    }
    if (coupon.usedCount >= coupon.maxUses) {
      return res.status(400).json({ error: 'This coupon has reached its maximum uses.' });
    }

    res.json({ valid: true, code: coupon.code, discountPercent: coupon.discountPercent });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to validate coupon' });
  }
});

router.post('/checkout', requireAuth, requireRole('SCHOOL_ADMIN', 'BURSAR'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const { planId, billingPeriod = 'Monthly', couponCode, paymentMethod = 'EcoCash' } = req.body || {};
    if (!['EcoCash', 'Bank Transfer', 'Cash'].includes(paymentMethod)) {
      return res.status(400).json({ error: 'Supported payment methods are EcoCash, Bank Transfer, or Cash.' });
    }

    const [school, plan] = await Promise.all([
      prisma.school.findUnique({ where: { id: schoolId } }),
      prisma.plan.findUnique({ where: { id: String(planId || '') } })
    ]);
    if (!school) return res.status(404).json({ error: 'School not found' });
    if (!plan || !plan.isActive) return res.status(404).json({ error: 'Selected plan not found' });

    const periodCfg = getBillingPeriodConfig(billingPeriod);
    let subtotal = (plan.priceMonthly || plan.price) * periodCfg.monthsMultiplier;
    let discountPercent = 0;

    if (couponCode && String(couponCode).trim()) {
      const code = String(couponCode).trim().toUpperCase();
      const coupon = await prisma.coupon.findUnique({ where: { code } });
      if (!coupon || !coupon.isActive || (coupon.expiresAt && coupon.expiresAt < new Date()) || coupon.usedCount >= coupon.maxUses) {
        return res.status(400).json({ error: 'Invalid or expired coupon code.' });
      }
      discountPercent = coupon.discountPercent;
      await prisma.coupon.update({ where: { id: coupon.id }, data: { usedCount: { increment: 1 } } });
    }

    const totalAmount = Math.max(0, Math.round(subtotal * (1 - discountPercent / 100) * 100) / 100);
    const invoiceNumber = await generateInvoiceNumber();
    const prefix = (school.subdomain || school.code || 'SCHOOL').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    const paymentReference = `${prefix}-${invoiceNumber}`;

    let latestSub = await prisma.saasSubscription.findFirst({
      where: { schoolId },
      orderBy: { createdAt: 'desc' }
    });
    if (!latestSub) {
      latestSub = await prisma.saasSubscription.create({
        data: {
          schoolId,
          planId: plan.id,
          startDate: new Date(),
          endDate: new Date(Date.now() + periodCfg.durationDays * 24 * 60 * 60 * 1000),
          status: 'Trial',
          amountPaid: 0
        }
      });
    } else if (latestSub.planId !== plan.id) {
      latestSub = await prisma.saasSubscription.update({
        where: { id: latestSub.id },
        data: { planId: plan.id }
      });
    }

    const invoice = await prisma.saasInvoice.create({
      data: {
        schoolId,
        subscriptionId: latestSub.id,
        invoiceNumber,
        amount: totalAmount,
        status: 'Unpaid',
        paymentMethod,
        paymentReference,
        dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      }
    });

    res.status(201).json({
      success: true,
      invoice,
      summary: {
        planName: plan.name,
        billingPeriod: periodCfg.label,
        durationDays: periodCfg.durationDays,
        subtotal,
        discountPercent,
        totalAmount,
        paymentReference
      }
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to create upgrade invoice' });
  }
});

router.post('/payment-proofs', requireAuth, requireRole('SCHOOL_ADMIN', 'BURSAR'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const { invoiceId, paymentMethod, transactionCode, proofImageUrl, amount } = req.body || {};
    if (!invoiceId || !paymentMethod || !transactionCode?.trim()) {
      return res.status(400).json({ error: 'Invoice, payment method, and transaction code are required.' });
    }

    const invoice = await prisma.saasInvoice.findFirst({
      where: { id: String(invoiceId), schoolId }
    });
    if (!invoice) return res.status(404).json({ error: 'Invoice not found for this school.' });
    if (invoice.status === 'Paid') return res.status(400).json({ error: 'This invoice is already paid.' });

    const proof = await prisma.paymentProof.create({
      data: {
        schoolId,
        invoiceId: invoice.id,
        amount: Number(amount) || invoice.amount,
        paymentMethod: String(paymentMethod),
        transactionCode: String(transactionCode).trim(),
        proofImageUrl: proofImageUrl ? String(proofImageUrl).trim() : null,
        status: 'Pending',
        submittedBy: req.user!.id
      }
    });

    await logAction(req, 'SUBMITTED_PAYMENT_PROOF', 'PaymentProof', proof.id, {
      invoiceNumber: invoice.invoiceNumber,
      amount: proof.amount,
      paymentMethod: proof.paymentMethod,
      transactionCode: proof.transactionCode
    }, 'SUCCESS', schoolId);

    res.status(201).json({
      success: true,
      message: 'Payment proof submitted! Verification takes up to 24 hours; your trial will not be suspended while verifying.',
      proof
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to submit payment proof' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// SUPER ADMIN BILLING, PLANS, COUPONS & PAYMENT PROOF VERIFICATION
// ═════════════════════════════════════════════════════════════════════════════

async function requireFinanceOrOwner(req: AuthRequest, res: Response): Promise<boolean> {
  const u = await prisma.user.findUnique({ where: { id: req.user!.id }, select: { superAdminRole: true } });
  const subRole = u?.superAdminRole || 'Owner';
  if (subRole === 'Support' || subRole === 'Sales') {
    res.status(403).json({ error: `${subRole} role does not have billing approval permissions.` });
    return false;
  }
  return true;
}

router.get('/admin/overview', requireAuth, requireRole('SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const [plans, invoices, proofs, coupons] = await Promise.all([
      prisma.plan.findMany({
        orderBy: { priceMonthly: 'asc' },
        include: { _count: { select: { schools: true } } }
      }),
      prisma.saasInvoice.findMany({
        include: { school: { select: { id: true, name: true, code: true, status: true } } },
        orderBy: { createdAt: 'desc' },
        take: 100
      }),
      prisma.paymentProof.findMany({
        include: {
          school: { select: { id: true, name: true, code: true, email: true, phone: true, status: true } },
          invoice: true
        },
        orderBy: { createdAt: 'desc' },
        take: 100
      }),
      prisma.coupon.findMany({ orderBy: { createdAt: 'desc' } })
    ]);

    const pendingProofs = proofs.filter(p => p.status === 'Pending');
    const overdueInvoices = invoices.filter(i => i.status === 'Overdue' || (i.status === 'Unpaid' && new Date(i.dueDate) < new Date()));
    const totalPaidRevenue = invoices.filter(i => i.status === 'Paid').reduce((s, i) => s + i.amount, 0);

    res.json({
      stats: {
        pendingProofsCount: pendingProofs.length,
        overdueInvoicesCount: overdueInvoices.length,
        totalPaidRevenue
      },
      plans,
      invoices,
      paymentProofs: proofs,
      coupons
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load billing overview' });
  }
});

router.post('/admin/plans', requireAuth, requireRole('SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    if (!(await requireFinanceOrOwner(req, res))) return;
    const { name, priceMonthly, maxStudents = 500, maxTeachers = 50, maxStorageMb = 2048, modulesJson, isActive = true } = req.body || {};
    if (!name?.trim()) return res.status(400).json({ error: 'Plan name is required' });

    const plan = await prisma.plan.create({
      data: {
        name: String(name).trim(),
        price: Number(priceMonthly) || 0,
        priceMonthly: Number(priceMonthly) || 0,
        currency: 'USD',
        maxStudents: Number(maxStudents) || 500,
        maxTeachers: Number(maxTeachers) || 50,
        maxStorageMb: Number(maxStorageMb) || 2048,
        modulesJson: modulesJson || {},
        isActive: Boolean(isActive),
        features: []
      }
    });
    res.status(201).json({ success: true, plan });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to create plan' });
  }
});

router.put('/admin/plans/:id', requireAuth, requireRole('SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    if (!(await requireFinanceOrOwner(req, res))) return;
    const id = String(req.params.id);
    const { name, priceMonthly, maxStudents, maxTeachers, maxStorageMb, modulesJson, isActive, features } = req.body || {};

    const updated = await prisma.plan.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name: String(name).trim() } : {}),
        ...(priceMonthly !== undefined ? { price: Number(priceMonthly), priceMonthly: Number(priceMonthly) } : {}),
        ...(maxStudents !== undefined ? { maxStudents: Number(maxStudents) } : {}),
        ...(maxTeachers !== undefined ? { maxTeachers: Number(maxTeachers) } : {}),
        ...(maxStorageMb !== undefined ? { maxStorageMb: Number(maxStorageMb) } : {}),
        ...(modulesJson !== undefined ? { modulesJson } : {}),
        ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {}),
        ...(Array.isArray(features) ? { features } : {})
      }
    });

    await logAction(req, 'UPDATED_SUBSCRIPTION_PLAN', 'Plan', id, { name: updated.name, priceMonthly: updated.priceMonthly });
    res.json({ success: true, plan: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update plan' });
  }
});

router.post('/admin/coupons', requireAuth, requireRole('SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    if (!(await requireFinanceOrOwner(req, res))) return;
    const { code, discountPercent, maxUses = 100, expiresAt } = req.body || {};
    if (!code?.trim() || !discountPercent) {
      return res.status(400).json({ error: 'Coupon code and discount percent are required.' });
    }
    const coupon = await prisma.coupon.create({
      data: {
        code: String(code).trim().toUpperCase(),
        discountPercent: Math.min(100, Math.max(1, Number(discountPercent))),
        maxUses: Math.max(1, Number(maxUses) || 100),
        expiresAt: expiresAt ? new Date(expiresAt) : null,
        isActive: true
      }
    });
    res.status(201).json({ success: true, coupon });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to create coupon' });
  }
});

router.post('/admin/payment-proofs/:id/approve', requireAuth, requireRole('SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    if (!(await requireFinanceOrOwner(req, res))) return;
    const id = String(req.params.id);
    const durationDays = Math.max(1, Number(req.body?.durationDays) || 30);

    const proof = await prisma.paymentProof.findUnique({
      where: { id },
      include: {
        school: true,
        invoice: { include: { subscription: { include: { plan: true } } } }
      }
    });
    if (!proof) return res.status(404).json({ error: 'Payment proof not found' });
    if (proof.status !== 'Pending') return res.status(400).json({ error: `Proof is already ${proof.status}.` });

    const now = new Date();
    const newEndDate = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);
    const nextInvoiceNumber = await generateInvoiceNumber();

    const result = await prisma.$transaction(async (tx) => {
      // 1. Mark proof Approved
      const updatedProof = await tx.paymentProof.update({
        where: { id },
        data: { status: 'Approved', reviewedBy: req.user!.id }
      });

      // 2. Mark invoice Paid
      const paidInvoice = await tx.saasInvoice.update({
        where: { id: proof.invoiceId },
        data: {
          status: 'Paid',
          paidAt: now,
          paidByAdminId: req.user!.id,
          paymentMethod: proof.paymentMethod,
          paymentReference: proof.transactionCode
        }
      });

      // 3. Activate subscription with new end date
      let subscriptionId = proof.invoice.subscriptionId;
      const planId = proof.invoice.subscription?.planId || proof.school.planId;
      const monthlyRate = proof.invoice.subscription?.plan?.priceMonthly || 99;

      if (subscriptionId) {
        await tx.saasSubscription.update({
          where: { id: subscriptionId },
          data: {
            status: 'Active',
            startDate: now,
            endDate: newEndDate,
            amountPaid: { increment: proof.amount }
          }
        });
      } else {
        const sub = await tx.saasSubscription.create({
          data: {
            schoolId: proof.schoolId,
            planId,
            startDate: now,
            endDate: newEndDate,
            status: 'Active',
            amountPaid: proof.amount
          }
        });
        subscriptionId = sub.id;
      }

      // 4. Mark school Active (unsuspend if suspended)
      const updatedSchool = await tx.school.update({
        where: { id: proof.schoolId },
        data: { status: 'Active', planId }
      });

      // 5. Create next invoice (due in 30 days / end of period)
      const nextInvoice = await tx.saasInvoice.create({
        data: {
          schoolId: proof.schoolId,
          subscriptionId,
          invoiceNumber: nextInvoiceNumber,
          amount: monthlyRate,
          status: 'Unpaid',
          dueDate: newEndDate
        }
      });

      // 6. Write audit log APPROVED_PAYMENT
      await tx.auditLog.create({
        data: {
          action: 'APPROVED_PAYMENT',
          entityType: 'PaymentProof',
          entityId: id,
          actorId: req.user!.id,
          schoolId: proof.schoolId,
          ipAddress: req.ip || 'unknown',
          details: {
            invoiceNumber: proof.invoice.invoiceNumber,
            amount: proof.amount,
            paymentMethod: proof.paymentMethod,
            transactionCode: proof.transactionCode,
            nextInvoiceNumber,
            newEndDate: newEndDate.toISOString()
          }
        }
      });

      return { updatedProof, paidInvoice, updatedSchool, nextInvoice };
    });

    // 7. Send Email + WhatsApp "Payment received"
    const msg = `Payment received! Your ACADEX subscription for ${proof.school.name} is now Active until ${newEndDate.toISOString().slice(0, 10)}. Receipt: ${proof.invoice.invoiceNumber} ($${proof.amount.toFixed(2)}).`;
    void NotificationService.enqueue({
      type: 'Email',
      schoolId: proof.schoolId,
      senderId: req.user!.id,
      recipientEmail: proof.school.email,
      payload: { subject: `Payment Received - ${proof.school.name}`, body: msg }
    }).catch(() => {});
    if (proof.school.phone) {
      void NotificationService.enqueue({
        type: 'WhatsApp',
        schoolId: proof.schoolId,
        senderId: req.user!.id,
        recipientPhone: proof.school.phone,
        payload: { message: msg }
      }).catch(() => {});
    }

    res.json({ success: true, ...result });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to approve payment proof' });
  }
});

router.post('/admin/payment-proofs/:id/reject', requireAuth, requireRole('SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    if (!(await requireFinanceOrOwner(req, res))) return;
    const id = String(req.params.id);
    const reason = String(req.body?.reason || '').trim();
    if (!reason) return res.status(400).json({ error: 'Rejection reason is required.' });

    const proof = await prisma.paymentProof.findUnique({
      where: { id },
      include: { school: true, invoice: true }
    });
    if (!proof) return res.status(404).json({ error: 'Payment proof not found' });

    const updated = await prisma.paymentProof.update({
      where: { id },
      data: { status: 'Rejected', rejectionReason: reason, reviewedBy: req.user!.id }
    });

    await logAction(req, 'REJECTED_PAYMENT', 'PaymentProof', id, {
      invoiceNumber: proof.invoice.invoiceNumber,
      reason
    }, 'WARNING', proof.schoolId);

    void NotificationService.enqueue({
      type: 'Email',
      schoolId: proof.schoolId,
      senderId: req.user!.id,
      recipientEmail: proof.school.email,
      payload: {
        subject: `Payment Proof Rejected - ${proof.invoice.invoiceNumber}`,
        body: `Hello ${proof.school.name},\n\nYour payment proof (${proof.transactionCode}) could not be verified.\nReason: ${reason}\n\nPlease re-submit your payment proof on the Billing / Upgrade page.`
      }
    }).catch(() => {});

    res.json({ success: true, proof: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to reject payment proof' });
  }
});

router.post('/admin/run-daily-job', requireAuth, requireRole('SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    if (!(await requireFinanceOrOwner(req, res))) return;
    const summary = await runDailyBillingLifecycleJob();
    await logAction(req, 'MANUAL_RUN_DAILY_BILLING_JOB', 'System', 'daily-billing-job', summary);
    res.json({ success: true, summary });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to run daily billing lifecycle job' });
  }
});

export default router;

