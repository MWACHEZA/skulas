import { Router, Response } from 'express';
import prisma from '../lib/prisma';
import { requireAuth, requireRole, AuthRequest } from '../middleware/auth';
import {
  UniformItemSchema,
  UniformStockOrderSchema,
  UniformSaleSchema,
  UniformSupplierPaymentSchema
} from '../schemas/uniforms.schema';
import { LedgerService } from '../services/ledger.service';
import { getAccountId } from '../../prisma/seeders/coa.seeder';
import { LedgerEvents } from '../services/ledger-events';
import { BursarService } from '../services/bursar.service';
import { CreditNoteService } from '../services/credit-note.service';

const router = Router();

async function canConfigureUniformRequirements(req: AuthRequest): Promise<boolean> {
  const role = req.user?.role;
  if (!role) return false;
  if (['SCHOOL_ADMIN', 'SUPER_ADMIN', 'BURSAR'].includes(role)) return true;
  if (role === 'TEACHER') {
    const tokenSec: string[] = Array.isArray((req.user as any)?.secondaryRoles)
      ? (req.user as any).secondaryRoles
      : Array.isArray((req.user as any)?.metadata?.secondaryRoles)
      ? (req.user as any).metadata.secondaryRoles
      : [];
    if (tokenSec.some(r => String(r).toLowerCase().includes('senior teacher'))) {
      return true;
    }
    if (req.user?.id) {
      const dbUser = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { metadata: true }
      }).catch(() => null);
      const meta = (dbUser?.metadata as Record<string, any>) || {};
      const dbSec: string[] = Array.isArray(meta.secondaryRoles) ? meta.secondaryRoles : [];
      if (dbSec.some(r => String(r).toLowerCase().includes('senior teacher'))) {
        return true;
      }
    }
  }
  return false;
}

// ═══════════ UNIFORM REQUIREMENTS CHECKLIST (Admin & Senior Teacher) ═══════════

router.get('/requirements', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user?.schoolId || (req.query.schoolId as string) || (req.headers['x-school-id'] as string);
    if (!schoolId) return res.status(400).json({ error: 'School ID is required' });

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { settings: true }
    });
    const settings = (school?.settings as Record<string, any>) || {};
    const requirements = Array.isArray(settings.uniformRequirements) ? settings.uniformRequirements : [];
    res.json({ success: true, requirements });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to fetch uniform requirements: ' + error.message });
  }
});

router.post('/requirements', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const allowed = await canConfigureUniformRequirements(req);
    if (!allowed) {
      return res.status(403).json({ error: 'Only School Administrators or Teachers with the Senior Teacher secondary role can configure the uniform requirements checklist.' });
    }
    const schoolId = req.user!.schoolId!;
    const {
      name,
      category = 'Uniform',
      requiredQty = 1,
      gender = 'UNISEX',
      classLevel = 'All',
      isSeasonal = false,
      seasonNotes = '',
      linkedProductId = null
    } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Requirement item name is required' });
    }

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { settings: true }
    });
    const settings = (school?.settings as Record<string, any>) || {};
    const currentList: any[] = Array.isArray(settings.uniformRequirements) ? settings.uniformRequirements : [];

    const newItem = {
      id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: String(name).trim(),
      category: String(category || 'Uniform'),
      requiredQty: Math.max(1, Number(requiredQty) || 1),
      gender: String(gender || 'UNISEX'),
      classLevel: String(classLevel || 'All'),
      isSeasonal: Boolean(isSeasonal),
      seasonNotes: String(seasonNotes || '').trim() || (isSeasonal ? 'Required winter dress code' : 'Standard daily curriculum dress code'),
      linkedProductId: linkedProductId || null,
      createdAt: new Date().toISOString(),
      createdBy: req.user?.id || null
    };

    const updatedList = [...currentList, newItem];
    await prisma.school.update({
      where: { id: schoolId },
      data: {
        settings: {
          ...settings,
          uniformRequirements: updatedList
        }
      }
    });

    res.status(201).json({ success: true, requirement: newItem, requirements: updatedList });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to create uniform requirement: ' + error.message });
  }
});

router.put('/requirements/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const allowed = await canConfigureUniformRequirements(req);
    if (!allowed) {
      return res.status(403).json({ error: 'Only School Administrators or Teachers with the Senior Teacher secondary role can update the uniform requirements checklist.' });
    }
    const schoolId = req.user!.schoolId!;
    const reqId = String(req.params.id);

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { settings: true }
    });
    const settings = (school?.settings as Record<string, any>) || {};
    const currentList: any[] = Array.isArray(settings.uniformRequirements) ? settings.uniformRequirements : [];

    const idx = currentList.findIndex(item => item.id === reqId);
    if (idx === -1) {
      return res.status(404).json({ error: 'Requirement item not found' });
    }

    const existing = currentList[idx];
    const updatedItem = {
      ...existing,
      ...(req.body.name !== undefined && { name: String(req.body.name).trim() }),
      ...(req.body.category !== undefined && { category: String(req.body.category) }),
      ...(req.body.requiredQty !== undefined && { requiredQty: Math.max(1, Number(req.body.requiredQty) || 1) }),
      ...(req.body.gender !== undefined && { gender: String(req.body.gender) }),
      ...(req.body.classLevel !== undefined && { classLevel: String(req.body.classLevel) }),
      ...(req.body.isSeasonal !== undefined && { isSeasonal: Boolean(req.body.isSeasonal) }),
      ...(req.body.seasonNotes !== undefined && { seasonNotes: String(req.body.seasonNotes).trim() }),
      ...(req.body.linkedProductId !== undefined && { linkedProductId: req.body.linkedProductId || null }),
      updatedAt: new Date().toISOString()
    };

    currentList[idx] = updatedItem;
    await prisma.school.update({
      where: { id: schoolId },
      data: {
        settings: {
          ...settings,
          uniformRequirements: currentList
        }
      }
    });

    res.json({ success: true, requirement: updatedItem, requirements: currentList });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to update uniform requirement: ' + error.message });
  }
});

router.delete('/requirements/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const allowed = await canConfigureUniformRequirements(req);
    if (!allowed) {
      return res.status(403).json({ error: 'Only School Administrators or Teachers with the Senior Teacher secondary role can delete uniform requirements.' });
    }
    const schoolId = req.user!.schoolId!;
    const reqId = String(req.params.id);

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { settings: true }
    });
    const settings = (school?.settings as Record<string, any>) || {};
    const currentList: any[] = Array.isArray(settings.uniformRequirements) ? settings.uniformRequirements : [];
    const updatedList = currentList.filter(item => item.id !== reqId);

    await prisma.school.update({
      where: { id: schoolId },
      data: {
        settings: {
          ...settings,
          uniformRequirements: updatedList
        }
      }
    });

    res.json({ success: true, requirements: updatedList });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to delete uniform requirement: ' + error.message });
  }
});

// ═══════════ UNIFORM ITEMS ═══════════

router.get('/items', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const [rawItems, rawProducts] = await Promise.all([
      prisma.uniformItem.findMany({
        where: { schoolId },
        orderBy: { name: 'asc' }
      }),
      prisma.uniformProduct.findMany({
        where: { schoolId },
        include: { category: true },
        orderBy: { name: 'asc' }
      })
    ]);

    // Compute stock levels from movements (no more mutable stockLevel field)
    const stockLevels = await prisma.uniformStockMovement.groupBy({
      by: ['itemId'],
      where: { schoolId },
      _sum: { quantity: true }
    });
    const stockMap = new Map(stockLevels.map(s => [s.itemId, s._sum.quantity ?? 0]));

    const legacyItems = rawItems.map(item => ({
      ...item,
      stockLevel: stockMap.get(item.id) ?? 0
    }));

    const productItems = rawProducts.map(prod => ({
      id: prod.id,
      name: prod.size && prod.size !== 'Standard' ? `${prod.name} (${prod.size})` : prod.name,
      size: prod.size,
      gender: prod.gender,
      category: prod.category?.name || 'Uniform',
      sellingPrice: prod.sellingPrice ?? 0,
      costPrice: prod.costPrice ?? 0,
      orderPrice: prod.costPrice ?? 0,
      stockLevel: prod.stockQty,
      reorderLevel: prod.minStockAlert,
      barcode: prod.barcode,
      schoolId: prod.schoolId
    }));

    res.json([...productItems, ...legacyItems]);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch uniform items' });
  }
});

router.post('/items', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const validatedData = UniformItemSchema.parse(req.body);
    const { stockLevel, ...itemData } = validatedData;

    const item = await prisma.uniformItem.create({
      data: {
        ...itemData,
        schoolId
      }
    });

    if (stockLevel && stockLevel > 0) {
      await prisma.uniformStockMovement.create({
        data: {
          itemId: item.id,
          quantity: stockLevel,
          movementType: 'PURCHASE_IN',
          reference: 'INITIAL_STOCK',
          unitCost: item.costPrice || 0,
          totalCost: (item.costPrice || 0) * stockLevel,
          schoolId
        }
      });
    }

    res.status(201).json({ ...item, stockLevel: stockLevel || 0 });
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to create item' });
  }
});

router.patch('/items/:id', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const schoolId = req.user!.schoolId!;
    const validatedData = UniformItemSchema.partial().parse(req.body);
    const { stockLevel, ...itemData } = validatedData;

    const item = await prisma.uniformItem.updateMany({
      where: { id: id as string, schoolId },
      data: itemData
    });

    res.json(item);
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to update item' });
  }
});

router.delete('/items/:id', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const schoolId = req.user!.schoolId!;

    // Check stock level before deleting
    const stockLevel = await LedgerService.getStockLevel(id);
    if (stockLevel !== 0) {
      return res.status(400).json({
        error: `Cannot delete item with stock balance of ${stockLevel}. Adjust stock to zero first.`
      });
    }

    await prisma.uniformItem.deleteMany({ where: { id: id as string, schoolId } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete item' });
  }
});

// ═══════════ STOCK ORDERS ═══════════

router.get('/stock-orders', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const userRole = req.user!.role;
    let where: any = { schoolId };

    if (userRole === 'SUPPLIER') {
      const supplier = await prisma.supplier.findFirst({ where: { userId: req.user!.id } });
      if (supplier) {
        where.supplierId = supplier.id;
      } else {
        return res.json([]);
      }
    }

    const orders = await prisma.uniformStockOrder.findMany({
      where,
      include: {
        supplier: { select: { id: true, companyName: true } },
        items: { include: { item: true } }
      },
      orderBy: { orderDate: 'desc' }
    });
    res.json(orders);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch stock orders' });
  }
});

router.post('/stock-orders', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { items, ...rest } = UniformStockOrderSchema.parse(req.body);

    const totalAmount = items.reduce((sum, item) => sum + (item.quantity * item.unitPrice), 0);

    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.uniformStockOrder.create({
        data: {
          ...rest,
          totalAmount,
          schoolId,
          items: {
            create: items.map(item => ({
              itemId: item.itemId,
              quantity: item.quantity,
              unitPrice: item.unitPrice
            }))
          }
        }
      });

      // Record stock movements (replaces direct stockLevel increment)
      for (const item of items) {
        await tx.uniformStockMovement.create({
          data: {
            schoolId,
            itemId: item.itemId,
            movementType: 'PURCHASE_IN',
            quantity: item.quantity,
            unitCost: item.unitPrice,
            totalCost: item.quantity * item.unitPrice,
            reference: order.id,
            sourceType: 'uniform_purchase',
            sourceId: order.id
          }
        });

        // Update costPrice on item (last purchase price for COGS)
        await tx.uniformItem.update({
          where: { id: item.itemId },
          data: { costPrice: item.unitPrice }
        });
      }

      // Post double-entry: DR Inventory — Uniforms & Apparel (1201) / CR Supplier Payable (2010)
      const je = await LedgerService.postDoubleEntry({
        tenantId: schoolId,
        debitCode: '1201', // Inventory — Uniforms & Apparel
        creditCode: '2010', // Trade Creditors / Accounts Payable
        amount: Math.round(totalAmount * 100) / 100,
        description: `Uniform stock purchase — Order #${order.id.slice(-6)}`,
        sourceModule: 'uniform_procurement',
        reference: order.id,
        supplierId: rest.supplierId || undefined,
        userId: req.user!.id,
        ipAddress: req.ip,
        tx,
        bypassApprovalCheck: true
      });

      // Link JE to each stock movement
      await tx.uniformStockMovement.updateMany({
        where: { sourceType: 'uniform_purchase', sourceId: order.id },
        data: { journalEntryId: je.id }
      });

      LedgerEvents.broadcast({
        type: 'STOCK_CHANGED',
        schoolId,
        sourceType: 'uniform_purchase',
        sourceId: order.id,
        timestamp: new Date().toISOString()
      });

      return order;
    });

    res.status(201).json(result);
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to create stock order' });
  }
});

// ═══════════ SALES ═══════════

router.get('/sales', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const userRole = req.user!.role;
    let where: any = { schoolId };

    if (userRole === 'STUDENT') {
      const student = await prisma.student.findFirst({ where: { userId: req.user!.id } });
      if (student) {
        where.studentId = student.id;
      } else {
        return res.json([]);
      }
    } else if (userRole === 'PARENT') {
      const parent = await prisma.parent.findFirst({ where: { userId: req.user!.id } });
      if (parent) {
        where.parentId = parent.id;
      } else {
        return res.json([]);
      }
    }

    const sales = await prisma.uniformSale.findMany({
      where,
      include: {
        student: { select: { id: true, name: true } },
        items: { include: { item: true } }
      },
      orderBy: { saleDate: 'desc' }
    });
    res.json(sales);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch sales' });
  }
});

router.post('/sales', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { items, ...rest } = UniformSaleSchema.parse(req.body);

    const totalAmount = items.reduce((sum, item) => sum + (item.quantity * item.unitPrice), 0);

    const result = await prisma.$transaction(async (tx) => {
      const sale = await tx.uniformSale.create({
        data: {
          ...rest,
          totalAmount,
          schoolId,
          items: {
            create: items.map(item => ({
              itemId: item.itemId,
              quantity: item.quantity,
              unitPrice: item.unitPrice
            }))
          }
        }
      });

      // Process each item: validate stock, record movement, collect COGS data
      let totalCogs = 0;
      const cogsLines: { accountId: string; amount: number; description: string }[] = [];

      for (const item of items) {
        // Compute current stock from movements
        const currentStock = await LedgerService.getStockLevel(item.itemId);
        if (currentStock < item.quantity) {
          const uniformItem = await tx.uniformItem.findFirst({ where: { id: item.itemId } });
          throw new Error(`Insufficient stock for ${uniformItem?.name ?? 'item'}: available ${currentStock}, requested ${item.quantity}`);
        }

        // Get costPrice for COGS calculation
        const uniformItem = await tx.uniformItem.findUniqueOrThrow({ where: { id: item.itemId } });
        const itemCogs = uniformItem.costPrice * item.quantity;
        totalCogs += itemCogs;

        // Record stock movement (replaces direct stockLevel decrement)
        await tx.uniformStockMovement.create({
          data: {
            schoolId,
            itemId: item.itemId,
            movementType: 'SALE_OUT',
            quantity: -item.quantity, // negative = out
            unitCost: uniformItem.costPrice,
            totalCost: itemCogs,
            reference: sale.id,
            sourceType: 'uniform_sale',
            sourceId: sale.id
          }
        });
      }

      // Determine payment account code
      const payMode = (rest.paymentMode || '').toUpperCase();
      let debitCode = '1024'; // Uniform Store Cash Till
      if (payMode === 'WALLET') debitCode = '2110'; // Student Pocket Money / Digital Wallets
      else if (payMode === 'ECOCASH' || payMode === 'MOBILE') debitCode = '1022'; // Mobile Money Float
      else if (payMode === 'BANK' || payMode === 'CARD') debitCode = '1010'; // Bank Account — Main Operations

      // Post Entry 1: Revenue entry (Payment DR / Uniform Store Sales CR 4041)
      const revenueJe = await LedgerService.postDoubleEntry({
        tenantId: schoolId,
        debitCode,
        creditCode: '4041', // Uniform Store Sales
        amount: Math.round(totalAmount * 100) / 100,
        description: `Uniform sale — ${items.length} item(s) to ${(rest as any).studentId ?? 'walk-in'}`,
        sourceModule: 'uniform_sale',
        reference: sale.id,
        studentId: (rest as any).studentId || undefined,
        userId: req.user!.id,
        ipAddress: req.ip,
        tx,
        bypassApprovalCheck: true
      });

      // Post Entry 2: COGS entry (COGS DR 5081 / Inventory CR 1201)
      if (totalCogs > 0) {
        await LedgerService.postDoubleEntry({
          tenantId: schoolId,
          debitCode: '5081', // Cost of Goods Sold — Uniforms
          creditCode: '1201', // Inventory — Uniforms & Apparel
          amount: Math.round(totalCogs * 100) / 100,
          description: `COGS — Uniform sale ${sale.id.slice(-6)}`,
          sourceModule: 'uniform_cogs',
          reference: sale.id,
          userId: req.user!.id,
          ipAddress: req.ip,
          tx,
          bypassApprovalCheck: true
        });
      }

      // Link journal entry back to stock movements
      await tx.uniformStockMovement.updateMany({
        where: { sourceType: 'uniform_sale', sourceId: sale.id },
        data: { journalEntryId: revenueJe.id }
      });

      // If billed to student invoice / account, also create central StudentInvoice
      if ((rest as any).studentId && (payMode === 'INVOICE' || payMode === 'ACCOUNT')) {
        try {
          await BursarService.createStudentInvoice({
            schoolId,
            idempotencyKey: `uniform_${sale.id}`,
            studentId: (rest as any).studentId,
            sourceModule: 'uniforms',
            sourceId: sale.id,
            items: items.map(it => ({
              billingItemCode: 'UNIF',
              description: `Uniform Item #${it.itemId.slice(-6)} (Qty: ${it.quantity})`,
              quantity: it.quantity,
              unitPrice: it.unitPrice,
              totalAmount: it.quantity * it.unitPrice,
              revenueAccountCode: '4041'
            })),
            createdBy: req.user!.id,
            tx
          });
        } catch (invErr) {
          console.warn('Student invoice generation for uniform sale skipped or already exists:', invErr);
        }
      }

      LedgerEvents.broadcast({
        type: 'STOCK_CHANGED',
        schoolId,
        sourceType: 'uniform_sale',
        sourceId: sale.id,
        timestamp: new Date().toISOString()
      });

      return sale;
    });

    res.status(201).json(result);
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to record sale' });
  }
});

/**
 * @route   POST /api/uniforms/issue
 * @desc    [BURSAR/ADMIN] Issue uniforms to a student with stock deduction and Bursar invoice
 * Idempotency Key: uniform_{issuance_id}
 * Revenue Account: 4041 (Uniform Store Sales)
 */
router.post('/issue', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { studentId, items, issuanceId, termId, notes } = req.body;

    if (!studentId || !items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'studentId and a non-empty items array are required' });
    }

    const student = await prisma.student.findFirst({ where: { id: studentId, schoolId } });
    if (!student) return res.status(404).json({ error: 'Student not found in this school' });

    const totalAmount = items.reduce((sum: number, it: any) => sum + ((it.quantity || 1) * (it.unitPrice || it.price || 0)), 0);

    const result = await prisma.$transaction(async (tx) => {
      // 1. Create Sale record
      const sale = await tx.uniformSale.create({
        data: {
          schoolId,
          studentId,
          paymentMode: 'INVOICE',
          reference: issuanceId || `ISSUE-${Date.now().toString().slice(-6)}`,
          totalAmount,
          items: {
            create: items.map((it: any) => ({
              itemId: it.itemId || it.id,
              quantity: it.quantity || 1,
              unitPrice: it.unitPrice || it.price || 0
            }))
          }
        },
        include: { items: { include: { item: true } } }
      });

      // 2. Validate stock and record stock movements
      let totalCogs = 0;
      for (const it of sale.items) {
        const uItem = it.item;
        const qty = it.quantity;
        const currentStock = await LedgerService.getStockLevel(it.itemId);
        if (currentStock < qty) {
          throw new Error(`Insufficient stock for ${uItem.name}: available ${currentStock}, requested ${qty}`);
        }

        const itemCogs = (uItem.costPrice || 0) * qty;
        totalCogs += itemCogs;

        await tx.uniformStockMovement.create({
          data: {
            schoolId,
            itemId: it.itemId,
            movementType: 'SALE_OUT',
            quantity: -qty,
            unitCost: uItem.costPrice || 0,
            totalCost: itemCogs,
            reference: sale.id,
            sourceType: 'uniform_issuance',
            sourceId: sale.id
          }
        });
      }

      // 3. Post central Bursar Student Invoice
      const resolvedIssuanceId = issuanceId || sale.id;
      const idempotencyKey = `uniform_${resolvedIssuanceId}`;

      const invRes = await BursarService.createStudentInvoice({
        schoolId,
        idempotencyKey,
        studentId,
        termId: termId || 'term_1',
        sourceModule: 'uniforms',
        sourceId: resolvedIssuanceId,
        items: sale.items.map(it => ({
          billingItemCode: 'UNIF',
          description: `Uniform: ${it.item.name}`,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          totalAmount: it.quantity * it.unitPrice,
          revenueAccountCode: '4041'
        })),
        createdBy: req.user!.id,
        tx
      });

      // 4. Post COGS entry if inventory cost applies
      if (totalCogs > 0) {
        await LedgerService.postDoubleEntry({
          tenantId: schoolId,
          debitCode: '5081', // Cost of Goods Sold — Uniforms
          creditCode: '1201', // Inventory — Uniforms & Apparel
          amount: Math.round(totalCogs * 100) / 100,
          description: `COGS — Uniform issuance to ${student.name}`,
          sourceModule: 'uniform_cogs',
          reference: sale.id,
          userId: req.user!.id,
          ipAddress: req.ip,
          tx,
          bypassApprovalCheck: true
        });
      }

      return { sale, invoice: invRes.invoice };
    });

    res.status(201).json({ success: true, ...result });
  } catch (error: any) {
    console.error('Failed to issue uniforms:', error);
    res.status(400).json({ error: error.message || 'Failed to issue uniforms' });
  }
});

/**
 * @route   POST /api/uniforms/sales/:id/return
 * @desc    [BURSAR/ADMIN] Process a uniform sale return with reversal entries & credit note
 */
router.post('/sales/:id/return', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const schoolId = req.user!.schoolId!;
    const { reason } = req.body;

    const sale = await prisma.uniformSale.findFirst({
      where: { id, schoolId },
      include: { items: { include: { item: true } } }
    });

    if (!sale) return res.status(404).json({ error: 'Sale not found' });

    // 1. Re-stock items (record return movements)
    await Promise.all(
      sale.items.map((saleItem: any) =>
        prisma.uniformStockMovement.create({
          data: {
            schoolId,
            itemId: saleItem.itemId,
            movementType: 'RETURN_IN',
            quantity: saleItem.quantity, // positive = back in stock
            unitCost: saleItem.item.costPrice,
            totalCost: saleItem.item.costPrice * saleItem.quantity,
            reference: id,
            sourceType: 'return',
            sourceId: id
          }
        })
      )
    );

    // 2. Issue Credit Note / Reversal to Bursar
    // Check if there is a StudentInvoice created for this issuance/sale
    const studentInvoice = await prisma.studentInvoice.findFirst({
      where: { schoolId, sourceModule: 'uniforms', sourceId: id }
    });

    let creditNoteResult: any = null;
    if (studentInvoice) {
      creditNoteResult = await CreditNoteService.createCreditNoteForInvoice({
        schoolId,
        invoiceId: studentInvoice.id,
        reason: reason || 'Uniform return / wrong size',
        issuedByUserId: req.user!.id
      });
    } else {
      // Find posted journal entries for this sale and reverse via CreditNoteService
      const journalEntries = await prisma.journalEntry.findMany({
        where: { schoolId, sourceId: id, status: 'POSTED', isReversed: false }
      });

      if (journalEntries.length > 0) {
        creditNoteResult = await CreditNoteService.createCreditNote({
          schoolId,
          originalJournalEntryId: journalEntries[0].id,
          reason: reason || 'Uniform return / wrong size',
          issuedByUserId: req.user!.id
        });
      }
    }

    res.json({
      success: true,
      message: 'Items restocked and credit note issued successfully',
      creditNote: creditNoteResult?.creditNote || null
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to process return' });
  }
});

// ═══════════ SUPPLIER PAYMENTS ═══════════

router.get('/supplier-payments', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const userRole = req.user!.role;
    let where: any = { schoolId };

    if (userRole === 'SUPPLIER') {
      const supplier = await prisma.supplier.findFirst({ where: { userId: req.user!.id } });
      if (supplier) {
        where.supplierId = supplier.id;
      } else {
        return res.json([]);
      }
    }

    const payments = await prisma.uniformSupplierPayment.findMany({
      where,
      include: { supplier: { select: { id: true, companyName: true } } },
      orderBy: { date: 'desc' }
    });
    res.json(payments);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch supplier payments' });
  }
});

router.post('/supplier-payments', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const validatedData = UniformSupplierPaymentSchema.parse(req.body);

    const result = await prisma.$transaction(async (tx) => {
      const payment = await tx.uniformSupplierPayment.create({
        data: {
          ...validatedData,
          schoolId
        }
      });

      // Post: DR Trade Creditors (2010) / CR Bank Account (1010)
      await LedgerService.postDoubleEntry({
        tenantId: schoolId,
        debitCode: '2010', // Trade Creditors / Accounts Payable
        creditCode: '1010', // Bank Account — Main Operations
        amount: Math.round(payment.amount * 100) / 100,
        description: `Supplier payment — ${payment.id.slice(-6)}`,
        sourceModule: 'procurement',
        reference: payment.id,
        supplierId: payment.supplierId,
        userId: req.user!.id,
        ipAddress: req.ip,
        tx,
        bypassApprovalCheck: true
      });

      return payment;
    });

    res.status(201).json(result);
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to record payment' });
  }
});

// ═══════════ SUPPLIERS (UNIFIED WITH SUPPLIER MANAGEMENT & PROCUREMENT) ═══════════

router.get('/suppliers', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const rawSuppliers = await prisma.supplier.findMany({
      where: {
        schools: { some: { schoolId } }
      },
      include: {
        user: true,
        schools: {
          where: { schoolId }
        }
      },
      orderBy: { companyName: 'asc' }
    });

    const suppliers = rawSuppliers.map(s => {
      const schoolLink = s.schools && s.schools.length > 0 ? s.schools[0] : null;
      const meta = (s.user?.metadata as Record<string, any>) || {};
      return {
        ...s,
        companyName: s.companyName || meta.companyName || s.user?.name || 'Vendor',
        contactName: s.contactName || meta.contactName || s.user?.name || '',
        email: s.email || s.user?.email || meta.contactEmail || '',
        phone: s.phone || s.user?.phone || meta.mobileNumber || '',
        address: s.address || meta.address || '',
        regNo: meta.regNo || meta.vendorNo || '',
        incorpYear: meta.incorpYear || '',
        category: meta.category || 'Uniforms & Apparel',
        specialization: meta.specialization || '',
        designation: meta.designation || meta.contactPosition || '',
        itemsSupplied: meta.itemsSupplied || '',
        bankName: meta.bankName || (Array.isArray(meta.bankAccounts) && meta.bankAccounts[0]?.bankName) || '',
        branchCode: meta.branchCode || (Array.isArray(meta.bankAccounts) && meta.bankAccounts[0]?.branchCode) || '',
        accountNumber: meta.accountNumber || (Array.isArray(meta.bankAccounts) && meta.bankAccounts[0]?.accountNumber) || '',
        prazNo: s.prazCert || meta.prazNo || meta.prazReg || '',
        prazCert: s.prazCert || meta.prazNo || meta.prazReg || '',
        prazExpiry: meta.prazExpiry || '',
        taxNumber: s.taxClearance || meta.taxNumber || '',
        taxClearance: s.taxClearance || meta.taxNumber || '',
        taxExpiry: meta.taxExpiry || '',
        nssaExpiry: meta.nssaExpiry || '',
        docs: meta.docs || {},
        metadata: meta,
        approvalStatus: schoolLink ? schoolLink.status : 'APPROVED',
        schoolSpecificId: schoolLink?.schoolSpecificId,
        schoolSupplierId: schoolLink?.id
      };
    });

    res.json(suppliers);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch suppliers' });
  }
});

router.patch('/suppliers/:id/approve', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const supplierId = String(req.params.id);

    const schoolSupplier = await prisma.schoolSupplier.findFirst({
      where: { schoolId, supplierId }
    });

    if (!schoolSupplier) {
      return res.status(404).json({ error: 'Vendor connection not found for this institution' });
    }

    const updated = await prisma.schoolSupplier.update({
      where: { id: schoolSupplier.id },
      data: {
        status: 'APPROVED',
        schoolSpecificId: schoolSupplier.schoolSpecificId || ('VND-' + Math.random().toString(36).substr(2, 5).toUpperCase())
      }
    });

    res.json({ success: true, schoolSupplier: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to approve supplier' });
  }
});

router.post('/suppliers', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const {
      companyName,
      contactName,
      designation,
      phone,
      email,
      address,
      regNo,
      incorpYear,
      category = 'Uniforms & Apparel',
      specialization,
      itemsSupplied,
      bankName,
      branchCode,
      accountNumber,
      prazNo,
      prazExpiry,
      taxNumber,
      taxExpiry,
      nssaExpiry,
      docs
    } = req.body;

    if (!companyName || !String(companyName).trim()) {
      return res.status(400).json({ error: 'Company / Enterprise Name is required' });
    }

    const cleanCompany = String(companyName).trim();
    const cleanContact = String(contactName || cleanCompany).trim();
    const cleanEmail = (email && String(email).trim())
      ? String(email).trim().toLowerCase()
      : `vendor.${cleanCompany.toLowerCase().replace(/[^a-z0-9]+/g, '')}.${Date.now().toString().slice(-4)}@supplier.acadex.co.zw`;

    const globalId = `SUP-GLB-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    const schoolSpecificId = `SUP-AX-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

    const metadataPayload = {
      companyName: cleanCompany,
      contactName: cleanContact,
      designation: designation || 'Sales & Procurement Liaison',
      contactPosition: designation || 'Sales & Procurement Liaison',
      contactEmail: cleanEmail,
      mobileNumber: phone || '',
      regNo: regNo || '',
      incorpYear: incorpYear || String(new Date().getFullYear()),
      category: category || 'Uniforms & Apparel',
      specialization: specialization || itemsSupplied || 'Institutional Apparel & Supplies',
      itemsSupplied: itemsSupplied || '',
      address: address || '',
      bankName: bankName || '',
      branchCode: branchCode || '',
      accountNumber: accountNumber || '',
      bankAccounts: bankName || accountNumber ? [{
        accountType: 'Corporate Current',
        bankName: bankName || '',
        bankBranch: branchCode || '',
        branchCode: branchCode || '',
        accountName: cleanCompany,
        accountNumber: accountNumber || ''
      }] : [],
      prazRegistered: prazNo ? 'Yes' : 'Pending',
      prazNo: prazNo || '',
      prazReg: prazNo || '',
      prazExpiry: prazExpiry || '',
      taxNumber: taxNumber || '',
      taxClearance: taxNumber || '',
      taxExpiry: taxExpiry || '',
      nssaExpiry: nssaExpiry || '',
      globalId,
      docs: docs || {}
    };

    const result = await prisma.$transaction(async (tx) => {
      // Check if a user or supplier with this email already exists
      let existingUser = await tx.user.findUnique({ where: { email: cleanEmail } });
      if (!existingUser) {
        const bcrypt = await import('bcryptjs');
        const passwordHash = await bcrypt.hash('Password', 10);
        existingUser = await tx.user.create({
          data: {
            email: cleanEmail,
            password: passwordHash,
            name: cleanContact,
            role: 'SUPPLIER',
            schoolId,
            phone: phone || null,
            staffId: schoolSpecificId,
            status: 'ACTIVE',
            mustChangePassword: true,
            metadata: metadataPayload
          }
        });
      } else {
        existingUser = await tx.user.update({
          where: { id: existingUser.id },
          data: {
            name: cleanContact || existingUser.name,
            phone: phone || existingUser.phone,
            metadata: {
              ...((existingUser.metadata as Record<string, any>) || {}),
              ...metadataPayload
            }
          }
        });
      }

      let supplier = await tx.supplier.findUnique({ where: { email: cleanEmail } });
      if (!supplier) {
        supplier = await tx.supplier.create({
          data: {
            globalId,
            companyName: cleanCompany,
            contactName: cleanContact,
            phone: phone || null,
            email: cleanEmail,
            address: address || null,
            taxClearance: taxNumber || null,
            prazCert: prazNo || null,
            userId: existingUser.id
          }
        });
      } else {
        supplier = await tx.supplier.update({
          where: { id: supplier.id },
          data: {
            companyName: cleanCompany,
            contactName: cleanContact,
            phone: phone || supplier.phone,
            address: address || supplier.address,
            taxClearance: taxNumber || supplier.taxClearance,
            prazCert: prazNo || supplier.prazCert,
            userId: supplier.userId || existingUser.id
          }
        });
      }

      const existingLink = await tx.schoolSupplier.findFirst({
        where: { schoolId, supplierId: supplier.id }
      });

      if (!existingLink) {
        await tx.schoolSupplier.create({
          data: {
            schoolId,
            supplierId: supplier.id,
            status: 'APPROVED',
            schoolSpecificId
          }
        });
      }

      return {
        ...supplier,
        ...metadataPayload,
        approvalStatus: 'APPROVED',
        schoolSpecificId: existingLink?.schoolSpecificId || schoolSpecificId
      };
    });

    res.status(201).json(result);
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to create supplier' });
  }
});

router.patch('/suppliers/:id', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const supplierId = String(req.params.id);
    const {
      companyName,
      contactName,
      designation,
      phone,
      email,
      address,
      regNo,
      incorpYear,
      category,
      specialization,
      itemsSupplied,
      bankName,
      branchCode,
      accountNumber,
      prazNo,
      prazExpiry,
      taxNumber,
      taxExpiry,
      nssaExpiry,
      docs
    } = req.body;

    const existing = await prisma.supplier.findUnique({
      where: { id: supplierId },
      include: { user: true }
    });

    if (!existing) {
      return res.status(404).json({ error: 'Supplier not found' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const supp = await tx.supplier.update({
        where: { id: supplierId },
        data: {
          ...(companyName !== undefined && { companyName: String(companyName).trim() }),
          ...(contactName !== undefined && { contactName: String(contactName).trim() }),
          ...(phone !== undefined && { phone: String(phone).trim() }),
          ...(email !== undefined && String(email).trim() && { email: String(email).trim().toLowerCase() }),
          ...(address !== undefined && { address: String(address).trim() }),
          ...(taxNumber !== undefined && { taxClearance: String(taxNumber).trim() }),
          ...(prazNo !== undefined && { prazCert: String(prazNo).trim() })
        }
      });

      if (existing.userId && existing.user) {
        const prevMeta = (existing.user.metadata as Record<string, any>) || {};
        const nextMeta = {
          ...prevMeta,
          ...(companyName !== undefined && { companyName }),
          ...(contactName !== undefined && { contactName }),
          ...(designation !== undefined && { designation, contactPosition: designation }),
          ...(phone !== undefined && { mobileNumber: phone }),
          ...(email !== undefined && { contactEmail: email }),
          ...(address !== undefined && { address }),
          ...(regNo !== undefined && { regNo }),
          ...(incorpYear !== undefined && { incorpYear }),
          ...(category !== undefined && { category }),
          ...(specialization !== undefined && { specialization }),
          ...(itemsSupplied !== undefined && { itemsSupplied }),
          ...(bankName !== undefined && { bankName }),
          ...(branchCode !== undefined && { branchCode }),
          ...(accountNumber !== undefined && { accountNumber }),
          ...(prazNo !== undefined && { prazNo, prazReg: prazNo, prazRegistered: prazNo ? 'Yes' : 'Pending' }),
          ...(prazExpiry !== undefined && { prazExpiry }),
          ...(taxNumber !== undefined && { taxNumber, taxClearance: taxNumber }),
          ...(taxExpiry !== undefined && { taxExpiry }),
          ...(nssaExpiry !== undefined && { nssaExpiry }),
          ...(docs !== undefined && { docs: { ...(prevMeta.docs || {}), ...docs } })
        };

        await tx.user.update({
          where: { id: existing.userId },
          data: {
            ...(contactName !== undefined && { name: String(contactName).trim() }),
            ...(phone !== undefined && { phone: String(phone).trim() }),
            metadata: nextMeta
          }
        });
      }

      return supp;
    });

    res.json({ success: true, supplier: updated });
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to update supplier' });
  }
});

/**
 * @route   GET /api/uniforms/parent-summary
 * @desc    [PARENT] Summary for uniforms: requirements cross-referenced, missing items shop, order history
 *          Strict tenant isolation + parent-child linkage verification
 */
router.get('/parent-summary', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    let studentId = req.query.studentId as string;
    const userRole = req.user?.role;
    const userId = req.user!.id;
    let schoolId = req.user?.schoolId;

    if (userRole === 'PARENT') {
      const parent = await prisma.parent.findUnique({
        where: { userId },
        include: { students: { where: { status: { in: ['APPROVED', 'PENDING'] } }, include: { student: true } } }
      });

      if (!parent || parent.students.length === 0) {
        return res.status(403).json({ error: 'No student link found for this parent.' });
      }

      if (!studentId) {
        studentId = parent.students[0].studentId;
      } else {
        const isAuthorized = parent.students.some(
          ps => ps.studentId === studentId || ps.student.id === studentId
        );
        if (!isAuthorized) {
          return res.status(403).json({ error: 'Unauthorized: Student is not linked to your parent account.' });
        }
      }
    } else if (userRole === 'STUDENT') {
      const student = await prisma.student.findFirst({
        where: { OR: [{ userId }, { id: studentId || userId }] }
      });
      if (!student) return res.status(403).json({ error: 'Student record not found.' });
      studentId = student.id;
    } else if (userRole !== 'SUPER_ADMIN' && userRole !== 'SCHOOL_ADMIN' && userRole !== 'BURSAR') {
      return res.status(403).json({ error: 'Access denied.' });
    }

    if (!studentId) {
      return res.status(400).json({ error: 'studentId is required.' });
    }

    const student = await prisma.student.findUnique({
      where: { id: studentId },
      include: {
        class: true,
        school: true
      }
    });

    if (!student) {
      return res.status(404).json({ error: 'Student not found.' });
    }

    if (schoolId && student.schoolId !== schoolId) {
      return res.status(403).json({ error: 'Tenant isolation violation: Access denied.' });
    }

    const effectiveSchoolId = student.schoolId;
    const gradeLevel = student.class?.name || 'Current Grade';

    // 1. Fetch student's past uniform purchases (UniformSale) and official issuances (UniformIssuance)
    const [pastSales, pastIssuances] = await Promise.all([
      prisma.uniformSale.findMany({
        where: {
          schoolId: effectiveSchoolId,
          studentId: student.id
        },
        include: {
          items: {
            include: {
              item: true
            }
          }
        },
        orderBy: { saleDate: 'desc' }
      }),
      prisma.uniformIssuance.findMany({
        where: {
          schoolId: effectiveSchoolId,
          studentId: student.id
        },
        orderBy: { issuedAt: 'desc' }
      })
    ]);

    // Map owned quantities by itemId and item name
    const ownedMap = new Map<string, number>();
    for (const sale of pastSales) {
      for (const si of sale.items) {
        if (si.itemId) {
          ownedMap.set(si.itemId, (ownedMap.get(si.itemId) || 0) + si.quantity);
        }
        const nameKey = (si.item?.name || '').toLowerCase();
        if (nameKey) {
          ownedMap.set(nameKey, (ownedMap.get(nameKey) || 0) + si.quantity);
        }
      }
    }

    for (const iss of pastIssuances) {
      if (Array.isArray(iss.items)) {
        for (const it of iss.items as any[]) {
          if (it.productId) {
            ownedMap.set(it.productId, (ownedMap.get(it.productId) || 0) + (it.qty || 1));
          }
          const nameKey = (it.productName || it.name || '').toLowerCase();
          if (nameKey) {
            ownedMap.set(nameKey, (ownedMap.get(nameKey) || 0) + (it.qty || 1));
          }
        }
      }
    }

    // 2. Fetch real database UniformProducts AND UniformItems AND configured School Requirements
    const [rawProducts, rawItems, schoolRecord] = await Promise.all([
      prisma.uniformProduct.findMany({
        where: { schoolId: effectiveSchoolId },
        include: { category: true },
        orderBy: { name: 'asc' }
      }),
      prisma.uniformItem.findMany({
        where: { schoolId: effectiveSchoolId },
        orderBy: { name: 'asc' }
      }),
      prisma.school.findUnique({
        where: { id: effectiveSchoolId },
        select: { settings: true }
      })
    ]);

    // Compute live stock levels for legacy UniformItems from UniformStockMovement
    const stockMovements = await prisma.uniformStockMovement.groupBy({
      by: ['itemId'],
      where: { schoolId: effectiveSchoolId },
      _sum: { quantity: true }
    });
    const stockMap = new Map(stockMovements.map(s => [s.itemId, s._sum.quantity ?? 0]));

    // 3. Build Requirements Checklist from configured school.settings.uniformRequirements
    const schoolSettings = (schoolRecord?.settings as Record<string, any>) || {};
    const configuredReqs: any[] = Array.isArray(schoolSettings.uniformRequirements)
      ? schoolSettings.uniformRequirements
      : [];

    const studentGender = String((student as any).gender || '').toUpperCase();
    const filteredReqs = configuredReqs.filter((reqItem: any) => {
      const reqGender = String(reqItem.gender || 'UNISEX').toUpperCase();
      if (reqGender !== 'UNISEX' && reqGender !== 'ALL' && studentGender) {
        if (reqGender === 'BOYS' && !['MALE', 'M', 'BOY', 'BOYS'].includes(studentGender)) return false;
        if (reqGender === 'GIRLS' && !['FEMALE', 'F', 'GIRL', 'GIRLS'].includes(studentGender)) return false;
      }
      const reqClass = String(reqItem.classLevel || 'All').trim().toLowerCase();
      if (reqClass && reqClass !== 'all' && gradeLevel) {
        const gLower = gradeLevel.toLowerCase();
        if (!gLower.includes(reqClass) && !reqClass.includes(gLower)) return false;
      }
      return true;
    });

    const requirements = filteredReqs.map((reqItem: any) => {
      const nameLower = String(reqItem.name || '').toLowerCase();
      let ownedQty = (reqItem.linkedProductId && ownedMap.get(reqItem.linkedProductId)) || ownedMap.get(reqItem.id) || 0;
      if (ownedQty === 0 && nameLower) {
        ownedMap.forEach((qty, key) => {
          if (nameLower.includes(key) || key.includes(nameLower)) {
            ownedQty += qty;
          }
        });
      }

      const requiredQty = Math.max(1, Number(reqItem.requiredQty) || 1);
      const isFulfilled = ownedQty >= requiredQty;
      const isSeasonal = Boolean(reqItem.isSeasonal);

      return {
        id: reqItem.id,
        name: reqItem.name,
        category: reqItem.category || 'Uniform',
        requiredQty,
        ownedQty,
        isSeasonal,
        seasonNotes: reqItem.seasonNotes || (isSeasonal ? 'Required winter dress code' : 'Standard daily curriculum dress code'),
        linkedProductId: reqItem.linkedProductId || null,
        status: isFulfilled ? 'FULFILLED' : 'MISSING'
      };
    });

    // 4. Shop Catalog: real items from database (UniformProduct + UniformItem)
    const missingReqNames = requirements
      .filter(r => r.status === 'MISSING')
      .map(r => String(r.name || '').toLowerCase());
    const missingLinkedIds = new Set(
      requirements
        .filter(r => r.status === 'MISSING' && r.linkedProductId)
        .map(r => r.linkedProductId)
    );

    const productShopItems = rawProducts.map(prod => {
      const pNameLower = prod.name.toLowerCase();
      const isMissing =
        missingLinkedIds.has(prod.id) ||
        missingReqNames.some(rn => rn && (pNameLower.includes(rn) || rn.includes(pNameLower)));
      return {
        id: prod.id,
        name: prod.size && prod.size !== 'Standard' ? `${prod.name} (${prod.size})` : prod.name,
        price: prod.sellingPrice,
        costPrice: prod.costPrice,
        stockLevel: prod.stockQty,
        size: prod.size,
        gender: prod.gender,
        category: prod.category?.name || 'Uniform',
        isMissingForChild: isMissing
      };
    });

    const legacyShopItems = rawItems.map(item => {
      const iNameLower = item.name.toLowerCase();
      const isMissing =
        missingLinkedIds.has(item.id) ||
        missingReqNames.some(rn => rn && (iNameLower.includes(rn) || rn.includes(iNameLower)));
      return {
        id: item.id,
        name: item.name,
        price: item.sellingPrice,
        costPrice: item.costPrice,
        stockLevel: stockMap.get(item.id) ?? 0,
        category: 'Uniform',
        isMissingForChild: isMissing
      };
    });

    const shopItems = [...productShopItems, ...legacyShopItems];

    // Prioritize missing items first
    shopItems.sort((a, b) => {
      if (a.isMissingForChild && !b.isMissingForChild) return -1;
      if (!a.isMissingForChild && b.isMissingForChild) return 1;
      return a.price - b.price;
    });

    // 5. Order History from real database records (UniformSale + UniformIssuance)
    const saleOrders = pastSales.map(s => ({
      id: s.id,
      orderNumber: s.reference || `ORD-${s.id.slice(-6).toUpperCase()}`,
      date: new Date(s.saleDate).toLocaleDateString(),
      itemsCount: s.items.reduce((sum, it) => sum + it.quantity, 0),
      itemsSummary: s.items.map(si => `${si.item?.name || 'Item'} x${si.quantity}`).join(', ') || 'Uniform Order',
      totalAmount: s.totalAmount,
      paymentMode: s.paymentMode || 'Paid via Portal',
      status: 'Ready for collection ✓'
    }));

    const issuanceOrders = pastIssuances.map(iss => {
      const itemsArr = Array.isArray(iss.items) ? (iss.items as any[]) : [];
      return {
        id: iss.id,
        orderNumber: `ISS-${iss.id.slice(-6).toUpperCase()}`,
        date: new Date(iss.issuedAt).toLocaleDateString(),
        itemsCount: itemsArr.reduce((sum, it) => sum + (it.qty || 1), 0),
        itemsSummary: itemsArr.map(it => `${it.productName || it.name || 'Kit Item'} x${it.qty || 1}`).join(', ') || 'Direct Issuance',
        totalAmount: iss.totalAmount,
        paymentMode: iss.paymentStatus === 'PAID' ? 'Settled (Invoice)' : 'School Issued',
        status: iss.collectionStatus === 'COLLECTED' ? 'Collected ✓' : 'Pending Pickup'
      };
    });

    const orderHistory = [...saleOrders, ...issuanceOrders];

    res.json({
      student: {
        id: student.id,
        name: student.name,
        studentId: student.studentId,
        gradeLevel,
        schoolName: student.school.name
      },
      requirements,
      shopItems,
      orderHistory
    });
  } catch (error: any) {
    console.error('Error fetching parent uniforms summary:', error);
    res.status(500).json({ error: 'Failed to fetch uniform requirements: ' + error.message });
  }
});

/**
 * @route   POST /api/uniforms/parent-order
 * @desc    [PARENT] Place uniform / bookstore order with Paynow/InnBucks/ZiG
 */
router.post('/parent-order', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { studentId, items, paymentMode, reference } = req.body;
    let schoolId = req.user!.schoolId;

    if (!studentId || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'studentId and items list are required.' });
    }

    const student = await prisma.student.findUnique({ where: { id: studentId } });
    if (!student) {
      return res.status(404).json({ error: 'Student not found.' });
    }
    if (!schoolId) {
      schoolId = student.schoolId;
    }

    const totalAmount = items.reduce((sum: number, it: any) => sum + ((Number(it.price) || 0) * (Number(it.quantity) || 1)), 0);
    const orderRef = reference || `ORD-${Date.now().toString().slice(-6)}`;

    // Separate items into UniformProduct vs legacy UniformItem
    const itemIds = items.map((it: any) => String(it.id)).filter(Boolean);
    const [matchingProducts, matchingLegacyItems] = await Promise.all([
      prisma.uniformProduct.findMany({ where: { schoolId, id: { in: itemIds } } }),
      prisma.uniformItem.findMany({ where: { schoolId, id: { in: itemIds } } })
    ]);
    const productMap = new Map(matchingProducts.map(p => [p.id, p]));
    const legacyMap = new Map(matchingLegacyItems.map(i => [i.id, i]));

    const productOrderItems = items.filter((it: any) => productMap.has(String(it.id)));
    const legacyOrderItems = items.filter((it: any) => legacyMap.has(String(it.id)));

    // 1. Handle UniformProduct orders via UniformIssuance + UniformStockLedger
    if (productOrderItems.length > 0) {
      const issuanceTotal = productOrderItems.reduce(
        (sum: number, it: any) => sum + ((Number(it.price) || 0) * (Number(it.quantity) || 1)),
        0
      );

      await prisma.$transaction(async (tx) => {
        const issuance = await tx.uniformIssuance.create({
          data: {
            schoolId: schoolId!,
            studentId,
            term: 'Current Term',
            year: new Date().getFullYear(),
            items: productOrderItems.map((it: any) => {
              const prod = productMap.get(String(it.id))!;
              const qty = Number(it.quantity) || 1;
              const unitPrice = Number(it.price) || prod.sellingPrice;
              return {
                productId: prod.id,
                productName: prod.name,
                size: it.size || prod.size,
                qty,
                unitPrice,
                lineTotal: qty * unitPrice
              };
            }),
            totalAmount: issuanceTotal,
            paymentStatus: 'PAID',
            collectionStatus: 'PENDING',
            issuedById: req.user?.id || null,
            notes: `Ordered via Parent Portal (${paymentMode || 'Portal Payment'}) Ref: ${orderRef}`
          }
        });

        for (const it of productOrderItems) {
          const prod = productMap.get(String(it.id))!;
          const qty = Number(it.quantity) || 1;
          const newStock = Math.max(0, prod.stockQty - qty);
          await tx.uniformProduct.update({
            where: { id: prod.id },
            data: { stockQty: newStock }
          });
          await tx.uniformStockLedger.create({
            data: {
              schoolId: schoolId!,
              productId: prod.id,
              type: 'issue',
              qtyChange: -qty,
              referenceId: issuance.id,
              balanceAfter: newStock,
              unitCost: prod.costPrice || 0,
              notes: `Parent Portal Order ${orderRef}`
            }
          });
        }
      });
    }

    // 2. Handle legacy UniformItem orders via UniformSale + UniformStockMovement
    if (legacyOrderItems.length > 0) {
      const legacyTotal = legacyOrderItems.reduce(
        (sum: number, it: any) => sum + ((Number(it.price) || 0) * (Number(it.quantity) || 1)),
        0
      );
      const sale = await prisma.uniformSale.create({
        data: {
          schoolId,
          studentId,
          paymentMode: paymentMode || 'Paynow',
          reference: orderRef,
          totalAmount: legacyTotal,
          items: {
            create: legacyOrderItems.map((it: any) => ({
              itemId: it.id,
              quantity: Number(it.quantity) || 1,
              unitPrice: Number(it.price) || 0
            }))
          }
        }
      });

      for (const it of legacyOrderItems) {
        if (it.id) {
          await prisma.uniformStockMovement.create({
            data: {
              schoolId,
              itemId: it.id,
              quantity: -(Number(it.quantity) || 1),
              movementType: 'SALE_OUT',
              reference: orderRef,
              sourceType: 'uniform_sale',
              sourceId: sale.id,
              unitCost: Number(it.costPrice) || 0,
              totalCost: (Number(it.costPrice) || 0) * (Number(it.quantity) || 1)
            }
          }).catch(err => console.warn('Could not record stock movement for parent sale:', err));
        }
      }
    }

    res.json({
      success: true,
      orderNumber: orderRef,
      totalAmount,
      status: 'Ready for collection ✓'
    });
  } catch (error: any) {
    console.error('Error placing parent uniform order:', error);
    res.status(500).json({ error: 'Failed to place uniform order: ' + error.message });
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// PHASE 4: UNIFORM STORE, KITS BUILDER, POS BARCODE MODE & STOCK LEDGER
// ══════════════════════════════════════════════════════════════════════════════

// 1. Categories
router.get('/categories', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const categories = await prisma.uniformCategory.findMany({
      where: { schoolId },
      include: {
        _count: { select: { products: true } }
      },
      orderBy: { name: 'asc' }
    });
    res.json(categories);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to fetch uniform categories: ' + error.message });
  }
});

router.post('/categories', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { name, description } = req.body;
    if (!name) return res.status(400).json({ error: 'Name is required' });

    const category = await prisma.uniformCategory.create({
      data: { schoolId, name, description }
    });
    res.status(201).json(category);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to create category: ' + error.message });
  }
});

// 2. Products
router.get('/products', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { categoryId, gender, size, search } = req.query;

    const where: any = { schoolId };
    if (categoryId) where.categoryId = String(categoryId);
    if (gender) where.gender = String(gender);
    if (size) where.size = String(size);
    if (search) {
      where.OR = [
        { name: { contains: String(search), mode: 'insensitive' } },
        { barcode: { contains: String(search), mode: 'insensitive' } },
        { size: { contains: String(search), mode: 'insensitive' } }
      ];
    }

    const products = await prisma.uniformProduct.findMany({
      where,
      include: { category: true },
      orderBy: [{ name: 'asc' }, { size: 'asc' }]
    });
    res.json(products);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to fetch uniform products: ' + error.message });
  }
});

router.post('/products', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const {
      name,
      categoryId,
      gender = 'UNISEX',
      size = 'Standard',
      ageRange,
      costPrice = 0,
      sellingPrice = 0,
      stockQty = 0,
      minStockAlert = 5,
      barcode
    } = req.body;

    if (!name) return res.status(400).json({ error: 'Product name is required' });

    const finalBarcode = (barcode && String(barcode).trim()) || `UNI-${Math.floor(100000 + Math.random() * 900000)}`;

    const product = await prisma.$transaction(async (tx) => {
      const created = await tx.uniformProduct.create({
        data: {
          schoolId,
          name,
          categoryId: categoryId || null,
          gender,
          size,
          ageRange: ageRange || null,
          costPrice: Number(costPrice) || 0,
          sellingPrice: Number(sellingPrice) || 0,
          stockQty: Number(stockQty) || 0,
          minStockAlert: Number(minStockAlert) || 5,
          barcode: finalBarcode
        }
      });

      if (Number(stockQty) > 0) {
        await tx.uniformStockLedger.create({
          data: {
            schoolId,
            productId: created.id,
            type: 'purchase',
            qtyChange: Number(stockQty),
            referenceId: 'INITIAL_STOCK',
            balanceAfter: Number(stockQty),
            unitCost: Number(costPrice) || 0,
            notes: 'Initial stock intake'
          }
        });
      }

      return created;
    });

    res.status(201).json(product);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to create uniform product: ' + error.message });
  }
});

router.patch('/products/:id', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { id } = req.params;
    const {
      name,
      categoryId,
      gender,
      size,
      ageRange,
      costPrice,
      sellingPrice,
      minStockAlert,
      barcode
    } = req.body;

    const updated = await prisma.uniformProduct.updateMany({
      where: { id: String(id), schoolId },
      data: {
        ...(name !== undefined && { name }),
        ...(categoryId !== undefined && { categoryId }),
        ...(gender !== undefined && { gender }),
        ...(size !== undefined && { size }),
        ...(ageRange !== undefined && { ageRange }),
        ...(costPrice !== undefined && { costPrice: Number(costPrice) }),
        ...(sellingPrice !== undefined && { sellingPrice: Number(sellingPrice) }),
        ...(minStockAlert !== undefined && { minStockAlert: Number(minStockAlert) }),
        ...(barcode !== undefined && { barcode })
      }
    });

    res.json({ success: true, count: updated.count });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to update uniform product: ' + error.message });
  }
});

// Barcode scanner lookup (for POS and inventory)
router.get('/barcode/:barcode', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { barcode } = req.params;

    const product = await prisma.uniformProduct.findFirst({
      where: { schoolId, barcode: String(barcode) },
      include: { category: true }
    });

    if (!product) {
      return res.status(404).json({ error: `No uniform product found for barcode ${barcode}` });
    }

    res.json(product);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to lookup barcode: ' + error.message });
  }
});

// 3. Kits Builder
router.get('/kits', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { classLevel, gender } = req.query;

    const where: any = { schoolId };
    if (classLevel) where.classLevel = String(classLevel);
    if (gender) where.gender = String(gender);

    const kits = await prisma.uniformKit.findMany({
      where,
      orderBy: { name: 'asc' }
    });
    res.json(kits);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to fetch uniform kits: ' + error.message });
  }
});

router.post('/kits', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { name, classLevel, gender = 'UNISEX', items = [], totalPrice } = req.body;

    if (!name || !classLevel) {
      return res.status(400).json({ error: 'Kit name and classLevel are required' });
    }

    const calculatedTotal = (Array.isArray(items) && items.length > 0)
      ? items.reduce((sum: number, it: any) => sum + (Number(it.unitPrice || 0) * Number(it.qty || 1)), 0)
      : (Number(totalPrice) || 0);

    const kit = await prisma.uniformKit.create({
      data: {
        schoolId,
        name,
        classLevel,
        gender,
        items,
        totalPrice: calculatedTotal
      }
    });

    res.status(201).json(kit);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to create uniform kit: ' + error.message });
  }
});

router.patch('/kits/:id', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { id } = req.params;
    const { name, classLevel, gender, items, totalPrice } = req.body;

    const data: any = {};
    if (name !== undefined) data.name = name;
    if (classLevel !== undefined) data.classLevel = classLevel;
    if (gender !== undefined) data.gender = gender;
    if (items !== undefined) {
      data.items = items;
      if (totalPrice === undefined && Array.isArray(items)) {
        data.totalPrice = items.reduce((sum: number, it: any) => sum + (Number(it.unitPrice || 0) * Number(it.qty || 1)), 0);
      }
    }
    if (totalPrice !== undefined) data.totalPrice = Number(totalPrice);

    const updated = await prisma.uniformKit.updateMany({
      where: { id: String(id), schoolId },
      data
    });

    res.json({ success: true, count: updated.count });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to update uniform kit: ' + error.message });
  }
});

router.delete('/kits/:id', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { id } = req.params;

    await prisma.uniformKit.deleteMany({
      where: { id: String(id), schoolId }
    });

    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to delete uniform kit: ' + error.message });
  }
});

// 4. Issue Uniform / Kit to Student
router.post('/issue-kit', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const {
      studentId,
      kitId,
      items, // array of { productId, qty, unitPrice, size }
      termId = 'term_1',
      term = 'Term 1',
      year = 2026,
      notes,
      autoInvoice = true
    } = req.body;

    if (!studentId) {
      return res.status(400).json({ error: 'studentId is required' });
    }

    const student = await prisma.student.findFirst({
      where: { id: studentId, schoolId },
      include: { class: true }
    });
    if (!student) {
      return res.status(404).json({ error: 'Student not found in this school' });
    }

    // Prepare line items
    let issuanceItems: any[] = [];
    if (Array.isArray(items) && items.length > 0) {
      issuanceItems = items;
    } else if (kitId) {
      const kit = await prisma.uniformKit.findFirst({ where: { id: kitId, schoolId } });
      if (!kit) return res.status(404).json({ error: 'Uniform kit not found' });
      issuanceItems = (kit.items as any[]) || [];
    } else {
      return res.status(400).json({ error: 'Provide either kitId or items list' });
    }

    if (issuanceItems.length === 0) {
      return res.status(400).json({ error: 'No items to issue' });
    }

    // Process issuance transactionally
    const result = await prisma.$transaction(async (tx) => {
      let grandTotal = 0;
      let totalCogs = 0;
      const normalizedItems: any[] = [];

      for (const it of issuanceItems) {
        const prod = await tx.uniformProduct.findFirst({
          where: { id: it.productId, schoolId }
        });
        if (!prod) {
          throw new Error(`Product not found with id ${it.productId}`);
        }

        const qty = Number(it.qty) || 1;
        if (prod.stockQty < qty) {
          throw new Error(`Insufficient stock for ${prod.name} (${prod.size}): available ${prod.stockQty}, requested ${qty}`);
        }

        const unitPrice = Number(it.unitPrice ?? prod.sellingPrice);
        const lineTotal = unitPrice * qty;
        grandTotal += lineTotal;
        totalCogs += prod.costPrice * qty;

        const updatedProd = await tx.uniformProduct.update({
          where: { id: prod.id },
          data: { stockQty: { decrement: qty } }
        });

        await tx.uniformStockLedger.create({
          data: {
            schoolId,
            productId: prod.id,
            type: 'issuance',
            qtyChange: -qty,
            referenceId: `STUDENT-${student.studentId || student.id.slice(-4)}`,
            balanceAfter: updatedProd.stockQty,
            unitCost: prod.costPrice,
            notes: `Issued to ${student.name} (${student.studentId || ''})`
          }
        });

        normalizedItems.push({
          productId: prod.id,
          productName: prod.name,
          size: it.size || prod.size,
          qty,
          unitPrice,
          total: lineTotal
        });
      }

      // Create issuance record
      const issuance = await tx.uniformIssuance.create({
        data: {
          schoolId,
          studentId: student.id,
          termId,
          term,
          year: Number(year) || 2026,
          items: normalizedItems,
          totalAmount: grandTotal,
          issuedById: req.user!.id,
          paymentStatus: autoInvoice ? 'INVOICED' : 'PENDING',
          collectionStatus: 'COLLECTED',
          notes: notes || null
        }
      });

      let invoice = null;
      if (autoInvoice && grandTotal > 0) {
        const invResult = await BursarService.createStudentInvoice({
          schoolId,
          idempotencyKey: `uniform_${issuance.id}`,
          studentId: student.id,
          termId,
          term,
          year: Number(year) || 2026,
          currency: 'USD',
          sourceModule: 'uniforms',
          sourceId: issuance.id,
          dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
          items: normalizedItems.map(item => ({
            billingItemCode: 'UNIF',
            description: `Uniform: ${item.productName} (${item.size}) x${item.qty}`,
            quantity: item.qty,
            unitPrice: item.unitPrice,
            revenueAccountCode: '4041', // Uniform Store Sales
            totalAmount: item.total
          })),
          createdBy: req.user!.id,
          tx
        });
        invoice = invResult.invoice;

        await tx.uniformIssuance.update({
          where: { id: issuance.id },
          data: { invoiceId: invoice.id }
        });

        // Record COGS double-entry: DR COGS (5041) / CR Inventory Uniform Store (1210)
        if (totalCogs > 0) {
          await LedgerService.postDoubleEntry({
            tenantId: schoolId,
            debitCode: '5041', // Uniform Cost of Goods Sold
            creditCode: '1210', // Inventory — Uniform Store
            amount: Math.round(totalCogs * 100) / 100,
            description: `COGS: Uniform issuance to ${student.name} (${issuance.id.slice(-6)})`,
            sourceModule: 'uniform_cogs',
            reference: issuance.id,
            userId: req.user!.id,
            ipAddress: req.ip,
            tx,
            bypassApprovalCheck: true
          });
        }
      }

      return { issuance, invoice };
    });

    res.status(201).json({
      success: true,
      issuance: result.issuance,
      invoice: result.invoice
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to issue uniform' });
  }
});

// 5. Returns & Exchanges with Credit Note Reversal
router.post('/issuances/:id/return', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { id } = req.params;
    const { returnItems = [], reason = 'Uniform return / sizing exchange' } = req.body;

    const issuance = await prisma.uniformIssuance.findFirst({
      where: { id: String(id), schoolId },
      include: {
        student: true,
        invoice: {
          include: { items: true }
        }
      }
    });

    if (!issuance) {
      return res.status(404).json({ error: 'Issuance record not found' });
    }

    const itemsOnRecord = (issuance.items as any[]) || [];
    let returnTotal = 0;
    let restockedCogs = 0;

    const result = await prisma.$transaction(async (tx) => {
      for (const ret of returnItems) {
        const prod = await tx.uniformProduct.findFirst({
          where: { id: ret.productId, schoolId }
        });
        if (!prod) continue;

        const qty = Number(ret.qty) || 1;
        const matchingRecord = itemsOnRecord.find(it => it.productId === ret.productId);
        const unitPrice = matchingRecord ? Number(matchingRecord.unitPrice) : prod.sellingPrice;
        const lineTotal = unitPrice * qty;
        returnTotal += lineTotal;
        restockedCogs += prod.costPrice * qty;

        const updatedProd = await tx.uniformProduct.update({
          where: { id: prod.id },
          data: { stockQty: { increment: qty } }
        });

        await tx.uniformStockLedger.create({
          data: {
            schoolId,
            productId: prod.id,
            type: 'return',
            qtyChange: qty,
            referenceId: `RET-${issuance.id.slice(-6)}`,
            balanceAfter: updatedProd.stockQty,
            unitCost: prod.costPrice,
            notes: `Return from ${issuance.student?.name || 'student'}: ${reason}`
          }
        });
      }

      // If invoiced, issue credit note or adjust receivable
      let creditNote = null;
      if (issuance.invoice && returnTotal > 0) {
        // Find journal entry associated with the invoice if posted
        const journal = await tx.journalEntry.findFirst({
          where: {
            schoolId,
            isReversed: false,
            ...(issuance.invoice.journalEntryId
              ? { id: issuance.invoice.journalEntryId }
              : { sourceType: 'invoice', sourceId: issuance.invoice.id })
          }
        });

        if (journal) {
          const proRataRatio = issuance.totalAmount > 0
            ? Math.min(1.0, returnTotal / issuance.totalAmount)
            : 1.0;

          creditNote = await CreditNoteService.createCreditNote({
            schoolId,
            originalJournalEntryId: journal.id,
            reason: `Uniform return reversal: ${reason}`,
            issuedByUserId: req.user!.id,
            ipAddress: req.ip,
            proRataRatio
          });
        }

        // Restock COGS reversal entry: DR Inventory (1210) / CR COGS (5041)
        if (restockedCogs > 0) {
          await LedgerService.postDoubleEntry({
            tenantId: schoolId,
            debitCode: '1210', // Inventory Uniform Store
            creditCode: '5041', // Uniform COGS
            amount: Math.round(restockedCogs * 100) / 100,
            description: `COGS Return reversal: ${issuance.student?.name} (${issuance.id.slice(-6)})`,
            sourceModule: 'uniform_cogs_return',
            reference: issuance.id,
            userId: req.user!.id,
            ipAddress: req.ip,
            tx,
            bypassApprovalCheck: true
          });
        }
      }

      return { returnTotal, creditNote };
    });

    res.json({
      success: true,
      message: `Processed return of $${result.returnTotal.toFixed(2)}`,
      creditNote: result.creditNote
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to process return: ' + error.message });
  }
});

// 6. Low stock alerts
router.get('/low-stock-alerts', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const allProducts = await prisma.uniformProduct.findMany({
      where: { schoolId },
      include: { category: true },
      orderBy: { stockQty: 'asc' }
    });
    const filtered = allProducts.filter(p => p.stockQty <= p.minStockAlert);

    res.json(filtered);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to fetch low stock alerts: ' + error.message });
  }
});

// Reorder Requisition creation
router.post('/reorder-requisition', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { items, supplierId, notes } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'At least one item required for requisition' });
    }

    const estimatedTotal = items.reduce((sum: number, it: any) => sum + (Number(it.costPrice || 0) * Number(it.reorderQty || 1)), 0);
    const refNumber = `REQ-UNIF-${Date.now().toString().slice(-6)}`;

    const requisition = await prisma.requisition.create({
      data: {
        schoolId,
        refNumber,
        title: `Uniform Stock Reorder (${items.length} items)`,
        description: notes || `Uniform stock replenishment`,
        estimatedAmount: estimatedTotal,
        requisitionType: 'UNIFORM_STOCK_RESTOCK',
        requesterId: req.user!.id,
        status: 'PENDING',
        items: items.map((it: any) => ({
          productId: it.productId,
          name: it.name,
          size: it.size,
          quantity: it.reorderQty,
          estimatedCost: it.costPrice
        }))
      }
    });

    res.status(201).json({
      success: true,
      requisitionId: requisition.id,
      refNumber: requisition.refNumber,
      estimatedTotal
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to create reorder requisition: ' + error.message });
  }
});

// 7. GRN Restock intake with Double-Entry posting
router.post('/grn-receive', requireAuth, requireRole('BURSAR', 'SCHOOL_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { supplierId, grnNumber, items = [], notes } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'items list is required' });
    }

    const result = await prisma.$transaction(async (tx) => {
      let totalAmount = 0;
      const ref = grnNumber || `GRN-${Date.now().toString().slice(-6)}`;

      for (const it of items) {
        const prod = await tx.uniformProduct.findFirst({
          where: { id: it.productId, schoolId }
        });
        if (!prod) continue;

        const qty = Number(it.qty) || 0;
        const unitCost = Number(it.unitCost ?? prod.costPrice) || 0;
        totalAmount += unitCost * qty;

        const updatedProd = await tx.uniformProduct.update({
          where: { id: prod.id },
          data: {
            stockQty: { increment: qty },
            costPrice: unitCost > 0 ? unitCost : prod.costPrice
          }
        });

        await tx.uniformStockLedger.create({
          data: {
            schoolId,
            productId: prod.id,
            type: 'purchase',
            qtyChange: qty,
            referenceId: ref,
            balanceAfter: updatedProd.stockQty,
            unitCost,
            notes: notes || `GRN Received: ${ref}`
          }
        });
      }

      // Post double entry: DR Inventory Uniforms (1210) / CR Accounts Payable (2010)
      let journal = null;
      if (totalAmount > 0) {
        journal = await LedgerService.postDoubleEntry({
          tenantId: schoolId,
          debitCode: '1210', // Inventory — Uniform Store
          creditCode: '2010', // Trade Creditors / Accounts Payable
          amount: Math.round(totalAmount * 100) / 100,
          description: `GRN Restock: ${ref} (${items.length} items)`,
          sourceModule: 'uniform_grn',
          reference: ref,
          supplierId: supplierId || undefined,
          userId: req.user!.id,
          ipAddress: req.ip,
          tx,
          bypassApprovalCheck: true
        });
      }

      return { ref, totalAmount, journal };
    });

    res.status(201).json({
      success: true,
      grnNumber: result.ref,
      totalAmount: result.totalAmount,
      journalEntryId: result.journal?.id
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to receive GRN stock: ' + error.message });
  }
});

// 8. Stock Ledger History
router.get('/stock-ledger', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { productId, type } = req.query;

    const where: any = { schoolId };
    if (productId) where.productId = String(productId);
    if (type) where.type = String(type);

    const history = await prisma.uniformStockLedger.findMany({
      where,
      include: { product: true },
      orderBy: { createdAt: 'desc' },
      take: 100
    });

    res.json(history);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to fetch stock ledger: ' + error.message });
  }
});

export default router;

