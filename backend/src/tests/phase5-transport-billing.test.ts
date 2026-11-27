import assert from 'assert';
import prisma from '../lib/prisma';

async function runPhase5BillingTests() {
  console.log('Running Phase 5 Transport Billing & Tier Tests...');

  const school = await prisma.school.findFirst();
  assert(school, 'Expected at least one seeded school');
  const originalTier = school.transportTier;

  try {
    // 1. Verify default/basic tier update
    await prisma.school.update({
      where: { id: school.id },
      data: { transportTier: 'basic' }
    });
    const basicSchool = await prisma.school.findUnique({
      where: { id: school.id },
      select: { transportTier: true }
    });
    assert.strictEqual(basicSchool?.transportTier, 'basic', 'Expected school tier to be basic');

    // 2. Verify standard tier update
    await prisma.school.update({
      where: { id: school.id },
      data: { transportTier: 'standard' }
    });
    const stdSchool = await prisma.school.findUnique({
      where: { id: school.id },
      select: { transportTier: true }
    });
    assert.strictEqual(stdSchool?.transportTier, 'standard', 'Expected school tier to be standard');

    // 3. Verify billing calculation formula ($1.50/student + $0.04/extra SMS after 10/student)
    const testTermId = 'term_test_p5';
    const testYear = 2099;
    const sampleStudent = await prisma.student.findFirst({ where: { schoolId: school.id } });
    assert(sampleStudent, 'Expected at least one student');

    await prisma.transportSmsUsage.upsert({
      where: {
        schoolId_studentId_termId_year: {
          schoolId: school.id,
          studentId: sampleStudent.id,
          termId: testTermId,
          year: testYear
        }
      },
      update: { smsCount: 15 },
      create: {
        schoolId: school.id,
        studentId: sampleStudent.id,
        termId: testTermId,
        year: testYear,
        smsCount: 15 // 10 included + 5 extra = $0.20
      }
    });

    const smsRows = await prisma.transportSmsUsage.findMany({
      where: { schoolId: school.id, termId: testTermId, year: testYear }
    });
    const extraSms = smsRows.reduce((acc, r) => acc + Math.max(0, r.smsCount - 10), 0);
    const extraSmsFee = Math.round(extraSms * 0.04 * 100) / 100;
    assert.strictEqual(extraSms, 5, 'Expected 5 extra SMS');
    assert.strictEqual(extraSmsFee, 0.2, 'Expected $0.20 extra SMS fee');

    const activeCount = await prisma.studentTransportAllocation.count({
      where: {
        schoolId: school.id,
        status: 'ACTIVE',
        transportType: { notIn: ['Walk', 'Parent Drop-off', 'None'] }
      }
    });
    const standardFee = Math.round(activeCount * 1.5 * 100) / 100;
    const totalBill = Math.round((standardFee + extraSmsFee) * 100) / 100;
    assert.strictEqual(totalBill, Math.round((activeCount * 1.5 + 0.2) * 100) / 100);

    // Cleanup test SMS row
    await prisma.transportSmsUsage.deleteMany({
      where: { schoolId: school.id, termId: testTermId, year: testYear }
    });

    console.log(`PASS: Phase 5 billing tests passed (activeTransported=${activeCount}, extraSms=${extraSms}, extraSmsFee=$${extraSmsFee.toFixed(2)})`);
  } finally {
    // Restore original school tier
    await prisma.school.update({
      where: { id: school.id },
      data: { transportTier: originalTier }
    });
    await prisma.$disconnect();
  }
}

runPhase5BillingTests().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});

