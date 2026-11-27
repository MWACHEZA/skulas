import express, { Response } from 'express';
import { requireAuth, AuthRequest } from '../middleware/auth';
import prisma from '../lib/prisma';
import { NotificationService } from '../services/notifications';
import { logAction } from '../utils/audit';

const router = express.Router();

// Helper: resolve students linked to the logged-in parent (strictly parent's own children)
async function getParentLinkedStudentIds(req: AuthRequest): Promise<{ schoolId: string; studentIds: string[] }> {
  const userId = req.user!.id;
  const schoolId = req.user!.schoolId!;

  const parent = await prisma.parent.findFirst({
    where: { userId },
    include: { students: { select: { studentId: true } } }
  });

  if (parent && parent.students.length > 0) {
    return { schoolId, studentIds: parent.students.map(s => s.studentId) };
  }

  // Fallback for SCHOOL_ADMIN previewing parent view
  if (['SCHOOL_ADMIN', 'SUPER_ADMIN'].includes(req.user!.role)) {
    const sample = await prisma.studentTransportAllocation.findMany({
      where: { schoolId, status: 'ACTIVE' },
      select: { studentId: true },
      take: 3
    });
    return { schoolId, studentIds: sample.map(s => s.studentId) };
  }

  return { schoolId, studentIds: [] };
}

function deriveParentStatus(trip: any, latestEvent: string | null): {
  status: string;
  color: string;
  etaText: string;
} {
  if (!trip) {
    return { status: 'Not Started', color: '#64748b', etaText: 'Trip has not started yet' };
  }
  if (trip.problemType) {
    return {
      status: 'Bus Delayed',
      color: '#dc2626',
      etaText: `Delay reported: ${trip.problemType}${trip.etaMinutes ? ` • ETA ~${trip.etaMinutes} min` : ''}`
    };
  }
  if (latestEvent === 'DROPPED_OFF') {
    return { status: 'Child Dropped Off', color: '#059669', etaText: 'Safely dropped off at stop' };
  }
  if (latestEvent === 'ARRIVED_AT_SCHOOL') {
    return { status: 'Child Arrived At School', color: '#059669', etaText: 'Safely arrived at school campus' };
  }
  if (latestEvent === 'BOARDED') {
    return {
      status: 'Child Boarded',
      color: '#2563eb',
      etaText: trip.etaMinutes ? `On board • ETA ${trip.etaMinutes} min` : 'On board the school bus'
    };
  }
  if (trip.lastStatusLabel === 'Arrived At Stop') {
    return { status: 'Arrived At Your Stop', color: '#d97706', etaText: 'Bus is at the stop now' };
  }
  return {
    status: 'On Route',
    color: '#0284c7',
    etaText: trip.etaMinutes ? `Bus on route • ETA ~${trip.etaMinutes} min` : 'Bus is currently on route'
  };
}

/**
 * @route   GET /api/transport-parent/overview
 * @desc    Parent view: top status card, timeline, daily pickup PIN, driver info, live map pins, transport fee
 */
router.get('/overview', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { schoolId, studentIds } = await getParentLinkedStudentIds(req);
    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { name: true, address: true, transportEnabled: true, transportTier: true, subscription: true }
    });
    const sub = (school?.subscription as Record<string, any>) || {};
    if (!school?.transportEnabled && !sub?.modules?.transport) {
      return res.json({ transportEnabled: false, transportTier: school?.transportTier || 'basic', children: [] });
    }
    if ((school?.transportTier || 'basic') === 'basic') {
      return res.json({
        transportEnabled: true,
        transportTier: 'basic',
        upgradeRequired: true,
        message: 'Live Parent Transport Tracking requires the Standard transport tier.',
        children: []
      });
    }

    if (studentIds.length === 0) {
      return res.json({ transportEnabled: true, children: [] });
    }

    const today = new Date().toISOString().slice(0, 10);
    const allocations = await prisma.studentTransportAllocation.findMany({
      where: { schoolId, studentId: { in: studentIds }, status: 'ACTIVE' },
      include: {
        student: { select: { id: true, studentId: true, name: true, class: { select: { name: true } } } },
        route: {
          include: {
            assignedDriver: { select: { id: true, fullName: true, phone: true } },
            assignedVehicle: { select: { id: true, name: true, regNo: true, number: true, photoUrl: true } },
            routeStops: { orderBy: { stopOrder: 'asc' } }
          }
        },
        stop: true,
        vehicle: { select: { id: true, name: true, regNo: true, number: true, photoUrl: true } }
      }
    });

    const children = [];
    for (const alloc of allocations) {
      const stu = alloc.student;
      if (!stu) continue;

      // Active or latest trip today on this route
      const trip = alloc.routeId
        ? await prisma.transportTrip.findFirst({
            where: { schoolId, routeId: alloc.routeId, tripDate: today },
            include: {
              events: {
                where: { studentId: stu.id },
                orderBy: { timestamp: 'asc' }
              }
            },
            orderBy: { startedAt: 'desc' }
          })
        : null;

      // Today's timeline for this child
      const rawEvents = trip?.events || [];
      let latestEvent: string | null = null;
      const timeline = [];
      for (const ev of rawEvents) {
        if (ev.eventType === 'UNDO') {
          latestEvent = null;
        } else {
          latestEvent = ev.eventType;
        }
        timeline.push({
          id: ev.id,
          eventType: ev.eventType,
          timestamp: ev.timestamp,
          confirmedBy: ev.confirmedBy || 'Driver',
          notes: ev.notes
        });
      }

      const statusCard = deriveParentStatus(trip, latestEvent);

      // Daily 4-digit Pickup PIN (shown ONLY to parent)
      let pinRecord = await prisma.transportPickupPin.findUnique({
        where: { studentId_date: { studentId: stu.id, date: today } }
      });
      if (!pinRecord) {
        pinRecord = await prisma.transportPickupPin.create({
          data: {
            schoolId,
            studentId: stu.id,
            date: today,
            pinCode: String(Math.floor(1000 + Math.random() * 9000))
          }
        });
      }

      // Today's overrides (Absence / Stop change)
      const todayOverrides = await prisma.transportDailyOverride.findMany({
        where: { schoolId, studentId: stu.id, date: today },
        orderBy: { createdAt: 'desc' }
      });

      // Separate Transport Fee breakdown
      let paid = 0;
      if (alloc.invoiceId) {
        const inv = await prisma.studentInvoice.findUnique({
          where: { id: alloc.invoiceId },
          include: { allocations: true }
        });
        if (inv) {
          paid = inv.allocations.reduce((sum, a) => sum + a.allocatedAmount, 0);
        }
      }
      const total = alloc.collectedBySchool ? alloc.feeAmount : 0;
      const balance = Math.max(0, total - paid);

      const driver = alloc.route?.assignedDriver || null;
      const vehicle = alloc.vehicle || alloc.route?.assignedVehicle || null;

      children.push({
        studentId: stu.id,
        studentCode: stu.studentId,
        studentName: stu.name,
        grade: stu.class?.name || '',
        allocationId: alloc.id,
        routeId: alloc.routeId,
        routeName: alloc.route?.name || alloc.transportType,
        currentStop: alloc.stop,
        availableStops: alloc.route?.routeStops || [],
        statusCard,
        timeline,
        pickupPin: {
          code: pinRecord.pinCode,
          date: today,
          used: pinRecord.used
        },
        driver: driver
          ? { fullName: driver.fullName, phone: driver.phone, regNo: vehicle?.regNo || vehicle?.number || '—', vehicleName: vehicle?.name || 'School Bus', photoUrl: vehicle?.photoUrl || null }
          : null,
        liveMap: {
          tripActive: trip?.status === 'IN_PROGRESS',
          lastStatusLabel: trip?.lastStatusLabel || statusCard.status,
          busLat: trip?.lastLat ?? null,
          busLng: trip?.lastLng ?? null,
          speedKmh: trip?.lastSpeedKmh ?? null,
          lastUpdated: trip?.lastGpsAt || trip?.updatedAt || null,
          etaMinutes: trip?.etaMinutes ?? null,
          myStopLat: alloc.stop?.latitude ?? null,
          myStopLng: alloc.stop?.longitude ?? null,
          myStopName: alloc.stop?.stopName || 'My Stop',
          schoolName: school?.name || 'School'
        },
        fees: {
          collectedBySchool: alloc.collectedBySchool,
          total,
          paid,
          balance,
          paymentPlan: alloc.paymentPlan,
          note: alloc.collectedBySchool ? null : 'Pay direct to operator - not school debt'
        },
        todayOverrides
      });
    }

    res.json({ transportEnabled: true, date: today, children });
  } catch (error: any) {
    console.error('Parent transport overview error:', error);
    res.status(500).json({ error: error.message || 'Failed to load transport overview' });
  }
});

/**
 * @route   POST /api/transport-parent/absence
 * @desc    Parent reports child absent for today (driver sees "Do not wait")
 */
router.post('/absence', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { schoolId, studentIds } = await getParentLinkedStudentIds(req);
    const { studentId, notes } = req.body;
    if (!studentId || !studentIds.includes(studentId)) {
      return res.status(403).json({ error: 'You can only report absence for your own linked child.' });
    }

    const today = new Date().toISOString().slice(0, 10);
    const override = await prisma.transportDailyOverride.create({
      data: {
        schoolId,
        studentId,
        date: today,
        overrideType: 'ABSENT_TODAY',
        status: 'APPROVED',
        requestedBy: req.user!.id,
        notes: notes || 'Parent reported absent — Do not wait'
      }
    });

    await logAction(req, 'PARENT_TRANSPORT_ABSENCE', 'TransportDailyOverride', override.id, { studentId, date: today });
    res.status(201).json({ success: true, override, message: 'Absence reported for today. Driver will see "Do not wait".' });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to report absence' });
  }
});

/**
 * @route   POST /api/transport-parent/change-stop
 * @desc    Parent requests a stop change for today; if fee differs, routes to Bursar for approval (never changes term fee automatically)
 */
router.post('/change-stop', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { schoolId, studentIds } = await getParentLinkedStudentIds(req);
    const { studentId, requestedStopId, notes } = req.body;
    if (!studentId || !studentIds.includes(studentId)) {
      return res.status(403).json({ error: 'You can only request a stop change for your own linked child.' });
    }
    if (!requestedStopId) return res.status(400).json({ error: 'Requested stop is required' });

    const [alloc, newStop] = await Promise.all([
      prisma.studentTransportAllocation.findFirst({
        where: { schoolId, studentId, status: 'ACTIVE' },
        include: { stop: true }
      }),
      prisma.transportRouteStop.findFirst({ where: { id: requestedStopId, schoolId } })
    ]);

    if (!alloc) return res.status(404).json({ error: 'No active transport allocation found' });
    if (!newStop) return res.status(404).json({ error: 'Selected stop not found' });

    const currentFee = alloc.stop
      ? (alloc.paymentPlan === 'Per Month' ? alloc.stop.feePerMonth : alloc.stop.feePerTerm)
      : alloc.feeAmount;
    const newFee = alloc.paymentPlan === 'Per Month' ? newStop.feePerMonth : newStop.feePerTerm;
    const feeDifference = Number((newFee - currentFee).toFixed(2));
    const requiresBursar = Math.abs(feeDifference) > 0.01;

    const today = new Date().toISOString().slice(0, 10);
    const override = await prisma.transportDailyOverride.create({
      data: {
        schoolId,
        studentId,
        date: today,
        overrideType: 'STOP_CHANGE_TODAY',
        requestedStopId: newStop.id,
        feeDifference,
        status: requiresBursar ? 'PENDING_BURSAR' : 'APPROVED',
        requestedBy: req.user!.id,
        notes: notes || `Stop change to ${newStop.stopName}`
      }
    });

    await logAction(req, 'PARENT_TRANSPORT_STOP_CHANGE', 'TransportDailyOverride', override.id, {
      studentId,
      requestedStopId: newStop.id,
      feeDifference,
      status: override.status
    });

    res.status(201).json({
      success: true,
      override,
      message: requiresBursar
        ? `Stop fee differs by $${feeDifference.toFixed(2)}. Sent to Bursar for approval — your term fee was NOT changed.`
        : `Stop changed to ${newStop.stopName} for today.`
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to request stop change' });
  }
});

/**
 * @route   POST /api/transport-parent/report-late
 * @desc    Parent reports late bus (alerts Admin and Driver)
 */
router.post('/report-late', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { schoolId, studentIds } = await getParentLinkedStudentIds(req);
    const { studentId, notes } = req.body;
    if (!studentId || !studentIds.includes(studentId)) {
      return res.status(403).json({ error: 'Unauthorized student reference' });
    }

    const alloc = await prisma.studentTransportAllocation.findFirst({
      where: { schoolId, studentId, status: 'ACTIVE' },
      include: {
        student: { select: { name: true } },
        route: { include: { assignedDriver: { select: { fullName: true, phone: true } } } }
      }
    });

    if (alloc?.route?.assignedDriver?.phone) {
      await NotificationService.sendSms(
        alloc.route.assignedDriver.phone,
        `ACADEX LATE BUS ALERT: Parent of ${alloc.student?.name} reported bus delay (>30 min) on ${alloc.route.name}.`,
        schoolId,
        req.user!.id
      );
    }

    await logAction(req, 'PARENT_REPORT_LATE_BUS', 'StudentTransportAllocation', alloc?.id || studentId, {
      studentId,
      notes: notes || 'Bus reported >30 mins late'
    });

    res.json({ success: true, message: 'Late bus alert sent to school admin and driver.' });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to report late bus' });
  }
});

export default router;

