import express, { Response } from 'express';
import { requireAuth, AuthRequest } from '../middleware/auth';
import prisma from '../lib/prisma';
import { NotificationService } from '../services/notifications';
import { logAction } from '../utils/audit';

const router = express.Router();

const GRADE_1_TO_3_REGEX = /(ecd|grade\s*[1-3]\b|gr\s*[1-3]\b|g[1-3]\b|reception|infant)/i;

function isYoungLearnerGrade(className?: string | null): boolean {
  if (!className) return false;
  return GRADE_1_TO_3_REGEX.test(className);
}

function generateFourDigitPin(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

async function resolveDriverContext(req: AuthRequest, requestedRouteId?: string) {
  const schoolId = req.user!.schoolId!;
  const userId = req.user!.id;
  const role = req.user!.role;

  // Find driver profile linked to logged-in user
  let driver = await prisma.transportDriver.findFirst({
    where: { schoolId, userId, status: 'Active' }
  });

  // Security: drivers see ONLY their own route
  if (driver) {
    const route = await prisma.transportRoute.findFirst({
      where: {
        schoolId,
        status: 'Active',
        OR: [
          { driverId: driver.id },
          { assignedVehicle: { driverId: driver.id } }
        ]
      },
      include: {
        assignedVehicle: true,
        assignedDriver: true,
        routeStops: { orderBy: { stopOrder: 'asc' } }
      }
    });
    return { driver, route };
  }

  // Allow SCHOOL_ADMIN / ANCILLARY to preview/operate a route (e.g. for testing or relief driving)
  if (['SCHOOL_ADMIN', 'SUPER_ADMIN', 'ANCILLARY'].includes(role)) {
    const route = await prisma.transportRoute.findFirst({
      where: {
        schoolId,
        ...(requestedRouteId ? { id: requestedRouteId } : {}),
        status: 'Active'
      },
      include: {
        assignedVehicle: true,
        assignedDriver: true,
        routeStops: { orderBy: { stopOrder: 'asc' } }
      },
      orderBy: { createdAt: 'desc' }
    });
    driver = route?.assignedDriver || null;
    return { driver, route };
  }

  return { driver: null, route: null };
}

/**
 * @route   GET /api/transport-driver/manifest
 * @desc    Download today's route, stops, students, photos, and 4-digit pickup PINs for offline IndexedDB cache
 */
router.get('/manifest', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const dateStr = String(req.query.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const requestedRouteId = req.query.routeId ? String(req.query.routeId) : undefined;

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { transportEnabled: true, transportTier: true, subscription: true, settings: true }
    });
    const sub = (school?.subscription as Record<string, any>) || {};
    if (!school?.transportEnabled && !sub?.modules?.transport) {
      return res.status(403).json({ error: 'Transport module is not enabled for this school' });
    }
    if ((school?.transportTier || 'basic') === 'basic') {
      return res.status(403).json({
        error: 'Driver App requires the Standard transport tier. Ask your School Admin to upgrade from Basic.',
        code: 'TIER_UPGRADE_REQUIRED',
        tierRequired: 'standard'
      });
    }

    const { driver, route } = await resolveDriverContext(req, requestedRouteId);
    if (!route) {
      return res.status(404).json({ error: 'No active transport route assigned to this driver account.' });
    }

    const allocations = await prisma.studentTransportAllocation.findMany({
      where: { schoolId, routeId: route.id, status: 'ACTIVE' },
      include: {
        student: {
          select: {
            id: true,
            studentId: true,
            name: true,
            phone: true,
            guardianName: true,
            class: { select: { id: true, name: true } },
            user: { select: { avatar: true } }
          }
        },
        stop: true
      }
    });

    const settingsJson = (school?.settings as Record<string, any>) || {};
    const requirePinAllGrades = Boolean(settingsJson?.transportRequirePinAllGrades);

    // Fetch today's parent-reported absences ("Do not wait")
    const todayAbsences = await prisma.transportDailyOverride.findMany({
      where: { schoolId, date: dateStr, overrideType: 'ABSENT_TODAY', status: 'APPROVED' },
      select: { studentId: true }
    });
    const absentSet = new Set(todayAbsences.map(a => a.studentId));

    // Ensure daily 4-digit pickup PIN exists for every student on the route
    const studentsPayload = [];
    for (const alloc of allocations) {
      const stu = alloc.student;
      if (!stu) continue;
      const gradeName = stu.class?.name || '';
      const requiresPin = requirePinAllGrades || isYoungLearnerGrade(gradeName);

      let pinRecord = await prisma.transportPickupPin.findUnique({
        where: { studentId_date: { studentId: stu.id, date: dateStr } }
      });
      if (!pinRecord) {
        pinRecord = await prisma.transportPickupPin.create({
          data: {
            schoolId,
            studentId: stu.id,
            date: dateStr,
            pinCode: generateFourDigitPin()
          }
        });
      }

      studentsPayload.push({
        studentId: stu.id,
        studentCode: stu.studentId,
        name: stu.name,
        grade: gradeName || 'Learner',
        photoUrl: stu.user?.avatar || null,
        guardianName: stu.guardianName || null,
        guardianPhone: stu.phone || null,
        stopId: alloc.stopId,
        stopOrder: alloc.stop?.stopOrder ?? 999,
        stopName: alloc.stop?.stopName || 'Main Stop',
        tripType: alloc.tripType,
        requiresPin,
        pickupPin: pinRecord.pinCode, // Cached in driver IndexedDB for offline verification
        pinUsed: pinRecord.used,
        parentReportedAbsent: absentSet.has(stu.id)
      });
    }

    // Active or today's trips for this route
    const todayTrips = await prisma.transportTrip.findMany({
      where: { schoolId, routeId: route.id, tripDate: dateStr },
      include: { events: { orderBy: { timestamp: 'asc' } } },
      orderBy: { startedAt: 'desc' }
    });

    const activeTrip = todayTrips.find(t => t.status === 'IN_PROGRESS') || null;

    res.json({
      date: dateStr,
      syncedAt: new Date().toISOString(),
      driver: driver ? { id: driver.id, fullName: driver.fullName, phone: driver.phone } : null,
      vehicle: route.assignedVehicle
        ? { id: route.assignedVehicle.id, name: route.assignedVehicle.name, regNo: route.assignedVehicle.regNo || route.assignedVehicle.number, capacity: route.assignedVehicle.capacity }
        : null,
      route: {
        id: route.id,
        name: route.name,
        stops: route.routeStops
      },
      students: studentsPayload,
      activeTrip,
      todayTrips
    });
  } catch (error: any) {
    console.error('Driver manifest error:', error);
    res.status(500).json({ error: error.message || 'Failed to load driver manifest' });
  }
});

/**
 * @route   POST /api/transport-driver/trips/start
 * @desc    Start MORNING or AFTERNOON trip (idempotent if already IN_PROGRESS)
 */
router.post('/trips/start', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { routeId, tripType = 'MORNING', tripDate } = req.body;
    const dateStr = String(tripDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    if (!['MORNING', 'AFTERNOON'].includes(tripType)) {
      return res.status(400).json({ error: 'tripType must be MORNING or AFTERNOON' });
    }

    const { driver, route } = await resolveDriverContext(req, routeId);
    if (!route) return res.status(404).json({ error: 'No active route assigned' });

    let trip = await prisma.transportTrip.findFirst({
      where: { schoolId, routeId: route.id, tripDate: dateStr, tripType, status: 'IN_PROGRESS' },
      include: { events: { orderBy: { timestamp: 'asc' } } }
    });

    if (!trip) {
      trip = await prisma.transportTrip.create({
        data: {
          schoolId,
          routeId: route.id,
          vehicleId: route.vehicleId || null,
          driverId: driver?.id || route.driverId || null,
          tripDate: dateStr,
          tripType,
          status: 'IN_PROGRESS',
          startedAt: new Date()
        },
        include: { events: true }
      });
      await logAction(req, 'START_TRANSPORT_TRIP', 'TransportTrip', trip.id, { routeId: route.id, tripType, tripDate: dateStr });
    }

    res.status(201).json(trip);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to start trip' });
  }
});

/**
 * @route   POST /api/transport-driver/trips/:tripId/events/sync
 * @desc    Idempotent batch sync of offline driver events (clientEventId deduplicated)
 */
router.post('/trips/:tripId/events/sync', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const tripId = String(req.params.tripId);
    const { events } = req.body;

    if (!Array.isArray(events)) {
      return res.status(400).json({ error: 'events array is required' });
    }

    const trip = await prisma.transportTrip.findFirst({ where: { id: tripId, schoolId } });
    if (!trip) return res.status(404).json({ error: 'Trip not found' });

    const syncedIds: string[] = [];
    const errors: Array<{ clientEventId: string; error: string }> = [];

    for (const ev of events) {
      const clientEventId = String(ev.clientEventId || '').trim();
      if (!clientEventId || !ev.studentId || !ev.eventType) continue;

      // Idempotency check
      const existing = await prisma.transportTripEvent.findUnique({ where: { clientEventId } });
      if (existing) {
        syncedIds.push(clientEventId);
        continue;
      }

      // If DROPPED_OFF with pinCode, mark daily PIN used
      if (ev.eventType === 'DROPPED_OFF' && ev.pinCode) {
        const pinRec = await prisma.transportPickupPin.findUnique({
          where: { studentId_date: { studentId: ev.studentId, date: trip.tripDate } }
        });
        if (pinRec && pinRec.pinCode !== String(ev.pinCode).trim()) {
          errors.push({ clientEventId, error: 'Wrong PIN - Do not release child - Call parent' });
          continue;
        }
        if (pinRec && !pinRec.used) {
          await prisma.transportPickupPin.update({
            where: { id: pinRec.id },
            data: { used: true, usedAt: new Date() }
          });
        }
      }

      await prisma.transportTripEvent.create({
        data: {
          schoolId,
          tripId: trip.id,
          studentId: ev.studentId,
          eventType: ev.eventType,
          timestamp: ev.timestamp ? new Date(ev.timestamp) : new Date(),
          confirmedBy: req.user!.id,
          latitude: ev.latitude !== undefined && ev.latitude !== null ? Number(ev.latitude) : null,
          longitude: ev.longitude !== undefined && ev.longitude !== null ? Number(ev.longitude) : null,
          clientEventId,
          notes: ev.notes || null
        }
      });

      syncedIds.push(clientEventId);

      // Urgent alert on NO_COLLECTOR
      if (ev.eventType === 'NO_COLLECTOR') {
        const stu = await prisma.student.findUnique({
          where: { id: ev.studentId },
          select: { name: true, phone: true }
        });
        if (stu?.phone) {
          await NotificationService.sendSms(
            stu.phone,
            `ACADEX URGENT: No collector at stop for ${stu.name}. Please contact the school or driver immediately.`,
            schoolId,
            req.user!.id
          );
        }
        await logAction(req, 'TRANSPORT_NO_COLLECTOR', 'TransportTripEvent', clientEventId, { tripId: trip.id, studentId: ev.studentId });
      } else if (ev.eventType === 'BOARDED' || ev.eventType === 'DROPPED_OFF') {
        await logAction(req, `TRANSPORT_${ev.eventType}`, 'TransportTripEvent', clientEventId, { tripId: trip.id, studentId: ev.studentId });
      }
    }

    res.json({ success: true, syncedIds, errors, syncedAt: new Date().toISOString() });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to sync trip events' });
  }
});

/**
 * @route   POST /api/transport-driver/trips/:tripId/problem
 * @desc    Report route problem (Breakdown, Flat Tyre, Accident, Traffic Jam, Fuel)
 */
router.post('/trips/:tripId/problem', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const tripId = String(req.params.tripId);
    const { problemType, note, latitude, longitude } = req.body;
    const allowed = ['Breakdown', 'Flat Tyre', 'Accident', 'Traffic Jam', 'Fuel'];
    if (!allowed.includes(problemType)) {
      return res.status(400).json({ error: `Invalid problem type. Allowed: ${allowed.join(', ')}` });
    }

    const trip = await prisma.transportTrip.findFirst({ where: { id: tripId, schoolId } });
    if (!trip) return res.status(404).json({ error: 'Trip not found' });

    const updated = await prisma.transportTrip.update({
      where: { id: trip.id },
      data: {
        problemType,
        problemNote: note || null,
        problemLat: latitude !== undefined ? Number(latitude) : null,
        problemLng: longitude !== undefined ? Number(longitude) : null
      }
    });

    // Notify parents on that route
    const allocations = await prisma.studentTransportAllocation.findMany({
      where: { schoolId, routeId: trip.routeId, status: 'ACTIVE' },
      include: { student: { select: { name: true, phone: true } } }
    });
    for (const a of allocations) {
      if (a.student?.phone) {
        await NotificationService.sendSms(
          a.student.phone,
          `ACADEX BUS ALERT: Bus delay reported (${problemType}) on your child's route. School admin has been notified.`,
          schoolId,
          req.user!.id
        );
      }
    }

    await logAction(req, 'TRANSPORT_PROBLEM_REPORTED', 'TransportTrip', trip.id, { problemType, latitude, longitude });
    res.json({ success: true, trip: updated, notifiedCount: allocations.length });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to report problem' });
  }
});

/**
 * @route   POST /api/transport-driver/trips/:tripId/end
 * @desc    End trip — requires busEmptyChecked=true and blocks if any student is still BOARDED
 */
router.post('/trips/:tripId/end', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const tripId = String(req.params.tripId);
    const { busEmptyChecked } = req.body;

    if (!busEmptyChecked) {
      return res.status(400).json({ error: 'You must tick "I checked, bus is empty" before ending the trip.' });
    }

    const trip = await prisma.transportTrip.findFirst({
      where: { id: tripId, schoolId },
      include: { events: { orderBy: { timestamp: 'asc' } } }
    });
    if (!trip) return res.status(404).json({ error: 'Trip not found' });

    // Compute latest effective status per student
    const latestStatus = new Map<string, string>();
    for (const ev of trip.events) {
      if (ev.eventType === 'UNDO') {
        latestStatus.delete(ev.studentId);
      } else {
        latestStatus.set(ev.studentId, ev.eventType);
      }
    }

    const stillOnBus: string[] = [];
    let arrivedOrDropped = 0;
    let absent = 0;
    for (const [stuId, st] of latestStatus.entries()) {
      if (st === 'BOARDED') stillOnBus.push(stuId);
      else if (st === 'ARRIVED_AT_SCHOOL' || st === 'DROPPED_OFF') arrivedOrDropped++;
      else if (st === 'ABSENT') absent++;
    }

    if (stillOnBus.length > 0) {
      return res.status(400).json({
        error: `Cannot close trip: ${stillOnBus.length} student(s) are still marked BOARDED and not yet ARRIVED AT SCHOOL or DROPPED OFF.`,
        stillOnBusCount: stillOnBus.length
      });
    }

    const endedAt = new Date();
    const updated = await prisma.transportTrip.update({
      where: { id: trip.id },
      data: {
        status: 'COMPLETED',
        endedAt,
        busEmptyChecked: true
      }
    });

    const durationMinutes = Math.max(1, Math.round((endedAt.getTime() - trip.startedAt.getTime()) / 60000));
    await logAction(req, 'END_TRANSPORT_TRIP', 'TransportTrip', trip.id, { arrivedOrDropped, absent, durationMinutes });

    res.json({
      success: true,
      trip: updated,
      summary: { arrivedOrDropped, absent, durationMinutes }
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to end trip' });
  }
});

/**
 * @route   POST /api/transport-driver/trips/:tripId/checkin
 * @desc    Level 1 Live Map: manual driver status (Trip Started, Arrived At Stop, Arrived At School)
 */
router.post('/trips/:tripId/checkin', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const tripId = String(req.params.tripId);
    const { statusLabel, stopName, etaMinutes, latitude, longitude } = req.body;
    const allowed = ['Trip Started', 'Arrived At Stop', 'Arrived At School'];
    if (!allowed.includes(statusLabel)) {
      return res.status(400).json({ error: `Invalid statusLabel. Allowed: ${allowed.join(', ')}` });
    }

    const trip = await prisma.transportTrip.findFirst({ where: { id: tripId, schoolId } });
    if (!trip) return res.status(404).json({ error: 'Trip not found' });

    const updated = await prisma.transportTrip.update({
      where: { id: trip.id },
      data: {
        lastStatusLabel: statusLabel,
        lastCheckInStop: stopName || trip.lastCheckInStop,
        etaMinutes: etaMinutes !== undefined ? Number(etaMinutes) : trip.etaMinutes,
        ...(latitude !== undefined && latitude !== null ? { lastLat: Number(latitude) } : {}),
        ...(longitude !== undefined && longitude !== null ? { lastLng: Number(longitude) } : {}),
        lastGpsAt: new Date()
      }
    });

    res.json({ success: true, trip: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update check-in status' });
  }
});

/**
 * @route   POST /api/transport-driver/trips/:tripId/gps
 * @desc    Level 2 Live Map: driver phone GPS every 30s ONLY while trip is IN_PROGRESS
 */
router.post('/trips/:tripId/gps', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const tripId = String(req.params.tripId);
    const { latitude, longitude, speedKmh, etaMinutes } = req.body;
    if (latitude === undefined || longitude === undefined) {
      return res.status(400).json({ error: 'latitude and longitude are required' });
    }

    const trip = await prisma.transportTrip.findFirst({
      where: { id: tripId, schoolId, status: 'IN_PROGRESS' }
    });
    if (!trip) {
      return res.status(400).json({ error: 'GPS tracking is only accepted while a trip is active (IN_PROGRESS).' });
    }

    const updated = await prisma.transportTrip.update({
      where: { id: trip.id },
      data: {
        lastLat: Number(latitude),
        lastLng: Number(longitude),
        lastSpeedKmh: speedKmh !== undefined && speedKmh !== null ? Number(speedKmh) : null,
        etaMinutes: etaMinutes !== undefined && etaMinutes !== null ? Number(etaMinutes) : trip.etaMinutes,
        lastGpsAt: new Date()
      }
    });

    res.json({ success: true, lastGpsAt: updated.lastGpsAt });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to record GPS ping' });
  }
});

export default router;

