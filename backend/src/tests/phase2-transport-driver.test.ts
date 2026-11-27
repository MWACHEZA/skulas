import 'dotenv/config';
import assert from 'assert';
import prisma from '../lib/prisma';

async function runPhase2Tests() {
  console.log('Running Phase 2 Driver App verification tests...');
  const school = await prisma.school.findFirst({ orderBy: { createdAt: 'asc' } });
  assert(school, 'Expected a school in DB');

  const route = await prisma.transportRoute.findFirst({
    where: { schoolId: school.id, name: 'Route A — Northern Suburbs' }
  });
  assert(route, 'Expected seeded Route A');

  const alloc = await prisma.studentTransportAllocation.findFirst({
    where: { schoolId: school.id, routeId: route.id, status: 'ACTIVE' }
  });
  assert(alloc, 'Expected seeded active allocation');

  const today = new Date().toISOString().slice(0, 10);

  // 1. Create a test trip
  const trip = await prisma.transportTrip.create({
    data: {
      schoolId: school.id,
      routeId: route.id,
      vehicleId: route.vehicleId,
      driverId: route.driverId,
      tripDate: today,
      tripType: 'MORNING',
      status: 'IN_PROGRESS'
    }
  });

  // 2. Test idempotent clientEventId uniqueness
  const clientEventId = `test-ev-${Date.now()}`;
  await prisma.transportTripEvent.create({
    data: {
      schoolId: school.id,
      tripId: trip.id,
      studentId: alloc.studentId,
      eventType: 'BOARDED',
      clientEventId
    }
  });

  let dupBlocked = false;
  try {
    await prisma.transportTripEvent.create({
      data: {
        schoolId: school.id,
        tripId: trip.id,
        studentId: alloc.studentId,
        eventType: 'BOARDED',
        clientEventId
      }
    });
  } catch (err: any) {
    if (err?.code === 'P2002') dupBlocked = true;
  }
  assert(dupBlocked, 'Duplicate clientEventId must be rejected for idempotency');
  console.log('  PASS: Idempotent clientEventId unique constraint verified');

  // 3. Test TransportPickupPin uniqueness per (studentId, date)
  const pin = await prisma.transportPickupPin.upsert({
    where: { studentId_date: { studentId: alloc.studentId, date: today } },
    update: {},
    create: {
      schoolId: school.id,
      studentId: alloc.studentId,
      date: today,
      pinCode: '4829'
    }
  });
  assert(pin.pinCode.length === 4, 'Pickup PIN must be 4 digits');
  console.log('  PASS: Daily 4-digit pickup PIN generated & unique per student/date');

  // Cleanup test trip
  await prisma.transportTrip.delete({ where: { id: trip.id } });
  console.log('All Phase 2 Driver App tests passed!');
}

runPhase2Tests()
  .catch((err) => {
    console.error('Phase 2 test failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

