import express, { Response } from 'express';
import { requireAuth, requireRole, AuthRequest } from '../middleware/auth';
import prisma from '../lib/prisma';

const router = express.Router();

// GET all vehicles for user's school
router.get('/', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const vehicles = await prisma.schoolVehicle.findMany({
      where: { schoolId },
      orderBy: { createdAt: 'desc' }
    });
    res.json(vehicles);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch vehicles' });
  }
});

// POST create a vehicle
router.post('/', requireAuth, requireRole('SCHOOL_ADMIN', 'BURSAR', 'ANCILLARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { 
      name, number, model, quantity, yearMade, 
      driverName, driverLicense, driverContact, status, description,
      vehicleNumber, vehicleModel, note, registrationNumber, seatingCapacity
    } = req.body;

    const resolvedNumber = number || vehicleNumber || registrationNumber || 'BUS-01';
    const resolvedName = name || vehicleNumber || resolvedNumber;
    const resolvedModel = model || vehicleModel || '';
    const resolvedDesc = description || note || (seatingCapacity ? `${seatingCapacity} seats` : undefined);
    
    const vehicle = await prisma.schoolVehicle.create({
      data: {
        schoolId,
        name: resolvedName,
        number: resolvedNumber,
        model: resolvedModel,
        quantity: quantity ? parseInt(quantity) : (seatingCapacity ? parseInt(seatingCapacity) : 1),
        yearMade,
        driverName,
        driverLicense,
        driverContact,
        status: status || 'Available',
        description: resolvedDesc
      }
    });

    // Automatically register as general school asset
    try {
      const school = await prisma.school.findUnique({
        where: { id: schoolId },
        select: { code: true }
      });
      const schoolPrefix = school?.code || 'AST';
      const count = await prisma.asset.count({ where: { schoolId } });
      const assetNumber = `${schoolPrefix}-AST-${String(count + 1).padStart(4, '0')}`;

      await prisma.asset.create({
        data: {
          schoolId,
          assetNumber,
          name: `${name} (${number})`,
          category: 'vehicles',
          serialNumber: number,
          condition: 'good',
          purchaseDate: new Date()
        }
      });
    } catch (assetError) {
      console.error('Failed to auto-register vehicle as asset:', assetError);
    }

    res.status(201).json(vehicle);
  } catch (error) {
    res.status(500).json({ error: 'Failed to create vehicle' });
  }
});

// PUT update a vehicle
router.put('/:id', requireAuth, requireRole('SCHOOL_ADMIN', 'BURSAR', 'ANCILLARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { id } = req.params;
    const { 
      name, number, model, quantity, yearMade, 
      driverName, driverLicense, driverContact, status, description,
      vehicleNumber, vehicleModel, note, registrationNumber, seatingCapacity 
    } = req.body;
    
    const vehicle = await prisma.schoolVehicle.update({
      where: { id: id as string, schoolId },
      data: {
        name: name || vehicleNumber || undefined,
        number: number || vehicleNumber || registrationNumber || undefined,
        model: model || vehicleModel || undefined,
        quantity: quantity ? parseInt(quantity) : (seatingCapacity ? parseInt(seatingCapacity) : undefined),
        yearMade,
        driverName,
        driverLicense,
        driverContact,
        status,
        description: description || note || undefined
      }
    });
    res.json(vehicle);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update vehicle' });
  }
});

// DELETE a vehicle
router.delete('/:id', requireAuth, requireRole('SCHOOL_ADMIN', 'BURSAR', 'ANCILLARY'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { id } = req.params;
    
    await prisma.schoolVehicle.delete({
      where: { id: id as string, schoolId }
    });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete vehicle' });
  }
});

export default router;
