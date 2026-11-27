import { Router, Response } from 'express';
import prisma from '../lib/prisma';
import { requireAuth, requireRole, AuthRequest } from '../middleware/auth';
import { logAction } from '../utils/audit';
import { validate } from '../middleware/validation';
import { ProcurementService } from '../services/procurement.service';
import { LedgerService } from '../services/ledger.service';
import { getAccountId } from '../../prisma/seeders/coa.seeder';
import {
  CreatePurchaseOrderSchema,
  ApprovePurchaseOrderSchema,
  CreateGRNSchema,
  CreateSupplierInvoiceSchema
} from '../schemas/procurement.schema';

const router = Router();

/**
 * @route   GET /api/procurement/requisitions
 * @desc    Get requisitions based on role (Self for Staff, Dept for HOD, All for Admin/Bursar)
 */
router.get('/requisitions', requireAuth, async (req: AuthRequest, res: Response) => {
  const user = req.user!;
  try {
    let whereClause: any = {};
    if (user.schoolId) {
      whereClause.schoolId = user.schoolId;
    }

    const isProcurementOrBuyer = user.secondaryRoles?.some(r => 
      r?.toLowerCase() === 'procurement officer' || 
      r?.toLowerCase() === 'buyer'
    );

    // Role-based visibility logic
    if (user.role === 'SCHOOL_ADMIN' || user.role === 'SUPER_ADMIN' || user.role === 'BURSAR' || isProcurementOrBuyer) {
      // Sees everything in the school
    } else if (Array.isArray(user.secondaryRoles) && user.secondaryRoles.some((r: string) => ['HOD', 'HEAD OF DEPARTMENT', 'HEAD OF DEPARTMENT (HOD)', 'DEPARTMENT_HEAD'].includes(r.toUpperCase()))) {
      // Find HOD's department
      const teacher = await prisma.teacher.findFirst({ where: { userId: user.id } });
      whereClause = {
        ...(user.schoolId ? { schoolId: user.schoolId } : {}),
        OR: [
          { department: teacher?.department },
          { requesterId: user.id }
        ]
      };
    } else if (user.role === 'ANCILLARY') {
      // Matron / Boarding staff: see requests for hostels they warden, or where they are assigned HOD, or their own
      const hostelsManaged = await prisma.hostel.findMany({
        where: { ...(user.schoolId ? { schoolId: user.schoolId } : {}), wardenUserId: user.id },
        select: { id: true }
      });
      const hostelIds = hostelsManaged.map(h => h.id);

      whereClause = {
        ...(user.schoolId ? { schoolId: user.schoolId } : {}),
        OR: [
          { requesterId: user.id },
          { hodId: user.id },
          ...(hostelIds.length > 0 ? [{ hostelReqId: { in: hostelIds } }] : []),
          { requesterRole: 'STUDENT_LEADER' }
        ]
      };
    } else if (user.role === 'STUDENT') {
      // STUDENT LEADER: Find student record and enforce active leadership
      const student = await prisma.student.findFirst({
        where: { userId: user.id, ...(user.schoolId ? { schoolId: user.schoolId } : {}) }
      });
      if (!student) {
        return res.status(403).json({ error: 'Student record not found' });
      }
      const activeAssignment = await prisma.leadershipAssignment.findFirst({
        where: { studentId: student.id, ...(user.schoolId ? { schoolId: user.schoolId } : {}), isActive: true }
      });
      if (!activeAssignment) {
        return res.status(403).json({ error: 'Access denied: Active student leadership assignment required' });
      }
      whereClause = {
        ...(user.schoolId ? { schoolId: user.schoolId } : {}),
        requestedByStudentId: student.id
      };
    } else {
      // STAFF/TEACHER: Only see their own requests
      whereClause.requesterId = user.id;
    }

    // Optional query param filters
    if (req.query.requesterRole) {
      whereClause.requesterRole = String(req.query.requesterRole);
    }
    if (req.query.status) {
      whereClause.status = String(req.query.status);
    }
    if (req.query.hostelId) {
      whereClause.hostelReqId = String(req.query.hostelId);
    }

    const includeClause: any = {
      requester: { select: { id: true, name: true, role: true } },
      requestedByStudent: { select: { id: true, name: true, studentId: true } },
      hostelReq: { select: { id: true, name: true } },
      hod: { select: { id: true, name: true } },
      department: { select: { id: true, name: true } },
      bursar: { select: { name: true } },
      admin: { select: { name: true } },
      matronApprovedBy: { select: { id: true, name: true } },
      issuedBy: { select: { id: true, name: true } }
    };
    if (user.role !== 'STUDENT') {
      includeClause.purchaseOrder = true;
    }

    const requisitions = await prisma.requisition.findMany({
      where: whereClause,
      include: includeClause,
      orderBy: { createdAt: 'desc' }
    });

    // Student Serializer: strictly sanitize out all financial data
    if (user.role === 'STUDENT') {
      const sanitized = requisitions.map(r => ({
        id: r.id,
        refNumber: r.refNumber,
        title: r.title,
        status: r.status,
        requesterRole: r.requesterRole,
        items: r.items,
        hostelReq: r.hostelReq,
        createdAt: r.createdAt,
        matronApprovedAt: r.matronApprovedAt,
        issuedAt: r.issuedAt,
        receivedAt: r.receivedAt,
        rejectionReason: r.rejectionReason
      }));
      return res.json(sanitized);
    }

    res.json(requisitions);
  } catch (err) {
    console.error('Fetch requisitions error:', err);
    res.status(500).json({ error: 'Failed to fetch requisitions' });
  }
});


/**
 * Synchronizes an approved/funded Requisition with:
 *  1. General Ledger (JournalEntry: DR Fixed Asset / Inventory / Expense, CR Bank/Cash 1010/1020)
 *  2. Asset Register (creates active, valued Asset records when requisition is for Capital Assets / Equipment / Furniture / ICT)
 *  3. Tuckshop / Physical Store Inventory (increments/creates stock items when requisition is for stock/consumables)
 */
export function resolveLineItemAccountingAndTarget(
  item: any,
  fallbackReqType: string,
  fallbackTitle: string,
  deptName: string
): {
  targetType: 'CAPITAL_ASSET' | 'TUCKSHOP_STOCK' | 'STORE_CONSUMABLE';
  debitCoaCode: string;
  assetCategory: string;
  categoryLabel: string;
} {
  const catCode = String(item?.category || item?.itemCategory || '').toUpperCase().trim();
  const itemText = `${catCode} ${item?.name || item?.itemName || ''} ${fallbackReqType} ${fallbackTitle} ${deptName}`.toLowerCase();

  // Explicit per-item category codes from the Requisition Line Item dropdown
  if (catCode === 'ASSET_FURNITURE') {
    return { targetType: 'CAPITAL_ASSET', debitCoaCode: '1530', assetCategory: 'Furniture', categoryLabel: 'Asset: Furniture & Fixtures (GL 1530)' };
  }
  if (catCode === 'ASSET_ICT') {
    return { targetType: 'CAPITAL_ASSET', debitCoaCode: '1540', assetCategory: 'ICT & Electronics', categoryLabel: 'Asset: IT & Computers (GL 1540)' };
  }
  if (catCode === 'ASSET_LAB') {
    return { targetType: 'CAPITAL_ASSET', debitCoaCode: '1550', assetCategory: 'Lab Equipment', categoryLabel: 'Asset: Lab & Science Equipment (GL 1550)' };
  }
  if (catCode === 'ASSET_MACHINERY') {
    return { targetType: 'CAPITAL_ASSET', debitCoaCode: '1560', assetCategory: 'Machinery & Plant', categoryLabel: 'Asset: Machinery & Vehicles (GL 1560)' };
  }
  if (catCode === 'STOCK_TUCKSHOP') {
    return { targetType: 'TUCKSHOP_STOCK', debitCoaCode: '1200', assetCategory: 'Tuckshop Stock', categoryLabel: 'Tuckshop Resale Stock (GL 1200)' };
  }
  if (catCode === 'STOCK_UNIFORMS') {
    return { targetType: 'STORE_CONSUMABLE', debitCoaCode: '1201', assetCategory: 'Uniforms Stock', categoryLabel: 'Uniforms & Apparel Stock (GL 1201)' };
  }
  if (catCode === 'EXP_STATIONERY') {
    return { targetType: 'STORE_CONSUMABLE', debitCoaCode: '5062', assetCategory: 'Stationery', categoryLabel: 'Stationery & Classroom Supplies (GL 5062)' };
  }
  if (catCode === 'EXP_BOOKS') {
    return { targetType: 'STORE_CONSUMABLE', debitCoaCode: '5061', assetCategory: 'Books', categoryLabel: 'Books & Learning Resources (GL 5061)' };
  }
  if (catCode === 'EXP_MAINTENANCE') {
    return { targetType: 'STORE_CONSUMABLE', debitCoaCode: '5044', assetCategory: 'Maintenance', categoryLabel: 'Maintenance, Plumbing & Electrical (GL 5044)' };
  }
  if (catCode === 'EXP_BOARDING') {
    return { targetType: 'STORE_CONSUMABLE', debitCoaCode: '5032', assetCategory: 'Boarding & Cleaning', categoryLabel: 'Boarding & Cleaning Supplies (GL 5032)' };
  }
  if (catCode === 'EXP_KITCHEN') {
    return { targetType: 'STORE_CONSUMABLE', debitCoaCode: '5030', assetCategory: 'Kitchen & Food', categoryLabel: 'Kitchen & Dining Provisions (GL 5030)' };
  }
  if (catCode === 'EXP_ADMIN') {
    return { targetType: 'STORE_CONSUMABLE', debitCoaCode: '5090', assetCategory: 'General Admin', categoryLabel: 'General Office & Admin (GL 5090)' };
  }

  // Fallback intelligent classification by item name / requisition type
  const isCapitalAsset =
    itemText.includes('capital') ||
    itemText.includes('asset') ||
    itemText.includes('hardware') ||
    itemText.includes('furniture') ||
    itemText.includes('laboratory equipment') ||
    /\b(chair|desk|table|computer|laptop|printer|projector|server|furniture|cabinet|bed|generator|borehole|vehicle|bus|microscope)\b/i.test(item?.name || '');

  if (isCapitalAsset) {
    if (/\b(computer|laptop|printer|projector|server|ict|it |router|network)\b/i.test(itemText)) {
      return { targetType: 'CAPITAL_ASSET', debitCoaCode: '1540', assetCategory: 'ICT & Electronics', categoryLabel: 'Asset: IT & Computers (GL 1540)' };
    }
    if (/\b(lab|science|microscope)\b/i.test(itemText)) {
      return { targetType: 'CAPITAL_ASSET', debitCoaCode: '1550', assetCategory: 'Lab Equipment', categoryLabel: 'Asset: Lab Equipment (GL 1550)' };
    }
    if (/\b(generator|borehole|tractor|pump|vehicle|bus)\b/i.test(itemText)) {
      return { targetType: 'CAPITAL_ASSET', debitCoaCode: '1560', assetCategory: 'Machinery & Plant', categoryLabel: 'Asset: Machinery & Vehicles (GL 1560)' };
    }
    return { targetType: 'CAPITAL_ASSET', debitCoaCode: '1530', assetCategory: 'Furniture', categoryLabel: 'Asset: Furniture & Fixtures (GL 1530)' };
  }

  if (itemText.includes('tuckshop') || itemText.includes('canteen')) {
    return { targetType: 'TUCKSHOP_STOCK', debitCoaCode: '1200', assetCategory: 'Tuckshop Stock', categoryLabel: 'Tuckshop Resale Stock (GL 1200)' };
  }
  if (itemText.includes('maintenance') || itemText.includes('repair') || itemText.includes('electrical') || itemText.includes('plumbing') || itemText.includes('bulb') || itemText.includes('tube')) {
    return { targetType: 'STORE_CONSUMABLE', debitCoaCode: '5044', assetCategory: 'Maintenance', categoryLabel: 'Maintenance & Repairs (GL 5044)' };
  }
  if (itemText.includes('book') || itemText.includes('library')) {
    return { targetType: 'STORE_CONSUMABLE', debitCoaCode: '5061', assetCategory: 'Books', categoryLabel: 'Books & Learning Resources (GL 5061)' };
  }
  if (itemText.includes('stationery') || itemText.includes('classroom') || itemText.includes('paper') || itemText.includes('marker') || itemText.includes('chalk')) {
    return { targetType: 'STORE_CONSUMABLE', debitCoaCode: '5062', assetCategory: 'Stationery', categoryLabel: 'Stationery & Classroom (GL 5062)' };
  }
  if (itemText.includes('cleaning') || itemText.includes('hostel') || itemText.includes('boarding')) {
    return { targetType: 'STORE_CONSUMABLE', debitCoaCode: '5032', assetCategory: 'Boarding & Cleaning', categoryLabel: 'Boarding & Cleaning (GL 5032)' };
  }

  return { targetType: 'STORE_CONSUMABLE', debitCoaCode: '5090', assetCategory: 'General Admin', categoryLabel: 'General Office & Admin (GL 5090)' };
}

export async function syncApprovedRequisitionWithSystem(reqInstance: any, approverUserId: string) {
  const schoolId = reqInstance.schoolId;
  if (!schoolId) return null;

  // Idempotency guard: check if this requisition has already been posted to the General Ledger
  const existingJe = await prisma.journalEntry.findFirst({
    where: {
      schoolId,
      sourceId: reqInstance.id,
      sourceType: { in: ['procurement', 'procurement_requisition', 'asset_acquisition'] },
      isReversed: false
    }
  });
  if (existingJe) return { alreadySynced: true, journalEntryId: existingJe.id };

  const deptObj = reqInstance.departmentId
    ? await prisma.department.findUnique({ where: { id: reqInstance.departmentId } })
    : null;
  const deptName = deptObj?.name || 'General';

  const rawItems = Array.isArray(reqInstance.items)
    ? (reqInstance.items as any[])
    : typeof reqInstance.items === 'string'
    ? (() => { try { return JSON.parse(reqInstance.items); } catch { return []; } })()
    : [];

  const totalAmount = Math.round((Number(reqInstance.estimatedAmount) || rawItems.reduce((s: number, it: any) => s + ((Number(it.quantity || it.qty) || 1) * (Number(it.unitPrice || it.price) || 0)), 0)) * 100) / 100;

  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { code: true }
  });
  const schoolPrefix = school?.code || 'SKL';

  const effectiveItems = rawItems.length > 0
    ? rawItems.map((it: any) => ({
        name: String(it.name || it.itemName || reqInstance.title).trim(),
        quantity: Math.max(1, Number(it.quantity ?? it.qty) || 1),
        unitPrice: Math.max(0, Number(it.unitPrice ?? it.price) || (rawItems.length === 1 && totalAmount > 0 ? totalAmount : 0)),
        category: it.category || it.itemCategory || undefined
      }))
    : [{
        name: String(reqInstance.title || 'Requisition Item').trim(),
        quantity: 1,
        unitPrice: totalAmount,
        category: undefined
      }];

  const createdAssets: any[] = [];
  let tuckshopItemsSynced = 0;
  let storeItemsSynced = 0;
  const debitCodesUsed = new Set<string>();
  const glLines: Array<{ accountId: string; debit?: number; credit?: number; description: string }> = [];

  let existingAssetCount = await prisma.asset.count({ where: { schoolId } });

  // Process EACH line item according to its own individual category
  for (const item of effectiveItems) {
    const resolved = resolveLineItemAccountingAndTarget(
      item,
      String(reqInstance.requisitionType || ''),
      String(reqInstance.title || ''),
      deptName
    );
    debitCodesUsed.add(resolved.debitCoaCode);

    const lineSubtotal = Math.round(item.quantity * item.unitPrice * 100) / 100;

    if (resolved.targetType === 'CAPITAL_ASSET') {
      const unitCount = Math.min(50, Math.max(1, Math.round(item.quantity)));
      const unitCost = item.unitPrice > 0 ? item.unitPrice : (totalAmount / Math.max(1, effectiveItems.length * unitCount));
      for (let i = 0; i < unitCount; i++) {
        existingAssetCount++;
        const assetNumber = `${schoolPrefix}-AST-${String(existingAssetCount).padStart(4, '0')}`;
        const assetName = unitCount > 1 ? `${item.name} (Unit #${i + 1})` : item.name;
        const created = await prisma.asset.create({
          data: {
            assetNumber,
            name: assetName,
            category: resolved.assetCategory,
            quantity: 1,
            location: deptName,
            department: deptName,
            condition: 'good',
            status: 'ACTIVE',
            approvalStatus: 'APPROVED',
            purchaseDate: new Date(),
            purchasePrice: Math.round(unitCost * 100) / 100,
            bookValue: Math.round(unitCost * 100) / 100,
            invoiceNumber: reqInstance.refNumber,
            depreciationRate: 10,
            coaExpenseCode: resolved.debitCoaCode,
            registeredById: reqInstance.requesterId || approverUserId,
            bursarApprovedAt: new Date(),
            bursarApprovedById: approverUserId,
            adminApprovedAt: new Date(),
            adminApprovedById: approverUserId,
            schoolId
          }
        });
        createdAssets.push(created);
      }
    } else if (resolved.targetType === 'TUCKSHOP_STOCK') {
      tuckshopItemsSynced++;
      const existingTuck = await prisma.tuckshopItem.findFirst({
        where: { schoolId, name: { equals: item.name, mode: 'insensitive' } }
      });
      if (existingTuck) {
        await prisma.tuckshopItem.update({
          where: { id: existingTuck.id },
          data: {
            stock: { increment: Math.round(item.quantity) },
            ...(item.unitPrice > 0 ? { price: Math.round(item.unitPrice * 1.25 * 100) / 100 } : {})
          }
        });
      } else {
        const autoCode = `TCK-${Math.floor(100000 + Math.random() * 900000)}`;
        await prisma.tuckshopItem.create({
          data: {
            schoolId,
            name: item.name,
            category: 'Snack',
            price: item.unitPrice > 0 ? Math.round(item.unitPrice * 1.25 * 100) / 100 : 1.0,
            stock: Math.round(item.quantity),
            barcode: autoCode,
            sku: autoCode
          }
        });
      }
    } else {
      storeItemsSynced++;
      const existingProd = await prisma.physicalProduct.findFirst({
        where: { schoolId, name: { equals: item.name, mode: 'insensitive' } }
      });
      if (existingProd) {
        await prisma.physicalProduct.update({
          where: { id: existingProd.id },
          data: {
            quantity: { increment: item.quantity },
            ...(item.unitPrice > 0 ? { price: item.unitPrice } : {})
          }
        });
      } else {
        await prisma.physicalProduct.create({
          data: {
            schoolId,
            name: item.name,
            unit: 'Units',
            quantity: item.quantity,
            price: item.unitPrice
          }
        });
      }
    }

    if (lineSubtotal > 0) {
      const debitAccountId = await getAccountId(schoolId, resolved.debitCoaCode, prisma);
      glLines.push({
        accountId: debitAccountId,
        debit: lineSubtotal,
        description: `↳ ${item.quantity}x ${item.name} [${reqInstance.refNumber}] — ${resolved.categoryLabel}`
      });
    }
  }

  // Fallback if totalAmount > 0 but individual line unit prices weren't itemized
  const sumLineDebits = Math.round(glLines.reduce((s, l) => s + (l.debit || 0), 0) * 100) / 100;
  if (totalAmount > 0 && glLines.length === 0) {
    const firstCode = Array.from(debitCodesUsed)[0] || '5090';
    const debitAccountId = await getAccountId(schoolId, firstCode, prisma);
    glLines.push({
      accountId: debitAccountId,
      debit: totalAmount,
      description: `[${reqInstance.refNumber}] ${reqInstance.title} — ${deptName}`
    });
  }

  const finalCreditTotal = glLines.length > 0 ? Math.round(glLines.reduce((s, l) => s + (l.debit || 0), 0) * 100) / 100 : totalAmount;

  let journalEntry = null;
  if (finalCreditTotal > 0 && glLines.length > 0) {
    const creditAccountId = await getAccountId(schoolId, '1010', prisma); // Bank Account — Main Operations
    const itemSummary = effectiveItems.map((it: any) => `${it.quantity}x ${it.name}`).join(', ');

    journalEntry = await LedgerService.postEntry({
      schoolId,
      date: new Date(),
      description: `Requisition Approved [${reqInstance.refNumber}] — ${reqInstance.title} (${itemSummary})`,
      sourceType: createdAssets.length > 0 && storeItemsSynced === 0 && tuckshopItemsSynced === 0 ? 'asset_acquisition' : 'procurement',
      sourceId: reqInstance.id,
      createdByUserId: approverUserId,
      lines: [
        ...glLines,
        {
          accountId: creditAccountId,
          credit: finalCreditTotal,
          description: `Disbursement for Requisition [${reqInstance.refNumber}] — ${reqInstance.title} (${deptName})`
        }
      ]
    });
  }

  return {
    alreadySynced: false,
    debitCoaCodes: Array.from(debitCodesUsed),
    debitCoaCode: Array.from(debitCodesUsed).join(', '),
    isCapitalAsset: createdAssets.length > 0,
    createdAssetsCount: createdAssets.length,
    tuckshopItemsSynced,
    storeItemsSynced,
    journalEntryId: journalEntry?.id || null
  };
}

const DEFAULT_REQUISITION_TYPES = [
  'Capital Assets & Equipment',
  'Books & Learning Resources',
  'Stationery & Classroom Supplies',
  'Laboratory Equipment & Consumables',
  'IT Hardware & Software',
  'Library Furniture & Fixtures',
  'Maintenance & Repairs',
  'Uniforms & Apparel',
  'Sports & Physical Education',
  'Other'
];

/**
 * @route   GET /api/procurement/requisitions/types
 * @desc    Get configured requisition types
 */
router.get('/requisitions/types', requireAuth, async (req: AuthRequest, res: Response) => {
  res.json(DEFAULT_REQUISITION_TYPES);
});

/**
 * @route   GET /api/procurement/requisitions/next-number
 * @desc    Get auto-generated next requisition number
 */
router.get('/requisitions/next-number', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const year = new Date().getFullYear();
    const count = await prisma.requisition.count({ where: { schoolId } });
    const nextNumber = `REQ-${year}-${(count + 1).toString().padStart(4, '0')}`;
    res.json({ nextNumber });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate requisition number' });
  }
});

/**
 * @route   POST /api/procurement/requisitions
 * @desc    [STAFF] Create a new requisition (Draft or Submitted to HOD)
 */
router.post('/requisitions', requireAuth, async (req: AuthRequest, res: Response) => {
  const { 
    title, 
    description, 
    estimatedAmount,
    requisitionType,
    priority = 'Medium',
    neededByDate,
    attachmentUrl,
    items,
    status = 'PENDING',
    departmentId: bodyDeptId,
    department: bodyDeptName
  } = req.body;
  const user = req.user!;
  const schoolId = user.schoolId!;

  try {
    const year = new Date().getFullYear();
    const count = await prisma.requisition.count({ where: { schoolId } });
    const refNumber = `REQ-${year}-${(count + 1).toString().padStart(4, '0')}`;

    // Find user and resolve department
    const dbUser = await prisma.user.findFirst({ 
      where: { id: user.id },
      include: { dept: true }
    });

    let departmentId = dbUser?.departmentId || null;
    let hodId = dbUser?.dept?.headId || null;

    if (bodyDeptId) {
      const explicitDept = await prisma.department.findFirst({
        where: { id: String(bodyDeptId), schoolId }
      });
      if (explicitDept) {
        departmentId = explicitDept.id;
        hodId = explicitDept.headId || hodId;
      }
    } else if (bodyDeptName && typeof bodyDeptName === 'string') {
      const trimmedName = bodyDeptName.trim();
      let matchedDept = await prisma.department.findFirst({
        where: {
          schoolId,
          name: { equals: trimmedName, mode: 'insensitive' }
        }
      });

      // If user is from Maintenance and department doesn't exist yet, auto-create it or link
      if (!matchedDept && (trimmedName.toLowerCase().includes('maintenance') || trimmedName.toLowerCase().includes('facility'))) {
        try {
          matchedDept = await prisma.department.create({
            data: {
              name: trimmedName,
              code: 'MAINT',
              schoolId,
              headId: user.id
            }
          });
        } catch {
          // Fallback if duplicate code or constraint
          matchedDept = await prisma.department.findFirst({ where: { schoolId } });
        }
      }

      if (matchedDept) {
        departmentId = matchedDept.id;
        hodId = matchedDept.headId || hodId;
      }
    }

    const requisition = await prisma.requisition.create({
      data: {
        refNumber,
        title,
        description,
        estimatedAmount: parseFloat(String(estimatedAmount || 0)),
        requisitionType: requisitionType || 'Books & Learning Resources',
        priority: priority || 'Medium',
        neededByDate: neededByDate ? new Date(neededByDate) : null,
        attachmentUrl: attachmentUrl || null,
        items: items || null,
        status: status === 'DRAFT' ? 'DRAFT' : 'PENDING',
        departmentId,
        hodId,
        requesterId: user.id,
        schoolId
      },
      include: {
        department: true,
        requester: { select: { id: true, name: true, role: true } }
      }
    });

    await logAction(req, 'CREATE_REQUISITION', 'Requisition', requisition.id, { 
      refNumber, 
      title, 
      amount: estimatedAmount, 
      status: requisition.status 
    });
    res.status(201).json(requisition);
  } catch (err) {
    console.error('Create requisition error:', err);
    res.status(500).json({ error: 'Failed to raise requisition' });
  }
});

/**
 * @route   PATCH /api/procurement/requisitions/:id
 * @desc    Update a requisition (e.g. edit draft or submit draft to HOD)
 */
router.patch('/requisitions/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const user = req.user!;
  const {
    title,
    description,
    estimatedAmount,
    requisitionType,
    priority,
    neededByDate,
    attachmentUrl,
    items,
    status
  } = req.body;

  try {
    const existing = await prisma.requisition.findFirst({
      where: { id: String(id), schoolId: user.schoolId! }
    });
    if (!existing) {
      return res.status(404).json({ error: 'Requisition not found' });
    }

    // Only requester or admin/HOD can edit if it's draft or pending
    if (existing.requesterId !== user.id && user.role !== 'SCHOOL_ADMIN') {
      return res.status(403).json({ error: 'Not authorized to edit this requisition' });
    }

    const data: any = {};
    if (title !== undefined) data.title = title;
    if (description !== undefined) data.description = description;
    if (estimatedAmount !== undefined) data.estimatedAmount = parseFloat(String(estimatedAmount));
    if (requisitionType !== undefined) data.requisitionType = requisitionType;
    if (priority !== undefined) data.priority = priority;
    if (neededByDate !== undefined) data.neededByDate = neededByDate ? new Date(neededByDate) : null;
    if (attachmentUrl !== undefined) data.attachmentUrl = attachmentUrl;
    if (items !== undefined) data.items = items;
    if (status !== undefined) data.status = status;

    const updated = await prisma.requisition.update({
      where: { id: String(id) },
      data,
      include: {
        department: true,
        requester: { select: { id: true, name: true, role: true } }
      }
    });

    await logAction(req, 'UPDATE_REQUISITION', 'Requisition', updated.id, { title: updated.title, status: updated.status });
    res.json(updated);
  } catch (err) {
    console.error('Update requisition error:', err);
    res.status(500).json({ error: 'Failed to update requisition' });
  }
});

/**
 * @route   PATCH /api/procurement/requisitions/:id/approve
 * @desc    [HOD/BURSAR/ADMIN] Progress requisition through approval stages
 */
router.patch('/requisitions/:id/approve', requireAuth, async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const { action } = req.body; // 'APPROVE' or 'REJECT'
  const user = req.user!;

  try {
    const reqInstance = await prisma.requisition.findFirst({ where: { id: id as string } });
    if (!reqInstance || reqInstance.schoolId !== user.schoolId) {
      return res.status(404).json({ error: 'Requisition not found' });
    }

    if (action === 'REJECT') {
      const updated = await prisma.requisition.update({
        where: { id: id as string },
        data: { 
          status: 'REJECTED',
          rejectionReason: req.body.reason || 'Declined'
        }
      });
      await logAction(req, 'REJECT_REQUISITION', 'Requisition', String(id), { previousStatus: reqInstance.status, reason: req.body.reason });
      return res.json(updated);
    }

    let nextStatus = reqInstance.status;
    const updateData: any = {};

    // 0. MATRON APPROVAL for Student Leader requests (PENDING_HOD_BOARDING -> PENDING_ADMIN)
    if (reqInstance.status === 'PENDING_HOD_BOARDING') {
      const isMatronOrAdmin = user.role === 'SCHOOL_ADMIN' || user.role === 'SUPER_ADMIN' || user.role === 'ANCILLARY' || reqInstance.hodId === user.id;
      if (isMatronOrAdmin) {
        nextStatus = 'PENDING_ADMIN';
        updateData.matronApprovedById = user.id;
        updateData.matronApprovedAt = new Date();
      } else {
        return res.status(403).json({ error: 'Requires approval from the Boarding Matron / Warden' });
      }
    }
    // 0b. ADMIN APPROVAL for Student Leader requests (PENDING_ADMIN -> PENDING_BURSAR)
    else if (reqInstance.status === 'PENDING_ADMIN') {
      if (user.role === 'SCHOOL_ADMIN' || user.role === 'SUPER_ADMIN') {
        nextStatus = 'PENDING_BURSAR';
        updateData.adminId = user.id;
      } else {
        return res.status(403).json({ error: 'Requires School Admin approval' });
      }
    }
    // 0c. BURSAR APPROVAL for Student Leader requests (PENDING_BURSAR -> APPROVED)
    else if (reqInstance.status === 'PENDING_BURSAR') {
      if (user.role === 'BURSAR' || user.role === 'SCHOOL_ADMIN' || user.role === 'SUPER_ADMIN') {
        nextStatus = 'APPROVED';
        updateData.bursarId = user.id;
      } else {
        return res.status(403).json({ error: 'Requires Bursar approval' });
      }
    }
    // 1. HOD APPROVAL (PENDING -> HOD_APPROVED)
    else if (reqInstance.status === 'PENDING') {
      // Check if user is the assigned HOD for this requisition's department, or heads any department
      const isAssignedHOD = reqInstance.hodId === user.id;
      const headedDept = await prisma.department.findFirst({
        where: { headId: user.id, schoolId: user.schoolId }
      });
      const isAnyHOD = Boolean(headedDept);
      const isAuthorized = user.role === 'SCHOOL_ADMIN' || user.role === 'SUPER_ADMIN' || user.role === 'BURSAR' || isAssignedHOD || isAnyHOD;
      
      if (isAuthorized) {
        nextStatus = 'HOD_APPROVED';
        updateData.hodId = user.id; // Record who actually approved it
      } else {
        return res.status(403).json({ error: 'Requires approval from the assigned Department Head or School Administration' });
      }
    } 
    // 2. BURSAR APPROVAL (HOD_APPROVED -> BURSAR_APPROVED)
    else if (reqInstance.status === 'HOD_APPROVED') {
      if (user.role === 'BURSAR' || user.role === 'SCHOOL_ADMIN' || user.role === 'SUPER_ADMIN') {
        nextStatus = 'BURSAR_APPROVED';
        updateData.bursarId = user.id;
      } else {
        return res.status(403).json({ error: 'Requires Bursar approval' });
      }
    } 
    // 3. ADMIN FINAL APPROVAL (BURSAR_APPROVED -> APPROVED)
    else if (reqInstance.status === 'BURSAR_APPROVED') {
      if (user.role === 'SCHOOL_ADMIN' || user.role === 'SUPER_ADMIN') {
        nextStatus = 'APPROVED';
        updateData.adminId = user.id;
      } else {
        return res.status(403).json({ error: 'Requires final Admin approval' });
      }
    } 
    else {
      return res.status(400).json({ error: 'Requisition is already finalized or in another stage' });
    }

    const updated = await prisma.requisition.update({
      where: { id: id as string },
      data: { status: nextStatus, ...updateData },
      include: {
        requester: { select: { name: true } },
        requestedByStudent: { select: { name: true } },
        hostelReq: { select: { name: true } },
        department: true
      }
    });

    let syncResult = null;
    if (nextStatus === 'BURSAR_APPROVED' || nextStatus === 'APPROVED') {
      try {
        syncResult = await syncApprovedRequisitionWithSystem(updated, user.id);
      } catch (syncErr) {
        console.error('Requisition accounting/asset sync error:', syncErr);
      }
    }

    await logAction(req, 'APPROVE_REQUISITION_STAGE', 'Requisition', String(id), { from: reqInstance.status, to: nextStatus, syncResult });
    res.json({ ...updated, syncResult });
  } catch (err) {
    res.status(500).json({ error: 'Approval action failed' });
  }
});

/**
 * @route   POST /api/procurement/requisitions/:id/approve-stage
 * @desc    Alias for advancing approval stages
 */
router.post('/requisitions/:id/approve-stage', requireAuth, async (req: AuthRequest, res: Response) => {
  req.body = { ...req.body, action: 'APPROVE' };
  const { id } = req.params;
  const user = req.user!;

  try {
    const reqInstance = await prisma.requisition.findFirst({ where: { id: id as string } });
    if (!reqInstance || reqInstance.schoolId !== user.schoolId) {
      return res.status(404).json({ error: 'Requisition not found' });
    }

    let nextStatus = reqInstance.status;
    const updateData: any = {};

    if (reqInstance.status === 'PENDING_HOD_BOARDING') {
      const isMatronOrAdmin = user.role === 'SCHOOL_ADMIN' || user.role === 'SUPER_ADMIN' || user.role === 'ANCILLARY' || reqInstance.hodId === user.id;
      if (isMatronOrAdmin) {
        nextStatus = 'PENDING_ADMIN';
        updateData.matronApprovedById = user.id;
        updateData.matronApprovedAt = new Date();
      } else {
        return res.status(403).json({ error: 'Requires approval from the Boarding Matron / Warden' });
      }
    } else if (reqInstance.status === 'PENDING_ADMIN') {
      if (user.role === 'SCHOOL_ADMIN' || user.role === 'SUPER_ADMIN') {
        nextStatus = 'PENDING_BURSAR';
        updateData.adminId = user.id;
      } else {
        return res.status(403).json({ error: 'Requires School Admin approval' });
      }
    } else if (reqInstance.status === 'PENDING_BURSAR') {
      if (user.role === 'BURSAR' || user.role === 'SCHOOL_ADMIN' || user.role === 'SUPER_ADMIN') {
        nextStatus = 'APPROVED';
        updateData.bursarId = user.id;
      } else {
        return res.status(403).json({ error: 'Requires Bursar approval' });
      }
    } else if (reqInstance.status === 'PENDING') {
      const isAssignedHOD = reqInstance.hodId === user.id;
      const headedDept = await prisma.department.findFirst({
        where: { headId: user.id, schoolId: user.schoolId }
      });
      const isAnyHOD = Boolean(headedDept);
      const isAuthorized = user.role === 'SCHOOL_ADMIN' || user.role === 'SUPER_ADMIN' || user.role === 'BURSAR' || isAssignedHOD || isAnyHOD;
      
      if (isAuthorized) {
        nextStatus = 'HOD_APPROVED';
        updateData.hodId = user.id;
      } else {
        return res.status(403).json({ error: 'Requires approval from the assigned Department Head or Administration' });
      }
    } else if (reqInstance.status === 'HOD_APPROVED') {
      if (user.role === 'BURSAR' || user.role === 'SCHOOL_ADMIN' || user.role === 'SUPER_ADMIN') {
        nextStatus = 'BURSAR_APPROVED';
        updateData.bursarId = user.id;
      } else {
        return res.status(403).json({ error: 'Requires Bursar approval' });
      }
    } else if (reqInstance.status === 'BURSAR_APPROVED') {
      if (user.role === 'SCHOOL_ADMIN' || user.role === 'SUPER_ADMIN') {
        nextStatus = 'APPROVED';
        updateData.adminId = user.id;
      } else {
        return res.status(403).json({ error: 'Requires final Admin approval' });
      }
    } else {
      return res.status(400).json({ error: 'Requisition is already finalized or in another stage' });
    }

    const updated = await prisma.requisition.update({
      where: { id: id as string },
      data: { status: nextStatus, ...updateData },
      include: {
        requester: { select: { name: true } },
        requestedByStudent: { select: { name: true } },
        hostelReq: { select: { name: true } },
        department: true
      }
    });

    let syncResult = null;
    if (nextStatus === 'BURSAR_APPROVED' || nextStatus === 'APPROVED') {
      try {
        syncResult = await syncApprovedRequisitionWithSystem(updated, user.id);
      } catch (syncErr) {
        console.error('Requisition accounting/asset sync error:', syncErr);
      }
    }

    await logAction(req, 'APPROVE_REQUISITION_STAGE', 'Requisition', String(id), { from: reqInstance.status, to: nextStatus, syncResult });
    res.json({ ...updated, syncResult });
  } catch (err) {
    res.status(500).json({ error: 'Approval action failed' });
  }
});

/**
 * @route   POST /api/procurement/requisitions/:id/matron-approve
 * @desc    [MATRON] Approve student leader cleaning supplies request
 */
router.post('/requisitions/:id/matron-approve', requireAuth, async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const user = req.user!;

  try {
    const requisition = await prisma.requisition.findFirst({
      where: { id: String(id), schoolId: user.schoolId! }
    });

    if (!requisition) {
      return res.status(404).json({ error: 'Requisition not found' });
    }

    if (requisition.status !== 'PENDING_HOD_BOARDING') {
      return res.status(400).json({ error: `Cannot approve request with status: ${requisition.status}` });
    }

    const updated = await prisma.requisition.update({
      where: { id: String(id) },
      data: {
        status: 'PENDING_ADMIN',
        matronApprovedAt: new Date(),
        matronApprovedById: user.id
      },
      include: {
        requestedByStudent: { select: { id: true, name: true } },
        hostelReq: { select: { id: true, name: true } }
      }
    });

    await logAction(req, 'MATRON_APPROVE_STUDENT_REQUEST', 'Requisition', String(id), {
      refNumber: requisition.refNumber,
      approvedBy: user.name
    });

    res.json(updated);
  } catch (err) {
    console.error('Matron approve error:', err);
    res.status(500).json({ error: 'Failed to approve request' });
  }
});

/**
 * @route   POST /api/procurement/requisitions/:id/matron-reject
 * @desc    [MATRON] Decline student leader cleaning supplies request
 */
router.post('/requisitions/:id/matron-reject', requireAuth, async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const { reason } = req.body;
  const user = req.user!;

  try {
    const requisition = await prisma.requisition.findFirst({
      where: { id: String(id), schoolId: user.schoolId! }
    });

    if (!requisition) {
      return res.status(404).json({ error: 'Requisition not found' });
    }

    if (requisition.status !== 'PENDING_HOD_BOARDING' && requisition.status !== 'PENDING_ADMIN') {
      return res.status(400).json({ error: `Cannot decline request with status: ${requisition.status}` });
    }

    const updated = await prisma.requisition.update({
      where: { id: String(id) },
      data: {
        status: 'REJECTED',
        rejectionReason: reason?.trim() || 'Declined by Boarding Matron / Administrator'
      },
      include: {
        requestedByStudent: { select: { id: true, name: true } },
        hostelReq: { select: { id: true, name: true } }
      }
    });

    await logAction(req, 'MATRON_REJECT_STUDENT_REQUEST', 'Requisition', String(id), {
      refNumber: requisition.refNumber,
      reason
    });

    res.json(updated);
  } catch (err) {
    console.error('Matron reject error:', err);
    res.status(500).json({ error: 'Failed to decline request' });
  }
});

/**
 * @route   POST /api/procurement/requisitions/:id/issue
 * @desc    [STORE/INVENTORY] Issue items to student leader or staff and decrement stock
 */
router.post('/requisitions/:id/issue', requireAuth, async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const user = req.user!;

  const allowedIssueRoles = ['ANCILLARY', 'SCHOOL_ADMIN', 'SUPER_ADMIN', 'BURSAR'];
  if (!allowedIssueRoles.includes(user.role)) {
    return res.status(403).json({ error: 'Forbidden: Requires Store, Ancillary, or Admin role to issue items' });
  }

  try {
    const requisition = await prisma.requisition.findFirst({
      where: { id: String(id), schoolId: user.schoolId! },
      include: {
        requestedByStudent: { select: { id: true, name: true } },
        hostelReq: { select: { id: true, name: true } }
      }
    });

    if (!requisition) {
      return res.status(404).json({ error: 'Requisition not found' });
    }

    if (requisition.status !== 'APPROVED' && requisition.status !== 'PENDING_BURSAR') {
      return res.status(400).json({
        error: `Cannot issue supplies for request with status: ${requisition.status}. Must be APPROVED or PENDING_BURSAR.`
      });
    }

    // Process inventory decrements and log consumptions
    const items = Array.isArray(requisition.items) ? (requisition.items as any[]) : [];
    for (const item of items) {
      const itemName = item.name || item.itemName;
      const qty = parseFloat(item.quantity || item.qty || 1);

      if (itemName) {
        // Try to find matching PhysicalProduct
        const product = await prisma.physicalProduct.findFirst({
          where: {
            schoolId: user.schoolId!,
            name: { equals: itemName, mode: 'insensitive' }
          }
        });

        if (product) {
          // Decrement stock
          await prisma.physicalProduct.update({
            where: { id: product.id },
            data: { quantity: Math.max(0, product.quantity - qty) }
          });

          // Record consumption tagged with hostelId
          await prisma.physicalProductConsumption.create({
            data: {
              productId: product.id,
              quantity: qty,
              requestedBy: requisition.requestedByStudent?.name || requisition.title,
              dispatchedBy: user.name,
              date: new Date(),
              schoolId: user.schoolId!,
              hostelId: requisition.hostelReqId || null
            }
          });
        }
      }
    }

    const updated = await prisma.requisition.update({
      where: { id: String(id) },
      data: {
        status: 'ISSUED',
        issuedAt: new Date(),
        issuedById: user.id
      }
    });

    await logAction(req, 'ISSUE_REQUISITION_ITEMS', 'Requisition', String(id), {
      refNumber: requisition.refNumber,
      issuedTo: requisition.requestedByStudent?.name || 'Staff'
    });

    res.json(updated);
  } catch (err) {
    console.error('Issue requisition error:', err);
    res.status(500).json({ error: 'Failed to issue items' });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// PURCHASE ORDERS & BUDGET CHECK
// ═══════════════════════════════════════════════════════════════════════════

/**
 * @route   GET /api/procurement/purchase-orders
 * @desc    List Purchase Orders with filters
 */
router.get('/purchase-orders', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user?.schoolId;
    if (!schoolId) return res.status(400).json({ error: 'School ID required' });

    const { status, supplierId } = req.query;
    const where: any = { schoolId };
    if (status) where.status = String(status);
    if (supplierId) where.supplierId = String(supplierId);

    const purchaseOrders = await prisma.purchaseOrder.findMany({
      where,
      include: {
        supplier: { select: { id: true, companyName: true, contactName: true, email: true } },
        grns: { select: { id: true, grnNumber: true, status: true, receivedDate: true } },
        invoices: { select: { id: true, invoiceNo: true, amount: true, matchingStatus: true, status: true } }
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json(purchaseOrders);
  } catch (error: any) {
    console.error('List PO error:', error);
    res.status(500).json({ error: error.message || 'Failed to list purchase orders' });
  }
});

/**
 * @route   GET /api/procurement/purchase-orders/:id
 * @desc    Get detailed Purchase Order with linked GRNs and Invoices
 */
router.get('/purchase-orders/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user?.schoolId;
    const id = req.params.id as string;

    const po = await prisma.purchaseOrder.findFirst({
      where: { id, schoolId },
      include: {
        supplier: true,
        grns: true,
        invoices: true
      }
    });

    if (!po) return res.status(404).json({ error: 'Purchase order not found' });
    res.json(po);
  } catch (error: any) {
    console.error('Get PO error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch purchase order' });
  }
});

/**
 * @route   POST /api/procurement/purchase-orders
 * @desc    Create a Purchase Order in draft status
 */
router.post(
  '/purchase-orders',
  requireAuth,
  validate(CreatePurchaseOrderSchema),
  async (req: AuthRequest, res: Response) => {
    try {
      const schoolId = req.user?.schoolId;
      if (!schoolId) return res.status(400).json({ error: 'School ID required' });

      const po = await ProcurementService.createPurchaseOrder({
        schoolId,
        supplierId: req.body.supplierId,
        description: req.body.description,
        items: req.body.items,
        totalAmount: req.body.totalAmount,
        coaCode: req.body.coaCode,
        department: req.body.department
      });

      res.status(201).json(po);
    } catch (error: any) {
      console.error('Create PO error:', error);
      res.status(400).json({ error: error.message || 'Failed to create purchase order' });
    }
  }
);

/**
 * @route   GET /api/procurement/purchase-orders/:id/budget-check
 * @desc    Check available budget ceiling before approving Purchase Order
 */
router.get('/purchase-orders/:id/budget-check', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user?.schoolId;
    const id = req.params.id as string;

    const po = await prisma.purchaseOrder.findFirst({
      where: { id, schoolId }
    });
    if (!po) return res.status(404).json({ error: 'Purchase order not found' });

    const check = await ProcurementService.checkBudget({
      schoolId: schoolId!,
      coaCode: po.coaCode || undefined,
      amount: po.totalAmount,
      excludePoId: po.id
    });

    res.json(check);
  } catch (error: any) {
    console.error('Budget check error:', error);
    res.status(500).json({ error: error.message || 'Failed to check budget' });
  }
});

/**
 * @route   POST /api/procurement/purchase-orders/:id/approve
 * @desc    Approve Purchase Order (with budget limit validation)
 */
router.post(
  '/purchase-orders/:id/approve',
  requireAuth,
  requireRole('BURSAR', 'SCHOOL_ADMIN', 'SUPER_ADMIN'),
  validate(ApprovePurchaseOrderSchema),
  async (req: AuthRequest, res: Response) => {
    try {
      const schoolId = req.user?.schoolId;
      const approverId = req.user?.id;
      const id = req.params.id as string;
      const { forceOverride, overrideReason } = req.body || {};

      if (!schoolId || !approverId) {
        return res.status(400).json({ error: 'School ID and user required' });
      }

      const approvedPO = await ProcurementService.approvePurchaseOrder(
        schoolId,
        id,
        approverId,
        Boolean(forceOverride),
        overrideReason
      );

      res.json({
        message: 'Purchase order approved successfully',
        purchaseOrder: approvedPO
      });
    } catch (error: any) {
      console.error('Approve PO error:', error);
      res.status(400).json({ error: error.message || 'Failed to approve purchase order' });
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════
// GOODS RECEIVED NOTE (GRN) & INVENTORY UPDATES
// ═══════════════════════════════════════════════════════════════════════════

/**
 * @route   POST /api/procurement/grn
 * @desc    Create Goods Received Note (GRN) and update stock & stock movements
 */
router.post(
  '/grn',
  requireAuth,
  validate(CreateGRNSchema),
  async (req: AuthRequest, res: Response) => {
    try {
      const schoolId = req.user?.schoolId;
      const receivedById = req.user?.id;
      if (!schoolId || !receivedById) {
        return res.status(400).json({ error: 'School ID and user required' });
      }

      const grn = await ProcurementService.createGoodsReceivedNote({
        schoolId,
        purchaseOrderId: req.body.purchaseOrderId,
        receivedById,
        deliveryNoteNumber: req.body.deliveryNoteNumber,
        items: req.body.items,
        notes: req.body.notes
      });

      res.status(201).json(grn);
    } catch (error: any) {
      console.error('Create GRN error:', error);
      res.status(400).json({ error: error.message || 'Failed to create Goods Received Note' });
    }
  }
);

/**
 * @route   GET /api/procurement/grn
 * @desc    List Goods Received Notes
 */
router.get('/grn', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user?.schoolId;
    if (!schoolId) return res.status(400).json({ error: 'School ID required' });

    const grns = await prisma.goodsReceivedNote.findMany({
      where: { schoolId },
      include: {
        purchaseOrder: { select: { id: true, poNumber: true, totalAmount: true } },
        supplier: { select: { id: true, companyName: true, contactName: true } },
        receivedBy: { select: { id: true, name: true } }
      },
      orderBy: { receivedDate: 'desc' }
    });

    res.json(grns);
  } catch (error: any) {
    console.error('List GRN error:', error);
    res.status(500).json({ error: error.message || 'Failed to list Goods Received Notes' });
  }
});

/**
 * @route   GET /api/procurement/grn/:id
 * @desc    Get detailed Goods Received Note
 */
router.get('/grn/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user?.schoolId;
    const id = req.params.id as string;

    const grn = await prisma.goodsReceivedNote.findFirst({
      where: { id, schoolId },
      include: {
        purchaseOrder: true,
        supplier: true,
        receivedBy: { select: { id: true, name: true, role: true } },
        invoices: true
      }
    });

    if (!grn) return res.status(404).json({ error: 'GRN not found' });
    res.json(grn);
  } catch (error: any) {
    console.error('Get GRN error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch GRN' });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// SUPPLIER INVOICES & 3-WAY MATCHING (PO + GRN + INVOICE)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * @route   POST /api/procurement/invoices
 * @desc    Register a supplier invoice linked to PO and GRN
 */
router.post(
  '/invoices',
  requireAuth,
  validate(CreateSupplierInvoiceSchema),
  async (req: AuthRequest, res: Response) => {
    try {
      const schoolId = req.user?.schoolId;
      if (!schoolId) return res.status(400).json({ error: 'School ID required' });

      const {
        invoiceNo,
        supplierId,
        purchaseOrderId,
        grnId,
        amount,
        dueDate,
        items
      } = req.body;

      const invoice = await prisma.invoice.create({
        data: {
          invoiceNo,
          supplierId,
          purchaseOrderId: purchaseOrderId || null,
          grnId: grnId || null,
          amount,
          items: items || null,
          dueDate: new Date(dueDate),
          schoolId,
          status: 'pending',
          matchingStatus: 'PENDING'
        },
        include: {
          supplier: true,
          purchaseOrder: true,
          grn: true
        }
      });

      res.status(201).json(invoice);
    } catch (error: any) {
      console.error('Register invoice error:', error);
      res.status(400).json({ error: error.message || 'Failed to register invoice' });
    }
  }
);

/**
 * @route   GET /api/procurement/invoices
 * @desc    List supplier invoices with matching statuses
 */
router.get('/invoices', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user?.schoolId;
    if (!schoolId) return res.status(400).json({ error: 'School ID required' });

    const invoices = await prisma.invoice.findMany({
      where: { schoolId },
      include: {
        supplier: { select: { id: true, companyName: true, contactName: true } },
        purchaseOrder: { select: { id: true, poNumber: true, totalAmount: true } },
        grn: { select: { id: true, grnNumber: true, status: true } }
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json(invoices);
  } catch (error: any) {
    console.error('List invoices error:', error);
    res.status(500).json({ error: error.message || 'Failed to list invoices' });
  }
});

/**
 * @route   POST /api/procurement/invoices/:id/3-way-match
 * @desc    Perform 3-Way Match (PO + GRN + Invoice) & post to Accounts Payable on success
 */
router.post(
  '/invoices/:id/3-way-match',
  requireAuth,
  requireRole('BURSAR', 'SCHOOL_ADMIN', 'SUPER_ADMIN'),
  async (req: AuthRequest, res: Response) => {
    try {
      const schoolId = req.user?.schoolId;
      const approverId = req.user?.id;
      const id = req.params.id as string;

      if (!schoolId) return res.status(400).json({ error: 'School ID required' });

      const result = await ProcurementService.perform3WayMatch(
        schoolId,
        id,
        approverId
      );

      res.json(result);
    } catch (error: any) {
      console.error('3-Way Match error:', error);
      res.status(400).json({ error: error.message || 'Failed to perform 3-way match' });
    }
  }
);

export default router;



