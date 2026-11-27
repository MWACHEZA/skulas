"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.isPaymentPlanDefaulted = void 0;
exports.generateInstallments = generateInstallments;
exports.getStudentInvoiceAccountingSummary = getStudentInvoiceAccountingSummary;
exports.reconcilePlanWithStudentInvoices = reconcilePlanWithStudentInvoices;
const express_1 = require("express");
const prisma_1 = __importDefault(require("../lib/prisma"));
const auth_1 = require("../middleware/auth");
const ledger_service_1 = require("../services/ledger.service");
const coa_seeder_1 = require("../../prisma/seeders/coa.seeder");
const router = (0, express_1.Router)();
async function resolveCashOrBankAccountId(schoolId, paymentMethod, db = prisma_1.default) {
    const m = (paymentMethod || 'CASH').toUpperCase();
    let preferredCode = '1020'; // Cash Office Vault
    if (m.includes('ECOCASH') || m.includes('INNBUCKS') || m.includes('ONEMONEY') || m.includes('MOBILE')) {
        preferredCode = '1022'; // Mobile Money Float
    }
    else if (m.includes('BANK') || m.includes('SWIPE') || m.includes('POS') || m.includes('CARD') || m.includes('TRANSFER') || m.includes('WIRE')) {
        preferredCode = '1010'; // Bank Account — Main Operations
    }
    try {
        return await (0, coa_seeder_1.getAccountId)(schoolId, preferredCode, db);
    }
    catch {
        return await (0, coa_seeder_1.getAccountId)(schoolId, '1020', db);
    }
}
// Helper to generate installments
function generateInstallments(totalAmount, count, startDate, planType) {
    const safeCount = Math.max(1, Number(count) || 1);
    const installments = [];
    const baseAmount = Math.floor((totalAmount / safeCount) * 100) / 100;
    const remainder = Math.round((totalAmount - (baseAmount * safeCount)) * 100) / 100;
    const currentDueDate = new Date(startDate);
    for (let i = 0; i < safeCount; i++) {
        const isLast = i === safeCount - 1;
        const amount = isLast ? baseAmount + remainder : baseAmount;
        installments.push({
            amount: Number(amount.toFixed(2)),
            dueDate: new Date(currentDueDate),
            status: 'PENDING'
        });
        if (planType === 'weekly') {
            currentDueDate.setDate(currentDueDate.getDate() + 7);
        }
        else if (planType === 'monthly') {
            currentDueDate.setMonth(currentDueDate.getMonth() + 1);
        }
        else {
            currentDueDate.setDate(currentDueDate.getDate() + 14);
        }
    }
    return installments;
}
// Helper to summarize a student's consolidated invoice & fee accounting state
async function getStudentInvoiceAccountingSummary(studentId, schoolId, db = prisma_1.default) {
    const fees = await db.fee.findMany({
        where: { studentId, schoolId },
        orderBy: [{ year: 'desc' }, { createdAt: 'desc' }]
    });
    if (!fees || fees.length === 0) {
        return {
            invoiceId: null,
            invoiceRef: null,
            invoiceDescription: 'No active fee invoice',
            feeBreakdown: [],
            invoiceBilled: 0,
            invoicePaid: 0,
            invoiceBalance: 0,
            invoiceStatus: 'unpaid'
        };
    }
    const primaryFee = fees[0];
    const docMatch = primaryFee.description?.match(/^\[(INV-[^\]]+)\]/i);
    const invoiceRef = docMatch ? docMatch[1].toUpperCase() : `INV-${primaryFee.year}-${primaryFee.id.slice(-5).toUpperCase()}`;
    let invoiceBilled = 0;
    let invoicePaid = 0;
    const breakdownSet = new Set();
    for (const f of fees) {
        const net = Math.max(0, (Number(f.amount) || 0) - (Number(f.discount) || 0));
        invoiceBilled += net;
        invoicePaid += Number(f.paid) || 0;
        const cleanDesc = String(f.description || '').replace(/^\[INV-[^\]]+\]\s*/i, '');
        const parenMatch = cleanDesc.match(/\(([^)]+)\)/);
        if (parenMatch && parenMatch[1]) {
            parenMatch[1].split(',').map((s) => s.trim()).filter(Boolean).forEach((item) => breakdownSet.add(item));
        }
        else if (cleanDesc) {
            breakdownSet.add(cleanDesc.replace(/\s*-\s*(Term\s*\d+|Termly)\s*\d*/i, '').trim());
        }
    }
    invoiceBilled = Math.round(invoiceBilled * 100) / 100;
    invoicePaid = Math.round(invoicePaid * 100) / 100;
    const invoiceBalance = Math.max(0, Math.round((invoiceBilled - invoicePaid) * 100) / 100);
    const invoiceStatus = invoiceBalance <= 0.01 && invoiceBilled > 0 ? 'paid' : invoicePaid > 0 ? 'partial' : 'unpaid';
    return {
        invoiceId: primaryFee.id,
        invoiceRef,
        invoiceDescription: primaryFee.description || `${invoiceRef} Consolidated Fee Invoice`,
        feeBreakdown: Array.from(breakdownSet),
        invoiceBilled,
        invoicePaid,
        invoiceBalance,
        invoiceStatus
    };
}
// Reconcile a PaymentPlan and its installments with the student's real Fee invoice state
async function reconcilePlanWithStudentInvoices(plan, schoolId) {
    const acct = await getStudentInvoiceAccountingSummary(plan.studentId, schoolId);
    const today = new Date();
    const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    let currentPlan = plan;
    let installments = Array.isArray(plan.installments) ? [...plan.installments] : [];
    // 1. If the student has a real invoice and the plan's totalAmount differs from invoiceBilled (e.g. legacy $500 placeholder), sync it
    const targetTotal = acct.invoiceBilled > 0 ? acct.invoiceBilled : Number(currentPlan.totalAmount) || 0;
    if (acct.invoiceBilled > 0 && Math.abs(Number(currentPlan.totalAmount) - acct.invoiceBilled) > 0.01) {
        currentPlan = await prisma_1.default.paymentPlan.update({
            where: { id: currentPlan.id },
            data: { totalAmount: acct.invoiceBilled },
            include: {
                installments: { orderBy: { dueDate: 'asc' } },
                student: { select: { id: true, name: true, studentId: true, class: { select: { name: true } } } },
                parentUser: { select: { name: true, email: true } }
            }
        });
        installments = currentPlan.installments;
    }
    // 2. If the plan has 0 installments or the installment sum doesn't match targetTotal, regenerate installments
    const instSum = installments.reduce((s, i) => s + (Number(i.amount) || 0), 0);
    if (targetTotal > 0 && (installments.length === 0 || Math.abs(instSum - targetTotal) > 0.05)) {
        const count = Math.max(1, Number(currentPlan.installmentsCount) || 3);
        const generated = generateInstallments(targetTotal, count, currentPlan.createdAt || new Date(), currentPlan.planType || 'monthly');
        await prisma_1.default.paymentPlanInstallment.deleteMany({ where: { planId: currentPlan.id } });
        for (const g of generated) {
            await prisma_1.default.paymentPlanInstallment.create({
                data: {
                    planId: currentPlan.id,
                    amount: g.amount,
                    dueDate: g.dueDate,
                    status: g.status
                }
            });
        }
        installments = await prisma_1.default.paymentPlanInstallment.findMany({
            where: { planId: currentPlan.id },
            orderBy: { dueDate: 'asc' }
        });
    }
    // 3. Synchronize installment PAID / OVERDUE / PENDING statuses with actual invoicePaid
    let remainingPaidCredit = acct.invoicePaid;
    let isDefaulted = false;
    let anyChanged = false;
    const syncedInstallments = [];
    for (const inst of installments) {
        let desiredStatus = inst.status;
        if (remainingPaidCredit >= Number(inst.amount) - 0.01) {
            desiredStatus = 'PAID';
            remainingPaidCredit = Math.max(0, Math.round((remainingPaidCredit - Number(inst.amount)) * 100) / 100);
        }
        else if (inst.status !== 'PAID') {
            if (startOfToday > new Date(inst.dueDate)) {
                const diffDays = Math.ceil(Math.abs(today.getTime() - new Date(inst.dueDate).getTime()) / (1000 * 60 * 60 * 24));
                if (diffDays > 14)
                    isDefaulted = true;
                desiredStatus = 'OVERDUE';
            }
            else {
                desiredStatus = 'PENDING';
            }
        }
        if (desiredStatus !== inst.status) {
            const updatedInst = await prisma_1.default.paymentPlanInstallment.update({
                where: { id: inst.id },
                data: { status: desiredStatus }
            });
            syncedInstallments.push(updatedInst);
            anyChanged = true;
        }
        else {
            syncedInstallments.push(inst);
        }
    }
    // 4. Sync overall plan status
    let desiredPlanStatus = currentPlan.status;
    if (syncedInstallments.length > 0 && syncedInstallments.every((i) => i.status === 'PAID')) {
        desiredPlanStatus = 'PAID';
    }
    else if (acct.invoiceBilled > 0 && acct.invoiceBalance <= 0.01) {
        desiredPlanStatus = 'PAID';
    }
    else if (isDefaulted && !['PAID', 'COMPLETED', 'REJECTED'].includes(currentPlan.status)) {
        desiredPlanStatus = 'DEFAULTED';
    }
    else if (['PAID', 'COMPLETED'].includes(currentPlan.status) &&
        acct.invoiceBalance > 0.01 &&
        syncedInstallments.some((i) => i.status !== 'PAID')) {
        desiredPlanStatus = 'ACTIVE';
    }
    if (desiredPlanStatus !== currentPlan.status) {
        await prisma_1.default.paymentPlan.update({
            where: { id: currentPlan.id },
            data: { status: desiredPlanStatus }
        });
        currentPlan.status = desiredPlanStatus;
    }
    return {
        ...currentPlan,
        totalAmount: targetTotal,
        installments: syncedInstallments,
        accounting: acct
    };
}
// 0. Get eligible students with their consolidated invoice & fee balance for enrollment
router.get('/eligible-students', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'BURSAR', 'PARENT'), async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const students = await prisma_1.default.student.findMany({
            where: { schoolId },
            select: {
                id: true,
                name: true,
                studentId: true,
                boardingStatus: true,
                class: { select: { name: true } },
                fees: {
                    orderBy: [{ year: 'desc' }, { createdAt: 'desc' }]
                },
                paymentPlans: {
                    where: { status: { in: ['ACTIVE', 'APPROVED', 'PENDING', 'OVERDUE', 'DEFAULTED'] } },
                    select: { id: true, status: true, totalAmount: true }
                }
            },
            orderBy: { name: 'asc' }
        });
        const enriched = students.map(s => {
            const fees = s.fees || [];
            const primaryFee = fees[0];
            const docMatch = primaryFee?.description?.match(/^\[(INV-[^\]]+)\]/i);
            const invoiceRef = primaryFee
                ? (docMatch ? docMatch[1].toUpperCase() : `INV-${primaryFee.year}-${primaryFee.id.slice(-5).toUpperCase()}`)
                : null;
            let totalBilled = 0;
            let totalPaid = 0;
            const breakdownSet = new Set();
            for (const f of fees) {
                totalBilled += Math.max(0, (Number(f.amount) || 0) - (Number(f.discount) || 0));
                totalPaid += Number(f.paid) || 0;
                const cleanDesc = String(f.description || '').replace(/^\[INV-[^\]]+\]\s*/i, '');
                const parenMatch = cleanDesc.match(/\(([^)]+)\)/);
                if (parenMatch && parenMatch[1]) {
                    parenMatch[1].split(',').map((item) => item.trim()).filter(Boolean).forEach((item) => breakdownSet.add(item));
                }
                else if (cleanDesc) {
                    breakdownSet.add(cleanDesc);
                }
            }
            totalBilled = Math.round(totalBilled * 100) / 100;
            totalPaid = Math.round(totalPaid * 100) / 100;
            const outstandingBalance = Math.max(0, Math.round((totalBilled - totalPaid) * 100) / 100);
            return {
                id: s.id,
                name: s.name,
                studentId: s.studentId,
                boardingStatus: s.boardingStatus || 'Day',
                class: s.class,
                invoiceId: primaryFee?.id || null,
                invoiceRef,
                totalBilled,
                totalPaid,
                outstandingBalance,
                feeBreakdown: Array.from(breakdownSet),
                hasActivePlan: s.paymentPlans.length > 0,
                activePlanId: s.paymentPlans[0]?.id || null
            };
        });
        res.json(enriched);
    }
    catch (error) {
        console.error('Error fetching eligible students for payment plans:', error);
        res.status(500).json({ error: 'Failed to load students and invoice balances' });
    }
});
// 1. Create a payment plan (supports both Bursar/Admin enrollment and Parent portal application)
router.post('/', auth_1.requireAuth, (0, auth_1.requireRole)('PARENT', 'SCHOOL_ADMIN', 'BURSAR'), async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const { studentId, totalAmount, amount, planType = 'monthly', installmentsCount = 3, startDate, dueDate, isPredefined } = req.body;
        if (!studentId) {
            return res.status(400).json({ error: 'Student selection is required' });
        }
        // Look up student's actual consolidated invoice balance from accounting system
        const acct = await getStudentInvoiceAccountingSummary(studentId, schoolId);
        const requestedAmount = Number(totalAmount || amount || 0);
        // Always default to or reconcile with the student's actual outstanding invoice balance when available
        const effectiveTotal = acct.invoiceBalance > 0
            ? acct.invoiceBalance
            : acct.invoiceBilled > 0
                ? acct.invoiceBilled
                : requestedAmount;
        if (!effectiveTotal || effectiveTotal <= 0) {
            return res.status(400).json({ error: 'Student has no outstanding invoice balance and no valid plan amount was provided' });
        }
        const start = startDate ? new Date(startDate) : dueDate ? new Date(dueDate) : new Date();
        const count = Math.max(1, Number(installmentsCount) || 3);
        const generatedInstallments = generateInstallments(effectiveTotal, count, start, planType);
        // Determine initial status: Bursar/Admin or Predefined template is ACTIVE immediately; custom parent request is PENDING
        const initialStatus = req.user.role === 'PARENT' && isPredefined === false ? 'PENDING' : 'ACTIVE';
        const plan = await prisma_1.default.paymentPlan.create({
            data: {
                schoolId,
                studentId,
                parentUserId: req.user.role === 'PARENT' ? req.user.id : undefined,
                totalAmount: effectiveTotal,
                planType: String(planType || 'monthly'),
                installmentsCount: count,
                status: initialStatus,
                allowGateEntry: initialStatus === 'ACTIVE',
                installments: {
                    create: generatedInstallments
                }
            },
            include: {
                installments: { orderBy: { dueDate: 'asc' } },
                student: { select: { id: true, name: true, studentId: true, class: { select: { name: true } } } },
                parentUser: { select: { name: true, email: true } }
            }
        });
        const reconciled = await reconcilePlanWithStudentInvoices(plan, schoolId);
        res.json(reconciled);
    }
    catch (error) {
        console.error('Error creating payment plan:', error);
        res.status(500).json({ error: 'Failed to create payment plan' });
    }
});
// 2. Fetch all payment plans (standard endpoint)
router.get('/', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'BURSAR'), async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const plans = await prisma_1.default.paymentPlan.findMany({
            where: { schoolId },
            include: {
                installments: { orderBy: { dueDate: 'asc' } },
                student: { select: { id: true, name: true, studentId: true, class: true } },
                parentUser: { select: { name: true, email: true } }
            },
            orderBy: { createdAt: 'desc' }
        });
        const updatedPlans = await Promise.all(plans.map(plan => reconcilePlanWithStudentInvoices(plan, schoolId)));
        res.json(updatedPlans);
    }
    catch (error) {
        console.error('Error fetching plans:', error);
        res.status(500).json({ error: 'Failed to fetch payment plans' });
    }
});
// 2b. Parent portal: fetch my children's payment plans synced with invoices
router.get('/my', auth_1.requireAuth, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const parent = await prisma_1.default.parent.findUnique({
            where: { userId: req.user.id },
            include: { students: { select: { studentId: true } } }
        });
        const childIds = parent?.students.map(s => s.studentId) || [];
        const plans = await prisma_1.default.paymentPlan.findMany({
            where: {
                schoolId,
                OR: [
                    { parentUserId: req.user.id },
                    ...(childIds.length > 0 ? [{ studentId: { in: childIds } }] : [])
                ]
            },
            include: {
                installments: { orderBy: { dueDate: 'asc' } },
                student: { select: { id: true, name: true, studentId: true, class: { select: { name: true } } } }
            },
            orderBy: { createdAt: 'desc' }
        });
        const reconciled = await Promise.all(plans.map(p => reconcilePlanWithStudentInvoices(p, schoolId)));
        const formatted = reconciled.map(p => {
            const firstPending = p.installments.find((i) => i.status !== 'PAID') || p.installments[0];
            return {
                id: p.id,
                amount: p.totalAmount,
                dueDate: firstPending ? new Date(firstPending.dueDate).toISOString() : new Date(p.createdAt).toISOString(),
                status: p.status,
                notes: p.accounting?.invoiceRef
                    ? `[${p.accounting.invoiceRef}] ${p.planType} plan (${p.installmentsCount} splits) — Balance: $${p.accounting.invoiceBalance.toFixed(2)}`
                    : `${p.planType} payment plan (${p.installmentsCount} installments)`,
                createdAt: new Date(p.createdAt).toISOString(),
                student: p.student,
                installments: p.installments,
                accounting: p.accounting
            };
        });
        res.json(formatted);
    }
    catch (error) {
        console.error('Error fetching parent payment plans:', error);
        res.status(500).json({ error: 'Failed to fetch your payment plans' });
    }
});
// 3. Helper for CBT Exam Block
const isPaymentPlanDefaulted = async (studentId) => {
    const plan = await prisma_1.default.paymentPlan.findFirst({
        where: {
            studentId,
            status: 'DEFAULTED'
        }
    });
    return !!plan;
};
exports.isPaymentPlanDefaulted = isPaymentPlanDefaulted;
router.get('/defaulted/:studentId', auth_1.requireAuth, async (req, res) => {
    const isDefaulted = await (0, exports.isPaymentPlanDefaulted)(req.params.studentId);
    res.json({ defaulted: isDefaulted });
});
// Helper to settle an amount against a student's Fee invoices + create Payment receipt + post GL double-entry
async function recordAccountingSettlementForPlan(params) {
    const { schoolId, studentId, amount, paymentMethod = 'CASH', reference, userId, installmentLabel } = params;
    const paymentAmount = Math.round(Number(amount) * 100) / 100;
    if (paymentAmount <= 0)
        return null;
    const student = await prisma_1.default.student.findUnique({
        where: { id: studentId },
        select: { id: true, name: true, studentId: true }
    });
    const cashAccountId = await resolveCashOrBankAccountId(schoolId, paymentMethod);
    const arAccountId = await (0, coa_seeder_1.getAccountId)(schoolId, '1100', prisma_1.default); // Student Debtors Control (AR)
    return await prisma_1.default.$transaction(async (tx) => {
        // 1. Find student's unpaid/partial Fee invoices and allocate payment
        const studentFees = await tx.fee.findMany({
            where: { studentId, schoolId },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
        });
        let remainingToAllocate = paymentAmount;
        const primaryFee = studentFees[0] || null;
        let docRef = `STU-${student?.studentId || studentId.slice(-6).toUpperCase()}`;
        if (primaryFee) {
            const m = primaryFee.description?.match(/^\[(INV-[^\]]+)\]/i);
            docRef = m ? m[1].toUpperCase() : `INV-${primaryFee.year}-${primaryFee.id.slice(-5).toUpperCase()}`;
            for (let idx = 0; idx < studentFees.length; idx++) {
                const target = studentFees[idx];
                const netTarget = Math.max(0, (Number(target.amount) || 0) - (Number(target.discount) || 0));
                const unpaidTarget = Math.max(0, Math.round((netTarget - (Number(target.paid) || 0)) * 100) / 100);
                if (unpaidTarget <= 0 && idx < studentFees.length - 1)
                    continue;
                const allocate = idx === studentFees.length - 1
                    ? Math.round(remainingToAllocate * 100) / 100
                    : Math.min(unpaidTarget, Math.round(remainingToAllocate * 100) / 100);
                if (allocate <= 0)
                    break;
                remainingToAllocate = Math.max(0, Math.round((remainingToAllocate - allocate) * 100) / 100);
                const newPaid = Math.round(((Number(target.paid) || 0) + allocate) * 100) / 100;
                const newStatus = newPaid >= netTarget - 0.01 ? 'paid' : newPaid > 0 ? 'partial' : target.status;
                await tx.fee.update({
                    where: { id: target.id },
                    data: { paid: newPaid, status: newStatus }
                });
                if (remainingToAllocate <= 0)
                    break;
            }
        }
        // 2. Create official StudentPayment receipt linked to the student's primary Fee invoice
        let paymentRecord = null;
        if (primaryFee) {
            const receiptCount = await tx.studentPayment.count({ where: { schoolId } });
            const receiptNumber = `REC-${new Date().getFullYear()}-${String(receiptCount + 1).padStart(5, '0')}`;
            paymentRecord = await tx.studentPayment.create({
                data: {
                    studentId,
                    feeId: primaryFee.id,
                    amount: paymentAmount,
                    paymentMode: paymentMethod,
                    status: 'Commit',
                    date: new Date(),
                    schoolId,
                    reference: reference || receiptNumber
                }
            });
        }
        // 3. Post balanced double-entry to General Ledger: DR Cash/Bank (1020/1010/1022) / CR Student Debtors AR (1100)
        const studentName = student?.name || 'Student';
        const je = await ledger_service_1.LedgerService.postEntry({
            schoolId,
            date: new Date(),
            description: `Payment Plan ${installmentLabel} [${docRef}] — ${studentName} (${paymentMethod})`,
            sourceType: 'fee_payment',
            sourceId: paymentRecord?.id || `plan-pay-${Date.now()}`,
            createdByUserId: userId,
            lines: [
                {
                    accountId: cashAccountId,
                    debit: paymentAmount,
                    description: `Fee Payment [${docRef}] — ${studentName} (${installmentLabel} via ${paymentMethod})`,
                    studentId
                },
                {
                    accountId: arAccountId,
                    credit: paymentAmount,
                    description: `Reduce Student AR [${docRef}] — ${studentName} (${installmentLabel})`,
                    studentId
                }
            ],
            tx
        });
        if (paymentRecord) {
            await tx.studentPayment.update({
                where: { id: paymentRecord.id },
                data: { journalEntryId: je.id }
            });
        }
        return { paymentRecord, journalEntry: je };
    });
}
// 4. Pay Installment
router.post('/installments/:id/pay', auth_1.requireAuth, (0, auth_1.requireRole)('PARENT', 'SCHOOL_ADMIN', 'BURSAR'), async (req, res) => {
    try {
        const id = req.params.id;
        const { paymentMethod = 'CASH', reference } = req.body;
        const schoolId = req.user.schoolId;
        const installment = await prisma_1.default.paymentPlanInstallment.findUnique({
            where: { id },
            include: {
                plan: {
                    include: { installments: { orderBy: { dueDate: 'asc' } } }
                }
            }
        });
        if (!installment)
            return res.status(404).json({ error: 'Installment not found' });
        if (installment.status === 'PAID')
            return res.status(400).json({ error: 'Installment is already paid' });
        if (installment.plan.schoolId !== schoolId)
            return res.status(403).json({ error: 'Unauthorized' });
        const splitIndex = installment.plan.installments.findIndex(i => i.id === id) + 1;
        const installmentLabel = `Installment #${splitIndex || 1}`;
        // 1. Mark installment as PAID
        const updatedInst = await prisma_1.default.paymentPlanInstallment.update({
            where: { id },
            data: { status: 'PAID' }
        });
        // 2. Record Payment receipt on student's Fee invoice AND post double-entry to GL (DR Cash/Bank / CR 1100 Student AR)
        await recordAccountingSettlementForPlan({
            schoolId,
            studentId: installment.plan.studentId,
            amount: installment.amount,
            paymentMethod,
            reference,
            userId: req.user.id,
            installmentLabel
        });
        // 3. Reconcile parent plan & all installments with updated Fee invoice
        const updatedPlan = await prisma_1.default.paymentPlan.findUnique({
            where: { id: installment.planId },
            include: {
                installments: { orderBy: { dueDate: 'asc' } },
                student: { select: { id: true, name: true, studentId: true, class: { select: { name: true } } } },
                parentUser: { select: { name: true, email: true } }
            }
        });
        if (updatedPlan) {
            await reconcilePlanWithStudentInvoices(updatedPlan, schoolId);
        }
        res.json(updatedInst);
    }
    catch (error) {
        console.error('Error paying installment:', error);
        res.status(500).json({ error: 'Failed to record installment payment' });
    }
});
// 5. Admin / Bursar payment plans view (ManagePaymentPlans.tsx)
router.get('/admin', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'BURSAR'), async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        let plans = await prisma_1.default.paymentPlan.findMany({
            where: { schoolId },
            include: {
                installments: { orderBy: { dueDate: 'asc' } },
                student: { select: { id: true, name: true, studentId: true, class: { select: { name: true } } } },
                parentUser: { select: { name: true, email: true } }
            },
            orderBy: { createdAt: 'desc' }
        });
        // Reconcile every plan with the student's actual Fee invoice & ledger state
        const reconciledPlans = await Promise.all(plans.map(p => reconcilePlanWithStudentInvoices(p, schoolId)));
        const formatted = reconciledPlans.map(p => {
            const firstPending = p.installments.find((i) => i.status !== 'PAID') || p.installments[0];
            const acct = p.accounting;
            return {
                id: p.id,
                amount: p.totalAmount,
                dueDate: firstPending ? new Date(firstPending.dueDate).toISOString() : new Date(p.createdAt).toISOString(),
                status: p.status,
                notes: acct?.invoiceRef
                    ? `[${acct.invoiceRef}] ${p.planType} payment plan (${p.installmentsCount} splits) — Billed: $${acct.invoiceBilled.toFixed(2)}, Paid: $${acct.invoicePaid.toFixed(2)}, Balance: $${acct.invoiceBalance.toFixed(2)}`
                    : `${p.planType} payment plan (${p.installmentsCount} installments)`,
                allowGateEntry: !!p.allowGateEntry,
                planType: p.planType,
                installmentsCount: p.installmentsCount,
                createdAt: new Date(p.createdAt).toISOString(),
                invoiceId: acct?.invoiceId || null,
                invoiceRef: acct?.invoiceRef || null,
                invoiceBilled: acct?.invoiceBilled ?? p.totalAmount,
                invoicePaid: acct?.invoicePaid ?? 0,
                invoiceBalance: acct?.invoiceBalance ?? p.totalAmount,
                feeBreakdown: acct?.feeBreakdown || [],
                student: {
                    id: p.student?.id || p.studentId,
                    name: p.student?.name || 'Student',
                    studentId: p.student?.studentId || p.studentId,
                    class: p.student?.class || { name: 'General' }
                },
                parentUser: {
                    name: p.parentUser?.name || 'Parent/Guardian',
                    email: p.parentUser?.email || ''
                },
                installments: p.installments
            };
        });
        res.json(formatted);
    }
    catch (error) {
        console.error('Error fetching admin payment plans:', error);
        res.status(500).json({ error: 'Failed to fetch payment plans' });
    }
});
// 6. Update payment plan status (and sync accounting if marked PAID / COMPLETED)
router.patch('/:id/status', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'BURSAR'), async (req, res) => {
    try {
        const id = req.params.id;
        const { status, paymentMethod = 'CASH', reference } = req.body;
        const schoolId = req.user.schoolId;
        const existing = await prisma_1.default.paymentPlan.findUnique({
            where: { id },
            include: { installments: { orderBy: { dueDate: 'asc' } } }
        });
        if (!existing || existing.schoolId !== schoolId) {
            return res.status(404).json({ error: 'Payment plan not found' });
        }
        // If marking entire plan as PAID or COMPLETED, settle all unpaid installments and post to Fee invoice + GL
        if (status === 'PAID' || status === 'COMPLETED') {
            const unpaidInstallments = existing.installments.filter(i => i.status !== 'PAID');
            const unpaidSum = unpaidInstallments.reduce((s, i) => s + (Number(i.amount) || 0), 0);
            await prisma_1.default.paymentPlanInstallment.updateMany({
                where: { planId: id },
                data: { status: 'PAID' }
            });
            const acct = await getStudentInvoiceAccountingSummary(existing.studentId, schoolId);
            const settlementAmount = acct.invoiceBalance > 0 ? Math.min(acct.invoiceBalance, unpaidSum || acct.invoiceBalance) : unpaidSum;
            if (settlementAmount > 0) {
                await recordAccountingSettlementForPlan({
                    schoolId,
                    studentId: existing.studentId,
                    amount: settlementAmount,
                    paymentMethod,
                    reference: reference || `Full Plan Settlement`,
                    userId: req.user.id,
                    installmentLabel: 'Full Agreement Settlement'
                });
            }
        }
        const plan = await prisma_1.default.paymentPlan.update({
            where: { id },
            data: {
                status,
                ...(status === 'APPROVED' || status === 'ACTIVE' ? { allowGateEntry: true } : {})
            }
        });
        res.json(plan);
    }
    catch (error) {
        console.error('Error updating payment plan status:', error);
        res.status(500).json({ error: 'Failed to update plan status' });
    }
});
// Per-school custom template overrides store
const templatesStore = new Map();
async function buildDefaultTemplatesFromAccounting(schoolId) {
    const feeGroups = await prisma_1.default.feeGroup.findMany({
        where: { schoolId }
    });
    if (feeGroups.length > 0) {
        let dayTotal = 0;
        let boardingFee = 0;
        let busFee = 0;
        for (const fg of feeGroups) {
            const n = fg.name.toLowerCase();
            if (n.includes('boarding') || n.includes('hostel') || n.includes('accommodation')) {
                boardingFee += Number(fg.amount) || 0;
            }
            else if (n.includes('bus') || n.includes('transport')) {
                busFee += Number(fg.amount) || 0;
            }
            else {
                dayTotal += Number(fg.amount) || 0;
            }
        }
        const boarderTotal = dayTotal + boardingFee;
        const dayWithTransport = dayTotal + busFee;
        const defaults = [];
        if (boarderTotal > 0 && boardingFee > 0) {
            defaults.push({
                id: 'tmpl-boarder-3split',
                name: 'Termly Boarder 3-Installment Agreement',
                amount: Math.round(boarderTotal * 100) / 100,
                dueDate: null,
                notes: `Full Boarding & Tuition consolidated invoice ($${boarderTotal.toFixed(2)}) split into 3 equal monthly installments of $${(boarderTotal / 3).toFixed(2)}.`
            });
        }
        if (dayTotal > 0) {
            defaults.push({
                id: 'tmpl-day-3split',
                name: 'Termly Day Scholar 3-Installment Agreement',
                amount: Math.round(dayTotal * 100) / 100,
                dueDate: null,
                notes: `Standard Day Scholar Tuition & Levies invoice ($${dayTotal.toFixed(2)}) split into 3 equal monthly installments of $${(dayTotal / 3).toFixed(2)}.`
            });
        }
        if (dayWithTransport > dayTotal) {
            defaults.push({
                id: 'tmpl-day-transport-split',
                name: 'Day Scholar + Bus Levy Bi-Weekly Plan',
                amount: Math.round(dayWithTransport * 100) / 100,
                dueDate: null,
                notes: `Day Scholar Tuition, Levies & Bus Transport invoice ($${dayWithTransport.toFixed(2)}) split across fortnightly installments.`
            });
        }
        if (defaults.length > 0)
            return defaults;
    }
    return [
        { id: 'tmpl-1', name: 'Three-Term Equal Split', amount: 740, dueDate: null, notes: 'Standard 3-installment termly payment agreement matched to student invoice' },
        { id: 'tmpl-2', name: 'Day Scholar Monthly Plan', amount: 390, dueDate: null, notes: 'Monthly recurring plan across academic term' }
    ];
}
// 7. Get templates (dynamically synced with school's Fee Groups & Invoicing structure)
router.get('/templates', auth_1.requireAuth, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        if (!templatesStore.has(schoolId)) {
            const generated = await buildDefaultTemplatesFromAccounting(schoolId);
            templatesStore.set(schoolId, generated);
        }
        res.json(templatesStore.get(schoolId) || []);
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to load payment plan templates' });
    }
});
// 8. Create or update template
router.post('/templates', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'BURSAR'), async (req, res) => {
    const schoolId = req.user.schoolId;
    const { id, name, amount, dueDate, notes } = req.body;
    const current = templatesStore.get(schoolId) || await buildDefaultTemplatesFromAccounting(schoolId);
    if (id) {
        const idx = current.findIndex(t => t.id === id);
        if (idx !== -1) {
            current[idx] = { id, name, amount: Number(amount), dueDate, notes };
        }
        else {
            current.push({ id, name, amount: Number(amount), dueDate, notes });
        }
    }
    else {
        current.push({
            id: `tmpl-${Date.now()}`,
            name,
            amount: Number(amount),
            dueDate,
            notes
        });
    }
    templatesStore.set(schoolId, current);
    res.json({ success: true, templates: current });
});
// 9. Delete template
router.delete('/templates/:id', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'BURSAR'), async (req, res) => {
    const schoolId = req.user.schoolId;
    const { id } = req.params;
    const base = templatesStore.get(schoolId) || await buildDefaultTemplatesFromAccounting(schoolId);
    const current = base.filter(t => t.id !== id);
    templatesStore.set(schoolId, current);
    res.json({ success: true, templates: current });
});
exports.default = router;
