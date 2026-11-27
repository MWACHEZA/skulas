import express, { Response, NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import { requireAuth, requireRole, AuthRequest } from '../middleware/auth';
import prisma from '../lib/prisma';
import { BursarService } from '../services/bursar.service';
import { logAction } from '../utils/audit';

const router = express.Router();

// Zimbabwe phone validation: +263 followed by 9 digits, no leading 0
const ZW_PHONE_REGEX = /^\+263[1-9]\d{8}$/;

function normalizeZwPhone(phone: string): string {
  return phone.replace(/[\s-]/g, '').trim();
}

// Vehicle photo upload (max 2MB)
const transportStorageDir = path.join(__dirname, '../../storage/transport');
if (!fs.existsSync(transportStorageDir)) {
  fs.mkdirSync(transportStorageDir, { recursive: true });
}
const vehiclePhotoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, transportStorageDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
      const safeExt = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? ext : '.jpg';
      cb(null, `vehicle-${Date.now()}-${Math.round(Math.random() * 1e6)}${safeExt}`);
    }
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG, or WEBP images under 2MB are allowed'));
    }
  }
});

// Helper: check if transport is enabled for the school
async function isTransportEnabledForSchool(schoolId: string): Promise<boolean> {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { transportEnabled: true, subscription: true }
  });
  if (!school) return false;
  if (school.transportEnabled) return true;
  const sub = (school.subscription as Record<string, any>) || {};
  return Boolean(sub?.modules?.transport);
}

// Middleware: block transport endpoints if module is disabled
async function requireTransportEnabled(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const schoolId = req.user?.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });
    const enabled = await isTransportEnabledForSchool(schoolId);
    if (!enabled) {
      return res.status(403).json({
        error: 'Transport & Fleet module is not enabled for this school.',
        code: 'TRANSPORT_DISABLED'
      });
    }
    next();
  } catch {
    res.status(500).json({ error: 'Failed to verify transport module status' });
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// MODULE STATUS & OPTIONAL TOGGLE
// ═════════════════════════════════════════════════════════════════════════════
router.get('/status', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const [enabled, school] = await Promise.all([
      isTransportEnabledForSchool(schoolId),
      prisma.school.findUnique({ where: { id: schoolId }, select: { transportTier: true } })
    ]);
    res.json({
      transportEnabled: enabled,
      transportTier: school?.transportTier || 'basic',
      schoolId
    });
  } catch {
    res.status(500).json({ error: 'Failed to fetch transport status' });
  }
});

router.put('/tier', requireAuth, requireRole('SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const tier = String(req.body?.transportTier || '').toLowerCase();
    if (!['basic', 'standard', 'premium'].includes(tier)) {
      return res.status(400).json({ error: 'Invalid transportTier. Must be basic, standard, or premium.' });
    }
    if (tier === 'premium') {
      return res.status(400).json({ error: 'Premium tier (hardware GPS trackers) is reserved for a future release.' });
    }

    await prisma.school.update({
      where: { id: schoolId },
      data: { transportTier: tier }
    });

    await logAction(req, 'UPDATE_TRANSPORT_TIER', 'School', schoolId, { transportTier: tier });
    res.json({ success: true, transportTier: tier });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update transport tier' });
  }
});

router.put('/toggle', requireAuth, requireRole('SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const enabled = Boolean(req.body?.transportEnabled);
    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { subscription: true }
    });
    const currentSub = (school?.subscription as Record<string, any>) || {};
    const currentModules = (currentSub.modules as Record<string, any>) || {};

    await prisma.school.update({
      where: { id: schoolId },
      data: {
        transportEnabled: enabled,
        subscription: {
          ...currentSub,
          modules: {
            ...currentModules,
            transport: enabled
          }
        }
      }
    });

    await logAction(req, 'TOGGLE_TRANSPORT_MODULE', 'School', schoolId, { transportEnabled: enabled });
    res.json({ success: true, transportEnabled: enabled });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update transport module toggle' });
  }
});

// All routes below require transportEnabled = true
router.use(requireAuth, requireTransportEnabled);

// ═════════════════════════════════════════════════════════════════════════════
// COMPLIANCE ALERTS (30-day insurance/fitness/licence expiry + overdue service)
// ═════════════════════════════════════════════════════════════════════════════
router.get('/alerts', requireRole('SCHOOL_ADMIN', 'BURSAR', 'ANCILLARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const now = new Date();
    const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const [vehicles, drivers] = await Promise.all([
      prisma.schoolVehicle.findMany({
        where: { schoolId },
        select: {
          id: true,
          name: true,
          regNo: true,
          number: true,
          insuranceExpiry: true,
          fitnessExpiry: true,
          serviceDue: true,
          status: true
        }
      }),
      prisma.transportDriver.findMany({
        where: { schoolId, status: 'Active' },
        select: {
          id: true,
          fullName: true,
          licenceNo: true,
          licenceExpiry: true
        }
      })
    ]);

    const alerts: Array<{
      id: string;
      entityType: 'VEHICLE' | 'DRIVER';
      entityId: string;
      entityName: string;
      category: 'INSURANCE' | 'FITNESS' | 'SERVICE' | 'LICENCE';
      severity: 'CRITICAL' | 'WARNING';
      dueDate: string;
      message: string;
    }> = [];

    for (const v of vehicles) {
      const label = `${v.name} (${v.regNo || v.number})`;
      if (v.insuranceExpiry && v.insuranceExpiry <= in30Days) {
        const expired = v.insuranceExpiry < now;
        alerts.push({
          id: `ins-${v.id}`,
          entityType: 'VEHICLE',
          entityId: v.id,
          entityName: label,
          category: 'INSURANCE',
          severity: expired ? 'CRITICAL' : 'WARNING',
          dueDate: v.insuranceExpiry.toISOString(),
          message: expired ? `Insurance EXPIRED on ${v.insuranceExpiry.toISOString().slice(0, 10)}` : `Insurance expires on ${v.insuranceExpiry.toISOString().slice(0, 10)}`
        });
      }
      if (v.fitnessExpiry && v.fitnessExpiry <= in30Days) {
        const expired = v.fitnessExpiry < now;
        alerts.push({
          id: `fit-${v.id}`,
          entityType: 'VEHICLE',
          entityId: v.id,
          entityName: label,
          category: 'FITNESS',
          severity: expired ? 'CRITICAL' : 'WARNING',
          dueDate: v.fitnessExpiry.toISOString(),
          message: expired ? `VID Fitness EXPIRED on ${v.fitnessExpiry.toISOString().slice(0, 10)}` : `VID Fitness expires on ${v.fitnessExpiry.toISOString().slice(0, 10)}`
        });
      }
      if (v.serviceDue && v.serviceDue <= in30Days) {
        const overdue = v.serviceDue < now;
        alerts.push({
          id: `srv-${v.id}`,
          entityType: 'VEHICLE',
          entityId: v.id,
          entityName: label,
          category: 'SERVICE',
          severity: overdue ? 'CRITICAL' : 'WARNING',
          dueDate: v.serviceDue.toISOString(),
          message: overdue ? `Service OVERDUE since ${v.serviceDue.toISOString().slice(0, 10)}` : `Service due on ${v.serviceDue.toISOString().slice(0, 10)}`
        });
      }
    }

    for (const d of drivers) {
      if (d.licenceExpiry && d.licenceExpiry <= in30Days) {
        const expired = d.licenceExpiry < now;
        alerts.push({
          id: `lic-${d.id}`,
          entityType: 'DRIVER',
          entityId: d.id,
          entityName: `${d.fullName} (${d.licenceNo})`,
          category: 'LICENCE',
          severity: expired ? 'CRITICAL' : 'WARNING',
          dueDate: d.licenceExpiry.toISOString(),
          message: expired ? `Driver licence EXPIRED on ${d.licenceExpiry.toISOString().slice(0, 10)}` : `Driver licence expires on ${d.licenceExpiry.toISOString().slice(0, 10)}`
        });
      }
    }

    alerts.sort((a, b) => (a.severity === 'CRITICAL' && b.severity !== 'CRITICAL' ? -1 : a.dueDate.localeCompare(b.dueDate)));
    res.json({ alerts, count: alerts.length });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to compute compliance alerts' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// VEHICLES
// ═════════════════════════════════════════════════════════════════════════════
router.get('/vehicles', requireRole('SCHOOL_ADMIN', 'BURSAR', 'ANCILLARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const search = String(req.query.search || '').trim();
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '50'), 10) || 50));

    const where: any = { schoolId };
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { regNo: { contains: search, mode: 'insensitive' } },
        { number: { contains: search, mode: 'insensitive' } },
        { ownerName: { contains: search, mode: 'insensitive' } }
      ];
    }

    const [total, vehicles, activeCounts] = await Promise.all([
      prisma.schoolVehicle.count({ where }),
      prisma.schoolVehicle.findMany({
        where,
        include: {
          driver: { select: { id: true, fullName: true, phone: true, licenceNo: true } }
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit
      }),
      prisma.studentTransportAllocation.groupBy({
        by: ['vehicleId'],
        where: { schoolId, status: 'ACTIVE', vehicleId: { not: null } },
        _count: { _all: true }
      })
    ]);

    const countMap = new Map<string, number>();
    for (const row of activeCounts) {
      if (row.vehicleId) countMap.set(row.vehicleId, row._count._all);
    }

    const items = vehicles.map(v => {
      const activeAllocations = countMap.get(v.id) || 0;
      return {
        ...v,
        regNo: v.regNo || v.number,
        activeAllocations,
        seatsLeft: Math.max(0, v.capacity - activeAllocations)
      };
    });

    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch vehicles' });
  }
});

router.post('/vehicles', requireRole('SCHOOL_ADMIN', 'BURSAR', 'ANCILLARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const {
      name, regNo, type = 'Bus', capacity = 30, ownerType = 'School Owned', ownerName,
      driverId, insuranceExpiry, fitnessExpiry, serviceDue, status = 'Active', description
    } = req.body;

    const cleanReg = String(regNo || '').trim().toUpperCase();
    if (!cleanReg) return res.status(400).json({ error: 'Registration number (reg_no) is required' });
    const cap = parseInt(String(capacity), 10);
    if (isNaN(cap) || cap < 1) return res.status(400).json({ error: 'Capacity must be at least 1' });

    const existing = await prisma.schoolVehicle.findFirst({ where: { schoolId, regNo: cleanReg } });
    if (existing) return res.status(409).json({ error: `Vehicle with reg no ${cleanReg} already exists` });

    const vehicle = await prisma.schoolVehicle.create({
      data: {
        schoolId,
        name: String(name || cleanReg).trim(),
        number: cleanReg,
        regNo: cleanReg,
        type,
        capacity: cap,
        ownerType,
        ownerName: ownerName ? String(ownerName).trim() : null,
        driverId: driverId || null,
        insuranceExpiry: insuranceExpiry ? new Date(insuranceExpiry) : null,
        fitnessExpiry: fitnessExpiry ? new Date(fitnessExpiry) : null,
        serviceDue: serviceDue ? new Date(serviceDue) : null,
        status,
        description: description || null
      },
      include: { driver: true }
    });

    await logAction(req, 'CREATE_VEHICLE', 'SchoolVehicle', vehicle.id, { regNo: cleanReg, capacity: cap });
    res.status(201).json({ ...vehicle, activeAllocations: 0, seatsLeft: vehicle.capacity });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to create vehicle' });
  }
});

router.put('/vehicles/:id', requireRole('SCHOOL_ADMIN', 'BURSAR', 'ANCILLARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const id = String(req.params.id);
    const existing = await prisma.schoolVehicle.findFirst({ where: { id, schoolId } });
    if (!existing) return res.status(404).json({ error: 'Vehicle not found' });

    const {
      name, regNo, type, capacity, ownerType, ownerName,
      driverId, insuranceExpiry, fitnessExpiry, serviceDue, status, description
    } = req.body;

    const cleanReg = regNo !== undefined ? String(regNo).trim().toUpperCase() : existing.regNo || existing.number;
    if (cleanReg !== (existing.regNo || existing.number)) {
      const dup = await prisma.schoolVehicle.findFirst({ where: { schoolId, regNo: cleanReg, id: { not: id } } });
      if (dup) return res.status(409).json({ error: `Vehicle with reg no ${cleanReg} already exists` });
    }

    const updated = await prisma.schoolVehicle.update({
      where: { id },
      data: {
        name: name !== undefined ? String(name).trim() : existing.name,
        number: cleanReg,
        regNo: cleanReg,
        type: type ?? existing.type,
        capacity: capacity !== undefined ? Math.max(1, parseInt(String(capacity), 10) || existing.capacity) : existing.capacity,
        ownerType: ownerType ?? existing.ownerType,
        ownerName: ownerName !== undefined ? (ownerName ? String(ownerName).trim() : null) : existing.ownerName,
        driverId: driverId !== undefined ? (driverId || null) : existing.driverId,
        insuranceExpiry: insuranceExpiry !== undefined ? (insuranceExpiry ? new Date(insuranceExpiry) : null) : existing.insuranceExpiry,
        fitnessExpiry: fitnessExpiry !== undefined ? (fitnessExpiry ? new Date(fitnessExpiry) : null) : existing.fitnessExpiry,
        serviceDue: serviceDue !== undefined ? (serviceDue ? new Date(serviceDue) : null) : existing.serviceDue,
        status: status ?? existing.status,
        description: description !== undefined ? description : existing.description
      },
      include: { driver: true }
    });

    await logAction(req, 'UPDATE_VEHICLE', 'SchoolVehicle', updated.id, { regNo: cleanReg });
    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update vehicle' });
  }
});

router.post('/vehicles/:id/photo', requireRole('SCHOOL_ADMIN', 'BURSAR', 'ANCILLARY'), vehiclePhotoUpload.single('photo'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const id = String(req.params.id);
    if (!req.file) return res.status(400).json({ error: 'Photo file is required (max 2MB)' });

    const existing = await prisma.schoolVehicle.findFirst({ where: { id, schoolId } });
    if (!existing) return res.status(404).json({ error: 'Vehicle not found' });

    const photoUrl = `/transport/${req.file.filename}`;
    const updated = await prisma.schoolVehicle.update({
      where: { id },
      data: { photoUrl }
    });
    res.json({ success: true, photoUrl: updated.photoUrl });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to upload vehicle photo' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// DRIVERS
// ═════════════════════════════════════════════════════════════════════════════
router.get('/drivers', requireRole('SCHOOL_ADMIN', 'BURSAR', 'ANCILLARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const search = String(req.query.search || '').trim();
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '50'), 10) || 50));

    const where: any = { schoolId };
    if (search) {
      where.OR = [
        { fullName: { contains: search, mode: 'insensitive' } },
        { licenceNo: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search, mode: 'insensitive' } }
      ];
    }

    const [total, items] = await Promise.all([
      prisma.transportDriver.count({ where }),
      prisma.transportDriver.findMany({
        where,
        include: {
          user: { select: { id: true, name: true, email: true, role: true } },
          vehicles: { select: { id: true, name: true, regNo: true } }
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit
      })
    ]);

    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch drivers' });
  }
});

router.post('/drivers', requireRole('SCHOOL_ADMIN', 'BURSAR', 'ANCILLARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { fullName, licenceNo, licenceExpiry, phone, status = 'Active', userId } = req.body;

    if (!fullName || !licenceNo || !phone) {
      return res.status(400).json({ error: 'Full name, licence number, and phone are required' });
    }
    const cleanPhone = normalizeZwPhone(String(phone));
    if (!ZW_PHONE_REGEX.test(cleanPhone)) {
      return res.status(400).json({ error: 'Phone must use Zimbabwe format +263 followed by 9 digits with no leading 0 (e.g. +263771234567)' });
    }

    const cleanLicence = String(licenceNo).trim().toUpperCase();
    const dup = await prisma.transportDriver.findUnique({ where: { licenceNo: cleanLicence } });
    if (dup) return res.status(409).json({ error: `Driver licence ${cleanLicence} already exists` });

    const driver = await prisma.transportDriver.create({
      data: {
        schoolId,
        fullName: String(fullName).trim(),
        licenceNo: cleanLicence,
        licenceExpiry: licenceExpiry ? new Date(licenceExpiry) : null,
        phone: cleanPhone,
        status,
        userId: userId || null
      }
    });

    await logAction(req, 'CREATE_DRIVER', 'TransportDriver', driver.id, { fullName: driver.fullName, licenceNo: cleanLicence });
    res.status(201).json(driver);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to create driver' });
  }
});

router.put('/drivers/:id', requireRole('SCHOOL_ADMIN', 'BURSAR', 'ANCILLARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const id = String(req.params.id);
    const existing = await prisma.transportDriver.findFirst({ where: { id, schoolId } });
    if (!existing) return res.status(404).json({ error: 'Driver not found' });

    const { fullName, licenceNo, licenceExpiry, phone, status, userId } = req.body;
    let cleanPhone = existing.phone;
    if (phone !== undefined) {
      cleanPhone = normalizeZwPhone(String(phone));
      if (!ZW_PHONE_REGEX.test(cleanPhone)) {
        return res.status(400).json({ error: 'Phone must use Zimbabwe format +263 followed by 9 digits with no leading 0 (e.g. +263771234567)' });
      }
    }

    const cleanLicence = licenceNo !== undefined ? String(licenceNo).trim().toUpperCase() : existing.licenceNo;
    if (cleanLicence !== existing.licenceNo) {
      const dup = await prisma.transportDriver.findUnique({ where: { licenceNo: cleanLicence } });
      if (dup) return res.status(409).json({ error: `Driver licence ${cleanLicence} already exists` });
    }

    const updated = await prisma.transportDriver.update({
      where: { id },
      data: {
        fullName: fullName !== undefined ? String(fullName).trim() : existing.fullName,
        licenceNo: cleanLicence,
        licenceExpiry: licenceExpiry !== undefined ? (licenceExpiry ? new Date(licenceExpiry) : null) : existing.licenceExpiry,
        phone: cleanPhone,
        status: status ?? existing.status,
        userId: userId !== undefined ? (userId || null) : existing.userId
      }
    });

    await logAction(req, 'UPDATE_DRIVER', 'TransportDriver', updated.id, { fullName: updated.fullName });
    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update driver' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// ROUTES & ORDERED STOPS (Fees belong to the STOP, always ordered by stopOrder)
// ═════════════════════════════════════════════════════════════════════════════
router.get('/routes', requireRole('SCHOOL_ADMIN', 'BURSAR', 'ANCILLARY', 'TEACHER', 'PARENT'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const search = String(req.query.search || '').trim();
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '50'), 10) || 50));

    const where: any = { schoolId };
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { routeStops: { some: { stopName: { contains: search, mode: 'insensitive' } } } }
      ];
    }

    const [total, routes, activeVehicleCounts] = await Promise.all([
      prisma.transportRoute.count({ where }),
      prisma.transportRoute.findMany({
        where,
        include: {
          assignedVehicle: { select: { id: true, name: true, regNo: true, number: true, capacity: true, status: true } },
          assignedDriver: { select: { id: true, fullName: true, phone: true } },
          routeStops: { orderBy: { stopOrder: 'asc' } }
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit
      }),
      prisma.studentTransportAllocation.groupBy({
        by: ['vehicleId'],
        where: { schoolId, status: 'ACTIVE', vehicleId: { not: null } },
        _count: { _all: true }
      })
    ]);

    const vehicleCountMap = new Map<string, number>();
    for (const row of activeVehicleCounts) {
      if (row.vehicleId) vehicleCountMap.set(row.vehicleId, row._count._all);
    }

    const items = routes.map(r => {
      const cap = r.assignedVehicle?.capacity || 0;
      const used = r.vehicleId ? (vehicleCountMap.get(r.vehicleId) || 0) : 0;
      return {
        ...r,
        seatsLeft: r.assignedVehicle ? Math.max(0, cap - used) : null,
        activeAllocations: used
      };
    });

    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch routes' });
  }
});

router.post('/routes', requireRole('SCHOOL_ADMIN', 'BURSAR', 'ANCILLARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { name, vehicleId, driverId, status = 'Active', description, stops = [] } = req.body;
    if (!name) return res.status(400).json({ error: 'Route name is required' });

    const route = await prisma.$transaction(async (tx) => {
      const created = await tx.transportRoute.create({
        data: {
          schoolId,
          name: String(name).trim(),
          vehicleId: vehicleId || null,
          driverId: driverId || null,
          status,
          description: description || null
        }
      });

      if (Array.isArray(stops) && stops.length > 0) {
        await tx.transportRouteStop.createMany({
          data: stops.map((s: any, idx: number) => ({
            schoolId,
            routeId: created.id,
            stopName: String(s.stopName || '').trim(),
            stopOrder: Number(s.stopOrder ?? idx + 1),
            feePerTerm: Number(s.feePerTerm || 0),
            feePerMonth: Number(s.feePerMonth || 0),
            latitude: s.latitude !== undefined && s.latitude !== '' ? Number(s.latitude) : null,
            longitude: s.longitude !== undefined && s.longitude !== '' ? Number(s.longitude) : null
          }))
        });
      }

      return tx.transportRoute.findUnique({
        where: { id: created.id },
        include: {
          assignedVehicle: true,
          assignedDriver: true,
          routeStops: { orderBy: { stopOrder: 'asc' } }
        }
      });
    });

    await logAction(req, 'CREATE_ROUTE', 'TransportRoute', route!.id, { name: route!.name });
    res.status(201).json(route);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to create route' });
  }
});

router.put('/routes/:id', requireRole('SCHOOL_ADMIN', 'BURSAR', 'ANCILLARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const id = String(req.params.id);
    const existing = await prisma.transportRoute.findFirst({ where: { id, schoolId } });
    if (!existing) return res.status(404).json({ error: 'Route not found' });

    const { name, vehicleId, driverId, status, description, stops } = req.body;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.transportRoute.update({
        where: { id },
        data: {
          name: name !== undefined ? String(name).trim() : existing.name,
          vehicleId: vehicleId !== undefined ? (vehicleId || null) : existing.vehicleId,
          driverId: driverId !== undefined ? (driverId || null) : existing.driverId,
          status: status ?? existing.status,
          description: description !== undefined ? description : existing.description
        }
      });

      if (Array.isArray(stops)) {
        const keepIds: string[] = [];
        for (let idx = 0; idx < stops.length; idx++) {
          const s = stops[idx];
          const stopData = {
            stopName: String(s.stopName || '').trim(),
            stopOrder: Number(s.stopOrder ?? idx + 1),
            feePerTerm: Number(s.feePerTerm || 0),
            feePerMonth: Number(s.feePerMonth || 0),
            latitude: s.latitude !== undefined && s.latitude !== '' && s.latitude !== null ? Number(s.latitude) : null,
            longitude: s.longitude !== undefined && s.longitude !== '' && s.longitude !== null ? Number(s.longitude) : null
          };
          if (s.id) {
            await tx.transportRouteStop.updateMany({
              where: { id: s.id, routeId: id, schoolId },
              data: stopData
            });
            keepIds.push(s.id);
          } else if (stopData.stopName) {
            const createdStop = await tx.transportRouteStop.create({
              data: { schoolId, routeId: id, ...stopData }
            });
            keepIds.push(createdStop.id);
          }
        }
        await tx.transportRouteStop.deleteMany({
          where: { routeId: id, schoolId, id: { notIn: keepIds } }
        });
      }

      return tx.transportRoute.findUnique({
        where: { id },
        include: {
          assignedVehicle: true,
          assignedDriver: true,
          routeStops: { orderBy: { stopOrder: 'asc' } }
        }
      });
    });

    await logAction(req, 'UPDATE_ROUTE', 'TransportRoute', id, { name: updated?.name });
    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update route' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// STUDENT ALLOCATIONS (1 ACTIVE per student + capacity check + Bursar invoice)
// ═════════════════════════════════════════════════════════════════════════════
router.get('/allocations', requireRole('SCHOOL_ADMIN', 'BURSAR', 'ANCILLARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const search = String(req.query.search || '').trim();
    const status = String(req.query.status || 'ALL').trim();
    const routeId = String(req.query.routeId || '').trim();
    const vehicleId = String(req.query.vehicleId || '').trim();
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '50'), 10) || 50));

    const where: any = { schoolId };
    if (status && status !== 'ALL') where.status = status;
    if (routeId) where.routeId = routeId;
    if (vehicleId) where.vehicleId = vehicleId;
    if (search) {
      where.OR = [
        { student: { name: { contains: search, mode: 'insensitive' } } },
        { student: { studentId: { contains: search, mode: 'insensitive' } } },
        { route: { name: { contains: search, mode: 'insensitive' } } },
        { stop: { stopName: { contains: search, mode: 'insensitive' } } },
        { vehicle: { regNo: { contains: search, mode: 'insensitive' } } }
      ];
    }

    const [total, items] = await Promise.all([
      prisma.studentTransportAllocation.count({ where }),
      prisma.studentTransportAllocation.findMany({
        where,
        include: {
          student: { select: { id: true, studentId: true, name: true, class: { select: { id: true, name: true } } } },
          route: { select: { id: true, name: true } },
          stop: { select: { id: true, stopName: true, stopOrder: true, feePerTerm: true, feePerMonth: true } },
          vehicle: { select: { id: true, name: true, regNo: true, number: true, capacity: true } }
        },
        orderBy: [{ status: 'asc' }, { startDate: 'desc' }],
        skip: (page - 1) * limit,
        take: limit
      })
    ]);

    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch allocations' });
  }
});

router.post('/allocations', requireRole('SCHOOL_ADMIN', 'BURSAR', 'ANCILLARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const {
      studentId,
      routeId,
      stopId,
      vehicleId: requestedVehicleId,
      tripType = 'Return',
      feeAmount: feeOverride,
      paymentPlan = 'Per Term',
      transportType = 'School Bus',
      collectedBySchool = true,
      termId = 'term_1',
      year = new Date().getFullYear(),
      startDate
    } = req.body;

    if (!studentId) return res.status(400).json({ error: 'Student is required' });

    const student = await prisma.student.findFirst({ where: { id: studentId, schoolId } });
    if (!student) return res.status(404).json({ error: 'Student not found in this school' });

    const route = routeId ? await prisma.transportRoute.findFirst({ where: { id: routeId, schoolId } }) : null;
    const stop = stopId ? await prisma.transportRouteStop.findFirst({ where: { id: stopId, schoolId } }) : null;
    const resolvedVehicleId = requestedVehicleId || route?.vehicleId || null;

    // Auto-fill fee from stop unless bursar/admin provided an explicit override
    const baseStopFee = stop
      ? (paymentPlan === 'Per Month' ? stop.feePerMonth : stop.feePerTerm)
      : 0;
    const finalFee = feeOverride !== undefined && feeOverride !== '' && feeOverride !== null
      ? Math.max(0, Number(feeOverride))
      : baseStopFee;

    const result = await prisma.$transaction(async (tx) => {
      // 1. Capacity check on target vehicle
      if (resolvedVehicleId) {
        const vehicle = await tx.schoolVehicle.findFirst({ where: { id: resolvedVehicleId, schoolId } });
        if (!vehicle) throw new Error('Selected vehicle not found');

        const activeOnVehicle = await tx.studentTransportAllocation.count({
          where: {
            schoolId,
            vehicleId: resolvedVehicleId,
            status: 'ACTIVE',
            studentId: { not: studentId }
          }
        });

        if (activeOnVehicle >= vehicle.capacity) {
          const err = new Error(`Vehicle ${vehicle.name} (${vehicle.regNo || vehicle.number}) is at full capacity (${vehicle.capacity}/${vehicle.capacity}). 0 seats left.`);
          (err as any).statusCode = 400;
          throw err;
        }
      }

      // 2. End any existing ACTIVE allocation for this student (keep history)
      const now = new Date();
      await tx.studentTransportAllocation.updateMany({
        where: { schoolId, studentId, status: 'ACTIVE' },
        data: { status: 'DROPPED', endDate: now, cancelledAt: now }
      });

      // 3. Create new ACTIVE allocation
      const allocation = await tx.studentTransportAllocation.create({
        data: {
          schoolId,
          studentId,
          routeId: route?.id || null,
          stopId: stop?.id || null,
          vehicleId: resolvedVehicleId,
          tripType,
          paymentPlan,
          transportType,
          collectedBySchool: Boolean(collectedBySchool),
          termId,
          year: Number(year),
          feeAmount: finalFee,
          status: 'ACTIVE',
          startDate: startDate ? new Date(startDate) : now
        },
        include: {
          student: { select: { id: true, studentId: true, name: true } },
          route: { select: { id: true, name: true } },
          stop: { select: { id: true, stopName: true, stopOrder: true } },
          vehicle: { select: { id: true, name: true, regNo: true, capacity: true } }
        }
      });

      return allocation;
    });

    // 4. Separate invoice line item via BursarService ONLY when collectedBySchool === true and fee > 0
    let invoiceId: string | null = null;
    const isBillableTransport = Boolean(collectedBySchool) && finalFee > 0 && !['Walk', 'Parent Drop-off', 'None'].includes(transportType);
    if (isBillableTransport) {
      const invRes = await BursarService.createStudentInvoice({
        schoolId,
        studentId,
        idempotencyKey: `transport_alloc_${result.id}`,
        sourceModule: 'transport',
        sourceId: result.id,
        term: termId,
        year: Number(year),
        currency: 'USD',
        items: [
          {
            billingItemCode: 'TRANSPORT',
            description: `Transport Fee — ${result.route?.name || transportType}${result.stop ? ` (${result.stop.stopName})` : ''} [${tripType} • ${paymentPlan}]`,
            quantity: 1,
            unitPrice: finalFee,
            totalAmount: finalFee,
            revenueAccountCode: '4030'
          }
        ]
      });
      invoiceId = invRes.invoice.id;
      await prisma.studentTransportAllocation.update({
        where: { id: result.id },
        data: { invoiceId }
      });
    }

    await logAction(req, 'ALLOCATE_STUDENT_TRANSPORT', 'StudentTransportAllocation', result.id, {
      studentId,
      routeId: result.routeId,
      stopId: result.stopId,
      vehicleId: result.vehicleId,
      feeAmount: finalFee,
      collectedBySchool: Boolean(collectedBySchool),
      invoiceId
    });

    res.status(201).json({
      allocation: { ...result, invoiceId },
      billingNote: Boolean(collectedBySchool)
        ? (invoiceId ? 'Separate transport fee line item posted to student invoice.' : 'No fee charged.')
        : 'Pay direct to operator - not school debt'
    });
  } catch (error: any) {
    const code = error.statusCode || 500;
    res.status(code).json({ error: error.message || 'Failed to allocate student transport' });
  }
});

router.patch('/allocations/:id/status', requireRole('SCHOOL_ADMIN', 'BURSAR', 'ANCILLARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const id = String(req.params.id);
    const { status } = req.body;
    if (!['ACTIVE', 'SUSPENDED', 'DROPPED'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status. Use ACTIVE, SUSPENDED, or DROPPED' });
    }

    const existing = await prisma.studentTransportAllocation.findFirst({ where: { id, schoolId } });
    if (!existing) return res.status(404).json({ error: 'Allocation not found' });

    const updated = await prisma.studentTransportAllocation.update({
      where: { id },
      data: {
        status,
        endDate: status === 'DROPPED' ? new Date() : null,
        cancelledAt: status === 'DROPPED' ? new Date() : null
      }
    });

    await logAction(req, 'UPDATE_TRANSPORT_ALLOCATION_STATUS', 'StudentTransportAllocation', id, { status });
    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update allocation status' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// ADMIN LIVE BUS DASHBOARD (Per-Bus Boarded/Total, Absent, Missing, Red Flags)
// ═════════════════════════════════════════════════════════════════════════════
router.get('/live-dashboard', requireRole('SCHOOL_ADMIN', 'BURSAR', 'ANCILLARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const dateStr = String(req.query.date || new Date().toISOString().slice(0, 10)).slice(0, 10);

    const [routes, todayTrips, allocations, absences] = await Promise.all([
      prisma.transportRoute.findMany({
        where: { schoolId, status: 'Active' },
        include: {
          assignedVehicle: { select: { id: true, name: true, regNo: true, number: true, capacity: true } },
          assignedDriver: { select: { id: true, fullName: true, phone: true } }
        }
      }),
      prisma.transportTrip.findMany({
        where: { schoolId, tripDate: dateStr },
        include: { events: { orderBy: { timestamp: 'asc' } } },
        orderBy: { startedAt: 'desc' }
      }),
      prisma.studentTransportAllocation.findMany({
        where: { schoolId, status: 'ACTIVE' },
        include: {
          student: { select: { id: true, studentId: true, name: true, phone: true, guardianName: true, class: { select: { name: true } } } },
          stop: { select: { stopName: true, stopOrder: true } }
        }
      }),
      prisma.transportDailyOverride.findMany({
        where: { schoolId, date: dateStr, overrideType: 'ABSENT_TODAY', status: 'APPROVED' }
      })
    ]);

    const parentAbsentSet = new Set(absences.map(a => a.studentId));

    const buses = routes.map(route => {
      const routeAllocs = allocations.filter(a => a.routeId === route.id);
      const latestTrip = todayTrips.find(t => t.routeId === route.id) || null;

      const statusMap = new Map<string, string>();
      if (latestTrip) {
        for (const ev of latestTrip.events) {
          if (ev.eventType === 'UNDO') statusMap.delete(ev.studentId);
          else statusMap.set(ev.studentId, ev.eventType);
        }
      }

      let boarded = 0;
      let absent = 0;
      const didNotBoardFlags: Array<{
        studentId: string;
        studentCode: string;
        studentName: string;
        grade: string;
        stopName: string;
        guardianPhone: string | null;
        flag: string;
      }> = [];

      for (const a of routeAllocs) {
        const st = statusMap.get(a.studentId);
        if (st === 'BOARDED' || st === 'ARRIVED_AT_SCHOOL' || st === 'DROPPED_OFF') {
          boarded++;
        } else if (st === 'ABSENT' || parentAbsentSet.has(a.studentId)) {
          absent++;
        } else if (latestTrip) {
          didNotBoardFlags.push({
            studentId: a.studentId,
            studentCode: a.student?.studentId || '',
            studentName: a.student?.name || 'Student',
            grade: a.student?.class?.name || '',
            stopName: a.stop?.stopName || 'Stop',
            guardianPhone: a.student?.phone || null,
            flag: 'Did Not Board - Call Parent'
          });
        }
      }

      return {
        routeId: route.id,
        routeName: route.name,
        vehicle: route.assignedVehicle ? `${route.assignedVehicle.name} (${route.assignedVehicle.regNo || route.assignedVehicle.number})` : 'Unassigned',
        driver: route.assignedDriver ? `${route.assignedDriver.fullName} (${route.assignedDriver.phone})` : 'Unassigned',
        tripStatus: latestTrip?.status || 'NOT_STARTED',
        tripType: latestTrip?.tripType || null,
        lastStatusLabel: latestTrip?.lastStatusLabel || null,
        problemType: latestTrip?.problemType || null,
        totalExpected: routeAllocs.length,
        boarded,
        absent,
        missing: didNotBoardFlags.length,
        didNotBoardFlags
      };
    });

    res.json({ date: dateStr, buses });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load live bus dashboard' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// PHASE 5 — BILLING FLAGS & USAGE METERING
// ═════════════════════════════════════════════════════════════════════════════
router.get('/billing-summary', requireRole('SCHOOL_ADMIN', 'BURSAR', 'SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const termId = String(req.query.termId || 'term_1');
    const year = Number(req.query.year || new Date().getFullYear());

    const [school, activeTransportedStudents, smsRows] = await Promise.all([
      prisma.school.findUnique({
        where: { id: schoolId },
        select: { transportEnabled: true, transportTier: true, name: true }
      }),
      prisma.studentTransportAllocation.count({
        where: {
          schoolId,
          status: 'ACTIVE',
          transportType: { notIn: ['Walk', 'Parent Drop-off', 'None'] }
        }
      }),
      prisma.transportSmsUsage.findMany({
        where: { schoolId, termId, year },
        select: { studentId: true, smsCount: true }
      })
    ]);

    const transportTier = school?.transportTier || 'basic';
    const includedSmsPerStudent = 10;
    const ratePerStudent = transportTier === 'standard' ? 1.5 : 0;
    const extraSmsRate = 0.04;

    const totalSmsUsed = smsRows.reduce((sum, r) => sum + r.smsCount, 0);
    const extraSmsCount = smsRows.reduce((sum, r) => sum + Math.max(0, r.smsCount - includedSmsPerStudent), 0);

    const standardTierFee = Math.round(activeTransportedStudents * ratePerStudent * 100) / 100;
    const extraSmsFee = Math.round(extraSmsCount * extraSmsRate * 100) / 100;
    const totalEstimatedBill = Math.round((standardTierFee + extraSmsFee) * 100) / 100;

    res.json({
      schoolId,
      schoolName: school?.name || '',
      transportEnabled: Boolean(school?.transportEnabled),
      transportTier,
      termId,
      year,
      activeTransportedStudents,
      ratePerStudent,
      standardTierFee,
      totalSmsUsed,
      includedSmsPerStudent,
      extraSmsCount,
      extraSmsRate,
      extraSmsFee,
      totalEstimatedBill,
      tiers: {
        basic: { label: 'Basic', pricePerStudent: 0, features: 'Records, Routes, Stops, Capacity & Fees only (Phase 1)' },
        standard: { label: 'Standard', pricePerStudent: 1.5, features: 'Adds Driver App, Parent View, Notifications & Live Map (Phases 2–4)' },
        premium: { label: 'Premium (Reserved)', pricePerStudent: null, features: 'Reserved for hardware GPS trackers (Teltonika / Queclink)' }
      }
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to compute transport billing summary' });
  }
});

export default router;

