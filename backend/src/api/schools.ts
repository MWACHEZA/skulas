import { Router, Response } from 'express';
import prisma from '../lib/prisma';
import { requireAuth, requireRole, AuthRequest } from '../middleware/auth';
import { generateSequentialId } from '../lib/id-generator';
import { upload, brandingUpload, clubsUpload, sportsUpload } from '../middleware/upload';
import { validate } from '../middleware/validation';
import { SystemSettingsSchema, UpdatePlanSchema, UpdateBrandingSchema, UpdateSchoolInfoSchema, HouseSchema, AssignHouseStudentSchema, ClubSchema, SportSchema, SportEquipmentSchema, HolidaySchema, SupplierCategoriesSchema, SuperAdminSchoolSchema } from '../schemas/school.schema';
import { logSecurityViolation } from '../lib/security-logger';
import { logAction } from '../utils/audit';

const router = Router();
/**
 * @route   GET /api/schools/settings
 * @desc    [SCHOOL_ADMIN] Get institutional settings
 */
router.get('/settings', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const [settingsRecord, school, smsSentThisMonth, whatsappSentThisMonth, emailSentThisMonth] = await Promise.all([
      prisma.schoolSetting.findFirst({ where: { schoolId } }),
      prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, name: true, type: true, code: true, subdomain: true, slug: true, settings: true } }),
      prisma.notificationQueue.count({ where: { schoolId, type: 'SMS', createdAt: { gte: startOfMonth } } }),
      prisma.notificationQueue.count({ where: { schoolId, type: 'WhatsApp', createdAt: { gte: startOfMonth } } }),
      prisma.notificationQueue.count({ where: { schoolId, type: 'Email', createdAt: { gte: startOfMonth } } })
    ]);
    
    let settings = settingsRecord;
    // Fallback if not created yet
    if (!settings) {
      settings = await prisma.schoolSetting.create({
        data: { schoolId }
      });
    }
    
    const schoolSettingsJson = (school?.settings as Record<string, any>) || {};

    const responsePayload = {
      ...schoolSettingsJson,
      ...settings,
      school: school || undefined,
      schoolType: school?.type,
      communicationUsage: {
        smsSentThisMonth,
        whatsappSentThisMonth,
        emailSentThisMonth
      }
    } as any;

    // Sanitize credentials for non-admins to prevent credential leakage
    if (req.user!.role !== 'SCHOOL_ADMIN') {
      delete responsePayload.smtpPassword;
      delete responsePayload.whatsAppApiKey;
      delete responsePayload.paynowMerchantKey;
    }
    
    res.json(responsePayload);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch settings' });
  }
});

/**
 * @route   PATCH /api/schools/settings
 * @desc    [SCHOOL_ADMIN, BURSAR] Update institutional settings
 */
router.patch('/settings', requireAuth, requireRole('SCHOOL_ADMIN', 'BURSAR'), validate(SystemSettingsSchema), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const settingsData = req.body;

    const allowedKeys = [
      'favicon', 'idleTime', 'idleTimeCountdown', 'baseCurrency', 'baseCurrencySymbol',
      'altCurrency', 'altCurrencySymbol', 'mandatoryReceipts', 'showBalanceOnReceipts',
      'showUniformsModule', 'smtpEmail', 'smtpHost', 'smtpPort', 'smtpPassword',
      'smtpSsl', 'systemUrl', 'whatsappApiUrl', 'whatsappAccessToken', 'countryPhoneCode',
      'systemName', 'systemTitle', 'shortSystemName', 'systemEmail', 'phone',
      'address', 'paypalEmail', 'systemCurrency', 'runningSession', 'weekends',
      'currentTerm', 'nextTermBegin', 'language', 'timezone',
      'theme', 'textAlignment', 'themeColour', 'enableParentMarketplace',
      'deletePaymentHistoryWithPartial', 'footer', 'country', 'state', 'city',
      'facebook', 'twitter', 'youtube', 'instagram', 'linkedin', 'tiktok',
      'reportCardTemplate', 'allowTeacherEnterScores', 'scoreClosingDate',
      'allowStudentCheckResult', 'allowParentPrintReport', 'reportCommentSignature',
      'showSubjectPosition', 'gateMinPaidAmount', 'gateMinPaidPercent', 'gateRequiredType',
      'idCardTemplateFront', 'idCardTemplateBack',
      'mapLocation', 'mapLatitude', 'mapLongitude'
    ];

    const filteredData: any = {};
    for (const key of allowedKeys) {
      if (settingsData[key] !== undefined) {
        filteredData[key] = settingsData[key];
      }
    }

    // Safely parse numbers
    if (filteredData.mapLatitude !== undefined) {
      filteredData.mapLatitude = filteredData.mapLatitude ? parseFloat(filteredData.mapLatitude) : null;
    }
    if (filteredData.mapLongitude !== undefined) {
      filteredData.mapLongitude = filteredData.mapLongitude ? parseFloat(filteredData.mapLongitude) : null;
    }
    if (filteredData.idleTime !== undefined) {
      filteredData.idleTime = parseInt(filteredData.idleTime) || 0;
    }
    if (filteredData.idleTimeCountdown !== undefined) {
      filteredData.idleTimeCountdown = parseInt(filteredData.idleTimeCountdown) || 0;
    }
    if (filteredData.smtpPort !== undefined) {
      filteredData.smtpPort = parseInt(filteredData.smtpPort) || 465;
    }
    if (filteredData.gateMinPaidAmount !== undefined) {
      filteredData.gateMinPaidAmount = parseFloat(filteredData.gateMinPaidAmount) || 0;
    }
    if (filteredData.gateMinPaidPercent !== undefined) {
      filteredData.gateMinPaidPercent = parseFloat(filteredData.gateMinPaidPercent) || 0;
    }

    // Safely parse booleans
    const booleanFields = [
      'mandatoryReceipts', 'showBalanceOnReceipts', 'showUniformsModule',
      'smtpSsl', 'enableParentMarketplace', 'deletePaymentHistoryWithPartial',
      'allowTeacherEnterScores', 'allowStudentCheckResult', 'allowParentPrintReport',
      'showSubjectPosition'
    ];
    for (const key of booleanFields) {
      if (filteredData[key] !== undefined) {
        filteredData[key] = filteredData[key] === true || filteredData[key] === 'true' || filteredData[key] === 'Yes';
      }
    }

    // Safely parse date fields
    if (filteredData.nextTermBegin) {
      filteredData.nextTermBegin = new Date(filteredData.nextTermBegin).toISOString();
    } else if (filteredData.nextTermBegin === '') {
      filteredData.nextTermBegin = null;
    }

    if (filteredData.scoreClosingDate) {
      filteredData.scoreClosingDate = new Date(filteredData.scoreClosingDate).toISOString();
    } else if (filteredData.scoreClosingDate === '') {
      filteredData.scoreClosingDate = null;
    }

    const settings = await prisma.schoolSetting.upsert({
      where: { schoolId },
      update: filteredData,
      create: { ...filteredData, schoolId }
    });

    // Also persist accounting and extended settings to school.settings JSON
    const accountingKeys = [
      'defaultIncomeAccountId',
      'defaultReceivableAccountId',
      'defaultBankAccountId',
      'defaultCashAccountId',
      'defaultExpenseAccountId',
      'exchangeRate',
      'autoPostToLedger',
      'paynowMerchantId',
      'paynowMerchantKey',
      'communicationLadder'
    ];

    const accountingData: Record<string, any> = {};
    for (const key of accountingKeys) {
      if (settingsData[key] !== undefined) {
        accountingData[key] = settingsData[key];
      }
    }

    let updatedSettingsJson: Record<string, any> = {};
    if (Object.keys(accountingData).length > 0) {
      const existingSchool = await prisma.school.findUnique({
        where: { id: schoolId },
        select: { settings: true }
      });
      const currentSettingsJson = (existingSchool?.settings as Record<string, any>) || {};
      updatedSettingsJson = {
        ...currentSettingsJson,
        ...accountingData
      };
      await prisma.school.update({
        where: { id: schoolId },
        data: {
          settings: updatedSettingsJson
        }
      });
    }

    // Log the change for audit
    await prisma.auditLog.create({
      data: {
        actorId: req.user!.id,
        schoolId: schoolId,
        action: 'UPDATE_SYSTEM_SETTINGS',
        entityType: 'SchoolSetting',
        entityId: settings.id,
        details: {
          changedFields: [...Object.keys(filteredData), ...Object.keys(accountingData)],
          timestamp: new Date().toISOString()
        } as any
      }
    });

    res.json({
      success: true,
      settings: {
        ...updatedSettingsJson,
        ...settings
      }
    });
  } catch (error) {
    console.error('Settings update error:', error);
    res.status(500).json({ error: 'Failed to update system settings' });
  }
});

export interface TenantModules {
  boarding: boolean;
  clinic: boolean;
  tuckshop: boolean;
  uniforms: boolean;
  transport: boolean;
  farm: boolean;
  sports: boolean;
}

export const DEFAULT_TENANT_MODULES: TenantModules = {
  boarding: true,
  clinic: true,
  tuckshop: true,
  uniforms: true,
  transport: true,
  farm: true,
  sports: true
};

export async function resolveSchoolSubscription(schoolId: string) {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    include: { plan: true }
  });
  if (!school) return null;

  let subscription = (school.subscription as Record<string, any>) || {};
  let modules = subscription.modules;

  if (!modules || typeof modules !== 'object') {
    // Backfill existing school modules by checking existing data to avoid hiding active resources
    const [hostelCount, clinicCount, tuckshopCount, uniformCount, sportCount, farmCount] = await Promise.all([
      prisma.hostel.count({ where: { schoolId } }),
      prisma.clinicVisit.count({ where: { schoolId } }),
      prisma.tuckshopItem.count({ where: { schoolId } }),
      prisma.uniformItem.count({ where: { schoolId } }),
      prisma.sport.count({ where: { schoolId } }),
      prisma.farmCropCycle.count({ where: { schoolId } })
    ]);

    modules = {
      boarding: hostelCount > 0 || (school.type || '').toLowerCase().includes('board') || true,
      clinic: clinicCount > 0 || true,
      tuckshop: tuckshopCount > 0 || true,
      uniforms: uniformCount > 0 || true,
      transport: true,
      farm: farmCount > 0 || true,
      sports: sportCount > 0 || true
    };

    subscription = {
      plan: school.plan?.name || 'Professional',
      status: school.status || 'active',
      modules,
      ...subscription
    };

    await prisma.school.update({
      where: { id: schoolId },
      data: { subscription }
    });
  }

  return { ...subscription, modules };
}

/**
 * @route   GET /api/schools/modules
 * @desc    Get active tenant modules for current school
 */
router.get('/modules', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const subscription = await resolveSchoolSubscription(schoolId);
    res.json({
      modules: subscription?.modules || DEFAULT_TENANT_MODULES,
      subscription
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch school modules' });
  }
});

/**
 * @route   PATCH /api/schools/modules
 * @desc    [SCHOOL_ADMIN] Toggle active modules for school
 */
router.patch('/modules', requireAuth, requireRole('SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { modules } = req.body;
    if (!modules || typeof modules !== 'object') {
      return res.status(400).json({ error: 'Modules object is required' });
    }

    const school = await prisma.school.findUnique({ where: { id: schoolId } });
    if (!school) return res.status(404).json({ error: 'School not found' });

    const currentSub = (school.subscription as Record<string, any>) || {};
    const updatedModules = {
      ...(currentSub.modules || DEFAULT_TENANT_MODULES),
      ...modules
    };

    const updatedSub = {
      ...currentSub,
      modules: updatedModules
    };

    await prisma.school.update({
      where: { id: schoolId },
      data: { subscription: updatedSub }
    });

    await logAction(req, 'UPDATE_SCHOOL_MODULES', 'School', schoolId, { modules: updatedModules });
    res.json({ success: true, modules: updatedModules, subscription: updatedSub });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update school modules' });
  }
});

/**
 * @route   GET /api/schools/me
 * @desc    Get own school details with plan and subscription modules
 */
router.get('/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user?.schoolId;
    if (!schoolId) return res.status(400).json({ error: 'No school context for user' });

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      include: {
        plan: true,
        _count: { select: { students: true, teachers: true, classes: true } }
      }
    });
    if (!school) return res.status(404).json({ error: 'School not found' });

    const subscription = await resolveSchoolSubscription(school.id);

    const activeStudents = await prisma.student.count({
      where: {
        schoolId: school.id,
        status: { in: ['Enrolled', 'Active', 'enrolled', 'active'] }
      }
    });

    const PLATFORM_STUDENT_RATE = 2.00;
    const monthlyPlatformBill = activeStudents * PLATFORM_STUDENT_RATE;

    res.json({
      ...school,
      subscription,
      billing: {
        ratePerStudent: PLATFORM_STUDENT_RATE,
        activeStudents,
        totalStudents: school._count.students,
        monthlyPlatformBill,
        currency: 'USD'
      }
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch school data' });
  }
});

/**
 * @route   GET /api/schools/setup-status
 * @desc    [SCHOOL_ADMIN] Check onboarding completion status, progress and school stats
 */
router.get('/setup-status', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      include: {
        _count: { select: { classes: true, subjects: true, teachers: true, departments: true, students: true } }
      }
    });
    if (!school) return res.status(404).json({ error: 'School not found' });

    const settingsJson = (school.settings as Record<string, any>) || {};
    
    // Backfill rule: if isOnboarded is undefined, check if the school has existing records (classes, teachers, or students)
    // Existing schools are treated as onboarded so current staff are not interrupted
    let isOnboarded = settingsJson.isOnboarded;
    if (isOnboarded === undefined) {
      isOnboarded = true;
      // Persist the backfill
      await prisma.school.update({
        where: { id: schoolId },
        data: { settings: { ...settingsJson, isOnboarded: true } }
      });
    }

    const currentStep = settingsJson.setupStep || 1;
    const setupProgress = settingsJson.setupProgress || {};

    res.json({
      isOnboarded: Boolean(isOnboarded),
      currentStep,
      setupProgress,
      school: {
        id: school.id,
        name: school.name,
        code: school.code,
        type: school.type,
        address: school.address,
        phone: school.phone,
        email: school.email,
        branding: school.branding,
        levels: school.levels
      },
      counts: {
        classes: school._count.classes,
        subjects: school._count.subjects,
        teachers: school._count.teachers,
        departments: school._count.departments,
        students: school._count.students
      }
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch setup status' });
  }
});

/**
 * @route   POST /api/schools/setup-step
 * @desc    [SCHOOL_ADMIN] Save progress for a specific step of the setup wizard
 */
router.post('/setup-step', requireAuth, requireRole('SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { step, data } = req.body;
    if (!step || typeof step !== 'number') {
      return res.status(400).json({ error: 'Valid step number is required' });
    }

    const school = await prisma.school.findUnique({ where: { id: schoolId } });
    if (!school) return res.status(404).json({ error: 'School not found' });

    const currentSettings = (school.settings as Record<string, any>) || {};
    const updatedProgress = {
      ...(currentSettings.setupProgress || {}),
      [`step${step}`]: data
    };

    // If step 1 (School Identity), update core School table record
    if (step === 1 && data) {
      await prisma.school.update({
        where: { id: schoolId },
        data: {
          name: data.name || school.name,
          phone: data.phone || school.phone,
          address: data.address || school.address,
          email: data.email || school.email,
          branding: data.branding ? { ...(school.branding as any || {}), ...data.branding } : school.branding
        }
      });
    }

    if (data?.modules && typeof data.modules === 'object') {
      const existingSub = await resolveSchoolSubscription(schoolId);
      const updatedSub = {
        ...(existingSub || {}),
        modules: {
          ...((existingSub as any)?.modules || DEFAULT_TENANT_MODULES),
          ...data.modules
        }
      };
      await prisma.school.update({
        where: { id: schoolId },
        data: { subscription: updatedSub }
      });
    }

    await prisma.school.update({
      where: { id: schoolId },
      data: {
        settings: {
          ...currentSettings,
          setupStep: Math.min(7, step + 1),
          setupProgress: updatedProgress
        }
      }
    });

    res.json({ success: true, nextStep: Math.min(7, step + 1), message: `Step ${step} progress saved` });
  } catch (error) {
    console.error('Setup step error:', error);
    res.status(500).json({ error: 'Failed to save setup step' });
  }
});

/**
 * @route   POST /api/schools/setup-complete
 * @desc    [SCHOOL_ADMIN] Complete onboarding and unlock admin dashboard
 */
router.post('/setup-complete', requireAuth, requireRole('SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const school = await prisma.school.findUnique({ where: { id: schoolId } });
    if (!school) return res.status(404).json({ error: 'School not found' });

    const currentSettings = (school.settings as Record<string, any>) || {};
    await prisma.school.update({
      where: { id: schoolId },
      data: {
        settings: {
          ...currentSettings,
          isOnboarded: true,
          onboardedAt: new Date().toISOString()
        }
      }
    });

    res.json({ success: true, message: 'Setup completed successfully. Dashboard is now unlocked!' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to finalize setup' });
  }
});

/**
 * @route   PATCH /api/schools/me/plan
 * @desc    [SCHOOL_ADMIN] Change own school's subscription plan
 */
router.patch('/me/plan', requireAuth, requireRole('SCHOOL_ADMIN'), validate(UpdatePlanSchema), async (req: AuthRequest, res: Response) => {
  try {
    const { planName } = req.body;
    if (!planName) return res.status(400).json({ error: 'Plan name is required' });

    // SECURITY FIX: Prevent arbitrary free upgrades by school admins.
    // This endpoint is blocked until a proper SaaS billing gateway (e.g. Stripe) is integrated.
    return res.status(501).json({ 
      error: 'SaaS Subscription Gateway is not configured. Please contact support (Super Admin) to upgrade your plan.' 
    });
  } catch (err) {
    console.error('Failed to update subscription plan', err);
    res.status(500).json({ error: 'Failed to update subscription plan' });
  }
});

/**
 * @route   PATCH /api/schools/branding
 * @desc    [SCHOOL_ADMIN] Update own school branding (logo, colors, motto)
 */
router.patch('/branding', requireAuth, requireRole('SCHOOL_ADMIN'), upload.single('logo'), validate(UpdateBrandingSchema), async (req: AuthRequest, res: Response) => {
  try {
    const { primaryColor, accentColor, sidebarTheme, headerTheme, mode, motto } = req.body;
    const logoFilename = req.file ? req.file.filename : undefined;

    const existing = await prisma.school.findUnique({ where: { id: req.user!.schoolId! } });
    if (!existing) return res.status(404).json({ error: 'School not found' });

    const currentBranding: any = existing.branding || {};
    const updatedBranding = {
      ...currentBranding,
      primaryColor: primaryColor || currentBranding.primaryColor,
      accentColor:  accentColor  || currentBranding.accentColor,
      sidebarTheme: sidebarTheme !== undefined ? sidebarTheme : currentBranding.sidebarTheme,
      headerTheme:  headerTheme  !== undefined ? headerTheme : currentBranding.headerTheme,
      mode:         mode         !== undefined ? mode : currentBranding.mode,
      motto:        motto        !== undefined ? motto : currentBranding.motto,
      logo:         logoFilename || currentBranding.logo,
    };

    const school = await prisma.school.update({
      where: { id: req.user!.schoolId! },
      data:  { branding: updatedBranding }
    });

    if (primaryColor) {
      await prisma.websiteSettings.upsert({
        where: { schoolId: req.user!.schoolId! },
        update: { schoolPrimaryColor: primaryColor },
        create: { schoolId: req.user!.schoolId!, schoolPrimaryColor: primaryColor }
      }).catch(e => console.warn('Could not sync schoolPrimaryColor to websiteSettings', e));
    }

    res.json({ success: true, branding: school.branding });
  } catch (error) {
    console.error('Branding update error:', error);
    res.status(500).json({ error: 'Failed to update branding' });
  }
});

/**
 * @route   PATCH /api/schools/info
 * @desc    [SCHOOL_ADMIN] Update own school contact info and social links
 */
router.patch('/info', requireAuth, requireRole('SCHOOL_ADMIN'), validate(UpdateSchoolInfoSchema), async (req: AuthRequest, res: Response) => {
  try {
    const { address, phone, email, website, twitter, facebook, linkedin, instagram, youtube, tiktok } = req.body;

    const existing = await prisma.school.findUnique({ where: { id: req.user!.schoolId! } });
    if (!existing) return res.status(404).json({ error: 'School not found' });

    const currentBranding: any = existing.branding || {};
    // Keep branding backward-compat (twitter, facebook, linkedin for legacy reads)
    const updatedBranding = { ...currentBranding, twitter, facebook, linkedin };

    // Update the School record (address, phone, email, website)
    const school = await prisma.school.update({
      where: { id: req.user!.schoolId! },
      data: {
        address: address ?? existing.address,
        phone:   phone   ?? existing.phone,
        email:   email   ?? existing.email,
        website: website ?? existing.website,
        hexcoCenterNumber: req.body.hexcoCenterNumber || existing.hexcoCenterNumber,
        branding: updatedBranding,
      }
    });

    // Also write contact info + all social URLs to SchoolSetting for public page reads
    await prisma.schoolSetting.upsert({
      where:  { schoolId: req.user!.schoolId! },
      update: {
        ...(phone     !== undefined && { phone }),
        ...(address   !== undefined && { address }),
        ...(email     !== undefined && { systemEmail: email }),
        ...(facebook  !== undefined && { facebook }),
        ...(twitter   !== undefined && { twitter }),
        ...(instagram !== undefined && { instagram }),
        ...(youtube   !== undefined && { youtube }),
        ...(linkedin  !== undefined && { linkedin }),
        ...(tiktok    !== undefined && { tiktok }),
      },
      create: {
        schoolId:    req.user!.schoolId!,
        phone:       phone     || '',
        address:     address   || '',
        systemEmail: email     || '',
        facebook:    facebook  || '',
        twitter:     twitter   || '',
        instagram:   instagram || '',
        youtube:     youtube   || '',
        linkedin:    linkedin  || '',
        tiktok:      tiktok    || '',
      }
    });

    res.json({ success: true, school });
  } catch (error) {
    console.error('Info update error:', error);
    res.status(500).json({ error: 'Failed to update school info' });
  }
});

/**
 * @route   GET /api/schools
 * @desc    Fetch list of all active schools for public linking/browsing
 */
router.get('/', async (req, res) => {
  try {
    const schools = await prisma.school.findMany({
      where: { 
        status: { in: ['active', 'trial'] } 
      },
      select: {
        id: true,
        code: true,
        name: true,
        type: true,
        isCombined: true,
        levels: true,
        branding: true
      },
      orderBy: { name: 'asc' }
    });
    res.json(schools);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch schools' });
  }
});

/**
 * @route   PATCH /api/schools/id-template
 * @desc    [SCHOOL_ADMIN] Update own school ID card template (front, legacy single)
 */
router.patch('/id-template', requireAuth, requireRole('SCHOOL_ADMIN', 'BURSAR'), brandingUpload.single('template'), async (req: AuthRequest, res: Response) => {
  try {
    const templatePath = (req as any).uploadCategoryPath && req.file 
      ? `${(req as any).uploadCategoryPath}/${req.file.filename}` 
      : undefined;

    if (!templatePath) return res.status(400).json({ error: 'No template file uploaded' });

    const school = await prisma.school.update({
      where: { id: req.user!.schoolId! },
      data: { idCardTemplate: templatePath }
    });

    res.json({ success: true, idCardTemplate: school.idCardTemplate });
  } catch (error) {
    console.error('ID Template update error:', error);
    res.status(500).json({ error: 'Failed to update ID card template' });
  }
});

/**
 * @route   PATCH /api/schools/id-template/front
 * @desc    [SCHOOL_ADMIN] Upload front-face of the student ID card template
 */
router.patch('/id-template/front', requireAuth, requireRole('SCHOOL_ADMIN', 'BURSAR'), brandingUpload.single('template'), async (req: AuthRequest, res: Response) => {
  try {
    const templatePath = (req as any).uploadCategoryPath && req.file
      ? `${(req as any).uploadCategoryPath}/${req.file.filename}`
      : undefined;

    if (!templatePath) return res.status(400).json({ error: 'No front template file uploaded' });

    // Store front template in the idCardTemplate field (legacy) + settings JSON
    const school = await prisma.school.update({
      where: { id: req.user!.schoolId! },
      data: { idCardTemplate: templatePath }
    });

    // Also persist to school settings as JSON for front/back distinction
    await prisma.schoolSetting.upsert({
      where: { schoolId: req.user!.schoolId! },
      update: { idCardTemplateFront: templatePath },
      create: { schoolId: req.user!.schoolId!, idCardTemplateFront: templatePath }
    });

    res.json({ success: true, idCardTemplateFront: templatePath, idCardTemplate: school.idCardTemplate });
  } catch (error) {
    console.error('ID Template (front) update error:', error);
    res.status(500).json({ error: 'Failed to update front ID card template' });
  }
});

/**
 * @route   PATCH /api/schools/id-template/back
 * @desc    [SCHOOL_ADMIN] Upload back-face of the student ID card template
 */
router.patch('/id-template/back', requireAuth, requireRole('SCHOOL_ADMIN', 'BURSAR'), brandingUpload.single('template'), async (req: AuthRequest, res: Response) => {
  try {
    const templatePath = (req as any).uploadCategoryPath && req.file
      ? `${(req as any).uploadCategoryPath}/${req.file.filename}`
      : undefined;

    if (!templatePath) return res.status(400).json({ error: 'No back template file uploaded' });

    await prisma.schoolSetting.upsert({
      where: { schoolId: req.user!.schoolId! },
      update: { idCardTemplateBack: templatePath },
      create: { schoolId: req.user!.schoolId!, idCardTemplateBack: templatePath }
    });

    res.json({ success: true, idCardTemplateBack: templatePath });
  } catch (error) {
    console.error('ID Template (back) update error:', error);
    res.status(500).json({ error: 'Failed to update back ID card template' });
  }
});

/**
 * @route   GET /api/schools/id-card/students
 * @desc    [SCHOOL_ADMIN/BURSAR] Get students list for ID card preview selection
 */
router.get('/id-card/students', requireAuth, requireRole('SCHOOL_ADMIN', 'BURSAR'), async (req: AuthRequest, res: Response) => {
  try {
    const { classId } = req.query;
    const students = await prisma.student.findMany({
      where: {
        schoolId: req.user!.schoolId!,
        ...(classId && classId !== 'all' ? { classId: classId as string } : {})
      },
      select: {
        id: true,
        name: true,
        studentId: true,
        gender: true,
        classId: true,
        class: { select: { name: true, level: true } },
        user: { select: { avatar: true } }
      },
      orderBy: { name: 'asc' },
      take: 200
    });

    const formattedStudents = students.map(s => ({
      ...s,
      photo: s.user?.avatar || null
    }));

    res.json(formattedStudents);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch students for ID card generation' });
  }
});

/**
 * @route   GET /api/schools/id-card/data/:studentId
 * @desc    [SCHOOL_ADMIN/BURSAR] Get full data needed to render a student ID card
 */
router.get('/id-card/data/:studentId', requireAuth, requireRole('SCHOOL_ADMIN', 'BURSAR'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;

    const [school, settings, student] = await Promise.all([
      prisma.school.findUnique({
        where: { id: schoolId },
        select: {
          name: true,
          address: true,
          phone: true,
          email: true,
          website: true,
          branding: true,
          customContent: true,
          idCardTemplate: true
        }
      }),
      prisma.schoolSetting.findFirst({ where: { schoolId } }),
      prisma.student.findFirst({
        where: { id: req.params.studentId as string, schoolId },
        select: {
          id: true,
          name: true,
          studentId: true,
          gender: true,
          dob: true,
          classId: true,
        }
      })
    ]);

    if (!student) return res.status(404).json({ error: 'Student not found' });
    if (!school) return res.status(404).json({ error: 'School not found' });

    // Fetch class and user separately
    const cls = student.classId ? await prisma.schoolClass.findFirst({ where: { id: student.classId }, select: { name: true, level: true } }) : null;
    const userRecord = await prisma.user.findFirst({ where: { staffId: student.studentId, schoolId }, select: { avatar: true } });

    const branding = school.branding as any || {};
    const customContent = school.customContent as any || {};

    res.json({
      school: {
        name: school.name,
        address: school.address,
        phone: school.phone,
        email: school.email,
        website: school.website,
        logo: branding.logo || null,
        motto: customContent.motto || '',
        primaryColor: branding.primaryColor || '#1e40af',
        accentColor: branding.accentColor || '#dbeafe',
      },
      templates: {
        front: (settings as any)?.idCardTemplateFront || school.idCardTemplate || null,
        back: (settings as any)?.idCardTemplateBack || null,
      },
      student: {
        id: student.id,
        name: student.name,
        studentId: student.studentId,
        gender: student.gender,
        dob: student.dob,
        class: cls?.name || '—',
        classLevel: cls?.level || '',
        photo: userRecord?.avatar || null,
      }
    });
  } catch (error) {
    console.error('ID card data error:', error);
    res.status(500).json({ error: 'Failed to fetch ID card data' });
  }
});

/**
 * @route   PATCH /api/schools/favicon
 * @desc    [SCHOOL_ADMIN] Update school favicon
 */
router.patch('/favicon', requireAuth, requireRole('SCHOOL_ADMIN'), brandingUpload.single('favicon'), async (req: AuthRequest, res: Response) => {
  try {
    const faviconPath = (req as any).uploadCategoryPath && req.file 
      ? `${(req as any).uploadCategoryPath}/${req.file.filename}` 
      : undefined;

    if (!faviconPath) return res.status(400).json({ error: 'No favicon file uploaded' });

    const settings = await prisma.schoolSetting.upsert({
      where: { schoolId: req.user!.schoolId! },
      update: { favicon: faviconPath },
      create: { schoolId: req.user!.schoolId!, favicon: faviconPath }
    });

    res.json({ success: true, favicon: settings.favicon });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update favicon' });
  }
});

// ── STUDENT HOUSES ──
router.get('/houses', requireAuth, async (req: AuthRequest, res) => {
  try {
    const houses = await prisma.studentHouse.findMany({
      where: { schoolId: req.user!.schoolId! },
      include: {
        houseMaster: {
          select: {
            id: true,
            title: true,
            user: { select: { name: true } }
          }
        },
        houseCaptain: {
          select: {
            id: true,
            name: true,
            studentId: true
          }
        }
      },
      orderBy: { name: 'asc' }
    });
    res.json(houses);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch houses' });
  }
});

router.post('/houses', requireAuth, requireRole('SCHOOL_ADMIN'), brandingUpload.single('logo'), validate(HouseSchema), async (req: AuthRequest, res) => {
  try {
    const { name, description, houseMasterId, houseCaptainId, color, motto } = req.body;
    const logoFilename = req.file ? req.file.filename : undefined;

    const house = await prisma.studentHouse.create({
      data: {
        name,
        description,
        logo: logoFilename || null,
        color: color || null,
        motto: motto || null,
        houseMasterId: (houseMasterId && houseMasterId !== 'none' && houseMasterId !== '') ? houseMasterId : null,
        houseCaptainId: (houseCaptainId && houseCaptainId !== 'none' && houseCaptainId !== '') ? houseCaptainId : null,
        schoolId: req.user!.schoolId!
      },
      include: {
        houseMaster: {
          select: {
            id: true,
            title: true,
            user: { select: { name: true } }
          }
        },
        houseCaptain: {
          select: {
            id: true,
            name: true,
            studentId: true
          }
        }
      }
    });
    res.json(house);
  } catch (error) {
    console.error('Create house error:', error);
    res.status(500).json({ error: 'Failed to create house' });
  }
});

router.patch('/houses/:id', requireAuth, requireRole('SCHOOL_ADMIN'), brandingUpload.single('logo'), validate(HouseSchema), async (req: AuthRequest, res) => {
  try {
    const { id } = req.params;
    const { name, description, houseMasterId, houseCaptainId, color, motto } = req.body;
    const logoFilename = req.file ? req.file.filename : undefined;

    const updateData: any = {
      name,
      description,
      color: color !== undefined ? (color || null) : undefined,
      motto: motto !== undefined ? (motto || null) : undefined,
      houseMasterId: (houseMasterId && houseMasterId !== 'none' && houseMasterId !== '') ? houseMasterId : null,
      houseCaptainId: (houseCaptainId && houseCaptainId !== 'none' && houseCaptainId !== '') ? houseCaptainId : null,
    };
    if (logoFilename) {
      updateData.logo = logoFilename;
    }

    const house = await prisma.studentHouse.update({
      where: { id: id as string, schoolId: req.user!.schoolId! },
      data: updateData,
      include: {
        houseMaster: {
          select: {
            id: true,
            title: true,
            user: { select: { name: true } }
          }
        },
        houseCaptain: {
          select: {
            id: true,
            name: true,
            studentId: true
          }
        }
      }
    });
    res.json(house);
  } catch (error) {
    console.error('Update house error:', error);
    res.status(500).json({ error: 'Failed to update house' });
  }
});

router.delete('/houses/:id', requireAuth, requireRole('SCHOOL_ADMIN'), async (req: AuthRequest, res) => {
  try {
    await prisma.studentHouse.delete({ where: { id: req.params.id as string } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete house' });
  }
});

// Assign student to house (Admins, Sports Master, Sports Captain)
router.post('/houses/assign-student', requireAuth, validate(AssignHouseStudentSchema), async (req: AuthRequest, res) => {
  try {
    const { studentId, houseId } = req.body;
    
    const isAuthorized = req.user!.role === 'SCHOOL_ADMIN' || 
                         req.user!.secondaryRoles.includes('Sports Master') || 
                         req.user!.secondaryRoles.includes('Sports Captain');
                         
    if (!isAuthorized) {
      return res.status(403).json({ error: 'Unauthorized to assign students to houses' });
    }
    
    if (!studentId) {
      return res.status(400).json({ error: 'Student ID is required' });
    }
    
    const updatedStudent = await prisma.student.update({
      where: { id: studentId },
      data: {
        houseId: houseId ? houseId : null
      }
    });
    
    res.json({ success: true, student: updatedStudent });
  } catch (error) {
    console.error('Assign student to house error:', error);
    res.status(500).json({ error: 'Failed to assign student to house' });
  }
});

// Get members of a specific house
router.get('/houses/:id/members', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { id } = req.params;
    const members = await prisma.student.findMany({
      where: { houseId: id as string, schoolId: req.user!.schoolId as string },
      include: {
        class: { select: { name: true } }
      },
      orderBy: { name: 'asc' }
    });
    res.json(members);
  } catch (error) {
    console.error('Fetch house members error:', error);
    res.status(500).json({ error: 'Failed to fetch house members' });
  }
});

// ── STUDENT CLUBS ──
router.get(['/clubs-list', '/clubs'], requireAuth, async (req: AuthRequest, res) => {
  try {
    const clubs = await prisma.club.findMany({
      where: { schoolId: req.user!.schoolId! },
      orderBy: { name: 'asc' }
    });
    res.json(clubs);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch clubs' });
  }
});

router.post(['/clubs-list', '/clubs'], requireAuth, requireRole('SCHOOL_ADMIN'), clubsUpload.single('logo'), validate(ClubSchema), async (req: AuthRequest, res) => {
  try {
    const { name, description, date, category, patron, chairperson } = req.body;
    const logoFilename = req.file ? req.file.filename : undefined;

    const club = await prisma.club.create({
      data: {
        name,
        description: description || null,
        date: date ? new Date(date) : new Date(),
        icon: logoFilename || null,
        category: category || null,
        patron: patron || null,
        chairperson: chairperson || null,
        schoolId: req.user!.schoolId!
      }
    });
    res.json(club);
  } catch (error) {
    console.error('Create club error:', error);
    res.status(500).json({ error: 'Failed to create club' });
  }
});

router.patch(['/clubs-list/:id', '/clubs/:id'], requireAuth, requireRole('SCHOOL_ADMIN'), clubsUpload.single('logo'), validate(ClubSchema), async (req: AuthRequest, res) => {
  try {
    const { id } = req.params;
    const { name, description, date, category, patron, chairperson } = req.body;
    const logoFilename = req.file ? req.file.filename : undefined;

    const updateData: any = { name, description };
    if (date) updateData.date = new Date(date);
    if (logoFilename) updateData.icon = logoFilename;
    if (category !== undefined) updateData.category = category || null;
    if (patron !== undefined) updateData.patron = patron || null;
    if (chairperson !== undefined) updateData.chairperson = chairperson || null;

    const club = await prisma.club.update({
      where: { id: id as string, schoolId: req.user!.schoolId! },
      data: updateData
    });
    res.json(club);
  } catch (error) {
    console.error('Update club error:', error);
    res.status(500).json({ error: 'Failed to update club' });
  }
});

router.delete(['/clubs-list/:id', '/clubs/:id'], requireAuth, requireRole('SCHOOL_ADMIN'), async (req: AuthRequest, res) => {
  try {
    const club = await prisma.club.findFirst({
      where: { id: req.params.id as string, schoolId: req.user!.schoolId! }
    });
    if (!club) return res.status(404).json({ error: 'Club not found' });

    await prisma.club.delete({ where: { id: club.id } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete club' });
  }
});

// ── SCHOOL SPORTS ──
router.get('/sports-list', requireAuth, async (req: AuthRequest, res) => {
  try {
    const sports = await prisma.sport.findMany({
      where: { schoolId: req.user!.schoolId! },
      orderBy: { name: 'asc' }
    });
    res.json(sports);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch sports' });
  }
});

router.post('/sports-list', requireAuth, requireRole('SCHOOL_ADMIN'), sportsUpload.single('logo'), validate(SportSchema), async (req: AuthRequest, res) => {
  try {
    const { name, description, category, coach, sportMaster, captain, sportMasterId, captains, coaches, ageGroups } = req.body;
    const logoFilename = req.file ? req.file.filename : undefined;

    let ageGroupsArr: string[] = [];
    if (ageGroups) {
      if (typeof ageGroups === 'string') {
        try {
          const parsed = JSON.parse(ageGroups);
          if (Array.isArray(parsed)) {
            ageGroupsArr = parsed;
          } else {
            ageGroupsArr = ageGroups.split(',').map((s: string) => s.trim()).filter(Boolean);
          }
        } catch {
          ageGroupsArr = ageGroups.split(',').map((s: string) => s.trim()).filter(Boolean);
        }
      } else if (Array.isArray(ageGroups)) {
        ageGroupsArr = ageGroups;
      }
    }

    let captainsArr: string[] = [];
    if (captains) {
      if (typeof captains === 'string') {
        try {
          const parsed = JSON.parse(captains);
          if (Array.isArray(parsed)) {
            captainsArr = parsed;
          } else {
            captainsArr = captains.split(',').map((s: string) => s.trim()).filter(Boolean);
          }
        } catch {
          captainsArr = captains.split(',').map((s: string) => s.trim()).filter(Boolean);
        }
      } else if (Array.isArray(captains)) {
        captainsArr = captains;
      }
    }

    let coachesJson: any = null;
    if (coaches) {
      if (typeof coaches === 'string') {
        try {
          coachesJson = JSON.parse(coaches);
        } catch {
          coachesJson = coaches;
        }
      } else {
        coachesJson = coaches;
      }
    }

    const sport = await prisma.sport.create({
      data: {
        name,
        description,
        icon: logoFilename || null,
        category: category || null,
        coach: coach || null,
        sportMaster: sportMaster || null,
        sportMasterId: sportMasterId || null,
        captain: captain || null,
        captains: captainsArr,
        coaches: coachesJson || null,
        ageGroups: ageGroupsArr,
        schoolId: req.user!.schoolId!
      }
    });
    res.json(sport);
  } catch (error) {
    console.error('Create sport error:', error);
    res.status(500).json({ error: 'Failed to create sport' });
  }
});

router.patch('/sports-list/:id', requireAuth, requireRole('SCHOOL_ADMIN'), sportsUpload.single('logo'), validate(SportSchema), async (req: AuthRequest, res) => {
  try {
    const { id } = req.params;
    const { name, description, category, coach, sportMaster, captain, sportMasterId, captains, coaches, ageGroups } = req.body;
    const logoFilename = req.file ? req.file.filename : undefined;

    const updateData: any = { name, description };
    if (logoFilename) updateData.icon = logoFilename;
    if (category !== undefined) updateData.category = category || null;
    if (coach !== undefined) updateData.coach = coach || null;
    if (sportMaster !== undefined) updateData.sportMaster = sportMaster || null;
    if (sportMasterId !== undefined) updateData.sportMasterId = sportMasterId || null;
    if (captain !== undefined) updateData.captain = captain || null;

    if (captains !== undefined) {
      let captainsArr: string[] = [];
      if (captains) {
        if (typeof captains === 'string') {
          try {
            const parsed = JSON.parse(captains);
            if (Array.isArray(parsed)) {
              captainsArr = parsed;
            } else {
              captainsArr = captains.split(',').map((s: string) => s.trim()).filter(Boolean);
            }
          } catch {
            captainsArr = captains.split(',').map((s: string) => s.trim()).filter(Boolean);
          }
        } else if (Array.isArray(captains)) {
          captainsArr = captains;
        }
      }
      updateData.captains = captainsArr;
    }

    if (coaches !== undefined) {
      let coachesJson: any = null;
      if (coaches) {
        if (typeof coaches === 'string') {
          try {
            coachesJson = JSON.parse(coaches);
          } catch {
            coachesJson = coaches;
          }
        } else {
          coachesJson = coaches;
        }
      }
      updateData.coaches = coachesJson || null;
    }

    if (ageGroups !== undefined) {
      let ageGroupsArr: string[] = [];
      if (ageGroups) {
        if (typeof ageGroups === 'string') {
          try {
            const parsed = JSON.parse(ageGroups);
            if (Array.isArray(parsed)) {
              ageGroupsArr = parsed;
            } else {
              ageGroupsArr = ageGroups.split(',').map((s: string) => s.trim()).filter(Boolean);
            }
          } catch {
            ageGroupsArr = ageGroups.split(',').map((s: string) => s.trim()).filter(Boolean);
          }
        } else if (Array.isArray(ageGroups)) {
          ageGroupsArr = ageGroups;
        }
      }
      updateData.ageGroups = ageGroupsArr;
    }

    const sport = await prisma.sport.update({
      where: { id: id as string, schoolId: req.user!.schoolId! },
      data: updateData
    });
    res.json(sport);
  } catch (error) {
    console.error('Update sport error:', error);
    res.status(500).json({ error: 'Failed to update sport' });
  }
});

router.delete('/sports-list/:id', requireAuth, requireRole('SCHOOL_ADMIN'), async (req: AuthRequest, res) => {
  try {
    const sport = await prisma.sport.findFirst({
      where: { id: req.params.id as string, schoolId: req.user!.schoolId! }
    });
    if (!sport) return res.status(404).json({ error: 'Sport not found' });

    await prisma.sport.delete({ where: { id: sport.id } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete sport' });
  }
});

// ── SPORTING EQUIPMENT ──
router.get('/sports-equipment', requireAuth, async (req: AuthRequest, res) => {
  try {
    const equipment = await prisma.sportingEquipment.findMany({
      where: { schoolId: req.user!.schoolId! },
      include: {
        sport: { select: { id: true, name: true } },
        custodian: { select: { id: true, name: true, role: true } }
      },
      orderBy: { name: 'asc' }
    });
    res.json(equipment);
  } catch (error) {
    console.error('Fetch sporting equipment error:', error);
    res.status(500).json({ error: 'Failed to fetch sporting equipment' });
  }
});

router.post('/sports-equipment', requireAuth, requireRole('SCHOOL_ADMIN'), validate(SportEquipmentSchema), async (req: AuthRequest, res) => {
  try {
    const { name, sportId, quantity, condition, custodianId } = req.body;
    const equipment = await prisma.sportingEquipment.create({
      data: {
        name,
        sportId: sportId || null,
        quantity: quantity ? parseInt(quantity) : 0,
        condition: condition || 'GOOD',
        custodianId: custodianId || null,
        schoolId: req.user!.schoolId!
      },
      include: {
        sport: { select: { id: true, name: true } },
        custodian: { select: { id: true, name: true, role: true } }
      }
    });
    res.json(equipment);
  } catch (error) {
    console.error('Create sporting equipment error:', error);
    res.status(500).json({ error: 'Failed to create sporting equipment' });
  }
});

router.patch('/sports-equipment/:id', requireAuth, requireRole('SCHOOL_ADMIN'), validate(SportEquipmentSchema), async (req: AuthRequest, res) => {
  try {
    const { id } = req.params;
    const { name, sportId, quantity, condition, custodianId } = req.body;

    const updateData: any = {};
    if (name !== undefined) updateData.name = name;
    if (sportId !== undefined) updateData.sportId = sportId || null;
    if (quantity !== undefined) updateData.quantity = quantity ? parseInt(quantity) : 0;
    if (condition !== undefined) updateData.condition = condition;
    if (custodianId !== undefined) updateData.custodianId = custodianId || null;

    const equipment = await prisma.sportingEquipment.update({
      where: { id: id as string, schoolId: req.user!.schoolId! },
      data: updateData,
      include: {
        sport: { select: { id: true, name: true } },
        custodian: { select: { id: true, name: true, role: true } }
      }
    });
    res.json(equipment);
  } catch (error) {
    console.error('Update sporting equipment error:', error);
    res.status(500).json({ error: 'Failed to update sporting equipment' });
  }
});

router.delete('/sports-equipment/:id', requireAuth, requireRole('SCHOOL_ADMIN'), async (req: AuthRequest, res) => {
  try {
    const { id } = req.params;
    const equipment = await prisma.sportingEquipment.findFirst({
      where: { id: id as string, schoolId: req.user!.schoolId! }
    });
    if (!equipment) return res.status(404).json({ error: 'Equipment not found' });

    await prisma.sportingEquipment.delete({ where: { id: equipment.id } });
    res.json({ success: true });
  } catch (error) {
    console.error('Delete sporting equipment error:', error);
    res.status(500).json({ error: 'Failed to delete sporting equipment' });
  }
});

// ── HOLIDAYS ──
router.get('/holidays', requireAuth, async (req: AuthRequest, res) => {
  try {
    let schoolId = req.user?.schoolId || (req.headers['x-school-id'] as string);
    if (!schoolId && req.user?.role === 'PARENT') {
      const parent = await prisma.parent.findUnique({
        where: { userId: req.user.id },
        include: { students: { include: { student: true } } }
      });
      if (parent && parent.students.length > 0) {
        schoolId = parent.students[0].student.schoolId;
      }
    }
    if (!schoolId) {
      return res.json([]);
    }
    const holidays = await prisma.holiday.findMany({
      where: { schoolId },
      orderBy: { startDate: 'asc' }
    });
    res.json(holidays);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch holidays' });
  }
});

router.post('/holidays', requireAuth, requireRole('SCHOOL_ADMIN', 'ANCILLARY'), validate(HolidaySchema), async (req: AuthRequest, res) => {
  try {
    const { title, content, startDate, endDate, publishNoticeboard } = req.body;
    const schoolId = req.user!.schoolId!;
    const start = new Date(startDate);
    const end = endDate ? new Date(endDate) : start;

    const holiday = await prisma.holiday.create({
      data: { 
        title, 
        content: content || null, 
        startDate: start, 
        endDate: end, 
        schoolId 
      }
    });

    if (publishNoticeboard !== false) {
      await prisma.noticeboard.create({
        data: {
          title,
          content: content || `Campus Event scheduled for ${start.toLocaleDateString()}`,
          date: start,
          schoolId
        }
      }).catch(err => console.error('Failed to sync noticeboard event:', err));
    }

    res.json(holiday);
  } catch (error) {
    console.error('Failed to create holiday:', error);
    res.status(500).json({ error: 'Failed to create holiday' });
  }
});

router.put('/holidays/:id', requireAuth, requireRole('SCHOOL_ADMIN', 'ANCILLARY'), async (req: AuthRequest, res) => {
  try {
    const { id } = req.params;
    const { title, content, startDate, endDate, publishNoticeboard } = req.body;
    const schoolId = req.user!.schoolId!;
    const start = startDate ? new Date(startDate) : undefined;
    const end = endDate ? new Date(endDate) : start;

    const updated = await prisma.holiday.update({
      where: { id: id as string },
      data: {
        title,
        content: content !== undefined ? content : undefined,
        startDate: start,
        endDate: end
      }
    });

    if (publishNoticeboard && title && start) {
      await prisma.noticeboard.create({
        data: {
          title,
          content: content || `Updated Campus Event scheduled for ${start.toLocaleDateString()}`,
          date: start,
          schoolId
        }
      }).catch(err => console.error('Failed to sync noticeboard event:', err));
    }

    res.json(updated);
  } catch (error) {
    console.error('Failed to update holiday:', error);
    res.status(500).json({ error: 'Failed to update holiday' });
  }
});

router.delete('/holidays/:id', requireAuth, requireRole('SCHOOL_ADMIN', 'ANCILLARY'), async (req: AuthRequest, res) => {
  try {
    await prisma.holiday.delete({ where: { id: req.params.id as string } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete holiday' });
  }
});

/**
 * @route   GET /api/schools/tenant/export
 * @desc    Export all critical data for the current school
 */
router.get('/tenant/export', requireAuth, requireRole('SCHOOL_ADMIN'), async (req: AuthRequest, res) => {
  try {
    const schoolId = req.user!.schoolId!;
    
    // Fetch critical tables
    const students = await prisma.student.findMany({ where: { schoolId } });
    const teachers = await prisma.teacher.findMany({ where: { schoolId } });
    const users = await prisma.user.findMany({ where: { schoolId }, select: { id: true, name: true, email: true, role: true } });
    const fees = await prisma.fee.findMany({ where: { schoolId } });
    const payments = await prisma.studentPayment.findMany({ where: { schoolId } });
    const classes = await prisma.schoolClass.findMany({ where: { schoolId } });
    const subjects = await prisma.subject.findMany({ where: { schoolId } });
    
    const exportData = {
      timestamp: new Date().toISOString(),
      schoolId,
      data: {
        users,
        students,
        teachers,
        classes,
        subjects,
        fees,
        payments
      }
    };
    
    // Audit Log the data exfiltration event
    await logAction(req, 'EXPORT_TENANT_DATA', 'School', schoolId, {
      recordsExported: {
        users: users.length,
        students: students.length,
        teachers: teachers.length,
        classes: classes.length,
        subjects: subjects.length,
        fees: fees.length,
        payments: payments.length
      }
    });
    
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="school_export_${new Date().toISOString().split('T')[0]}.json"`);
    res.send(JSON.stringify(exportData, null, 2));
  } catch (error) {
    console.error('Export error:', error);
    res.status(500).json({ error: 'Failed to export data' });
  }
});

/**
 * @route   GET /api/schools/notification-queue
 * @desc    [SCHOOL_ADMIN, BURSAR] View Email / WhatsApp / SMS delivery log (sent, pending, failed, cap-blocked)
 */
router.get('/notification-queue', requireAuth, requireRole('SCHOOL_ADMIN', 'BURSAR'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const typeFilter = String(req.query.type || 'ALL');
    const statusFilter = String(req.query.status || 'ALL');

    const where: any = { schoolId };
    if (typeFilter !== 'ALL') where.type = typeFilter;
    if (statusFilter !== 'ALL') where.status = statusFilter;

    const [items, completed, pending, failed, capExceeded] = await Promise.all([
      prisma.notificationQueue.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 120,
        select: {
          id: true,
          type: true,
          recipientEmail: true,
          recipientPhone: true,
          template: true,
          status: true,
          retries: true,
          errorDetails: true,
          nextAttempt: true,
          createdAt: true,
          updatedAt: true
        }
      }),
      prisma.notificationQueue.count({ where: { schoolId, status: 'COMPLETED' } }),
      prisma.notificationQueue.count({ where: { schoolId, status: 'PENDING' } }),
      prisma.notificationQueue.count({ where: { schoolId, status: 'FAILED' } }),
      prisma.notificationQueue.count({ where: { schoolId, status: 'CAP_EXCEEDED' } })
    ]);

    res.json({
      summary: { completed, pending, failed, capExceeded },
      items
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load delivery log' });
  }
});

/**
 * @route   POST /api/schools/notification-queue/retry
 * @desc    [SCHOOL_ADMIN, BURSAR] Retry one failed/cap-blocked notification or all failed jobs for this school
 */
router.post('/notification-queue/retry', requireAuth, requireRole('SCHOOL_ADMIN', 'BURSAR'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const { jobId, retryAllFailed, type } = req.body || {};

    if (jobId) {
      const existing = await prisma.notificationQueue.findFirst({ where: { id: String(jobId), schoolId } });
      if (!existing) return res.status(404).json({ error: 'Notification job not found for this school.' });

      await prisma.notificationQueue.update({
        where: { id: existing.id },
        data: { status: 'PENDING', retries: 0, errorDetails: null, nextAttempt: new Date() }
      });

      await logAction(req, 'RETRIED_NOTIFICATION', 'NotificationQueue', existing.id, { type: existing.type }, 'SUCCESS', schoolId);
      return res.json({ success: true, retriedCount: 1, message: 'Message queued for immediate retry.' });
    }

    if (retryAllFailed) {
      const where: any = { schoolId, status: { in: ['FAILED', 'CAP_EXCEEDED'] } };
      if (type && type !== 'ALL') where.type = String(type);

      const updated = await prisma.notificationQueue.updateMany({
        where,
        data: { status: 'PENDING', retries: 0, errorDetails: null, nextAttempt: new Date() }
      });

      await logAction(req, 'RETRIED_ALL_FAILED_NOTIFICATIONS', 'NotificationQueue', schoolId, { type: type || 'ALL', count: updated.count }, 'SUCCESS', schoolId);
      return res.json({
        success: true,
        retriedCount: updated.count,
        message: `Queued ${updated.count} failed message(s) for retry.`
      });
    }

    return res.status(400).json({ error: 'Provide jobId or retryAllFailed: true.' });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to retry notification(s)' });
  }
});

/**
 * @route   POST /api/schools/test-email
 * @desc    [SCHOOL_ADMIN, BURSAR] Send a live test email immediately using saved SMTP settings
 */
router.post('/test-email', requireAuth, requireRole('SCHOOL_ADMIN', 'BURSAR'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId;
    if (!schoolId) return res.status(403).json({ error: 'School context required' });

    const [schoolSetting, school] = await Promise.all([
      prisma.schoolSetting.findFirst({ where: { schoolId } }),
      prisma.school.findUnique({ where: { id: schoolId }, select: { name: true } })
    ]);

    const toEmail = String(req.body?.to || schoolSetting?.smtpEmail || req.user!.email || '').trim();
    const smtpHost = schoolSetting?.smtpHost || process.env.SMTP_HOST || '';
    const smtpPort = Number(schoolSetting?.smtpPort || process.env.SMTP_PORT || 587);
    const smtpUser = schoolSetting?.smtpEmail || process.env.SMTP_USER || '';
    const smtpPass = String(schoolSetting?.smtpPassword || process.env.SMTP_PASS || '').replace(/\s+/g, '');

    if (!smtpHost || !smtpUser || !smtpPass) {
      return res.status(400).json({ error: 'Save your SMTP Host, Email, and 16-character App Password first.' });
    }
    if (!toEmail) {
      return res.status(400).json({ error: 'Target email address is required.' });
    }

    const nodemailer = await import('nodemailer');
    const transporter = nodemailer.default.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: { user: smtpUser, pass: smtpPass }
    });

    const info = await transporter.sendMail({
      from: `"${school?.name || 'ACADEX'}" <${smtpUser}>`,
      to: toEmail,
      subject: `ACADEX SMTP Test — ${school?.name || 'Your School'}`,
      text: `Hello,\n\nYour ACADEX SMTP Email Gateway (${smtpHost}:${smtpPort}) is working properly!\n\nSent at: ${new Date().toLocaleString()}`
    });

    res.json({ success: true, messageId: info.messageId, message: `Test email sent to ${toEmail}! Check your inbox (and spam folder).` });
  } catch (error: any) {
    res.status(400).json({ error: `SMTP Test Failed: ${error.message}` });
  }
});

/**
 * @route   GET /api/schools/:code
 * @desc    Fetch school public data by code
 */
router.get('/:code', async (req, res) => {
  const { code } = req.params;
  try {
    const school = await prisma.school.findUnique({
      where: { code: code.toUpperCase() },
      select: {
        id: true,
        code: true,
        name: true,
        type: true,
        address: true,
        phone: true,
        email: true,
        branding: true,
        customContent: true,
        status: true,
        plan: { select: { name: true, features: true } },
        schoolSetting: true,
        websiteSettings: true,
        createdAt: true,
        _count: {
          select: {
            sports: true,
            clubs: true
          }
        }
      }
    });

    if (!school) return res.status(404).json({ error: 'School not found' });
    if (school.status === 'suspended') return res.status(403).json({ error: 'School access is suspended' });

    // Auto-create websiteSettings if null
    let websiteSettings = school.websiteSettings;
    if (!websiteSettings) {
      websiteSettings = await prisma.websiteSettings.create({
        data: {
          schoolId: school.id,
          bannerTitle: `Welcome to ${school.name}`,
          bannerSubTitleOne: 'Nurturing minds, building character, and inspiring excellence.',
          bannerTitleColor: '#ffffff',
          schoolPrimaryColor: '#0056b3',
          aboutTitle: `About ${school.name}`,
          aboutUsContent: `${school.name} is a premier educational institution committed to academic excellence and personal growth.`,
          campusTitle: 'Our Campus',
          campusContent: 'Explore our state-of-the-art facilities and campus environment.',
          campusImages: []
        }
      });
      (school as any).websiteSettings = websiteSettings;
    }

    // Auto-create schoolSetting if null
    let schoolSetting = school.schoolSetting;
    if (!schoolSetting) {
      schoolSetting = await prisma.schoolSetting.create({
        data: {
          schoolId: school.id,
          systemName: school.name,
          systemEmail: school.email || 'info@school.com',
          phone: school.phone || '',
          address: school.address || ''
        }
      });
      (school as any).schoolSetting = schoolSetting;
    }

    // Calculate dynamic Years of Excellence based on oldest student
    const oldestStudent = await prisma.student.findFirst({
      where: { schoolId: school.id },
      orderBy: { enrolledAt: 'asc' },
      select: { enrolledAt: true }
    });

    const firstAttendedYear = oldestStudent 
      ? new Date(oldestStudent.enrolledAt).getFullYear() 
      : new Date(school.createdAt).getFullYear();
    const currentYear = new Date().getFullYear();
    const yearsOfExcellence = Math.max(0, currentYear - firstAttendedYear);

    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    res.json({
      ...school,
      yearsOfExcellence,
      firstAttendedYear,
      sportsCount: school._count?.sports ?? 0,
      clubsCount: school._count?.clubs ?? 0
    });
  } catch (error: any) {
    console.error('Failed to fetch school data:', error);
    res.status(500).json({ error: 'Failed to fetch school data' });
  }
});

/**
 * @route   PATCH /api/schools/supplier-categories
 * @desc    [SCHOOL_ADMIN] Update school supplier categories list
 */
router.patch('/supplier-categories', requireAuth, requireRole('SCHOOL_ADMIN'), validate(SupplierCategoriesSchema), async (req: AuthRequest, res: Response) => {
  const { categories } = req.body;
  if (!Array.isArray(categories)) {
    return res.status(400).json({ error: 'Categories must be an array of strings' });
  }

  try {
    const schoolId = req.user!.schoolId!;
    const school = await prisma.school.findUnique({ where: { id: schoolId } });
    if (!school) return res.status(404).json({ error: 'School not found' });

    const currentContent = (school.customContent as any) || {};
    const updatedContent = {
      ...currentContent,
      supplierCategories: categories
    };

    await prisma.school.update({
      where: { id: schoolId },
      data: { customContent: updatedContent }
    });

    res.json({ success: true, categories });
  } catch (error) {
    console.error('Failed to update supplier categories:', error);
    res.status(500).json({ error: 'Failed to update supplier categories' });
  }
});

/**
 * @route   PATCH /api/schools/:code
 * @desc    [SUPER_ADMIN] Update school metadata, status or plan
 */
router.patch('/:code', requireAuth, requireRole('SUPER_ADMIN'), validate(SuperAdminSchoolSchema), async (req: AuthRequest, res) => {
  const code = req.params.code as string;
  const { name, email, phone, address, status, planName, type } = req.body;

  try {
    const existingSchool = await prisma.school.findFirst({
      where: {
        OR: [
          { code: code.toUpperCase() },
          { id: code }
        ]
      }
    });

    if (!existingSchool) {
      return res.status(404).json({ error: 'School not found' });
    }

    const updateData: any = {};
    if (name !== undefined) updateData.name = name;
    if (email !== undefined) updateData.email = email;
    if (phone !== undefined) updateData.phone = phone;
    if (address !== undefined) updateData.address = address;
    if (status !== undefined) updateData.status = status;
    if (type !== undefined) updateData.type = type;

    if (planName) {
      const plan = await prisma.plan.findUnique({ where: { name: planName } });
      if (!plan) return res.status(400).json({ error: 'Invalid plan name' });
      updateData.planId = plan.id;
    }

    const school = await prisma.school.update({
      where: { id: existingSchool.id },
      data: updateData,
      include: { plan: true }
    });

    await logAction(
      req,
      'UPDATE_SCHOOL_SETTINGS',
      'School',
      school.id,
      { code: school.code, changes: updateData }
    );

    res.json({ message: 'School updated successfully', school });
  } catch (error: any) {
    console.error('Superadmin school update error:', error);
    res.status(500).json({ error: 'Failed to update school' });
  }
});

/**
 * @route   DELETE /api/schools/:code
 * @desc    [SUPER_ADMIN] Permanently delete a school
 */
router.delete('/:code', requireAuth, requireRole('SUPER_ADMIN'), async (req: AuthRequest, res) => {
  const code = req.params.code as string;
  try {
    const existingSchool = await prisma.school.findFirst({
      where: {
        OR: [
          { code: code.toUpperCase() },
          { id: code }
        ]
      }
    });

    if (!existingSchool) {
      return res.status(404).json({ error: 'School not found' });
    }

    await prisma.school.update({ 
      where: { id: existingSchool.id },
      data: { status: 'deleted' }
    });
    
    await logAction(
      req,
      'DELETE_SCHOOL',
      'School',
      existingSchool.id,
      { code: existingSchool.code, name: existingSchool.name }
    );

    res.json({ message: 'School deleted successfully' });
  } catch (error: any) {
    console.error('Superadmin school delete error:', error);
    res.status(500).json({ error: 'Failed to delete school' });
  }
});

/**
 * @route   GET /api/schools/:code/content
 * @desc    Fetch dynamic public content
 */
router.get('/:code/content', async (req, res) => {
    const { code } = req.params;
    try {
        const school = await prisma.school.findUnique({
            where: { code: code.toUpperCase() },
            include: {
                news: { orderBy: { publishedAt: 'desc' }, take: 10 },
                gallery: { orderBy: { createdAt: 'desc' }, take: 12 },
                clubs: true,
                sports: true
            }
        });
        if (!school) return res.status(404).json({ error: 'School not found' });
        res.json({ news: school.news, gallery: school.gallery, clubs: school.clubs, sports: school.sports });
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch content' });
    }
});

/**
 * @route   GET /api/schools/connections/pending
 * @desc    [SCHOOL_ADMIN] Fetch all users with pending link requests (Suppliers or Parents)
 */
router.get('/connections/pending', requireAuth, requireRole('SCHOOL_ADMIN', 'SUPER_ADMIN', 'PRINCIPAL'), async (req: AuthRequest, res) => {
  const { role, status } = req.query;
  try {
    const schoolId = req.user!.schoolId!;
    
    if (role === 'PARENT') {
      const statusFilter = status === 'ALL'
        ? undefined
        : (typeof status === 'string' && status ? status : 'PENDING');

      const pendingParents = await prisma.parentStudent.findMany({
        where: {
          student: { schoolId },
          ...(statusFilter ? { status: statusFilter } : {})
        },
        include: {
          parent: { include: { user: true } },
          student: { include: { class: true } }
        },
        orderBy: { createdAt: 'desc' }
      });
      
      return res.json(pendingParents.map(p => ({
        ...p.parent.user,
        id: p.id,
        connectionId: p.id,
        parentUserId: p.parent.userId,
        parentRecordId: p.parent.id,
        linkStatus: p.status,
        createdAt: p.createdAt,
        studentRecordId: p.student.id,
        studentName: p.student.name,
        studentId: p.student.studentId,
        studentClass: p.student.class?.name || 'Unassigned',
        relation: p.relation,
        isPrimaryPayer: p.isPrimaryPayer
      })));
    }

    // Default: Fetch PENDING connections from SchoolSupplier table
    const pendingConnections = await prisma.schoolSupplier.findMany({
      where: { 
        schoolId,
        status: 'PENDING'
      },
      include: {
        supplier: {
          include: { user: true }
        }
      }
    });

    const pendingSuppliers = pendingConnections.map(c => ({
      ...c.supplier.user,
      supplierRecordId: c.supplier.id,
      connectionId: c.id,
      metadata: {
        ...((c.supplier.user?.metadata as any) || {}),
        companyName: c.supplier.companyName,
        address: c.supplier.address,
        taxNumber: c.supplier.taxClearance,
        prazReg: c.supplier.prazCert
      }
    }));

    res.json(pendingSuppliers);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch pending connections' });
  }
});

/**
 * @route   PATCH /api/schools/connections/:userId/approve
 * @desc    [SCHOOL_ADMIN] Approve a pending connection request (accepts connectionId or userId)
 */
router.patch('/connections/:userId/approve', requireAuth, requireRole('SCHOOL_ADMIN', 'SUPER_ADMIN', 'PRINCIPAL'), async (req: AuthRequest, res) => {
  try {
    const targetId = req.params.userId as string;
    const school = await prisma.school.findUnique({ where: { id: req.user!.schoolId! } });
    if (!school) return res.status(404).json({ error: 'School not found' });

    // 1. Direct lookup by ParentStudent connectionId first (most specific, supports parents with multiple children)
    const directParentConn = await prisma.parentStudent.findFirst({
      where: {
        id: targetId,
        student: { schoolId: school.id }
      }
    });

    if (directParentConn) {
      const updated = await prisma.parentStudent.update({
        where: { id: directParentConn.id },
        data: { status: 'APPROVED' }
      });
      return res.json({
        success: true,
        message: 'Parent-Student link approved successfully',
        connection: updated
      });
    }

    // 2. Direct lookup by SchoolSupplier connectionId
    const directSupplierConn = await prisma.schoolSupplier.findFirst({
      where: {
        id: targetId,
        schoolId: school.id
      },
      include: { supplier: true }
    });

    if (directSupplierConn) {
      const schoolSpecificId = await generateSequentialId(school.id, 'SUPPLIER');
      await prisma.$transaction([
        prisma.schoolSupplier.update({
          where: { id: directSupplierConn.id },
          data: { status: 'APPROVED', schoolSpecificId }
        }),
        ...(directSupplierConn.supplier.userId ? [
          prisma.user.update({
            where: { id: directSupplierConn.supplier.userId },
            data: { staffId: schoolSpecificId }
          })
        ] : [])
      ]);
      return res.json({ success: true, message: 'Supplier connection approved successfully', schoolSpecificId });
    }

    // 3. Fallback: Lookup by applicant User ID
    const applicant = await prisma.user.findFirst({ where: { id: targetId } });
    if (!applicant) return res.status(404).json({ error: 'User or connection not found' });

    let schoolSpecificId = null;
    let type = 'SUPPLIER';

    let connection: any = await prisma.schoolSupplier.findFirst({
      where: {
        schoolId: school.id,
        supplier: { userId: targetId },
        status: 'PENDING'
      }
    });

    if (!connection) {
      connection = await prisma.parentStudent.findFirst({
        where: {
          student: { schoolId: school.id },
          parent: { userId: targetId },
          status: 'PENDING'
        }
      });
      type = 'PARENT';
    }

    if (!connection) {
      return res.status(400).json({ error: 'No pending request found for this school' });
    }

    if (type === 'SUPPLIER') {
      schoolSpecificId = await generateSequentialId(school.id, 'SUPPLIER');
      await prisma.$transaction([
        prisma.schoolSupplier.update({
          where: { id: connection.id },
          data: { status: 'APPROVED', schoolSpecificId }
        }),
        prisma.user.update({
          where: { id: targetId },
          data: { staffId: schoolSpecificId }
        })
      ]);
    } else {
      await prisma.parentStudent.update({
        where: { id: connection.id },
        data: { status: 'APPROVED' }
      });
    }

    res.json({ success: true, message: 'Connection approved successfully', schoolSpecificId });
  } catch (error) {
    res.status(500).json({ error: 'Failed to approve connection' });
  }
});

/**
 * @route   PATCH /api/schools/connections/:id/reject
 * @desc    [SCHOOL_ADMIN] Reject or revoke a Parent-Student or Supplier connection request
 */
router.patch('/connections/:id/reject', requireAuth, requireRole('SCHOOL_ADMIN', 'SUPER_ADMIN', 'PRINCIPAL'), async (req: AuthRequest, res) => {
  try {
    const targetId = req.params.id as string;
    const schoolId = req.user!.schoolId!;

    const parentConn = await prisma.parentStudent.findFirst({
      where: {
        OR: [
          { id: targetId, student: { schoolId } },
          { parent: { userId: targetId }, student: { schoolId }, status: 'PENDING' }
        ]
      }
    });

    if (parentConn) {
      const updated = await prisma.parentStudent.update({
        where: { id: parentConn.id },
        data: { status: 'REJECTED' }
      });
      return res.json({ success: true, message: 'Parent-Student link rejected', connection: updated });
    }

    const supplierConn = await prisma.schoolSupplier.findFirst({
      where: {
        OR: [
          { id: targetId, schoolId },
          { supplier: { userId: targetId }, schoolId, status: 'PENDING' }
        ]
      }
    });

    if (supplierConn) {
      await prisma.schoolSupplier.update({
        where: { id: supplierConn.id },
        data: { status: 'REJECTED' }
      });
      return res.json({ success: true, message: 'Supplier connection rejected' });
    }

    return res.status(404).json({ error: 'Connection request not found' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to reject connection' });
  }
});

/**
 * @route   POST /api/schools/connections/parent-student
 * @desc    [SCHOOL_ADMIN] Manually create an approved parent-student link
 */
router.post('/connections/parent-student', requireAuth, requireRole('SCHOOL_ADMIN', 'SUPER_ADMIN', 'PRINCIPAL'), async (req: AuthRequest, res) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { parentUserId, studentId, relation, isPrimaryPayer } = req.body;

    if (!parentUserId || !studentId) {
      return res.status(400).json({ error: 'Both Parent and Student are required' });
    }

    const student = await prisma.student.findFirst({
      where: { id: studentId, schoolId }
    });
    if (!student) {
      return res.status(404).json({ error: 'Student not found in this school' });
    }

    const parentUser = await prisma.user.findFirst({
      where: { id: parentUserId }
    });
    if (!parentUser) {
      return res.status(404).json({ error: 'Parent user not found' });
    }

    let parent = await prisma.parent.findUnique({
      where: { userId: parentUser.id }
    });
    if (!parent) {
      parent = await prisma.parent.create({
        data: { userId: parentUser.id }
      });
    }

    const link = await prisma.parentStudent.upsert({
      where: {
        parentId_studentId: {
          parentId: parent.id,
          studentId: student.id
        }
      },
      update: {
        relation: relation || 'Guardian',
        isPrimaryPayer: !!isPrimaryPayer,
        status: 'APPROVED'
      },
      create: {
        parentId: parent.id,
        studentId: student.id,
        relation: relation || 'Guardian',
        isPrimaryPayer: !!isPrimaryPayer,
        status: 'APPROVED'
      }
    });

    return res.json({ success: true, message: 'Parent linked to student successfully!', link });
  } catch (error) {
    console.error('Error creating parent-student link:', error);
    res.status(500).json({ error: 'Failed to create parent-student link' });
  }
});

/**
 * @route   DELETE /api/schools/connections/:id
 * @desc    [SCHOOL_ADMIN] Permanently unlink/delete a parent-student or supplier connection
 */
router.delete('/connections/:id', requireAuth, requireRole('SCHOOL_ADMIN', 'SUPER_ADMIN', 'PRINCIPAL'), async (req: AuthRequest, res) => {
  try {
    const targetId = req.params.id as string;
    const schoolId = req.user!.schoolId!;

    const parentConn = await prisma.parentStudent.findFirst({
      where: {
        id: targetId,
        student: { schoolId }
      }
    });

    if (parentConn) {
      await prisma.parentStudent.delete({ where: { id: parentConn.id } });
      return res.json({ success: true, message: 'Parent-student linkage removed successfully' });
    }

    const supplierConn = await prisma.schoolSupplier.findFirst({
      where: { id: targetId, schoolId }
    });

    if (supplierConn) {
      await prisma.schoolSupplier.delete({ where: { id: supplierConn.id } });
      return res.json({ success: true, message: 'Supplier connection removed successfully' });
    }

    return res.status(404).json({ error: 'Connection not found' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to remove connection' });
  }
});

export default router;
