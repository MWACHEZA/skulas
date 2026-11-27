import 'dotenv/config';
import assert from 'assert';
import prisma from '../lib/prisma';

async function runPhase1Tests() {
  console.log('Running Phase 1 Transport Core verification tests...');
  const school = await prisma.school.findFirst({ orderBy: { createdAt: 'asc' } });
  assert(school, 'Expected at least one school in DB');

  // 1. Verify stops are returned ordered by stopOrder (not alphabetically)
  const route = await prisma.transportRoute.findFirst({
    where: { schoolId: school.id, name: 'Route A — Northern Suburbs' },
    include: { routeStops: { orderBy: { stopOrder: 'asc' } } }
  });
  assert(route && route.routeStops.length >= 3, 'Expected seeded route with >= 3 stops');
  for (let i = 1; i < route.routeStops.length; i++) {
    assert(route.routeStops[i].stopOrder >= route.routeStops[i - 1].stopOrder, 'Stops must be ordered by stopOrder');
  }
  console.log('  PASS: Route stops ordered by stopOrder');

  // 2. Verify partial unique index prevents duplicate ACTIVE allocations for the same student
  const activeAlloc = await prisma.studentTransportAllocation.findFirst({
    where: { schoolId: school.id, status: 'ACTIVE' }
  });
  assert(activeAlloc, 'Expected at least one ACTIVE allocation from seed');

  let duplicateBlocked = false;
  try {
    await prisma.studentTransportAllocation.create({
      data: {
        schoolId: school.id,
        studentId: activeAlloc.studentId,
        routeId: activeAlloc.routeId,
        stopId: activeAlloc.stopId,
        vehicleId: activeAlloc.vehicleId,
        status: 'ACTIVE',
        feeAmount: 80
      }
    });
  } catch (err: any) {
    if (err?.code === 'P2002') duplicateBlocked = true;
  }
  assert(duplicateBlocked, 'Partial unique index must block second ACTIVE allocation for same student');
  console.log('  PASS: Partial unique index enforces 1 ACTIVE allocation per student');

  // 3. Verify DROPPED historical records are allowed alongside ACTIVE
  const droppedRecord = await prisma.studentTransportAllocation.create({
    data: {
      schoolId: school.id,
      studentId: activeAlloc.studentId,
      routeId: activeAlloc.routeId,
      stopId: activeAlloc.stopId,
      vehicleId: activeAlloc.vehicleId,
      status: 'DROPPED',
      endDate: new Date(),
      feeAmount: 80
    }
  });
  assert(droppedRecord.id, 'Historical DROPPED allocation should be allowed');
  await prisma.studentTransportAllocation.delete({ where: { id: droppedRecord.id } });
  console.log('  PASS: Historical DROPPED allocations preserved alongside ACTIVE');

  console.log('All Phase 1 Transport Core tests passed!');
}

runPhase1Tests()
  .catch((err) => {
    console.error('Phase 1 test failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
