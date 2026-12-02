import { reconcilePlanWithStudentInvoices } from './payment-plans';
import { Router, Response } from 'express';
import prisma from '../lib/prisma';
import { requireAuth, requireRole, AuthRequest } from '../middleware/auth';
import { FeeGroupSchema } from '../schemas/finance.schema';
import multer from 'multer';
import { parseExcelBuffer, generateFeeTemplateBuffer } from '../lib/xlsx-utils';
import { NotificationService } from '../services/notifications';
import { logAction } from '../utils/audit';
import { LedgerService } from '../services/ledger.service';
import { getAccountId } from '../../prisma/seeders/coa.seeder';
import { SequenceService } from '../services/sequence.service';
import { BursarService } from '../services/bursar.service';

const router = Router();
const upload = multer({ storage: multer.memoryStorage() });

async function resolveCashOrBankAccountId(schoolId: string, paymentMethod: string | undefined, db: any): Promise<string> {
  const m = (paymentMethod || '').toLowerCase();
  if (m.includes('ecocash') || m.includes('mobile') || m.includes('onemoney')) {
    return getAccountId(schoolId, '1022', db);
  }
  if (m.includes('bank') || m.includes('swipe') || m.includes('pos') || m.includes('transfer')) {
    return getAccountId(schoolId, '1010', db);
  }
  return getAccountId(schoolId, '1020', db);
}

/**
 * @route   GET /api/fees/stats
 * @desc    [BURSAR/ADMIN] Get real-time fees dashboard stats
 */
router.get('/stats', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  const schoolId = req.user!.schoolId!;
  try {
    // 1. Get the Student Accounts Receivable account (Code 1100 or 1210)
    const arAccount = await prisma.chartOfAccount.findFirst({
      where: { schoolId, code: { in: ['1100', '1210'] }, isActive: true },
      orderBy: { code: 'asc' }
    });

    let totalBilled = 0;
    let totalCollected = 0;
    let outstanding = 0;
    let collectionRate = 0;
    let collectionByClass: any[] = [];
    let topDefaulters: any[] = [];

    if (arAccount) {
      // 1. Grand Totals from the Ledger (AR Account)
      // Debits = Billed invoices, Credits = Payments collected
      const totals = await prisma.journalEntryLine.aggregate({
        where: {
          accountId: arAccount.id,
          journalEntry: { status: 'POSTED' }
        },
        _sum: { debit: true, credit: true }
      });

      totalBilled = totals._sum.debit || 0;
      totalCollected = totals._sum.credit || 0;
      outstanding = Math.max(0, totalBilled - totalCollected);
      collectionRate = totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 100) : 0;

      // 2. Collection by class (Calculated from Ledger lines with studentIds)
      const classStatsRaw: any[] = await prisma.$queryRaw`
        SELECT c.name as "className",
               SUM(l.debit) as "billed",
               SUM(l.credit) as "collected"
        FROM "JournalEntryLine" l
        JOIN "JournalEntry" je ON l."journalEntryId" = je.id
        JOIN "Student" s ON l."studentId" = s.id
        LEFT JOIN "SchoolClass" c ON s."classId" = c.id
        WHERE l."accountId" = ${arAccount.id} 
          AND je.status = 'POSTED'
          AND s.status = 'Enrolled'
        GROUP BY c.id, c.name
      `;

      collectionByClass = classStatsRaw.map(stat => {
        const billed = Number(stat.billed) || 0;
        const collected = Number(stat.collected) || 0;
        const pct = billed > 0 ? Math.round((collected / billed) * 100) : 0;
        return { className: stat.className || 'Unassigned', pct };
      }).sort((a, b) => b.pct - a.pct);

      // 3. Top defaulters (Using LedgerService AR Aging)
      const aging = await LedgerService.arAging(schoolId, new Date());
      topDefaulters = aging.slice(0, 5).map(a => ({
        studentName: a.studentName,
        className: a.className || 'Unassigned',
        arrears: a.total
      }));
    }

    res.json({
      totalBilled,
      totalCollected,
      outstanding,
      collectionRate,
      collectionByClass,
      topDefaulters
    });
  } catch (error: any) {
    console.error('Fees stats error:', error);
    res.status(500).json({ error: 'Failed to generate fees statistics' });
  }
});

/**
 * @route   GET /api/fees/template
 * @desc    Download the Excel template for fee imports
 */
router.get('/template', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req, res) => {
  try {
    const buffer = await generateFeeTemplateBuffer();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename=fee_import_template.xlsx');
    res.send(buffer);
  } catch (error) {
    res.status(500).json({ error: 'Failed to generate template' });
  }
});

/**
 * @route   POST /api/fees/import
 * @desc    Bulk import fees from an Excel file
 */
router.post('/import', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), upload.single('file'), async (req: AuthRequest, res: Response) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

  try {
    const data = await parseExcelBuffer(req.file.buffer);
    const schoolId = req.user!.schoolId!;
    
    const results = {
        created: 0,
        skipped: 0,
        errors: [] as string[]
    };

    // Bulk processing
    await prisma.$transaction(async (tx) => {
        for (const [index, row] of (data as any[]).entries()) {
            const studentId = row['Student ID']?.toString();
            const email = row['Student Email'];
            const amount = parseFloat(row['Amount']);
            const paid = parseFloat(row['Paid']) || 0;
            const term = row['Term']?.toString();
            const year = parseInt(row['Year']);
            const description = row['Description'] || 'Imported Fee Record';

            if (!studentId && !email) {
                results.errors.push(`Row ${index + 2} couldn't be imported because it's missing a Student ID or Email. Please update your Excel file to include at least one of these and upload again.`);
                results.skipped++;
                continue;
            }

            try {
                // Find student in current school
                const student = await tx.student.findFirst({
                    where: {
                        schoolId,
                        OR: [
                            { studentId: studentId || 'NON_EXISTENT' },
                            { email: email || 'NON_EXISTENT' }
                        ]
                    }
                });

                if (!student) {
                    results.errors.push(`Row ${index + 2}: Student ${studentId || email} not found in this school. Please double-check the ID or email spelling.`);
                    results.skipped++;
                    continue;
                }

                // Check for idempotency (avoid duplicating exact fee)
                const existingFee = await tx.fee.findFirst({
                    where: {
                        schoolId,
                        studentId: student.id,
                        amount,
                        term,
                        year
                    }
                });

                if (existingFee) {
                    results.errors.push(`Row ${index + 2}: Fee of ${amount} for ${term} ${year} already exists for student ${student.name}`);
                    results.skipped++;
                    continue;
                }

                // Create Fee record
                await tx.fee.create({
                    data: {
                        schoolId,
                        studentId: student.id,
                        amount,
                        paid,
                        status: paid >= amount ? 'paid' : paid > 0 ? 'partial' : 'unpaid',
                        term,
                        year,
                        description,
                        dueDate: new Date(year, 11, 31) // EOY fallback
                    }
                });
                results.created++;
            } catch (err: any) {
                results.errors.push(`Row ${index + 2}: ${err.message}`);
                results.skipped++;
            }
        }

        // Strict mode: Rollback if ANY errors occurred
        if (results.errors.length > 0) {
            const err = new Error('IMPORT_VALIDATION_FAILED');
            (err as any).details = results;
            throw err;
        }
    });

    res.json({
        success: true,
        summary: `Successfully imported ${results.created} records.`,
        details: results
    });
  } catch (error: any) {
    if (error.message === 'IMPORT_VALIDATION_FAILED') {
      return res.status(400).json({ error: 'Fee import failed due to validation errors. Entire import was rolled back.', details: error.details });
    }
    console.error('Import error:', error);
    res.status(500).json({ error: error.message || 'Failed to process Excel file' });
  }
});

/**
 * @route   GET /api/fees/groups
 * @desc    [BURSAR/ADMIN] Get all fee groups for the school
 */
router.get('/groups', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const groups = await prisma.feeGroup.findMany({
      where: { schoolId: req.user!.schoolId! },
      include: {
        _count: { select: { fees: true } },
        classAmounts: { select: { classId: true, amount: true } }
      },
      orderBy: { createdAt: 'desc' }
    });
    res.json(groups);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch fee groups' });
  }
});

/**
 * @route   POST /api/fees/groups
 * @desc    [BURSAR/ADMIN] Create or update a fee group
 */
router.post('/groups', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { id, classAmounts, ...rest } = req.body;
    // Assuming FeeGroupSchema validates everything but we strip classAmounts for separate processing
    const validatedData = FeeGroupSchema.parse(rest);

    let group: any;
    if (id) {
      const existing = await prisma.feeGroup.findFirst({
        where: { id: id as string, schoolId }
      });
      if (!existing) {
        return res.status(403).json({ error: 'You do not have permission to update this fee group.' });
      }
      group = await prisma.feeGroup.update({ 
        where: { id: id as string }, 
        data: validatedData 
      });
      
      // Update class amounts if provided
      if (Array.isArray(classAmounts)) {
        await prisma.feeGroupClassAmount.deleteMany({ where: { feeGroupId: group.id } });
        if (classAmounts.length > 0) {
          await prisma.feeGroupClassAmount.createMany({
            data: classAmounts.map((ca: any) => ({
              feeGroupId: group.id,
              classId: ca.classId,
              amount: parseFloat(ca.amount)
            }))
          });
        }
      }
    } else {
      group = await prisma.feeGroup.create({ data: { ...validatedData, schoolId } });
      
      if (Array.isArray(classAmounts) && classAmounts.length > 0) {
        await prisma.feeGroupClassAmount.createMany({
          data: classAmounts.map((ca: any) => ({
            feeGroupId: group.id,
            classId: ca.classId,
            amount: parseFloat(ca.amount)
          }))
        });
      }
    }

    // Return the updated group with classAmounts
    const updatedGroup = await prisma.feeGroup.findFirst({
      where: { id: group.id },
      include: { classAmounts: true, _count: { select: { fees: true } } }
    });

    res.json(updatedGroup);
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to save fee group' });
  }
});

/**
 * @route   DELETE /api/fees/groups/:id
 * @desc    [BURSAR/ADMIN] Delete a fee group
 */
router.delete('/groups/:id', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    await prisma.feeGroup.deleteMany({
      where: { id: req.params.id as string, schoolId: req.user!.schoolId! }
    });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete fee group' });
  }
});

/**
 * @route   GET /api/fees/students-list
 * @desc    [BURSAR/ADMIN] Get students list for invoicing
 */
router.get('/students-list', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  const { classIds, category } = req.query as Record<string, string>;
  const schoolId = req.user!.schoolId!;

  try {
    const students = await prisma.student.findMany({
      where: {
        schoolId,
        ...(classIds ? { classId: { in: classIds.split(',') } } : {}),
        ...(category ? { boardingStatus: category } : {})
      },
      select: {
        id: true,
        studentId: true,
        name: true,
        boardingStatus: true,
        gender: true,
        class: { select: { name: true } }
      },
      orderBy: { name: 'asc' }
    });
    res.json(students);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch students list' });
  }
});

/**
 * @route   POST /api/fees/invoice/standard
 * @desc    [BURSAR/ADMIN] Process standard invoicing for multiple fee groups and students
 */
router.post('/invoice/standard', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  const { feeGroupIds, studentIds, dueDate, discount, paymentStatus, paymentMethod, description } = req.body;
  const schoolId = req.user!.schoolId!;

  try {
    const feeGroups = await prisma.feeGroup.findMany({
      where: { id: { in: feeGroupIds }, schoolId },
      include: { classAmounts: true }
    });

    if (feeGroups.length === 0) return res.status(400).json({ error: 'No valid fee groups selected' });

    const results = await prisma.$transaction(async (tx) => {
      let createdCount = 0;
      const parsedDiscount = parseFloat(discount) || 0;
      const isPaid = paymentStatus === 'paid';

      // 1. Bulk preload all target students in one query
      const students = await tx.student.findMany({
        where: { id: { in: studentIds }, schoolId },
        select: { id: true, name: true, classId: true }
      });
      const studentMap = new Map(students.map(s => [s.id, s]));

      // 2. Bulk preload existing fees + lineItems for target students to prevent duplicate billing
      const existingFees = await tx.fee.findMany({
        where: {
          studentId: { in: studentIds },
          schoolId
        },
        select: {
          studentId: true,
          feeGroupId: true,
          year: true,
          lineItems: { select: { item: true } }
        }
      });
      const existingGroupSet = new Set<string>();
      const existingItemNameSet = new Set<string>();
      for (const ef of existingFees) {
        if (ef.feeGroupId) {
          existingGroupSet.add(`${ef.studentId}_${ef.feeGroupId}`);
        }
        if (ef.lineItems && ef.lineItems.length > 0) {
          for (const li of ef.lineItems) {
            existingItemNameSet.add(`${ef.studentId}_${ef.year}_${li.item.trim().toLowerCase()}`);
          }
        }
      }

      // 3. Resolve default ledger accounts once before iterating
      const defaultArAccountId = await getAccountId(schoolId, '1100', tx as any);
      const defaultIncomeAccountId = await getAccountId(schoolId, '4010', tx as any);
      const cashAccountId = (isPaid && paymentMethod) ? await resolveCashOrBankAccountId(schoolId, paymentMethod, tx as any) : null;

      // 4. Precalculate ONE consolidated invoice per student containing all selected fee groups
      const studentInvoicesToCreate: Array<{
        studentId: string;
        totalAmount: number;
        totalDiscount: number;
        netAmount: number;
        paidAmount: number;
        groups: Array<{
          group: typeof feeGroups[0];
          amount: number;
          itemDiscount: number;
          netAmount: number;
        }>;
      }> = [];

      for (const studentId of studentIds) {
        const student = studentMap.get(studentId);
        if (!student) continue;

        let totalAmount = 0;
        const studentFeeGroups: Array<{ group: typeof feeGroups[0]; amount: number }> = [];

        for (const group of feeGroups) {
          if (
            existingGroupSet.has(`${studentId}_${group.id}`) ||
            existingItemNameSet.has(`${studentId}_${group.year}_${group.name.trim().toLowerCase()}`)
          ) {
            continue;
          }

          let amount = group.amount;
          if (student.classId) {
            const classAmount = group.classAmounts.find(ca => ca.classId === student.classId);
            if (classAmount) amount = classAmount.amount;
          }
          totalAmount += amount;
          studentFeeGroups.push({ group, amount });
        }

        if (studentFeeGroups.length === 0) continue;

        const appliedDiscount = Math.min(totalAmount, Math.max(0, Math.round(parsedDiscount * 100) / 100));
        let remainingDiscount = appliedDiscount;
        const groupLines: Array<{
          group: typeof feeGroups[0];
          amount: number;
          itemDiscount: number;
          netAmount: number;
        }> = [];

        for (let i = 0; i < studentFeeGroups.length; i++) {
          const { group, amount } = studentFeeGroups[i];
          let itemDiscount = 0;
          if (totalAmount > 0 && appliedDiscount > 0) {
            itemDiscount = Math.round((amount / totalAmount) * appliedDiscount * 100) / 100;
          }
          if (i === studentFeeGroups.length - 1) {
            itemDiscount = Math.max(0, Math.round(remainingDiscount * 100) / 100);
          }
          remainingDiscount -= itemDiscount;
          const itemNet = Math.max(0, Math.round((amount - itemDiscount) * 100) / 100);
          groupLines.push({
            group,
            amount: Math.round(amount * 100) / 100,
            itemDiscount,
            netAmount: itemNet
          });
        }

        const netAmount = Math.max(0, Math.round((totalAmount - appliedDiscount) * 100) / 100);
        const paidAmount = isPaid ? netAmount : 0;

        studentInvoicesToCreate.push({
          studentId,
          totalAmount: Math.round(totalAmount * 100) / 100,
          totalDiscount: appliedDiscount,
          netAmount,
          paidAmount,
          groups: groupLines
        });
      }

      if (studentInvoicesToCreate.length === 0) {
        return { createdCount: 0 };
      }

      // 5. Reserve ONE invoice document number per student
      const docNumbers = await SequenceService.nextDocNos(schoolId, 'INV', studentInvoicesToCreate.length, tx as any);

      // 6. Create ONE consolidated fee invoice record (with lineItems for each fee group) per student
      for (let i = 0; i < studentInvoicesToCreate.length; i++) {
        const inv = studentInvoicesToCreate[i];
        const docNo = docNumbers[i];
        const primaryGroup = inv.groups[0].group;
        const groupNames = inv.groups.map(g => g.group.name.trim()).join(', ');
        const defaultLabel = inv.groups.length === 1
          ? `${primaryGroup.name.trim()} - ${primaryGroup.billingType} ${primaryGroup.year}`
          : `${primaryGroup.billingType} ${primaryGroup.year} Consolidated Fee Invoice (${groupNames})`;
        const fullDesc = `[${docNo}] ${description || defaultLabel}`;

        const fee = await tx.fee.create({
          data: {
            studentId: inv.studentId,
            feeGroupId: primaryGroup.id,
            amount: inv.totalAmount,
            discount: inv.totalDiscount,
            vatPercentage: 0,
            paid: inv.paidAmount,
            status: isPaid ? 'paid' : 'unpaid',
            term: primaryGroup.billingType,
            year: primaryGroup.year,
            dueDate: dueDate ? new Date(dueDate) : new Date(primaryGroup.year, 11, 31),
            description: fullDesc,
            isLedger: true,
            schoolId,
            lineItems: {
              create: inv.groups.map(g => ({
                item: g.group.name.trim(),
                amount: g.amount,
                date: new Date()
              }))
            }
          }
        });

        // Post consolidated AR debit and per-fee-group Income credits
        const studentName = studentMap.get(inv.studentId)?.name || 'Student';
        const arAccountId = primaryGroup.arAccountId || defaultArAccountId;
        const creditLines = inv.groups
          .filter(g => g.netAmount > 0)
          .map(g => ({
            accountId: g.group.incomeAccountId || defaultIncomeAccountId,
            credit: g.netAmount,
            description: `${g.group.name.trim()} — ${studentName} [${docNo}]`,
            studentId: inv.studentId
          }));

        if (inv.netAmount > 0 && creditLines.length > 0) {
          await LedgerService.postEntry({
            schoolId,
            date: new Date(),
            description: `Fee Invoice [${docNo}] — ${studentName} (${groupNames})`,
            sourceType: 'fee_invoice',
            sourceId: fee.id,
            lines: [
              { accountId: arAccountId, debit: inv.netAmount, description: `Fee Invoice [${docNo}] — ${studentName} (${groupNames})`, studentId: inv.studentId },
              ...creditLines
            ],
            tx
          });
        }

        if (isPaid && paymentMethod && cashAccountId && inv.paidAmount > 0) {
          const payment = await tx.studentPayment.create({
            data: {
              studentId: inv.studentId,
              feeId: fee.id,
              amount: inv.paidAmount,
              paymentMode: paymentMethod,
              status: 'Commit',
              schoolId
            }
          });
          const payJe = await LedgerService.postEntry({
            schoolId,
            date: new Date(),
            description: `Payment [${docNo}]: ${description || defaultLabel}`,
            sourceType: 'fee_payment',
            sourceId: payment.id,
            lines: [
              { accountId: cashAccountId, debit: inv.paidAmount, description: paymentMethod, studentId: inv.studentId },
              { accountId: arAccountId, credit: inv.paidAmount, description: 'Reduce AR', studentId: inv.studentId }
            ],
            tx
          });
          await tx.studentPayment.update({ where: { id: payment.id }, data: { journalEntryId: payJe.id } });
        }

        createdCount++;
      }
      return { createdCount };
    }, { timeout: 120000, maxWait: 20000 });

    res.json({ success: true, count: results.createdCount, message: `Successfully created ${results.createdCount} consolidated student invoice(s).` });
  } catch (error: any) {
    res.status(500).json({ error: 'Invoicing failed: ' + error.message });
  }
});

/**
 * @route   POST /api/fees/invoice/custom
 * @desc    [BURSAR/ADMIN] Process custom invoicing (variable amount)
 */
router.post('/invoice/custom', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  const { feeGroupId, studentIds, customAmount, dueDate, discount, paymentStatus, paymentMethod, description } = req.body;
  const schoolId = req.user!.schoolId!;

  try {
    const group = await prisma.feeGroup.findFirst({
      where: { id: feeGroupId, schoolId }
    });

    if (!group) return res.status(400).json({ error: 'Invalid fee group selected' });

    const results = await prisma.$transaction(async (tx) => {
      let createdCount = 0;
      const isPaid = paymentStatus === 'paid';

      // 1. Resolve default accounts once before loop
      const arAccountId = group.arAccountId || (await getAccountId(schoolId, '1100', tx as any));
      const incomeAccountId = group.incomeAccountId || (await getAccountId(schoolId, '4010', tx as any));
      const cashAccountId = (isPaid && paymentMethod) ? await resolveCashOrBankAccountId(schoolId, paymentMethod, tx as any) : null;

      // 2. Batch reserve document sequence numbers in one query
      const docNumbers = await SequenceService.nextDocNos(schoolId, 'INV', studentIds.length, tx as any);

      for (let i = 0; i < studentIds.length; i++) {
        const studentId = studentIds[i];
        const docNo = docNumbers[i];
        const parsedDiscount = Math.round((parseFloat(discount) || 0) * 100) / 100;
        const amount = Math.round(parseFloat(customAmount) * 100) / 100;
        const netAmount = Math.max(0, Math.round((amount - parsedDiscount) * 100) / 100);
        const paidAmount = isPaid ? netAmount : 0;
        const fullDesc = `[${docNo}] ${description || `Custom: ${group.name} - ${group.billingType} ${group.year}`}`;

        const fee = await tx.fee.create({
          data: {
            studentId,
            feeGroupId: group.id,
            amount: amount,
            discount: parsedDiscount,
            paid: paidAmount,
            status: isPaid ? 'paid' : 'unpaid',
            term: group.billingType,
            year: group.year,
            dueDate: dueDate ? new Date(dueDate) : new Date(group.year, 11, 31),
            description: fullDesc,
            schoolId
          }
        });

        await LedgerService.postEntry({
          schoolId,
          date: new Date(),
          description: `Custom Invoice: ${description || `${group.name} - ${group.billingType} ${group.year}`}`,
          sourceType: 'fee_invoice',
          sourceId: fee.id,
          lines: [
            { accountId: arAccountId, debit: netAmount, description: 'Student AR — custom fee billed', studentId },
            { accountId: incomeAccountId, credit: netAmount, description: group.name }
          ],
          tx
        });

        if (isPaid && paymentMethod && cashAccountId) {
          const payment = await tx.studentPayment.create({
            data: {
              studentId,
              feeId: fee.id,
              amount: paidAmount,
              paymentMode: paymentMethod,
              status: 'Commit',
              schoolId
            }
          });

          // Post Cash debit / AR credit
          const payJe = await LedgerService.postEntry({
            schoolId,
            date: new Date(),
            description: `Payment: ${description || group.name}`,
            sourceType: 'fee_payment',
            sourceId: payment.id,
            lines: [
              { accountId: cashAccountId, debit: paidAmount, description: paymentMethod, studentId },
              { accountId: arAccountId, credit: paidAmount, description: 'Reduce AR', studentId }
            ],
            tx
          });
          await tx.studentPayment.update({ where: { id: payment.id }, data: { journalEntryId: payJe.id } });
        }
        createdCount++;
      }
      return { createdCount };
    }, { timeout: 120000, maxWait: 20000 });

    res.json({ success: true, message: `Successfully created ${results.createdCount} custom fee records.` });
  } catch (error: any) {
    res.status(500).json({ error: 'Custom invoicing failed: ' + error.message });
  }
});

/**
 * @route   GET /api/fees/reminder-logs
 * @desc    [BURSAR/ADMIN] Get fee reminder logs
 */
router.get('/reminder-logs', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  const { status, startDate, endDate } = req.query;
  const schoolId = req.user!.schoolId!;

  try {
    const logs = await prisma.feeReminderLog.findMany({
      where: {
        schoolId,
        ...(status && status !== 'ALL' ? { status: status as string } : {}),
        ...(startDate || endDate ? {
          createdAt: {
            ...(startDate ? { gte: new Date(startDate as string) } : {}),
            ...(endDate ? { lte: new Date(endDate as string) } : {})
          }
        } : {})
      },
      include: {
        student: { select: { name: true } }
      },
      orderBy: { createdAt: 'desc' }
    });
    res.json(logs);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch reminder logs' });
  }
});

/**
 * @route   POST /api/fees/reminder-logs/:id/retry
 * @desc    [BURSAR/ADMIN] Retry a failed reminder
 */
router.post('/reminder-logs/:id/retry', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const log = await prisma.feeReminderLog.findFirst({
      where: { id: req.params.id as string, schoolId: req.user!.schoolId! }
    });

    if (!log) return res.status(404).json({ error: 'Log not found' });

    // Enqueue the notification using the new notification engine
    await NotificationService.enqueue({
      type: 'WhatsApp', // Fallback to Email can be handled by service later if needed
      schoolId: req.user!.schoolId!,
      senderId: req.user!.id,
      studentId: log.studentId,
      template: 'fee_reminder',
      payload: { logId: log.id }
    });

    await prisma.feeReminderLog.update({
      where: { id: log.id },
      data: {
        status: 'PENDING', // Will be updated by webhook later
        lastAttempt: new Date(),
        retries: { increment: 1 }
      }
    });

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to retry reminder' });
  }
});


// ═══════════════════════════════════════════════════════
// BULK INVOICES REGISTRY
// Stored as special FeeGroup records tagged with category
// so no schema migration is needed.
// ═══════════════════════════════════════════════════════

/**
 * @route   GET /api/fees/bulk-invoices
 * @desc    [BURSAR/ADMIN] Retrieve mass billing operation history
 */
router.get('/bulk-invoices', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const groups = await prisma.feeGroup.findMany({
      where: {
        schoolId,
        name: { startsWith: '[BULK]' }
      },
      include: {
        _count: { select: { fees: true } }
      },
      orderBy: { createdAt: 'desc' }
    });

    const invoices = groups.map(g => {
      const rawDesc = g.name.match(/\|\|(.*)$/)?.[1]?.trim() || '';
      // Strip trailing timestamp tag "| 123456789"
      const cleanDesc = rawDesc.replace(/\s*\|\s*\d+$/, '').trim();
      return {
        id: g.id,
        name: g.name.replace(/^\[BULK\]\s*/, '').replace(/\s*\|\|.*$/, ''),
        amount: g.amount,
        totalValue: g.amount * g._count.fees,
        date: g.createdAt,
        category: g.billingType,
        description: cleanDesc,
        recipientsCount: g._count.fees
      };
    });

    res.json(invoices);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch bulk invoices' });
  }
});

/**
 * @route   POST /api/fees/bulk-invoices
 * @desc    [BURSAR/ADMIN] Initiate a mass billing operation
 */
router.post('/bulk-invoices', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { name, amount, description, category, targetType } = req.body;

    if (!name || !amount) {
      return res.status(400).json({ error: 'Name and amount are required' });
    }

    const parsedAmount = Math.round(parseFloat(amount) * 100) / 100;
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({ error: 'Amount must be a positive number' });
    }

    const year = new Date().getFullYear();
    const billingLabel = category || 'General';

    // Create a FeeGroup tagged as BULK invoice
    // Append timestamp to avoid unique constraint conflicts
    const ts = Date.now();
    const feeGroup = await prisma.feeGroup.create({
      data: {
        name: `[BULK] ${name} || ${description || ''} | ${ts}`,
        amount: parsedAmount,
        year,
        billingType: billingLabel,
        isRecurring: false,
        remindersEnabled: false,
        schoolId
      }
    });

    // Apply fees to target students (enrolled only — never bill withdrawn/alumni)
    const studentFilter: any = { schoolId, status: 'Enrolled' };
    if (targetType === 'Boarders Only') studentFilter.boardingStatus = 'Boarder';
    if (targetType === 'Day Students Only') studentFilter.boardingStatus = 'Day';
    if (targetType === 'Specific Class' && req.body.classId) studentFilter.classId = req.body.classId;

    const students = await prisma.student.findMany({
      where: studentFilter,
      select: { id: true }
    });


    if (students.length > 0) {
      const feesData = students.map(s => ({
        id: require('crypto').randomUUID(),
        studentId: s.id,
        feeGroupId: feeGroup.id,
        amount: parsedAmount,
        term: billingLabel,
        year,
        dueDate: new Date(year, 11, 31),
        description: description || `${name} - Bulk Invoice`,
        schoolId
      }));

      await prisma.fee.createMany({
        data: feesData,
        skipDuplicates: true
      });

      // Also create centralized StudentInvoice per student with idempotency keys
      for (const s of students) {
        try {
          await BursarService.createStudentInvoice({
            schoolId,
            idempotencyKey: `bulk_${feeGroup.id}_${s.id}`,
            studentId: s.id,
            term: billingLabel,
            year,
            sourceModule: 'bulk_billing',
            sourceId: feeGroup.id,
            dueDate: new Date(year, 11, 31),
            items: [
              {
                description: `${name} (${billingLabel})`,
                quantity: 1,
                unitPrice: parsedAmount,
                totalAmount: parsedAmount,
                revenueAccountCode: feeGroup.revenueAccountCode || '4010'
              }
            ],
            createdBy: req.user!.id,
            batchId: feeGroup.id
          });
        } catch (invErr) {
          console.warn(`Bulk student invoice failed for ${s.id}:`, invErr);
        }
      }
    }

    res.status(201).json({
      success: true,
      id: feeGroup.id,
      recipientsCount: students.length
    });
  } catch (error: any) {
    console.error('Bulk invoice error:', error);
    res.status(500).json({ error: error.message || 'Failed to create bulk invoice' });
  }
});

/**
 * @route   DELETE /api/fees/bulk-invoices/:id
 * @desc    [BURSAR/ADMIN] Remove a bulk invoice record
 */
router.delete('/bulk-invoices/:id', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { id } = req.params;

    const group = await prisma.feeGroup.findFirst({
      where: { id: id as string, schoolId, name: { startsWith: '[BULK]' } }
    });

    if (!group) {
      return res.status(404).json({ error: 'Bulk invoice not found' });
    }

    // Remove linked fee records then the group itself
    await prisma.fee.deleteMany({ where: { feeGroupId: id as string, schoolId } });
    await prisma.feeGroup.delete({ where: { id: id as string } });

    res.json({ success: true });
  } catch (error: any) {
    console.error('Delete bulk invoice error:', error);
    res.status(500).json({ error: error.message || 'Failed to delete bulk invoice' });
  }
});

export function getConsolidationTermKey(term?: string | null): string {
  const raw = (term || 'Term 1').trim().toLowerCase();
  if (raw === '2' || raw === 'term 2' || raw === 'semester 2') return 'term_2';
  if (raw === '3' || raw === 'term 3') return 'term_3';
  return 'term_1';
}

export function cleanFeeItemLabel(rawName?: string | null, fallback?: string | null): string {
  const source = (rawName || fallback || 'School Fee').trim();
  const stripped = source
    .replace(/^\[INV-[^\]]+\]\s*/i, '')
    .replace(/\s*-\s*(Termly|Term\s*\d+|Annual|Monthly|Once[-\s]?Off)\s*\d*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped || 'School Fee';
}

export function buildConsolidatedStudentInvoices(fees: any[], studentInvoices: any[] = []) {
  const groupedFeesMap = new Map<string, any[]>();
  for (const f of fees) {
    const yearVal = f.year || new Date(f.createdAt).getFullYear();
    const groupKey = `${f.studentId}__${getConsolidationTermKey(f.term)}__${yearVal}`;
    const list = groupedFeesMap.get(groupKey) || [];
    list.push(f);
    groupedFeesMap.set(groupKey, list);
  }

  const studentInvoicesByGroup = new Map<string, any[]>();
  for (const si of studentInvoices) {
    const yearVal = si.year || new Date(si.createdAt).getFullYear();
    const groupKey = `${si.studentId}__${getConsolidationTermKey(si.term)}__${yearVal}`;
    const list = studentInvoicesByGroup.get(groupKey) || [];
    list.push(si);
    studentInvoicesByGroup.set(groupKey, list);
  }

  const allGroupKeys = new Set<string>([
    ...groupedFeesMap.keys(),
    ...studentInvoicesByGroup.keys()
  ]);

  const consolidated: any[] = [];

  for (const groupKey of allGroupKeys) {
    const group = groupedFeesMap.get(groupKey) || [];
    const matchingSIs = studentInvoicesByGroup.get(groupKey) || [];

    if (group.length > 0) {
      const sortedGroup = [...group].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      const primary = sortedGroup[0];
      let totalAmount = 0;
      let totalDiscount = 0;
      let groupPaidSum = 0;
      const combinedPayments: any[] = [];
      const seenPaymentIds = new Set<string>();
      const invoiceItems: Array<{ id: string; item: string; name: string; description: string; amount: number; paid: number; balance: number; date: any }> = [];
      let extractedDocNo: string | null = null;

      for (const f of sortedGroup) {
        const fAmt = Math.round((f.amount || 0) * 100) / 100;
        const fDisc = Math.round((f.discount || 0) * 100) / 100;
        const fPaid = Math.round((f.paid || 0) * 100) / 100;

        totalAmount = Math.round((totalAmount + fAmt) * 100) / 100;
        totalDiscount = Math.round((totalDiscount + fDisc) * 100) / 100;
        groupPaidSum = Math.round((groupPaidSum + fPaid) * 100) / 100;

        if (Array.isArray(f.payments)) {
          for (const p of f.payments) {
            if (p.id && !seenPaymentIds.has(p.id)) {
              seenPaymentIds.add(p.id);
              combinedPayments.push(p);
            }
          }
        }

        const docMatch = f.description?.match(/^\[(INV-[^\]]+)\]/i);
        if (docMatch && !extractedDocNo) {
          extractedDocNo = docMatch[1].toUpperCase();
        }

        if (f.lineItems && f.lineItems.length > 0) {
          const lineTotal = f.lineItems.reduce((s: number, li: any) => s + (li.amount || 0), 0) || 1;
          let remPaid = fPaid;
          f.lineItems.forEach((li: any, idx: number) => {
            const label = cleanFeeItemLabel(li.item, f.feeGroup?.name);
            const liAmt = Math.round((li.amount || 0) * 100) / 100;
            const liPaid = idx === f.lineItems.length - 1
              ? Math.max(0, Math.round(remPaid * 100) / 100)
              : Math.min(liAmt, Math.round(((liAmt / lineTotal) * fPaid) * 100) / 100);
            remPaid -= liPaid;
            invoiceItems.push({
              id: li.id,
              item: label,
              name: label,
              description: label,
              amount: liAmt,
              paid: liPaid,
              balance: Math.max(0, Math.round((liAmt - liPaid) * 100) / 100),
              date: li.date || f.createdAt
            });
          });
        } else {
          const cleanDesc = (f.description || '').replace(/^\[INV-[^\]]+\]\s*/i, '').trim();
          const label = cleanFeeItemLabel(f.feeGroup?.name, cleanDesc || `${f.term} Fee`);
          const netItemAmt = Math.max(0, Math.round((fAmt - fDisc) * 100) / 100);
          const itemPaid = Math.min(netItemAmt, fPaid);
          invoiceItems.push({
            id: f.id,
            item: label,
            name: label,
            description: cleanDesc || label,
            amount: fAmt,
            paid: itemPaid,
            balance: Math.max(0, Math.round((netItemAmt - itemPaid) * 100) / 100),
            date: f.createdAt
          });
        }
      }

      const existingItemNames = new Set(invoiceItems.map(i => i.name.toLowerCase()));
      let extraSiPaid = 0;
      for (const si of matchingSIs) {
        const isBoardingDup = si.sourceModule === 'boarding' && Array.from(existingItemNames).some(n => n.includes('boarding'));
        if (isBoardingDup) continue;

        const siItems = si.items || [];
        let addedFromSi = false;
        for (const it of siItems) {
          const label = cleanFeeItemLabel(it.description, si.sourceModule || 'Fee Item');
          if (!existingItemNames.has(label.toLowerCase())) {
            const amt = Math.round((it.totalAmount || 0) * 100) / 100;
            invoiceItems.push({
              id: it.id,
              item: label,
              name: label,
              description: it.description || label,
              amount: amt,
              paid: 0,
              balance: amt,
              date: si.createdAt
            });
            totalAmount = Math.round((totalAmount + amt) * 100) / 100;
            existingItemNames.add(label.toLowerCase());
            addedFromSi = true;
          }
        }
        if (addedFromSi && Array.isArray(si.allocations)) {
          extraSiPaid += si.allocations.reduce((s: number, a: any) => s + (a.allocatedAmount || 0), 0);
        }
      }

      invoiceItems.sort((a, b) => {
        const aL = a.name.toLowerCase();
        const bL = b.name.toLowerCase();
        const aP = aL.includes('tuition') ? 0 : aL.includes('boarding') ? 1 : 2;
        const bP = bL.includes('tuition') ? 0 : bL.includes('boarding') ? 1 : 2;
        return aP - bP;
      });

      const groupPaymentsSum = Math.round(combinedPayments.reduce((s, p) => s + (p.amount || 0), 0) * 100) / 100;
      const netAmount = Math.max(0, Math.round((totalAmount - totalDiscount) * 100) / 100);
      const totalPaid = Math.min(
        netAmount > 0 ? Math.max(netAmount, groupPaymentsSum) : groupPaymentsSum,
        Math.round((Math.max(groupPaidSum, groupPaymentsSum) + extraSiPaid) * 100) / 100
      );
      const balance = Math.max(0, Math.round((netAmount - totalPaid) * 100) / 100);

      // If the consolidated invoice is fully settled, ensure each item reflects full settlement
      if (balance <= 0) {
        for (const it of invoiceItems) {
          it.paid = it.amount;
          it.balance = 0;
        }
      }

      const status = balance <= 0 ? 'paid' : (totalPaid > 0 ? 'partial' : (primary.status || 'unpaid'));
      const invoiceNumber = extractedDocNo || `INV-${primary.id.slice(-6).toUpperCase()}`;
      const itemNames = invoiceItems.map(i => i.name).join(', ');
      const displayTerm = primary.term || 'Termly';
      const displayYear = primary.year || new Date(primary.createdAt).getFullYear();
      const consolidatedDesc = invoiceItems.length > 1
        ? `[${invoiceNumber}] ${displayTerm} ${displayYear} Consolidated Fee Invoice (${itemNames})`
        : (primary.description || `[${invoiceNumber}] ${itemNames}`);

      consolidated.push({
        ...primary,
        id: primary.id,
        invoiceNumber,
        feeIds: sortedGroup.map(g => g.id),
        studentId: primary.studentId,
        studentName: primary.student?.name,
        student: primary.student,
        term: displayTerm,
        year: displayYear,
        amount: totalAmount,
        totalBilled: totalAmount,
        billed: totalAmount,
        discount: totalDiscount,
        paid: totalPaid,
        totalPaid,
        balance,
        status,
        dueDate: primary.dueDate,
        createdAt: primary.createdAt,
        description: consolidatedDesc,
        feeGroup: {
          name: invoiceItems.length > 1 ? `${invoiceItems.length} Fee Items (${itemNames})` : (invoiceItems[0]?.name || 'School Fees')
        },
        items: invoiceItems,
        lineItems: invoiceItems,
        payments: combinedPayments
      });
    } else if (matchingSIs.length > 0) {
      const sortedSIs = [...matchingSIs].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      const primary = sortedSIs[0];
      let totalAmount = 0;
      let totalPaid = 0;
      const invoiceItems: Array<{ id: string; item: string; name: string; description: string; amount: number; paid: number; balance: number; date: any }> = [];

      for (const si of sortedSIs) {
        totalAmount = Math.round((totalAmount + (si.totalAmount || 0)) * 100) / 100;
        const paidAllocated = (si.allocations || []).reduce((s: number, a: any) => s + (a.allocatedAmount || 0), 0);
        totalPaid = Math.round((totalPaid + paidAllocated) * 100) / 100;
        for (const it of (si.items || [])) {
          const label = cleanFeeItemLabel(it.description, si.sourceModule || 'Fee Item');
          const amt = Math.round((it.totalAmount || 0) * 100) / 100;
          invoiceItems.push({
            id: it.id,
            item: label,
            name: label,
            description: it.description || label,
            amount: amt,
            paid: Math.min(amt, paidAllocated),
            balance: Math.max(0, Math.round((amt - Math.min(amt, paidAllocated)) * 100) / 100),
            date: si.createdAt
          });
        }
      }

      const balance = Math.max(0, Math.round((totalAmount - totalPaid) * 100) / 100);
      const status = balance <= 0 ? 'paid' : (totalPaid > 0 ? 'partial' : 'unpaid');
      const invoiceNumber = primary.invoiceNumber || `INV-${primary.id.slice(-6).toUpperCase()}`;
      const itemNames = invoiceItems.map(i => i.name).join(', ');
      const displayTerm = primary.term || 'Term 1';
      const displayYear = primary.year || new Date(primary.createdAt).getFullYear();

      consolidated.push({
        id: primary.id,
        invoiceNumber,
        feeIds: sortedSIs.map(s => s.id),
        studentId: primary.studentId,
        studentName: primary.student?.name,
        student: primary.student,
        term: displayTerm,
        year: displayYear,
        amount: totalAmount,
        totalBilled: totalAmount,
        billed: totalAmount,
        discount: 0,
        vatPercentage: 0,
        paid: totalPaid,
        totalPaid,
        balance,
        dueDate: primary.dueDate || primary.createdAt,
        status,
        description: invoiceItems.length > 1
          ? `[${invoiceNumber}] ${displayTerm} ${displayYear} Consolidated Fee Invoice (${itemNames})`
          : `[${invoiceNumber}] ${invoiceItems[0]?.description || invoiceNumber}`,
        createdAt: primary.createdAt,
        updatedAt: primary.updatedAt,
        feeGroup: { name: primary.sourceModule || 'Fee Invoicing' },
        items: invoiceItems,
        lineItems: invoiceItems,
        payments: []
      });
    }
  }

  return consolidated.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

/**
 * @route   GET /api/fees/invoices
 * @desc    [BURSAR/ADMIN] Retrieve all invoices (Fees) with student details and payments
 */
router.get('/invoices', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const [fees, studentInvoices] = await Promise.all([
      prisma.fee.findMany({
        where: { schoolId },
        include: {
          student: { select: { id: true, studentId: true, name: true, class: { select: { name: true } } } },
          feeGroup: { select: { name: true } },
          lineItems: true,
          payments: { select: { id: true, amount: true, date: true, paymentMode: true, reference: true } }
        },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.studentInvoice.findMany({
        where: { schoolId },
        include: {
          student: { select: { id: true, studentId: true, name: true, class: { select: { name: true } } } },
          items: true,
          allocations: true
        },
        orderBy: { createdAt: 'desc' }
      })
    ]);

    const consolidatedInvoices = buildConsolidatedStudentInvoices(fees, studentInvoices);
    res.json(consolidatedInvoices);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch invoices' });
  }
});

/**
 * @route   POST /api/fees/invoices/:id/pay
 * @desc    [BURSAR/ADMIN] Record a payment against an invoice (supports consolidated multi-fee-group invoices)
 */
router.post('/invoices/:id/pay', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const { amount, method, date, description } = req.body;
    const feeId = String(req.params.id);
    const schoolId = req.user!.schoolId!;
    const idempotencyKey = req.header('Idempotency-Key');

    const paymentAmount = Math.round(parseFloat(amount) * 100) / 100;
    if (isNaN(paymentAmount) || paymentAmount <= 0) {
      return res.status(400).json({ error: 'Valid positive amount required' });
    }

    if (idempotencyKey) {
      const existingPayment = await prisma.studentPayment.findFirst({
        where: { reference: idempotencyKey, feeId, schoolId }
      });
      if (existingPayment) {
        return res.json({ success: true, message: 'Payment already processed (idempotent)', payment: existingPayment });
      }
    }

    const [cashAccountId, arAccountId] = await Promise.all([
      resolveCashOrBankAccountId(schoolId, method, prisma),
      getAccountId(schoolId, '1100', prisma)  // Student Debtors Control (AR)
    ]);

    const result = await prisma.$transaction(async (tx) => {
      const fee = await tx.fee.findFirst({ where: { id: feeId, schoolId }, include: { student: { select: { name: true } } } });
      if (!fee) return null;

      // Also fetch all sibling fee records in the same consolidated (studentId, normalized term, year) invoice
      const targetTermKey = getConsolidationTermKey(fee.term);
      const candidateSiblingFees = await tx.fee.findMany({
        where: {
          schoolId,
          studentId: fee.studentId,
          year: fee.year
        },
        orderBy: { createdAt: 'asc' }
      });
      const siblingFees = candidateSiblingFees.filter(sf => getConsolidationTermKey(sf.term) === targetTermKey);

      const orderedFees = [
        fee,
        ...siblingFees.filter(sf => sf.id !== fee.id)
      ];

      const payment = await tx.studentPayment.create({
        data: {
          studentId: fee.studentId,
          feeId: fee.id,
          amount: paymentAmount,
          paymentMode: method,
          status: 'Commit',
          date: new Date(date || new Date()),
          schoolId,
          reference: idempotencyKey || description
        }
      });

      // Distribute payment across the consolidated invoice's underlying Fee record(s)
      let remainingToAllocate = paymentAmount;
      let updatedPrimaryFee = fee;

      for (let idx = 0; idx < orderedFees.length; idx++) {
        const target = orderedFees[idx];
        const netTarget = Math.max(0, Math.round((target.amount - (target.discount || 0)) * 100) / 100);
        const unpaidTarget = Math.max(0, Math.round((netTarget - (target.paid || 0)) * 100) / 100);
        if (unpaidTarget <= 0 && idx < orderedFees.length - 1) continue;

        const allocate = idx === orderedFees.length - 1
          ? Math.round(remainingToAllocate * 100) / 100
          : Math.min(unpaidTarget, Math.round(remainingToAllocate * 100) / 100);

        if (allocate <= 0) break;

        remainingToAllocate = Math.max(0, Math.round((remainingToAllocate - allocate) * 100) / 100);
        const newPaid = Math.round(((target.paid || 0) + allocate) * 100) / 100;
        let newStatus = target.status;
        if (newPaid >= netTarget) newStatus = 'paid';
        else if (newPaid > 0) newStatus = 'partial';

        const updatedRec = await tx.fee.update({
          where: { id: target.id },
          data: { paid: newPaid, status: newStatus }
        });
        if (target.id === fee.id) {
          updatedPrimaryFee = { ...updatedRec, student: fee.student };
        }
        if (remainingToAllocate <= 0) break;
      }

      // Post double-entry: Cash/Bank DR / Student AR CR
      const docMatch = fee.description?.match(/^\[(INV-[^\]]+)\]/i);
      const invRef = docMatch ? docMatch[1].toUpperCase() : `INV-${fee.id.slice(-6).toUpperCase()}`;
      const studentLabel = (fee as any).student?.name || 'Student';
      const je = await LedgerService.postEntry({
        schoolId,
        date: new Date(date || new Date()),
        description: description || `Fee Payment [${invRef}] — ${studentLabel} (${method})`,
        sourceType: 'fee_payment',
        sourceId: payment.id,
        createdByUserId: req.user!.id,
        lines: [
          {
            accountId: cashAccountId,
            debit: paymentAmount,
            description: `Fee Payment [${invRef}] — ${studentLabel} (${method})`,
            studentId: fee.studentId
          },
          {
            accountId: arAccountId,
            credit: paymentAmount,
            description: `Reduce Student AR [${invRef}] — ${studentLabel}`,
            studentId: fee.studentId
          }
        ],
        tx
      });

      await tx.studentPayment.update({
        where: { id: payment.id },
        data: { journalEntryId: je.id }
      });

      return {
        updatedFee: updatedPrimaryFee,
        payment,
        oldState: { paid: fee.paid, status: fee.status }
      };
    });

    if (!result) return res.status(404).json({ error: 'Invoice not found' });

    // Sync any active PaymentPlan for this student with the updated Fee invoice
    try {
      const studentPlans = await prisma.paymentPlan.findMany({
        where: { schoolId, studentId: result.updatedFee.studentId },
        include: {
          installments: { orderBy: { dueDate: 'asc' } },
          student: { select: { id: true, name: true, studentId: true, class: { select: { name: true } } } },
          parentUser: { select: { name: true, email: true } }
        }
      });
      for (const sp of studentPlans) {
        await reconcilePlanWithStudentInvoices(sp, schoolId);
      }
    } catch (syncErr) {
      console.warn('Payment plan reconciliation after invoice payment warning:', syncErr);
    }

    // Audit log AFTER the transaction committed
    await logAction(req, 'RECORD_PAYMENT', 'Fee', feeId, {
      paymentAmount,
      method,
      previousValues: result.oldState,
      newValues: { paid: result.updatedFee.paid, status: result.updatedFee.status }
    });

    res.json({ success: true, message: 'Payment recorded successfully' });
  } catch (error: any) {
    res.status(500).json({ error: 'Payment recording failed: ' + error.message });
  }
});

/**
 * @route   GET /api/fees/payments
 * @desc    [BURSAR/ADMIN] Retrieve all student payments (Payment History)
 */
router.get('/payments', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { classId, studentId } = req.query;

    const whereClause: any = { schoolId };
    
    if (studentId) {
      whereClause.studentId = String(studentId);
    } else if (classId) {
      whereClause.student = { classId: String(classId) };
    }

    const [payments, receipts] = await Promise.all([
      prisma.studentPayment.findMany({
        where: whereClause,
        include: {
          student: { select: { id: true, studentId: true, name: true, class: { select: { name: true } } } },
          fee: { select: { description: true, feeGroup: { select: { name: true } } } }
        },
        orderBy: { date: 'desc' }
      }),
      prisma.receipt.findMany({
        where: { schoolId, ...(studentId ? { studentId: String(studentId) } : {}) },
        include: {
          student: { select: { id: true, studentId: true, name: true, class: { select: { name: true } } } },
          allocations: true
        },
        orderBy: { createdAt: 'desc' }
      })
    ]);

    const formattedPayments = payments.map(p => ({
      id: p.id,
      receiptNumber: p.reference || `REC-${p.id.slice(-6).toUpperCase()}`,
      reference: p.reference,
      student: p.student,
      amount: p.amount,
      date: p.date,
      paymentMode: p.paymentMode,
      description: p.fee?.description || 'Fee Payment'
    }));

    const paymentRefs = new Set(payments.map(p => p.reference));
    const extraReceipts = receipts
      .filter(r => !paymentRefs.has(r.receiptNumber))
      .map(r => ({
        id: r.id,
        receiptNumber: r.receiptNumber,
        reference: r.receiptNumber,
        student: r.student,
        amount: r.amount,
        date: r.createdAt,
        paymentMode: r.paymentMethod === 'cash_usd' ? 'USD Cash'
          : r.paymentMethod === 'cash_zig' ? 'ZiG Cash'
          : r.paymentMethod === 'ecocash' ? 'EcoCash'
          : r.paymentMethod === 'bank_usd' ? 'Bank USD'
          : r.paymentMethod === 'bank_zig' ? 'Bank ZiG'
          : (r.paymentMethod || 'Official Receipt'),
        description: 'Official Fee Receipt'
      }));

    res.json([...formattedPayments, ...extraReceipts]);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch payments' });
  }
});

/**
 * @route   POST /api/fees/ledger
 * @desc    [BURSAR/ADMIN] Create a student ledger (multi-item invoice)
 */
router.post('/ledger', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { title, studentId, dueDate, vatPercentage, discount, status, lineItems, incomeAccountId: reqIncomeAccountId, arAccountId: reqArAccountId } = req.body;

    if (!studentId || !Array.isArray(lineItems) || lineItems.length === 0) {
      return res.status(400).json({ error: 'Student ID and at least one line item are required' });
    }

    const grossAmount = Math.round(lineItems.reduce((acc: number, item: any) => acc + (parseFloat(item.amount) || 0), 0) * 100) / 100;
    const vatPct = parseFloat(vatPercentage) || 0;
    const calculatedVat = Math.round((grossAmount * (vatPct / 100)) * 100) / 100;
    const parsedDiscount = Math.round((parseFloat(discount) || 0) * 100) / 100;
    const totalAmount = Math.round((grossAmount + calculatedVat) * 100) / 100;

    const results = await prisma.$transaction(async (tx) => {
      const fee = await tx.fee.create({
        data: {
          schoolId,
          studentId,
          term: 'Ledger',
          year: new Date().getFullYear(),
          amount: totalAmount,
          discount: parsedDiscount,
          vatPercentage: vatPct,
          dueDate: new Date(dueDate || new Date()),
          status: status || 'unpaid',
          description: title,
          isLedger: true,
          incomeAccountId: reqIncomeAccountId || undefined,
          arAccountId: reqArAccountId || undefined,
          lineItems: {
            create: lineItems.map((item: any) => ({
              item: item.item,
              amount: Math.round((parseFloat(item.amount) || 0) * 100) / 100,
              date: new Date(item.date || new Date())
            }))
          }
        },
        include: { lineItems: true }
      });

      // Post to Ledger
      const arAccountId = reqArAccountId || (await getAccountId(schoolId, '1100', tx as any));
      const incomeAccountId = reqIncomeAccountId || (await getAccountId(schoolId, '4010', tx as any));

      await LedgerService.postEntry({
        schoolId,
        date: new Date(),
        description: `Student Ledger: ${title}`,
        sourceType: 'fee_ledger',
        sourceId: fee.id,
        lines: [
          { accountId: arAccountId, debit: totalAmount, description: `AR for Ledger: ${title}`, studentId },
          { accountId: incomeAccountId, credit: totalAmount, description: `Income for Ledger: ${title}` }
        ],
        tx
      });

      return fee;
    });

    res.json({ success: true, fee: results });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to create ledger: ' + error.message });
  }
});

/**
 * @route   GET /api/fees/ledgers
 * @desc    [BURSAR/ADMIN] Retrieve all ledgers
 */
router.get('/ledgers', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const [fees, studentInvoices] = await Promise.all([
      prisma.fee.findMany({
        where: { schoolId },
        include: {
          student: { select: { id: true, studentId: true, name: true, class: { select: { name: true } } } },
          feeGroup: { select: { name: true } },
          lineItems: true,
          payments: { select: { id: true, amount: true, date: true, paymentMode: true, reference: true } }
        },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.studentInvoice.findMany({
        where: { schoolId },
        include: {
          student: { select: { id: true, studentId: true, name: true, class: { select: { name: true } } } },
          items: true,
          allocations: true
        },
        orderBy: { createdAt: 'desc' }
      })
    ]);

    const consolidatedLedgers = buildConsolidatedStudentInvoices(fees, studentInvoices);
    res.json(consolidatedLedgers);
  } catch (error: any) {
    console.error('Failed to fetch ledgers:', error);
    res.status(500).json({ error: 'Failed to fetch ledgers' });
  }
});

/**
 * @route   GET /api/fees/parent-summary
 * @desc    [PARENT] Comprehensive 4-tab summary for parent fees & finances
 *          Strict tenant isolation + parent link verification
 *          Zero internal accounting jargon in outputs
 */
router.get('/parent-summary', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    let studentId = req.query.studentId as string;

    // 1. Authorization & Tenant Boundary Guard
    if (req.user?.role === 'PARENT') {
      const parent = await prisma.parent.findUnique({
        where: { userId: req.user.id }
      });

      if (!parent) {
        return res.status(403).json({ error: 'Parent profile not found' });
      }

      if (!studentId) {
        const firstLink = await prisma.parentStudent.findFirst({
          where: { parentId: parent.id, status: { in: ['APPROVED', 'PENDING'] } },
          select: { studentId: true }
        });
        if (!firstLink) {
          return res.status(404).json({ error: 'No enrolled children found linked to your account' });
        }
        studentId = firstLink.studentId;
      } else {
        const resolvedStudent = await prisma.student.findFirst({
          where: { OR: [{ id: studentId }, { studentId: studentId }] },
          select: { id: true }
        });
        if (resolvedStudent) studentId = resolvedStudent.id;
        const link = await prisma.parentStudent.findFirst({
          where: { parentId: parent.id, studentId, status: { in: ['APPROVED', 'PENDING'] } }
        });
        if (!link) {
          return res.status(403).json({ error: 'Unauthorized: You are not authorized to view finances for this student' });
        }
      }
    } else if (req.user?.role !== 'SUPER_ADMIN') {
      if (!studentId) {
        return res.status(400).json({ error: 'studentId query parameter is required' });
      }
    }

    const student = await prisma.student.findUnique({
      where: { id: studentId },
      include: {
        school: {
          include: {
            schoolSetting: true
          }
        },
        class: true
      }
    });

    if (!student) {
      return res.status(404).json({ error: 'Student not found' });
    }

    if (req.user?.role !== 'SUPER_ADMIN' && req.user?.role !== 'PARENT') {
      if (req.user?.schoolId && req.user.schoolId !== student.schoolId) {
        return res.status(403).json({ error: 'Cross-tenant access forbidden' });
      }
    }

    const schoolId = student.schoolId;
    const schoolSetting = student.school?.schoolSetting;
    const schoolSettings = (student.school?.settings as any) || {};

    const currency = schoolSetting?.baseCurrency || 'USD';
    const currencySymbol = schoolSetting?.baseCurrencySymbol || '$';
    const altCurrency = schoolSetting?.altCurrency || 'ZiG';
    const altCurrencySymbol = schoolSetting?.altCurrencySymbol || 'ZiG';
    const exchangeRate = schoolSettings.exchangeRate || 26.50;

    // Banking details for ZiG / Direct bank transfer
    const bankingDetails = {
      bankName: schoolSettings.bankName || 'CBZ Bank',
      accountName: schoolSettings.accountName || student.school.name,
      accountNumberUsd: schoolSettings.accountNumberUsd || '1029-3849-201',
      accountNumberZig: schoolSettings.accountNumberZig || '9920-4821-391',
      branchCode: schoolSettings.branchCodeZig || schoolSettings.branchCode || '042',
      ecocashMerchantCode: schoolSettings.ecocashMerchantCode || '*151*2*2*778899#'
    };

    // 2. Fetch Invoices / Fees
    const studentInvoices = await prisma.studentInvoice.findMany({ where: { studentId: student.id, schoolId }, include: { items: true, allocations: true }, orderBy: { dueDate: 'asc' } });
    const receipts = await prisma.receipt.findMany({ where: { studentId: student.id, schoolId }, orderBy: { createdAt: 'desc' } });
    const fees = await prisma.fee.findMany({
      where: { studentId: student.id, schoolId },
      include: { feeGroup: true, lineItems: true },
      orderBy: { dueDate: 'asc' }
    });

    // 3. Fetch Receipts / Payments
    const payments = await prisma.studentPayment.findMany({
      where: { studentId: student.id, schoolId },
      include: { fee: true },
      orderBy: { date: 'desc' }
    });

    // 4. Fetch Wallet Details
    const walletBalance = await LedgerService.getWalletBalance(student.id);
    const dailyLimit = schoolSettings.dailyWalletLimits?.[student.id] ?? 5.00;

    // 5. Fetch Active Payment Plan
    const paymentPlan = await prisma.paymentPlan.findFirst({
      where: {
        studentId: student.id,
        schoolId,
        status: { in: ['ACTIVE', 'DEFAULTED'] }
      },
      orderBy: { createdAt: 'desc' },
      include: {
        installments: {
          orderBy: { dueDate: 'asc' }
        }
      }
    });

    // Compute Totals
    const invBilled = studentInvoices.reduce((sum, inv) => sum + inv.totalAmount, 0);
    const invPaid = studentInvoices.reduce((sum, inv) => sum + inv.allocations.reduce((rSum, r) => rSum + r.allocatedAmount, 0), 0);
    const directReceiptsPaid = receipts.filter(r => !studentInvoices.some(inv => inv.allocations.some(ir => ir.receiptId === r.id))).reduce((sum, r) => sum + r.amount, 0);
    const totalBilled = Math.round((fees.reduce((sum, f) => sum + f.amount, 0) + invBilled) * 100) / 100;
    const totalPaid = Math.round((fees.reduce((sum, f) => sum + f.paid, 0) + invPaid + directReceiptsPaid) * 100) / 100;
    const totalBalanceDue = Math.max(0, Math.round((totalBilled - totalPaid) * 100) / 100);
    const zigBalanceDue = Math.round(totalBalanceDue * exchangeRate * 100) / 100;

    // Due Date Warning Threshold (green > 14 days, amber 7-14 days, red < 7 days / overdue)
    const unpaidFees = fees.filter(f => f.amount - f.paid > 0);
    const now = new Date();
    let dueDateSeverity: 'green' | 'amber' | 'red' = 'green';
    let dueDateWarningText = 'All fees settled';
    let earliestDueDate: string | null = null;
    let daysRemaining: number | null = null;

    if (unpaidFees.length > 0) {
      const earliest = unpaidFees[0];
      if (earliest.dueDate) {
        earliestDueDate = earliest.dueDate.toISOString();
        const diffMs = earliest.dueDate.getTime() - now.getTime();
        daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

        const formattedDate = new Date(earliest.dueDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

        if (daysRemaining < 0) {
          dueDateSeverity = 'red';
          dueDateWarningText = `${Math.abs(daysRemaining)} day${Math.abs(daysRemaining) === 1 ? '' : 's'} overdue (Due ${formattedDate})`;
        } else if (daysRemaining < 7) {
          dueDateSeverity = 'red';
          dueDateWarningText = daysRemaining === 0 ? `Due today (${formattedDate})` : `Due in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'} (${formattedDate})`;
        } else if (daysRemaining <= 14) {
          dueDateSeverity = 'amber';
          dueDateWarningText = `Due in ${daysRemaining} days (${formattedDate})`;
        } else {
          dueDateSeverity = 'green';
          dueDateWarningText = `Due in ${daysRemaining} days (${formattedDate})`;
        }
      }
    }

    // Dynamic System Fee Breakdown (uses actual FeeGroup names, FeeLineItems, and Invoice Items from the system)
    const categoryMap = new Map<string, { name: string; billed: number; paid: number; balance: number }>();

    const addToCategory = (rawName: string, billedAmt: number, paidAmt: number) => {
      const cleanName = (rawName || 'General School Fee')
        .replace(/^\[INV-[^\]]+\]\s*/i, '')
        .replace(/\s*-\s*(Termly|Term\s*\d+|Annual|Monthly|Once[-\s]?Off)\s*\d*$/i, '')
        .trim() || 'General School Fee';
      const key = cleanName.toLowerCase();
      const existing = categoryMap.get(key) || { name: cleanName, billed: 0, paid: 0, balance: 0 };
      const nextBilled = Math.round((existing.billed + billedAmt) * 100) / 100;
      const nextPaid = Math.round((existing.paid + paidAmt) * 100) / 100;
      const nextBalance = Math.max(0, Math.round((nextBilled - nextPaid) * 100) / 100);
      categoryMap.set(key, {
        name: existing.name,
        billed: nextBilled,
        paid: nextPaid,
        balance: nextBalance
      });
    };

    for (const f of fees) {
      const netBilled = Math.max(0, Math.round((f.amount - (f.discount || 0)) * 100) / 100);
      if (f.isLedger && f.lineItems && f.lineItems.length > 0) {
        const lineTotal = f.lineItems.reduce((s, li) => s + (li.amount || 0), 0) || 1;
        let remainingPaid = f.paid || 0;
        f.lineItems.forEach((li, idx) => {
          const itemBilled = Math.round((li.amount || 0) * 100) / 100;
          const itemPaid = idx === f.lineItems.length - 1
            ? Math.max(0, Math.round(remainingPaid * 100) / 100)
            : Math.min(itemBilled, Math.round(((itemBilled / lineTotal) * (f.paid || 0)) * 100) / 100);
          remainingPaid -= itemPaid;
          addToCategory(li.item || f.description || f.term, itemBilled, itemPaid);
        });
      } else {
        const catName = f.feeGroup?.name?.trim() || f.description || `${f.term} School Fees`;
        addToCategory(catName, netBilled, f.paid || 0);
      }
    }

    for (const inv of studentInvoices) {
      const invAllocatedPaid = inv.allocations.reduce((s, al) => s + al.allocatedAmount, 0);
      if (inv.items && inv.items.length > 0) {
        const itemsTotal = inv.items.reduce((s, it) => s + (it.totalAmount || 0), 0) || 1;
        let remainingPaid = invAllocatedPaid;
        inv.items.forEach((it, idx) => {
          const itemBilled = Math.round((it.totalAmount || 0) * 100) / 100;
          const itemPaid = idx === inv.items.length - 1
            ? Math.max(0, Math.round(remainingPaid * 100) / 100)
            : Math.min(itemBilled, Math.round(((itemBilled / itemsTotal) * invAllocatedPaid) * 100) / 100);
          remainingPaid -= itemPaid;
          addToCategory(it.description || inv.sourceModule || 'Invoice Item', itemBilled, itemPaid);
        });
      } else {
        const label = inv.sourceModule ? `${inv.sourceModule.charAt(0).toUpperCase() + inv.sourceModule.slice(1)} Fees` : `${inv.term || 'Term'} Invoice`;
        addToCategory(label, inv.totalAmount, invAllocatedPaid);
      }
    }

    // Account for any unallocated direct receipts across categories with outstanding balances
    if (directReceiptsPaid > 0 && categoryMap.size > 0) {
      let unallocated = directReceiptsPaid;
      for (const [key, cat] of categoryMap.entries()) {
        if (unallocated <= 0) break;
        if (cat.balance > 0) {
          const apply = Math.min(cat.balance, unallocated);
          cat.paid = Math.round((cat.paid + apply) * 100) / 100;
          cat.balance = Math.max(0, Math.round((cat.billed - cat.paid) * 100) / 100);
          unallocated = Math.round((unallocated - apply) * 100) / 100;
          categoryMap.set(key, cat);
        }
      }
    }

    const categoriesList = Array.from(categoryMap.values()).filter(c => c.billed > 0 || c.balance > 0);

    // Cross-reference Tuckshop topup
    const tuckshopCrossReference = {
      name: 'Tuckshop & Dining Pocket Money',
      balance: walletBalance,
      isLow: walletBalance < 5.00,
      suggestedTopup: walletBalance < 5.00 ? Math.max(10, Math.round((10 - walletBalance) * 100) / 100) : 0,
      note: walletBalance < 5.00 
        ? `Low balance ($${walletBalance.toFixed(2)}). Top-up recommended.` 
        : `Sufficient balance ($${walletBalance.toFixed(2)}).`
    };

    // Tab 2: Invoices — consolidate all fee groups billed for the same term/session into one invoice
    const parentGroupedFees = new Map<string, typeof fees>();
    for (const f of fees) {
      const key = `${getConsolidationTermKey(f.term)}__${f.year || new Date(f.createdAt).getFullYear()}`;
      const group = parentGroupedFees.get(key) || [];
      group.push(f);
      parentGroupedFees.set(key, group);
    }

    const formattedInvoices = Array.from(parentGroupedFees.values()).map(group => {
      // Sort newest first so latest invoice number / due date takes precedence
      const sortedGroup = [...group].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      const primary = sortedGroup[0];

      let totalAmount = 0;
      let totalPaid = 0;
      let extractedDocNo: string | null = null;
      const items: Array<{ id: string; name: string; description: string; amount: number; paid: number; balance: number }> = [];

      // List fee groups in chronological or logical order
      const chronological = [...group].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      for (const f of chronological) {
        const netAmt = Math.max(0, Math.round(((f.amount || 0) - (f.discount || 0)) * 100) / 100);
        const fPaid = Math.round((f.paid || 0) * 100) / 100;
        totalAmount = Math.round((totalAmount + netAmt) * 100) / 100;
        totalPaid = Math.round((totalPaid + fPaid) * 100) / 100;

        const docMatch = f.description?.match(/^\[(INV-[^\]]+)\]/i);
        if (docMatch) {
          extractedDocNo = docMatch[1].toUpperCase();
        }

        if (f.lineItems && f.lineItems.length > 0) {
          const lineTotal = f.lineItems.reduce((s, li) => s + (li.amount || 0), 0) || 1;
          let remPaid = fPaid;
          f.lineItems.forEach((li, idx) => {
            const liAmt = Math.round((li.amount || 0) * 100) / 100;
            const liPaid = idx === f.lineItems.length - 1
              ? Math.max(0, Math.round(remPaid * 100) / 100)
              : Math.min(liAmt, Math.round(((liAmt / lineTotal) * fPaid) * 100) / 100);
            remPaid -= liPaid;
            items.push({
              id: li.id,
              name: li.item.trim(),
              description: li.item.trim(),
              amount: liAmt,
              paid: liPaid,
              balance: Math.max(0, Math.round((liAmt - liPaid) * 100) / 100)
            });
          });
        } else {
          const cleanDesc = (f.description || '').replace(/^\[INV-[^\]]+\]\s*/i, '').trim();
          const itemName = (f.feeGroup?.name || cleanDesc || `${f.term} School Fees`).trim();
          items.push({
            id: f.id,
            name: itemName,
            description: cleanDesc || itemName,
            amount: netAmt,
            paid: fPaid,
            balance: Math.max(0, Math.round((netAmt - fPaid) * 100) / 100)
          });
        }
      }

      const bal = Math.max(0, Math.round((totalAmount - totalPaid) * 100) / 100);
      // Use earliest unpaid due date if any item is overdue, else primary due date
      const earliestUnpaidDue = group
        .filter(gf => (gf.amount - (gf.discount || 0) - (gf.paid || 0)) > 0 && gf.dueDate)
        .map(gf => new Date(gf.dueDate))
        .sort((a, b) => a.getTime() - b.getTime())[0] || new Date(primary.dueDate);

      let status = primary.status;
      if (bal <= 0) status = 'paid';
      else if (totalPaid > 0) status = 'partial';
      else if (earliestUnpaidDue && earliestUnpaidDue < now) status = 'overdue';
      else status = 'unpaid';

      const invoiceNumber = extractedDocNo || `INV-${primary.id.slice(-6).toUpperCase()}`;
      const description = items.length > 1
        ? `${primary.term} ${primary.year} Consolidated Fee Invoice (${items.length} Fee Groups)`
        : (items[0]?.description || primary.description || `${primary.term} School Fees`);

      return {
        id: primary.id,
        invoiceNumber,
        description,
        amount: totalAmount,
        paid: totalPaid,
        balance: bal,
        dueDate: primary.dueDate,
        status,
        term: primary.term,
        year: primary.year,
        createdAt: primary.createdAt,
        items
      };
    }).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const mappedStudentInvoices = studentInvoices.map(inv => {
      const paid = inv.allocations.reduce((sum, al) => sum + al.allocatedAmount, 0);
      const bal = Math.max(0, Math.round((inv.totalAmount - paid) * 100) / 100);
      let status = inv.status;
      if (bal <= 0) status = 'paid';
      else if (paid > 0) status = 'partial';
      else if (inv.dueDate && new Date(inv.dueDate) < now) status = 'overdue';
      else status = 'unpaid';

      const invItems = (inv.items || []).map((it: any) => ({
        id: it.id,
        name: (it.description || inv.sourceModule || 'Fee Item').trim(),
        description: (it.description || inv.sourceModule || 'Fee Item').trim(),
        amount: Math.round((it.totalAmount || 0) * 100) / 100,
        paid: 0,
        balance: Math.round((it.totalAmount || 0) * 100) / 100
      }));

      return {
        id: inv.id,
        invoiceNumber: inv.invoiceNumber || `INV-${inv.id.slice(-6).toUpperCase()}`,
        description: invItems.length > 1
          ? `${inv.term || 'Term 1'} ${inv.year || 2026} Consolidated Fee Invoice (${invItems.length} Fee Groups)`
          : (invItems[0]?.description || `${inv.term || 'Term 1'} ${inv.sourceModule ? inv.sourceModule.toUpperCase() : 'Tuition'} Fees`),
        amount: inv.totalAmount,
        paid,
        balance: bal,
        dueDate: inv.dueDate,
        status,
        term: inv.term || 'Term 1',
        year: inv.year || 2026,
        createdAt: inv.createdAt,
        items: invItems
      };
    });

    const allInvoices = [...formattedInvoices, ...mappedStudentInvoices].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    // Tab 2: Receipts (sorted newest first)
    const formattedReceipts = payments.map(p => ({
      id: p.id,
      receiptNumber: p.reference || `RCP-${p.id.slice(-6).toUpperCase()}`,
      date: p.date,
      amount: p.amount,
      paymentMode: p.paymentMode,
      description: p.fee?.description || 'School Fee Payment',
      status: p.status === 'Pending' ? 'Pending Verification' : 'Verified',
      isPending: p.status === 'Pending',
      createdAt: p.createdAt
    })).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const mappedReceipts = receipts.map(r => ({
      id: r.id,
      receiptNumber: r.receiptNumber || `RCP-${r.id.slice(-6).toUpperCase()}`,
      date: r.createdAt.toISOString(),
      amount: r.amount,
      paymentMode: r.paymentMethod || 'Official School Receipt',
      description: 'Official Fee Receipt',
      status: 'Verified',
      isPending: false,
      createdAt: r.createdAt.toISOString()
    }));

    const allReceipts = [...formattedReceipts, ...mappedReceipts].sort((a, b) => new Date(b.date || b.createdAt).getTime() - new Date(a.date || a.createdAt).getTime());

    // Tab 3: Full Statement (Student Ledger — synchronized with consolidated invoices & receipts)
    const rawStatementEvents: Array<{
      id: string;
      date: Date | string;
      description: string;
      invoiceNumber?: string;
      items?: Array<{ id?: string; name: string; amount: number }>;
      debit: number;
      credit: number;
    }> = [
      ...allInvoices.map(inv => ({
        id: `stmt-inv-${inv.id}`,
        date: inv.createdAt,
        invoiceNumber: inv.invoiceNumber,
        description: `Invoice [${inv.invoiceNumber}]: ${inv.description}`,
        items: (inv.items || []).map((it: any) => ({
          id: it.id,
          name: it.name,
          amount: it.amount
        })),
        debit: Math.round((inv.amount || 0) * 100) / 100,
        credit: 0
      })),
      ...allReceipts
        .filter(rcp => !rcp.isPending)
        .map(rcp => ({
          id: `stmt-rcp-${rcp.id}`,
          date: rcp.date || rcp.createdAt,
          description: `Payment Received [${rcp.receiptNumber}] — ${rcp.paymentMode}`,
          debit: 0,
          credit: Math.round((rcp.amount || 0) * 100) / 100
        }))
    ].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    let running = 0;
    const statementEntries = rawStatementEvents.map((entry, idx) => {
      running = Math.round((running + entry.debit - entry.credit) * 100) / 100;
      return {
        id: entry.id || `stmt-${idx}`,
        date: entry.date,
        invoiceNumber: entry.invoiceNumber,
        description: entry.description,
        items: entry.items,
        debit: entry.debit,
        credit: entry.credit,
        runningBalance: running
      };
    });

    // Tab 4: Conditional Payment Plan
    let activePaymentPlanData: any = null;

    if (paymentPlan) {
      const planAmount = paymentPlan.totalAmount;
      const totalPaidOnPlan = paymentPlan.installments.filter(i => i.status === 'PAID').reduce((sum, i) => sum + i.amount, 0);
      const progressPct = Math.min(100, Math.round((totalPaidOnPlan / planAmount) * 100));

      activePaymentPlanData = {
        id: paymentPlan.id,
        status: paymentPlan.status,
        amount: planAmount,
        dueDate: paymentPlan.installments.length ? paymentPlan.installments[paymentPlan.installments.length - 1].dueDate : new Date(),
        notes: '',
        createdAt: paymentPlan.createdAt,
        progressPct,
        totalPaidOnPlan,
        milestones: paymentPlan.installments.map((inst, idx) => ({
          id: inst.id,
          title: `Installment ${idx + 1}`,
          amount: inst.amount,
          dueDate: new Date(inst.dueDate).toISOString(),
          status: inst.status,
          paidDate: inst.status === 'PAID' ? new Date(inst.updatedAt).toISOString() : null
        }))
      };
    }

    res.json({
      student: {
        id: student.id,
        name: student.name,
        studentId: student.studentId,
        className: student.class?.name || 'Class Unassigned',
        schoolName: student.school.name,
        schoolCode: student.school.code,
        schoolLogo: (student.school.branding as any)?.logo || (student.school as any).logo || null,
        schoolAddress: schoolSetting?.address || student.school.address || 'P.O. Box 42, Bulawayo, Zimbabwe',
        schoolPhone: schoolSetting?.phone || student.school.phone || '+263 292 123456',
        schoolEmail: schoolSetting?.systemEmail || student.school.email || 'bursar@school.ac.zw',
        schoolMotto: (student.school.branding as any)?.motto || 'Nurturing minds, building character, and inspiring excellence.',
        primaryColor: (student.school.branding as any)?.primaryColor || schoolSetting?.themeColour || '#1e3a8a',
        bursarName: schoolSettings.bursarName || 'Office of the School Bursar'
      },
      currency,
      currencySymbol,
      altCurrency,
      altCurrencySymbol,
      exchangeRate,
      bankingDetails,
      totals: {
        totalBilled,
        totalPaid,
        totalBalanceDue,
        zigBalanceDue
      },
      dueDateWarning: {
        severity: dueDateSeverity,
        text: dueDateWarningText,
        earliestDueDate,
        daysRemaining
      },
      categories: categoriesList,
      tuckshopCrossReference,
      invoices: allInvoices,
      receipts: allReceipts,
      statement: statementEntries,
      activePaymentPlan: activePaymentPlanData
    });
  } catch (error: any) {
    console.error('Parent fee summary error:', error);
    res.status(500).json({ error: 'Failed to retrieve fees and financial overview' });
  }
});

/**
 * @route   POST /api/fees/upload-proof
 * @desc    [PARENT] Upload Proof of Payment for Bursar reconciliation
 *          Creates pending payment record (does NOT mutate balance until approved)
 */
router.post('/upload-proof', requireAuth, upload.single('document'), async (req: AuthRequest, res: Response) => {
  try {
    const { studentId, amount, paymentMode, reference, notes } = req.body;

    if (!studentId || !amount) {
      return res.status(400).json({ error: 'Student ID and payment amount are required' });
    }

    const parsedAmount = Math.round(parseFloat(amount) * 100) / 100;
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({ error: 'Please enter a valid positive payment amount' });
    }

    // Authorization guard
    if (req.user?.role === 'PARENT') {
      const parent = await prisma.parent.findUnique({ where: { userId: req.user.id } });
      if (!parent) return res.status(403).json({ error: 'Parent record not found' });
      const link = await prisma.parentStudent.findFirst({
        where: { parentId: parent.id, studentId, status: { in: ['APPROVED', 'PENDING'] } }
      });
      if (!link) return res.status(403).json({ error: 'You are not authorized for this student' });
    }

    const student = await prisma.student.findUnique({
      where: { id: studentId },
      select: { schoolId: true, name: true }
    });
    if (!student?.schoolId) return res.status(404).json({ error: 'Student not found' });

    // Create a pending StudentPayment record
    // Non-negotiable: does NOT alter fee balance or post double-entry ledger entries!
    const pendingPayment = await prisma.studentPayment.create({
      data: {
        studentId,
        schoolId: student.schoolId,
        amount: parsedAmount,
        paymentMode: paymentMode || 'Bank Transfer Proof',
        reference: reference || `POP-${Date.now().toString().slice(-6)}`,
        status: 'Pending',
        date: new Date()
      }
    });

    await logAction(req, 'UPLOAD_PROOF_OF_PAYMENT', 'StudentPayment', pendingPayment.id, {
      studentId,
      amount: parsedAmount,
      reference,
      notes
    });

    res.json({
      success: true,
      message: 'Proof of payment submitted successfully! The Bursar will verify and reconcile your transaction.',
      payment: pendingPayment
    });
  } catch (error: any) {
    console.error('Proof upload error:', error);
    res.status(500).json({ error: 'Failed to process proof of payment submission' });
  }
});

/**
 * @route   POST /api/fees/defaulters/broadcast-sms
 * @desc    [BURSAR/ADMIN] Broadcast SMS reminders to debtors / defaulters
 */
router.post('/defaulters/broadcast-sms', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { defaulterIds, defaulters: defaultersList, customMessage } = req.body;

    const requestedIds: string[] = Array.isArray(defaulterIds)
      ? defaulterIds
      : Array.isArray(defaultersList)
        ? defaultersList.map((d: any) => d.studentId || d.id)
        : [];

    if (requestedIds.length === 0) {
      return res.status(400).json({ error: 'Please provide at least one defaulter account' });
    }

    const [school, matchedStudents] = await Promise.all([
      prisma.school.findUnique({ where: { id: schoolId }, select: { name: true, type: true, schoolType: true } }),
      prisma.student.findMany({
        where: {
          schoolId,
          OR: [
            { id: { in: requestedIds } },
            { studentId: { in: requestedIds } }
          ]
        },
        include: {
          class: { select: { name: true } },
          user: { select: { email: true, phone: true } },
          parents: {
            include: { parent: { include: { user: { select: { name: true, email: true, phone: true } } } } }
          }
        }
      })
    ]);

    const schoolName = school?.name || 'School';
    const rawSchoolType = `${school?.schoolType || ''} ${school?.type || ''}`.toLowerCase();
    const isTertiary =
      rawSchoolType.includes('tertiary') ||
      rawSchoolType.includes('university') ||
      rawSchoolType.includes('college') ||
      rawSchoolType.includes('short course');

    let dispatchedCount = 0;
    let skippedNoContact = 0;
    const channelTotals = { email: 0, whatsapp: 0, sms: 0 };

    for (const student of matchedStudents) {
      const primaryParent = student.parents?.[0]?.parent;
      // Tertiary: students are adults -> send directly to student only.
      // ECD / Primary / Secondary: send strictly to linked Parent/Guardian only (never to minors).
      const recipientName = isTertiary ? student.name : (primaryParent?.user?.name || 'Parent/Guardian');
      const recipientPhone = isTertiary
        ? (student.phone || student.user?.phone || null)
        : (primaryParent?.phone || primaryParent?.user?.phone || null);
      const recipientEmail = isTertiary
        ? (student.email || student.user?.email || null)
        : (primaryParent?.user?.email || null);

      if (!recipientEmail && !recipientPhone) {
        skippedNoContact++;
        continue;
      }

      const className = student.class?.name || 'Enrolled';
      const amountVal = defaultersList?.find((d: any) => d.studentId === student.studentId || d.studentId === student.id)?.balance;
      const amountFormatted = amountVal !== undefined && amountVal !== null ? Number(amountVal).toFixed(2) : 'overdue';
      const dueDateLabel = new Date().toLocaleDateString();

      try {
        const resChannels = await NotificationService.dispatchWithCostLadder({
          schoolId,
          senderId: req.user!.id,
          studentId: student.id,
          recipientEmail,
          recipientPhone,
          whatsappOptIn: true,
          emailSubject: `${schoolName} - Fee Reminder & Letter of Demand for ${student.name}`,
          emailBody: customMessage || `Dear ${recipientName},\n\nThis is a reminder that tuition/fees for ${student.name} (${className}) have an outstanding balance of $${amountFormatted}.\n\nPlease find attached the formal Letter of Demand PDF with the fee breakdown. Kindly settle via EcoCash, Bank Transfer, or at the Bursar's Office and view your full statement on the ${isTertiary ? 'Student' : 'Parent'} Portal.\n\n${schoolName}`,
          emailMeta: {
            attachLetterOfDemand: true,
            recipientName,
            fallbackBalance: amountFormatted
          },
          whatsappTemplate: 'fee_reminder',
          whatsappVariables: [recipientName, student.name, amountFormatted, dueDateLabel, className],
          smsFallbackText: `${schoolName}: Dear ${recipientName}, ${student.name} balance $${amountFormatted} overdue. View portal or call office.`
        });

        if (resChannels.email) channelTotals.email++;
        if (resChannels.whatsapp) channelTotals.whatsapp++;
        if (resChannels.sms) channelTotals.sms++;

        await prisma.feeReminderLog.create({
          data: {
            studentId: student.id,
            schoolId,
            source: resChannels.whatsapp ? 'DEBTORS_COST_LADDER_WA' : resChannels.email ? 'DEBTORS_COST_LADDER_EMAIL' : 'DEBTORS_AGING_SMS',
            status: 'QUEUED',
            lastAttempt: new Date()
          }
        });

        dispatchedCount++;
      } catch (enqueueErr) {
        console.error(`Failed to dispatch reminder for student ${student.id}:`, enqueueErr);
      }
    }

    await logAction(req, 'BROADCAST_DEBTOR_REMINDERS', 'NotificationQueue', schoolId, {
      requestedCount: requestedIds.length,
      matchedCount: matchedStudents.length,
      dispatchedCount,
      channelTotals
    });

    res.json({
      success: true,
      dispatchedCount,
      skippedNoContact,
      targetAudience: isTertiary ? 'Students (Tertiary)' : 'Parents/Guardians Only',
      totalRequested: requestedIds.length,
      channels: channelTotals,
      message: `Dispatched to ${isTertiary ? 'Students' : 'Parents'} via Cost Ladder (${channelTotals.email} Email, ${channelTotals.whatsapp} WhatsApp, ${channelTotals.sms} SMS fallback${skippedNoContact > 0 ? `; ${skippedNoContact} skipped with no ${isTertiary ? 'student' : 'parent'} contact` : ''}).`
    });
  } catch (error: any) {
    console.error('Defaulter reminder broadcast error:', error);
    res.status(500).json({ error: 'Failed to broadcast debtor reminders' });
  }
});

export default router;

