import 'dotenv/config';
import prisma from '../lib/prisma';

async function seedTransportPhase1() {
  const school = await prisma.school.findFirst({ orderBy: { createdAt: 'asc' } });
  if (!school) {
    console.error('No school found in database. Create a school first.');
    process.exit(1);
  }

  console.log(`Seeding Phase 1 Transport Core for school: ${school.name} (${school.code})`);

  // 1. Enable transport on test school
  const currentSub = (school.subscription as Record<string, any>) || {};
  await prisma.school.update({
    where: { id: school.id },
    data: {
      transportEnabled: true,
      subscription: {
        ...currentSub,
        modules: { ...(currentSub.modules || {}), transport: true }
      }
    }
  });

  // 2. Seed 1 Driver
  const driver = await prisma.transportDriver.upsert({
    where: { licenceNo: 'ZW-CL1-88421' },
    update: { status: 'Active' },
    create: {
      schoolId: school.id,
      fullName: 'Tendai Moyo',
      licenceNo: 'ZW-CL1-88421',
      licenceExpiry: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000), // 20 days -> triggers 30-day alert!
      phone: '+263771234567',
      status: 'Active'
    }
  });

  // 3. Seed 1 Bus
  const vehicle = await prisma.schoolVehicle.upsert({
    where: { schoolId_regNo: { schoolId: school.id, regNo: 'AGG 1234' } },
    update: { driverId: driver.id, capacity: 30, status: 'Active' },
    create: {
      schoolId: school.id,
      name: 'School Bus 01 (Scania)',
      number: 'AGG 1234',
      regNo: 'AGG 1234',
      type: 'Bus',
      capacity: 30,
      ownerType: 'School Owned',
      driverId: driver.id,
      insuranceExpiry: new Date(Date.now() + 18 * 24 * 60 * 60 * 1000), // 18 days -> triggers alert
      fitnessExpiry: new Date(Date.now() + 120 * 24 * 60 * 60 * 1000),
      serviceDue: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000), // 3 days overdue -> triggers critical alert
      status: 'Active'
    }
  });

  // 4. Seed 1 Route + 3 Ordered Stops
  let route = await prisma.transportRoute.findFirst({
    where: { schoolId: school.id, name: 'Route A — Northern Suburbs' }
  });
  if (!route) {
    route = await prisma.transportRoute.create({
      data: {
        schoolId: school.id,
        name: 'Route A — Northern Suburbs',
        vehicleId: vehicle.id,
        driverId: driver.id,
        status: 'Active',
        description: 'Avondale -> Borrowdale -> Main Campus'
      }
    });
  }

  const stopSpecs = [
    { stopName: 'Avondale Shopping Centre', stopOrder: 1, feePerTerm: 80, feePerMonth: 30, latitude: -17.8012, longitude: 31.0372 },
    { stopName: 'Sam Levy Village', stopOrder: 2, feePerTerm: 95, feePerMonth: 35, latitude: -17.7641, longitude: 31.0846 },
    { stopName: 'Highlands Junction', stopOrder: 3, feePerTerm: 65, feePerMonth: 25, latitude: -17.8095, longitude: 31.0894 }
  ];

  const stops = [];
  for (const s of stopSpecs) {
    let stop = await prisma.transportRouteStop.findFirst({
      where: { schoolId: school.id, routeId: route.id, stopOrder: s.stopOrder }
    });
    if (!stop) {
      stop = await prisma.transportRouteStop.create({
        data: { schoolId: school.id, routeId: route.id, ...s }
      });
    }
    stops.push(stop);
  }

  // 5. Seed 10 Active Student Allocations
  const students = await prisma.student.findMany({
    where: { schoolId: school.id },
    take: 10,
    orderBy: { createdAt: 'asc' }
  });

  let allocatedCount = 0;
  for (let i = 0; i < students.length; i++) {
    const stu = students[i];
    const stop = stops[i % stops.length];
    const existingActive = await prisma.studentTransportAllocation.findFirst({
      where: { studentId: stu.id, status: 'ACTIVE' }
    });
    if (!existingActive) {
      await prisma.studentTransportAllocation.create({
        data: {
          schoolId: school.id,
          studentId: stu.id,
          routeId: route.id,
          stopId: stop.id,
          vehicleId: vehicle.id,
          tripType: 'Return',
          paymentPlan: 'Per Term',
          transportType: 'School Bus',
          collectedBySchool: true,
          feeAmount: stop.feePerTerm,
          status: 'ACTIVE',
          startDate: new Date()
        }
      });
      allocatedCount++;
    }
  }

  console.log(`Seed complete: 1 driver (${driver.fullName}), 1 vehicle (${vehicle.regNo}), 1 route, ${stops.length} stops, ${allocatedCount} new allocations (${students.length} students checked).`);
}

seedTransportPhase1()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

