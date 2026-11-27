"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const crypto_1 = __importDefault(require("crypto"));
const express_1 = require("express");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const prisma_1 = __importDefault(require("../lib/prisma"));
const auth_1 = require("../middleware/auth");
const id_generator_1 = require("../lib/id-generator");
const file_utils_1 = require("../lib/file-utils");
const utils_1 = require("../lib/utils");
const validation_1 = require("../middleware/validation");
const auth_schema_1 = require("../schemas/auth.schema");
const rate_limit_1 = require("../middleware/rate-limit");
const security_logger_1 = require("../lib/security-logger");
const coa_seeder_1 = require("../../prisma/seeders/coa.seeder");
const client_ip_1 = require("../lib/client-ip");
const login_security_service_1 = require("../services/login-security.service");
const router = (0, express_1.Router)();
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET === 'your_jwt_secret_here') {
    console.error('CRITICAL ERROR: JWT_SECRET must be set to a strong value in .env');
    // In production we would exit, but in dev we'll allow it with a loud warning
    // if (process.env.NODE_ENV === 'production') process.exit(1);
}
// Password Security Policy
const PASSWORD_EXPIRY_DAYS = 90;
const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
const DUMMY_PASSWORD_HASH = bcryptjs_1.default.hashSync(crypto_1.default.randomBytes(32).toString('hex'), 10);
/**
 * @route   POST /api/auth/impersonate/:userId
 * @desc    [SUPER_ADMIN] Generate a token for any user (impersonation)
 */
router.post('/impersonate/:userId', auth_1.requireAuth, (0, auth_1.requireRole)('SUPER_ADMIN'), async (req, res) => {
    const userId = req.params.userId;
    try {
        const targetUser = await prisma_1.default.user.findFirst({
            where: { id: userId },
            include: { school: true }
        });
        if (!targetUser)
            return res.status(404).json({ error: 'User not found' });
        const token = jsonwebtoken_1.default.sign({
            id: targetUser.id,
            email: targetUser.email,
            name: targetUser.name,
            role: targetUser.role,
            secondaryRoles: targetUser.secondaryRoles || [],
            schoolId: targetUser.schoolId,
            schoolCode: targetUser.school?.code,
            isImpersonated: true,
            impersonatorId: req.user.id
        }, JWT_SECRET, { expiresIn: '1h' } // Shorter duration for impersonation sessions
        );
        res.json({
            token,
            user: {
                id: targetUser.id,
                name: targetUser.name,
                role: targetUser.role,
                avatar: targetUser.avatar,
                updatedAt: targetUser.updatedAt?.toISOString(),
                schoolName: targetUser.school?.name,
                schoolCode: targetUser.school?.code,
                isImpersonated: true,
                impersonatorId: req.user.id
            }
        });
    }
    catch (error) {
        console.error('Impersonation error:', error);
        res.status(500).json({ error: 'Failed to generate impersonation token' });
    }
});
/**
 * @route   POST /api/auth/register
 * @desc    Registers a new school and its primary administrator with branding and details
 */
router.post('/register', rate_limit_1.authLimiter, async (req, res) => {
    const clientIp = (0, client_ip_1.getClientIp)(req);
    const turnstileOk = await (0, login_security_service_1.verifyTurnstileToken)(req.body?.turnstileToken, clientIp);
    if (!turnstileOk) {
        return res.status(400).json({ error: 'Please complete the security verification challenge.', requiresTurnstile: true });
    }
    const { name, email, password, adminName, planName, type, address, country, phone, website, branding, // { primaryColor, accentColor, logo }
    studentCount } = req.body;
    const normalizedEmail = email?.trim().toLowerCase();
    const termsAccepted = req.body?.termsAccepted === true || req.body?.termsAccepted === 'true';
    if (!termsAccepted) {
        return res.status(400).json({ error: 'You must accept the Terms of Service and Privacy Policy to register.' });
    }
    try {
        const plan = await prisma_1.default.plan.findUnique({ where: { name: planName || 'Starter' } });
        if (!plan)
            return res.status(400).json({ error: 'Invalid plan selected' });
        const hashedPassword = await bcryptjs_1.default.hash(password, 10);
        const rawCode = `AX-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
        const schoolCode = (0, utils_1.normalizeSchoolCode)(rawCode);
        const school = await prisma_1.default.school.create({
            data: {
                name,
                email: normalizedEmail,
                type: type || 'secondary',
                isCombined: req.body.isCombined || false,
                levels: req.body.levels || [],
                code: schoolCode,
                address,
                country,
                phone,
                website,
                branding: branding || undefined,
                customContent: studentCount ? { studentCount } : undefined,
                planId: plan.id,
                users: {
                    create: {
                        email: normalizedEmail,
                        password: hashedPassword,
                        name: adminName || `${name} Admin`,
                        role: 'SCHOOL_ADMIN',
                        termsAcceptedAt: new Date(),
                        privacyPolicyAcceptedAt: new Date(),
                    },
                },
                schoolSetting: {
                    create: {} // Create default setting
                }
            },
            include: { users: true, schoolSetting: true },
        });
        // Seed the default Chart of Accounts for this new tenant
        await (0, coa_seeder_1.seedChartOfAccounts)(school.id, prisma_1.default).catch(err => console.error(`[CoA Seeder] Failed to seed CoA for school ${school.id}:`, err));
        res.json({
            success: true,
            message: 'School registered successfully',
            schoolCode: school.code
        });
    }
    catch (error) {
        console.error('Registration error:', error);
        res.status(500).json({ error: 'Registration failed. Email might already be in use.' });
    }
});
/**
 * @route   POST /api/auth/register-user
 * @desc    Public registration for students, parents, teachers, etc.
 */
router.post('/register-user', rate_limit_1.authLimiter, (0, validation_1.validate)(auth_schema_1.RegisterUserSchema), async (req, res) => {
    const clientIp = (0, client_ip_1.getClientIp)(req);
    const turnstileOk = await (0, login_security_service_1.verifyTurnstileToken)(req.body?.turnstileToken, clientIp);
    if (!turnstileOk) {
        return res.status(400).json({ error: 'Please complete the security verification challenge.', requiresTurnstile: true });
    }
    const { email, password, name, role, phone, schoolCode, avatar, 
    // Role specific
    staffId, studentId, dob, gender, address, departmentId, religion, metadata // For role-specific custom fields
     } = req.body;
    const normalizedEmail = email?.trim().toLowerCase();
    const termsAccepted = req.body?.termsAccepted === true || req.body?.termsAccepted === 'true';
    if (!termsAccepted) {
        return res.status(400).json({ error: 'You must accept the Terms of Service and Privacy Policy to register.' });
    }
    const finalRole = role.toUpperCase();
    let calculatedAge = null;
    if (dob) {
        const birthDate = new Date(dob);
        if (!isNaN(birthDate.getTime())) {
            const today = new Date();
            calculatedAge = today.getFullYear() - birthDate.getFullYear();
            const m = today.getMonth() - birthDate.getMonth();
            if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate()))
                calculatedAge--;
        }
    }
    else if (req.body.age) {
        const parsed = parseInt(String(req.body.age), 10);
        if (!isNaN(parsed))
            calculatedAge = parsed;
    }
    if (finalRole === 'STUDENT' && calculatedAge !== null && calculatedAge < 13) {
        return res.status(400).json({
            error: 'Students under 13 years of age must be enrolled directly by a parent/guardian or school administrator in compliance with child data protection policies.'
        });
    }
    const isMinor = finalRole === 'STUDENT' && calculatedAge !== null && calculatedAge < 18;
    const parentalConsent = req.body?.parentalConsent === true || req.body?.parentalConsent === 'true';
    const parentGuardianName = req.body?.parentGuardianName || req.body?.fatherName || req.body?.motherName || req.body?.guardianName || metadata?.father?.name || metadata?.mother?.name || metadata?.guardian?.name || req.body?.emergencyName || null;
    if (isMinor && !parentalConsent) {
        return res.status(400).json({
            error: 'Parental or legal guardian consent is required for students under 18 years of age.'
        });
    }
    try {
        let school = null;
        if (schoolCode) {
            const normalizedCode = (0, utils_1.normalizeSchoolCode)(schoolCode);
            school = await prisma_1.default.school.findUnique({ where: { code: normalizedCode } });
            if (!school)
                return res.status(404).json({ error: 'Invalid school code' });
        }
        else if (role !== 'PARENT' && role !== 'SUPPLIER') {
            return res.status(400).json({ error: 'School code is required for this role' });
        }
        const hashedPassword = await bcryptjs_1.default.hash(password, 10);
        const resolvedSchoolId = school ? school.id : null;
        // Handle avatar saving if provided as base64
        const avatarFilename = avatar ? (0, file_utils_1.saveBase64Image)(avatar, 'avatar', 'images', school?.code) : null;
        // Define staff roles
        const STAFF_ROLES = ['TEACHER', 'BURSAR', 'LIBRARIAN', 'ANCILLARY', 'SCHOOL_ADMIN', 'CLINIC'];
        // Use transaction for atomic ID generation and record creation
        const result = await prisma_1.default.$transaction(async (tx) => {
            // 1. Resolve Class if grade name is provided (for direct registration)
            let resolvedClassId = req.body.classId || null;
            if (!resolvedClassId && req.body.grade && resolvedSchoolId) {
                const gradeName = req.body.grade.trim();
                const schoolClass = await tx.schoolClass.findFirst({
                    where: { name: { equals: gradeName, mode: 'insensitive' }, schoolId: resolvedSchoolId }
                });
                if (schoolClass)
                    resolvedClassId = schoolClass.id;
            }
            // 2. Generate IDs inside transaction
            const generatedId = resolvedSchoolId ? await (0, id_generator_1.generateSequentialId)(resolvedSchoolId, finalRole, tx) : null;
            const globalId = (finalRole === 'SUPPLIER' || finalRole === 'PARENT') ? await (0, id_generator_1.generateSequentialId)(null, finalRole, tx) : null;
            // Handle Documents (Base64)
            const staffDocs = {};
            if (STAFF_ROLES.includes(finalRole)) {
                if (req.body.idDoc)
                    staffDocs.idDoc = (0, file_utils_1.saveBase64Image)(req.body.idDoc, 'id', 'docs', school?.code, 'staff', generatedId || 'unknown');
                if (req.body.residenceDoc)
                    staffDocs.residenceDoc = (0, file_utils_1.saveBase64Image)(req.body.residenceDoc, 'residence', 'docs', school?.code, 'staff', generatedId || 'unknown');
                if (req.body.qualificationsDoc)
                    staffDocs.qualificationsDoc = (0, file_utils_1.saveBase64Image)(req.body.qualificationsDoc, 'qual', 'docs', school?.code, 'staff', generatedId || 'unknown');
            }
            // Handle Student Documents (Base64)
            let transferCertificateUrl = null;
            let birthCertificateUrl = null;
            if (finalRole === 'STUDENT') {
                if (req.body.transferCertificate)
                    transferCertificateUrl = (0, file_utils_1.saveBase64Image)(req.body.transferCertificate, 'transfer_cert', 'docs', school?.code, 'students', generatedId || 'unknown');
                if (req.body.birthCertificate)
                    birthCertificateUrl = (0, file_utils_1.saveBase64Image)(req.body.birthCertificate, 'birth_cert', 'docs', school?.code, 'students', generatedId || 'unknown');
            }
            // 3. Create User
            const user = await tx.user.create({
                data: {
                    email,
                    password: hashedPassword,
                    name,
                    role: finalRole,
                    phone,
                    avatar: avatarFilename,
                    religion,
                    termsAcceptedAt: new Date(),
                    privacyPolicyAcceptedAt: new Date(),
                    staffId: (finalRole !== 'STUDENT' && finalRole !== 'PARENT' && finalRole !== 'SUPPLIER') ? (staffId || generatedId) : (finalRole === 'SUPPLIER' ? (staffId || generatedId) : null),
                    schoolId: resolvedSchoolId,
                    metadata: {
                        ...metadata,
                        staffDocs
                    },
                    ...(finalRole === 'TEACHER' && resolvedSchoolId && {
                        teacher: {
                            create: {
                                staffId: (staffId || generatedId),
                                schoolId: resolvedSchoolId,
                                qualification: req.body.qualification || null,
                                department: req.body.department || null,
                                departmentId: req.body.departmentId || null
                            }
                        }
                    }),
                    ...(STAFF_ROLES.includes(finalRole) && resolvedSchoolId && {
                        employeeProfile: {
                            create: {
                                jobTitle: req.body.designation || finalRole,
                                designation: req.body.designation,
                                bloodGroup: req.body.bloodGroup,
                                dateAssumedPost: req.body.dateAssumedPost ? new Date(req.body.dateAssumedPost) : new Date(),
                                accountNumber: req.body.accountNumber,
                                accountHolderName: req.body.accountHolderName,
                                bankName: req.body.bankName,
                                bankBranch: req.body.bankBranch,
                                branchCode: req.body.branchCode || null,
                                accountType: req.body.accountType || null,
                                accountNumberZig: req.body.accountNumberZig || null,
                                accountHolderNameZig: req.body.accountHolderNameZig || null,
                                bankNameZig: req.body.bankNameZig || null,
                                bankBranchZig: req.body.bankBranchZig || null,
                                branchCodeZig: req.body.branchCodeZig || null,
                                accountTypeZig: req.body.accountTypeZig || null,
                                facebookLink: req.body.facebookLink,
                                linkedinLink: req.body.linkedinLink,
                                twitterLink: req.body.twitterLink,
                                staffDocuments: staffDocs,
                                schoolId: resolvedSchoolId
                            }
                        }
                    })
                },
                include: { teacher: true }
            });
            // 4. Handle Teacher Subjects linkage
            if (finalRole === 'TEACHER' && req.body.subjects && user.teacher) {
                const subjectNames = req.body.subjects.split(',').map(s => s.trim()).filter(s => !!s);
                const subjects = await tx.subject.findMany({
                    where: {
                        schoolId: resolvedSchoolId,
                        name: { in: subjectNames }
                    }
                });
                if (subjects.length > 0) {
                    await tx.teacherSubject.createMany({
                        data: subjects.map(s => ({
                            teacherId: user.teacher.id,
                            subjectId: s.id
                        }))
                    });
                }
            }
            // 3. Create Role-Specific Models
            if (finalRole === 'STUDENT' && resolvedSchoolId) {
                await tx.student.create({
                    data: {
                        studentId: studentId || generatedId,
                        name,
                        email: email.trim().toLowerCase(),
                        phone,
                        dob: dob ? new Date(dob) : null,
                        gender,
                        address,
                        userId: user.id,
                        schoolId: resolvedSchoolId,
                        classId: resolvedClassId,
                        status: 'Enrolled',
                        // Expanded Registration Fields
                        motherTongue: req.body.motherTongue,
                        nationality: req.body.nationality,
                        city: req.body.city,
                        state: req.body.state,
                        prevSchoolClass: req.body.prevSchoolClass,
                        prevSchoolAddress: req.body.prevSchoolAddress,
                        hasTransferCertificate: req.body.hasTransferCertificate === 'true' || req.body.hasTransferCertificate === true,
                        transferCertificateUrl,
                        isPhysicallyHandicapped: req.body.isPhysicallyHandicapped === 'true' || req.body.isPhysicallyHandicapped === true,
                        handicapDetails: req.body.handicapDetails,
                        category: req.body.category,
                        section: req.body.section,
                        dormitory: req.body.dormitory,
                        birthCertificateUrl,
                        age: req.body.age ? parseInt(req.body.age) : calculatedAge,
                        parentalConsent: isMinor ? Boolean(parentalConsent) : true,
                        parentalConsentBy: isMinor ? (parentGuardianName || 'Parent/Guardian') : 'Self (Adult)',
                        parentalConsentAt: new Date(),
                        clubId: req.body.clubId,
                        prevSchool: req.body.prevSchoolName || req.body.prevSchool,
                        reasonForTransfer: req.body.reasonForTransfer || req.body.purposeForLeaving,
                        lastGradeAchieved: req.body.lastGradeAchieved || req.body.prevSchoolClass,
                        enrollmentDate: req.body.dateAdmitted ? new Date(req.body.dateAdmitted) : new Date(),
                        houseId: req.body.houseId || req.body.studentHouseId,
                        hostelId: req.body.hostelId || null,
                        roomId: req.body.roomId || null,
                    }
                });
            }
            if (finalRole === 'SUPPLIER') {
                const supplier = await tx.supplier.create({
                    data: {
                        globalId,
                        companyName: metadata?.companyName || req.body.companyName || name,
                        contactName: name,
                        email,
                        phone,
                        userId: user.id,
                        address: metadata?.address || req.body.address,
                        taxClearance: metadata?.taxNumber || metadata?.taxClearance || req.body.taxNumber || req.body.taxClearance || null,
                        prazCert: metadata?.prazReg || metadata?.prazNo || req.body.prazNo || req.body.prazReg || null
                    }
                });
                if (resolvedSchoolId) {
                    await tx.schoolSupplier.create({
                        data: {
                            schoolId: resolvedSchoolId,
                            supplierId: supplier.id,
                            status: 'PENDING'
                        }
                    });
                }
            }
            if (finalRole === 'PARENT') {
                const parent = await tx.parent.create({
                    data: {
                        globalId,
                        userId: user.id,
                        phone,
                        address: metadata?.address,
                        occupation: metadata?.occupation,
                        employer: metadata?.employer
                    }
                });
                // Link student if details provided
                if (school && req.body.studentId) {
                    const student = await tx.student.findFirst({
                        where: {
                            studentId: req.body.studentId,
                            schoolId: school.id
                        },
                        include: { user: true }
                    });
                    if (student) {
                        let isApproved = false;
                        if (req.body.studentPassword && student.user) {
                            isApproved = await bcryptjs_1.default.compare(req.body.studentPassword, student.user.password);
                        }
                        await tx.parentStudent.create({
                            data: {
                                parentId: parent.id,
                                studentId: student.id,
                                status: isApproved ? 'APPROVED' : 'PENDING',
                                relation: metadata?.relation || 'Guardian',
                                isPrimaryPayer: !!metadata?.isPayer
                            }
                        });
                    }
                }
            }
            return user;
        });
        res.json({ success: true, message: 'Account created successfully', userId: result.id });
    }
    catch (error) {
        console.error('Portal registration error:', error);
        if (error.code === 'P2002') {
            const target = error.meta?.target;
            return res.status(400).json({ error: `This ${target?.[0] || 'record'} is already registered. Please use a different one or login.` });
        }
        if (error.code === 'P2003') {
            return res.status(400).json({ error: 'Invalid reference selected (e.g. Department or School no longer exists). Please refresh and try again.' });
        }
        res.status(500).json({ error: 'Registration failed due to a server error.' });
    }
});
/**
 * @route   POST /api/auth/login
 * @desc    Authenticates a user and returns a token
 */
router.post('/login', rate_limit_1.authLimiter, (0, validation_1.validate)(auth_schema_1.LoginSchema), async (req, res) => {
    const { email, password, schoolCode, turnstileToken } = req.body;
    if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
    }
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedCode = (0, utils_1.normalizeSchoolCode)(schoolCode);
    const clientIp = (0, client_ip_1.getClientIp)(req);
    try {
        // 1. Lightweight user lookup before lockout & password checks (heavy relations loaded only after auth succeeds)
        const userAuth = await prisma_1.default.user.findFirst({
            where: { email: normalizedEmail },
            select: {
                id: true,
                email: true,
                name: true,
                password: true,
                role: true,
                secondaryRoles: true,
                schoolId: true,
                isLocked: true,
                mustChangePassword: true,
                passwordLastChanged: true,
                staffId: true,
                avatar: true,
                updatedAt: true,
                createdAt: true,
                school: {
                    select: {
                        id: true,
                        code: true,
                        name: true,
                        type: true,
                        status: true,
                        branding: true,
                        plan: { select: { name: true } },
                    },
                },
            },
        });
        const isAdmin = (0, login_security_service_1.isAdminOrHeadUser)(userAuth);
        // 2. Atomically lock/reserve attempt slot BEFORE checking password to prevent parallel race conditions
        const reservation = await (0, login_security_service_1.reserveLoginAttempt)({
            normalizedEmail,
            ipAddress: clientIp,
            isAdmin,
            hasTurnstileToken: Boolean(typeof turnstileToken === 'string' && turnstileToken.trim()),
        });
        if (reservation.action === 'LOCKED') {
            return res.status(429).json({
                error: 'Too many attempts. Try again in 15 minutes.',
            });
        }
        if (reservation.action === 'REQUIRE_TURNSTILE') {
            return res.status(400).json({
                error: 'Please complete the security verification challenge.',
                requiresTurnstile: true,
            });
        }
        if (reservation.requiresDelay) {
            await (0, login_security_service_1.sleep)(login_security_service_1.DELAY_MS);
        }
        if (reservation.requiresTurnstile) {
            const turnstileValid = await (0, login_security_service_1.verifyTurnstileToken)(turnstileToken, clientIp);
            if (!turnstileValid) {
                return res.status(400).json({
                    error: 'Please complete the security verification challenge.',
                    requiresTurnstile: true,
                });
            }
        }
        // 3. Constant-work bcrypt comparison (uses dummy hash when email does not exist)
        const candidateHash = userAuth?.password || DUMMY_PASSWORD_HASH;
        const passwordValid = await bcryptjs_1.default.compare(password, candidateHash);
        if (!userAuth || !passwordValid) {
            const newFailCount = reservation.recentFails + 1;
            if (userAuth && isAdmin) {
                void (0, login_security_service_1.sendAdminFailedLoginAlert)({
                    user: {
                        id: userAuth.id,
                        email: userAuth.email,
                        name: userAuth.name,
                        role: userAuth.role,
                        schoolId: userAuth.schoolId,
                    },
                    ipAddress: clientIp,
                    failCount: newFailCount,
                });
            }
            if (userAuth?.schoolId) {
                void (0, security_logger_1.logSecurityEvent)({
                    actorId: userAuth.id,
                    action: 'FAILED_LOGIN',
                    entityType: 'User',
                    entityId: userAuth.id,
                    details: { reason: 'Password mismatch', failCount: newFailCount },
                    schoolId: userAuth.schoolId,
                    ipAddress: clientIp,
                });
            }
            return res.status(401).json({
                error: 'Invalid email or password.',
                ...(newFailCount >= login_security_service_1.TURNSTILE_THRESHOLD ? { requiresTurnstile: true } : {}),
            });
        }
        // 4. Validate school scope & account flags only after password verification
        const userRole = userAuth.role?.toUpperCase();
        const isGlobalRole = userRole === 'SUPER_ADMIN' || userRole === 'PARENT' || userRole === 'SUPPLIER';
        if (!isGlobalRole) {
            if (!normalizedCode) {
                return res.status(401).json({
                    error: 'Please enter your School Access Code (e.g., AX-EMBAKWE) to log in. You can find this in your welcome email.',
                });
            }
            if (userAuth.school?.code !== normalizedCode) {
                return res.status(401).json({ error: 'Invalid school code' });
            }
            if (userAuth.school?.status === 'suspended') {
                return res.status(403).json({ error: 'Your school account is currently suspended. Please contact our support team to reactivate your access.' });
            }
            if (userAuth.school?.status === 'deleted') {
                return res.status(403).json({ error: 'Your school account has been deleted.' });
            }
        }
        if (userAuth.isLocked) {
            return res.status(403).json({ error: 'This account has been locked. Please contact your school administrator.' });
        }
        // 5. Promote reserved login_attempts row to success=true (resets counter for email + IP)
        if (reservation.attemptId) {
            await (0, login_security_service_1.markAttemptSucceeded)(reservation.attemptId);
        }
        // Load full profile relations only after successful authentication
        const user = await prisma_1.default.user.findUniqueOrThrow({
            where: { id: userAuth.id },
            include: {
                school: { include: { plan: true } },
                supplier: {
                    include: { schools: { include: { school: true } } }
                },
                parent: {
                    include: { students: { include: { student: { include: { school: true } } } } }
                },
                student: true
            },
        });
        let changePasswordRequired = user.mustChangePassword;
        const lastChanged = new Date(user.passwordLastChanged);
        const now = new Date();
        const diffDays = Math.ceil(Math.abs(now.getTime() - lastChanged.getTime()) / (1000 * 60 * 60 * 24));
        if (diffDays >= PASSWORD_EXPIRY_DAYS) {
            changePasswordRequired = true;
        }
        // Create UserSession
        const sessionExpiryHours = (userRole === 'BURSAR' || userRole === 'SCHOOL_ADMIN' || userRole === 'SUPER_ADMIN') ? 8 : 24;
        const session = await prisma_1.default.userSession.create({
            data: {
                userId: user.id,
                ipAddress: clientIp || null,
                userAgent: req.headers['user-agent'] || null,
                expiresAt: new Date(Date.now() + sessionExpiryHours * 60 * 60 * 1000)
            }
        });
        const token = jsonwebtoken_1.default.sign({
            id: user.id,
            email: user.email,
            name: user.name,
            role: user.role,
            secondaryRoles: user.secondaryRoles || [],
            schoolId: user.schoolId,
            schoolCode: user.school?.code,
            staffId: user.staffId,
            studentId: userRole === 'STUDENT' ? user.student?.studentId : undefined,
            sessionId: session.id
        }, JWT_SECRET, { expiresIn: `${sessionExpiryHours}h` });
        // Populate linkedEntities for frontend compatibility
        let linkedEntities = [];
        if (userRole === 'SUPPLIER' && user.supplier) {
            linkedEntities = user.supplier.schools.map(ps => ({
                id: ps.school.code,
                name: ps.school.name,
                schoolCode: ps.school.code,
                schoolName: ps.school.name,
                status: ps.status,
                roleSpecificId: ps.schoolSpecificId
            }));
        }
        else if (userRole === 'PARENT' && user.parent) {
            linkedEntities = user.parent.students.map(ps => ({
                id: ps.student.id, // Use CUID for internal lookups
                name: ps.student.name,
                studentCode: ps.student.studentId, // Keep school-specific ID as metadata
                schoolCode: ps.student.school.code,
                schoolName: ps.student.school.name,
                status: ps.status
            }));
        }
        res.json({
            token,
            user: {
                id: user.id,
                name: user.name,
                role: user.role,
                avatar: user.avatar,
                updatedAt: user.updatedAt?.toISOString(),
                secondaryRoles: user.secondaryRoles,
                staffId: user.staffId,
                studentId: userRole === 'STUDENT' ? user.student?.studentId : undefined,
                schoolName: user.school?.name,
                schoolCode: user.school?.code,
                schoolType: user.school?.type,
                schoolBranding: user.school?.branding,
                schoolPlan: user.school?.plan?.name || null,
                linkedEntities,
                createdAt: user.createdAt.toISOString(),
                mustChangePassword: changePasswordRequired
            }
        });
        // Audit login
        if (user.schoolId) {
            (0, security_logger_1.logSecurityEvent)({ actorId: user.id, action: 'USER_LOGIN', entityType: 'User', entityId: user.id, details: { role: user.role, email: user.email }, schoolId: user.schoolId, ipAddress: clientIp });
        }
    }
    catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ error: 'Internal server error during login' });
    }
});
/**
 * @route   POST /api/auth/logout
 * @desc    Logs out user by invalidating their specific session
 */
router.post('/logout', auth_1.requireAuth, async (req, res) => {
    try {
        const sessionId = req.user?.sessionId;
        if (sessionId) {
            await prisma_1.default.userSession.update({
                where: { id: sessionId },
                data: { isValid: false }
            });
            if (req.user?.schoolId) {
                (0, security_logger_1.logSecurityEvent)({
                    actorId: req.user.id,
                    action: 'USER_LOGOUT',
                    entityType: 'UserSession',
                    entityId: sessionId,
                    details: { reason: 'Explicit logout' },
                    schoolId: req.user.schoolId,
                    ipAddress: req.ip
                });
            }
        }
        res.json({ success: true, message: 'Logged out successfully' });
    }
    catch (error) {
        console.error('Logout error:', error);
        res.status(500).json({ error: 'Failed to logout' });
    }
});
/**
 * @route   GET /api/auth/sessions
 * @desc    Gets active sessions for the current user
 */
router.get('/sessions', auth_1.requireAuth, async (req, res) => {
    try {
        const sessions = await prisma_1.default.userSession.findMany({
            where: {
                userId: req.user.id,
                isValid: true,
                expiresAt: { gt: new Date() }
            },
            orderBy: { lastActiveAt: 'desc' }
        });
        res.json(sessions);
    }
    catch (error) {
        console.error('Fetch sessions error:', error);
        res.status(500).json({ error: 'Failed to fetch sessions' });
    }
});
/**
 * @route   DELETE /api/auth/sessions/:id
 * @desc    Revokes a specific session
 */
router.delete('/sessions/:id', auth_1.requireAuth, async (req, res) => {
    try {
        const sessionId = req.params['id'];
        const session = await prisma_1.default.userSession.findFirst({
            where: { id: sessionId, userId: req.user.id }
        });
        if (!session) {
            return res.status(404).json({ error: 'Session not found or already revoked' });
        }
        await prisma_1.default.userSession.update({
            where: { id: sessionId },
            data: { isValid: false }
        });
        if (req.user?.schoolId) {
            (0, security_logger_1.logSecurityEvent)({
                actorId: req.user.id,
                action: 'REVOKE_SESSION',
                entityType: 'UserSession',
                entityId: sessionId,
                details: { revokedSessionId: sessionId },
                schoolId: req.user.schoolId,
                ipAddress: req.ip
            });
        }
        res.json({ success: true, message: 'Session revoked successfully' });
    }
    catch (error) {
        console.error('Revoke session error:', error);
        res.status(500).json({ error: 'Failed to revoke session' });
    }
});
/**
 * @route   POST /api/auth/register-application
 * @desc    Submit an entrance application for prospective students
 */
router.post('/register-application', rate_limit_1.authLimiter, async (req, res) => {
    try {
        const clientIp = (0, client_ip_1.getClientIp)(req);
        const turnstileOk = await (0, login_security_service_1.verifyTurnstileToken)(req.body?.turnstileToken, clientIp);
        if (!turnstileOk) {
            return res.status(400).json({ error: 'Please complete the security verification challenge.', requiresTurnstile: true });
        }
        const { schoolCode, applicantName, email: rawEmail, phone, dob, gender, appType, notes, password, classId, entryCategory, academicData } = req.body;
        const termsAccepted = req.body?.termsAccepted === true || req.body?.termsAccepted === 'true';
        if (!termsAccepted) {
            return res.status(400).json({ error: 'You must accept the Terms of Service and Admissions Policy to apply.' });
        }
        const email = rawEmail?.trim().toLowerCase();
        const normalizedCode = (0, utils_1.normalizeSchoolCode)(schoolCode);
        const school = await prisma_1.default.school.findUnique({ where: { code: normalizedCode } });
        if (!school)
            return res.status(404).json({ error: 'Invalid school code' });
        const randomPassword = password || crypto_1.default.randomBytes(8).toString('hex');
        const hashedPassword = await bcryptjs_1.default.hash(randomPassword, 10);
        let parsedDob = null;
        let applicantAge = null;
        if (dob) {
            const d = new Date(dob);
            if (!isNaN(d.getTime()) && d.getFullYear() > 1900 && d.getFullYear() < 2100) {
                parsedDob = d;
                const today = new Date();
                applicantAge = today.getFullYear() - d.getFullYear();
                const m = today.getMonth() - d.getMonth();
                if (m < 0 || (m === 0 && today.getDate() < d.getDate()))
                    applicantAge--;
            }
        }
        const isApplicantMinor = applicantAge !== null && applicantAge < 18;
        const applicantParentalConsent = req.body?.parentalConsent === true || req.body?.parentalConsent === 'true';
        const applicantParentName = req.body?.parentGuardianName || req.body?.guardianName || req.body?.fatherName || req.body?.motherName || null;
        if (applicantAge !== null && applicantAge < 13 && !applicantParentalConsent) {
            return res.status(400).json({
                error: 'Applications for candidates under 13 must include verified parental or legal guardian consent.'
            });
        }
        if (isApplicantMinor && !applicantParentalConsent) {
            return res.status(400).json({
                error: 'Parental or legal guardian consent is required for applicant minors under 18.'
            });
        }
        const result = await prisma_1.default.$transaction(async (tx) => {
            // 1. Generate unguessable Application ID to prevent enumeration
            const applicationNumber = `APP-${crypto_1.default.randomBytes(4).toString('hex').toUpperCase()}`;
            // 2. Create or find User account for the applicant
            let user = await tx.user.findUnique({ where: { email } });
            if (!user) {
                user = await tx.user.create({
                    data: {
                        email,
                        password: hashedPassword,
                        name: applicantName,
                        role: 'APPLICANT',
                        phone,
                        schoolId: school.id,
                        staffId: applicationNumber,
                        mustChangePassword: true,
                        termsAcceptedAt: new Date(),
                        privacyPolicyAcceptedAt: new Date()
                    }
                });
            }
            // 3. Create Application linked to the user
            const application = await tx.application.create({
                data: {
                    applicationNumber,
                    applicantName,
                    email,
                    phone,
                    dob: parsedDob,
                    gender,
                    appType: appType || 'Form 1',
                    entryCategory,
                    academicData,
                    schoolId: school.id,
                    address: req.body.address,
                    prevSchool: req.body.prevSchool,
                    reasonForTransfer: req.body.reasonForTransfer,
                    lastGradeAchieved: req.body.lastGradeAchieved,
                    academicHistory: req.body.academicHistory,
                    assignedClassId: classId || undefined,
                    notes,
                    status: 'pending',
                    termsAcceptedAt: new Date(),
                    parentalConsent: isApplicantMinor ? Boolean(applicantParentalConsent) : true,
                    parentalConsentBy: isApplicantMinor ? (applicantParentName || 'Parent/Guardian') : 'Self (Adult)',
                    parentalConsentAt: new Date(),
                    timeline: {
                        create: {
                            event: 'Application Submitted',
                            description: `Application received via online portal. Tracking ID: ${applicationNumber}`
                        }
                    }
                }
            });
            // 4. Handle Documents
            if (req.body.documents && Array.isArray(req.body.documents)) {
                for (const doc of req.body.documents) {
                    const filename = (0, file_utils_1.saveBase64Image)(doc.data, 'doc', 'docs', school.code, 'students', applicationNumber);
                    if (filename) {
                        await tx.applicantDocument.create({
                            data: {
                                applicationId: application.id,
                                name: doc.name,
                                url: filename,
                                status: 'pending'
                            }
                        });
                    }
                }
            }
            return { user, application };
        });
        res.json({
            success: true,
            message: 'Application submitted and Portal Account created!',
            applicationId: result.application.applicationNumber || result.application.id,
            userId: result.user.id
        });
    }
    catch (error) {
        console.error('Application submission error:', error);
        res.status(500).json({ error: 'Submitting application failed. Email might already be registered.' });
    }
});
/**
 * @route   GET /api/auth/application-status/:appId
 * @desc    Check the status of an application
 */
router.get('/application-status/:appId', rate_limit_1.authLimiter, async (req, res) => {
    const { appId } = req.params;
    const { schoolCode } = req.query;
    const safeAppId = String(appId);
    try {
        const application = await prisma_1.default.application.findFirst({
            where: {
                OR: [
                    { id: safeAppId },
                    { applicationNumber: safeAppId }
                ]
            },
            include: {
                timeline: { orderBy: { occurredAt: 'desc' } },
                school: { select: { code: true } }
            }
        });
        if (application && (!schoolCode || application.school.code === schoolCode.toUpperCase())) {
            return res.json({
                status: application.status,
                applicantName: application.applicantName,
                type: application.appType,
                timeline: application.timeline
            });
        }
        // Fallback: Check Job Applications
        const jobApp = await prisma_1.default.jobApplication.findFirst({
            where: { id: safeAppId },
            include: {
                school: { select: { code: true } },
                vacancy: { select: { jobTitle: true } }
            }
        });
        if (jobApp && (!schoolCode || jobApp.school.code === schoolCode.toUpperCase())) {
            const timeline = [];
            timeline.push({
                id: 'applied',
                occurredAt: jobApp.createdAt,
                event: 'Application Submitted',
                description: `Successfully applied for the vacancy: ${jobApp.vacancy.jobTitle}`
            });
            const status = jobApp.status;
            if (status !== 'Applied') {
                const updateDate = jobApp.updatedAt;
                if (status === 'Under Review' || status === 'On review') {
                    timeline.push({ id: 'review', occurredAt: updateDate, event: 'Application Under Review', description: 'Recruitment team is reviewing your profile and credentials.' });
                }
                else if (status === 'Shortlisted' || status === 'Interviewing' || status === 'Interviewed') {
                    timeline.push({ id: 'interview', occurredAt: updateDate, event: 'Shortlisted for Interview', description: 'You have been shortlisted. The recruitment team will reach out for interviews.' });
                }
                else if (status === 'Offered') {
                    timeline.push({ id: 'offered', occurredAt: updateDate, event: 'Formal Employment Offer Extended', description: 'Congratulations! An employment offer has been extended for this role.' });
                }
                else if (status === 'Hired' || status === 'Accepted') {
                    timeline.push({ id: 'hired', occurredAt: updateDate, event: 'Application Approved (Hired)', description: 'Congratulations! You have been approved and hired for this position.' });
                }
                else if (status === 'Rejected' || status === 'Declined') {
                    timeline.push({ id: 'declined', occurredAt: updateDate, event: 'Application Closed', description: 'Thank you for your interest. We have decided to proceed with other candidates at this time.' });
                }
            }
            timeline.sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
            return res.json({
                status: jobApp.status,
                applicantName: jobApp.applicantName,
                type: `Job Application: ${jobApp.vacancy.jobTitle}`,
                timeline
            });
        }
        return res.status(404).json({ error: 'Application not found' });
    }
    catch (error) {
        console.error('Error tracking application:', error);
        res.status(500).json({ error: 'Searching for application failed.' });
    }
});
/**
 * @route   POST /api/auth/change-password
 * @desc    Mandatory or voluntary password update
 */
router.post('/change-password', auth_1.requireAuth, rate_limit_1.strictLimiter, async (req, res) => {
    const { oldPassword, newPassword } = req.body;
    try {
        const user = await prisma_1.default.user.findFirst({ where: { id: req.user.id } });
        if (!user)
            return res.status(404).json({ error: 'User not found' });
        // Verify old password
        let valid = await bcryptjs_1.default.compare(oldPassword, user.password);
        if (!valid && typeof oldPassword === 'string') {
            valid = await bcryptjs_1.default.compare(oldPassword.trim(), user.password);
        }
        // For newly created accounts with mustChangePassword, also check common defaults if typed with slight variations
        if (!valid && user.mustChangePassword && typeof oldPassword === 'string') {
            const trimmed = oldPassword.trim();
            const fallbacks = ['Password', 'Password@1234', 'Admin@1234', `${user.role}@1234`, `${user.role.charAt(0) + user.role.slice(1).toLowerCase()}@1234`];
            for (const fb of fallbacks) {
                if (await bcryptjs_1.default.compare(fb, user.password)) {
                    valid = true;
                    break;
                }
            }
        }
        if (!valid) {
            console.log(`[ChangePassword Error] Incorrect current password for user ID: ${user.id}`);
            return res.status(400).json({ error: 'Current password provided is incorrect' });
        }
        // Validate new password strength
        if (!STRONG_PASSWORD_REGEX.test(newPassword)) {
            return res.status(400).json({
                error: 'Password must be at least 8 characters long and include uppercase, lowercase, numbers, and symbols.'
            });
        }
        const hashedNewPassword = await bcryptjs_1.default.hash(newPassword, 10);
        await prisma_1.default.user.update({
            where: { id: user.id },
            data: {
                password: hashedNewPassword,
                mustChangePassword: false,
                passwordLastChanged: new Date()
            }
        });
        res.json({ success: true, message: 'Password updated successfully' });
    }
    catch (error) {
        console.error('Password change error:', error);
        res.status(500).json({ error: 'Failed to update password' });
    }
});
/**
 * @route   GET /api/auth/same-school-students
 * @desc    [PARENT] Search students within the parent's current school for linking another child
 */
router.get('/same-school-students', auth_1.requireAuth, async (req, res) => {
    try {
        const q = String(req.query.q || '').trim();
        const user = await prisma_1.default.user.findFirst({
            where: { id: req.user.id },
            include: {
                school: true,
                parent: {
                    include: {
                        students: {
                            include: {
                                student: { include: { school: true } }
                            }
                        }
                    }
                }
            }
        });
        if (!user || user.role !== 'PARENT' || !user.parent) {
            return res.status(403).json({ error: 'Only parent accounts can search students to link' });
        }
        const lockedSchool = user.school || user.parent.students[0]?.student?.school || null;
        if (!lockedSchool) {
            return res.json({ school: null, students: [] });
        }
        const alreadyLinkedIds = user.parent.students.map(ps => ps.studentId);
        const students = await prisma_1.default.student.findMany({
            where: {
                schoolId: lockedSchool.id,
                ...(alreadyLinkedIds.length > 0 ? { id: { notIn: alreadyLinkedIds } } : {}),
                ...(q
                    ? {
                        OR: [
                            { studentId: { contains: q, mode: 'insensitive' } },
                            { name: { contains: q, mode: 'insensitive' } },
                            { email: { contains: q, mode: 'insensitive' } }
                        ]
                    }
                    : {})
            },
            include: {
                class: { select: { name: true } }
            },
            orderBy: { name: 'asc' },
            take: 15
        });
        res.json({
            school: {
                id: lockedSchool.id,
                code: lockedSchool.code,
                name: lockedSchool.name
            },
            students: students.map(s => ({
                id: s.id,
                studentId: s.studentId,
                name: s.name,
                className: s.class?.name || 'Unassigned'
            }))
        });
    }
    catch (error) {
        console.error('Same-school student search error:', error);
        res.status(500).json({ error: 'Failed to search students in school' });
    }
});
/**
 * @route   POST /api/auth/link-entity
 * @desc    Submit a connection request to a school (either Parent or Supplier)
 */
router.post('/link-entity', auth_1.requireAuth, async (req, res) => {
    const { schoolCode, entityId, password } = req.body;
    const user = await prisma_1.default.user.findFirst({
        where: { id: req.user.id },
        include: {
            school: true,
            supplier: true,
            parent: {
                include: {
                    students: {
                        include: {
                            student: { include: { school: true } }
                        }
                    }
                }
            }
        }
    });
    if (!user)
        return res.status(404).json({ error: 'User not found' });
    try {
        if (user.role === 'PARENT') {
            if (!user.parent)
                return res.status(400).json({ error: 'Parent record not found for this account' });
            if (!entityId || !String(entityId).trim())
                return res.status(400).json({ error: 'Student ID or Name is required' });
            const lockedSchool = user.school || user.parent.students[0]?.student?.school || null;
            let targetSchool = lockedSchool;
            if (schoolCode && String(schoolCode).trim()) {
                const normalizedCode = (0, utils_1.normalizeSchoolCode)(schoolCode);
                const requestedSchool = await prisma_1.default.school.findFirst({
                    where: {
                        OR: [
                            { code: { equals: normalizedCode, mode: 'insensitive' } },
                            { name: { equals: String(schoolCode).trim(), mode: 'insensitive' } }
                        ]
                    }
                });
                if (!requestedSchool) {
                    return res.status(404).json({ error: 'School not found' });
                }
                if (lockedSchool && requestedSchool.id !== lockedSchool.id) {
                    return res.status(400).json({
                        error: `You can only link students within ${lockedSchool.name} (${lockedSchool.code}) so records from different schools are not cross-mixed.`
                    });
                }
                targetSchool = requestedSchool;
            }
            if (!targetSchool) {
                return res.status(400).json({ error: 'School code is required' });
            }
            const cleanEntityId = String(entityId).trim();
            const student = await prisma_1.default.student.findFirst({
                where: {
                    schoolId: targetSchool.id,
                    OR: [
                        { studentId: { equals: cleanEntityId, mode: 'insensitive' } },
                        { id: cleanEntityId },
                        { email: { equals: cleanEntityId, mode: 'insensitive' } },
                        { name: { equals: cleanEntityId, mode: 'insensitive' } }
                    ]
                },
                include: { user: true }
            });
            if (!student) {
                return res.status(404).json({ error: `Student "${cleanEntityId}" not found in ${targetSchool.name}` });
            }
            let linkStatus = 'PENDING';
            if (password && String(password).trim()) {
                if (!student.user) {
                    return res.status(400).json({ error: 'This student does not have a portal password configured; leave the password field blank to link.' });
                }
                const valid = await bcryptjs_1.default.compare(String(password), student.user.password);
                if (!valid) {
                    return res.status(401).json({ error: 'Incorrect student portal password (or leave blank to link within your school)' });
                }
                linkStatus = 'APPROVED';
            }
            else {
                const hasApprovedInSchool = user.parent.students.some(ps => ps.student.schoolId === targetSchool.id && ps.status === 'APPROVED');
                linkStatus = hasApprovedInSchool ? 'APPROVED' : 'PENDING';
            }
            if (!user.schoolId) {
                await prisma_1.default.user.update({
                    where: { id: user.id },
                    data: { schoolId: targetSchool.id }
                });
            }
            await prisma_1.default.parentStudent.upsert({
                where: {
                    parentId_studentId: {
                        parentId: user.parent.id,
                        studentId: student.id
                    }
                },
                update: { status: linkStatus },
                create: {
                    parentId: user.parent.id,
                    studentId: student.id,
                    status: linkStatus
                }
            });
        }
        else if (user.role === 'SUPPLIER') {
            if (!schoolCode)
                return res.status(400).json({ error: 'School code is required' });
            const normalizedCode = (0, utils_1.normalizeSchoolCode)(schoolCode);
            const school = await prisma_1.default.school.findUnique({ where: { code: normalizedCode } });
            if (!school)
                return res.status(404).json({ error: 'School not found' });
            if (!user.supplier)
                return res.status(400).json({ error: 'Supplier record not found for this account' });
            await prisma_1.default.schoolSupplier.upsert({
                where: {
                    schoolId_supplierId: {
                        schoolId: school.id,
                        supplierId: user.supplier.id
                    }
                },
                update: { status: 'PENDING' },
                create: {
                    schoolId: school.id,
                    supplierId: user.supplier.id,
                    status: 'PENDING'
                }
            });
        }
        else {
            return res.status(403).json({ error: 'Role not supported for entity linking' });
        }
        // Fetch updated linked entities to return to frontend
        let linkedEntities = [];
        const updatedUser = await prisma_1.default.user.findFirst({
            where: { id: user.id },
            include: {
                supplier: { include: { schools: { include: { school: true } } } },
                parent: { include: { students: { include: { student: { include: { school: true } } } } } }
            }
        });
        if (updatedUser?.role === 'SUPPLIER' && updatedUser.supplier) {
            linkedEntities = updatedUser.supplier.schools.map(ps => ({
                id: ps.school.code,
                name: ps.school.name,
                schoolCode: ps.school.code,
                schoolName: ps.school.name,
                status: ps.status,
                roleSpecificId: ps.schoolSpecificId
            }));
        }
        else if (updatedUser?.role === 'PARENT' && updatedUser.parent) {
            linkedEntities = updatedUser.parent.students.map(ps => ({
                id: ps.student.id,
                studentCode: ps.student.studentId,
                name: ps.student.name,
                schoolCode: ps.student.school.code,
                schoolName: ps.student.school.name,
                status: ps.status
            }));
        }
        res.json({ success: true, message: 'Link established or request submitted', linkedEntities });
    }
    catch (error) {
        console.error('Link entity error:', error);
        res.status(500).json({ error: 'Failed to link entity' });
    }
});
exports.default = router;
