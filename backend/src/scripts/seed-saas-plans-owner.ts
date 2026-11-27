import bcrypt from 'bcryptjs';
import prisma from '../lib/prisma';

async function seedSaasPlansAndOwner() {
  console.log('Seeding ACADEX SaaS plans and Owner Super Admin...');

  const plans = [
    {
      name: 'Basic',
      price: 49,
      priceMonthly: 49,
      currency: 'USD',
      maxStudents: 300,
      maxTeachers: 25,
      maxStorageMb: 2048,
      features: ['core_academics', 'attendance', 'fees'],
      modulesJson: { fees: true, exams: true, transport: false, boarding: false, clinic: false },
      isActive: true
    },
    {
      name: 'Pro',
      price: 99,
      priceMonthly: 99,
      currency: 'USD',
      maxStudents: 1000,
      maxTeachers: 80,
      maxStorageMb: 10240,
      features: ['core_academics', 'attendance', 'fees', 'exams', 'parent_portal', 'sms'],
      modulesJson: { fees: true, exams: true, transport: true, boarding: true, clinic: true },
      isActive: true
    },
    {
      name: 'Premium',
      price: 199,
      priceMonthly: 199,
      currency: 'USD',
      maxStudents: 5000,
      maxTeachers: 300,
      maxStorageMb: 51200,
      features: ['all_modules', 'priority_support', 'custom_domain', 'api_access'],
      modulesJson: { fees: true, exams: true, transport: true, boarding: true, clinic: true, tuckshop: true, uniforms: true, farm: true },
      isActive: true
    }
  ];

  for (const p of plans) {
    await prisma.plan.upsert({
      where: { name: p.name },
      update: {
        price: p.price,
        priceMonthly: p.priceMonthly,
        currency: p.currency,
        maxStudents: p.maxStudents,
        maxTeachers: p.maxTeachers,
        maxStorageMb: p.maxStorageMb,
        features: p.features,
        modulesJson: p.modulesJson,
        isActive: p.isActive
      },
      create: p
    });
  }

  const ownerEmail = (process.env.SUPER_ADMIN_EMAIL || 'owner@acadex.co.zw').toLowerCase();
  const ownerPassword = process.env.SUPER_ADMIN_PASSWORD || 'AcadexOwner2026!';
  const passwordHash = await bcrypt.hash(ownerPassword, 10);

  await prisma.user.upsert({
    where: { email: ownerEmail },
    update: {
      role: 'SUPER_ADMIN',
      superAdminRole: 'Owner',
      status: 'Active',
      schoolId: null,
      emailVerifiedAt: new Date(),
      isLocked: false,
      failedLoginAttempts: 0,
      lockedUntil: null
    },
    create: {
      email: ownerEmail,
      password: passwordHash,
      name: 'ACADEX Platform Owner',
      role: 'SUPER_ADMIN',
      superAdminRole: 'Owner',
      status: 'Active',
      schoolId: null,
      emailVerifiedAt: new Date(),
      createdBy: 'SEED_SCRIPT'
    }
  });

  console.log(`Seed complete: Basic ($49), Pro ($99), Premium ($199) plans + Owner Super Admin (${ownerEmail}).`);
  await prisma.$disconnect();
}

seedSaasPlansAndOwner().catch(err => {
  console.error('Seed failed:', err);
  process.exit(1);
});

