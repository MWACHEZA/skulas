import crypto from 'crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma';
import { requireAuth, requireRole, AuthRequest, setAuthCookie, clearAuthCookie, invalidateAuthCache } from '../middleware/auth';
import { generateSequentialId } from '../lib/id-generator';
import { saveBase64Image } from '../lib/file-utils';
import { normalizeSchoolCode } from '../lib/utils';
import { validate } from '../middleware/validation';
import { LoginSchema, RegisterUserSchema, UpdateProfileSchema } from '../schemas/auth.schema';
import { authLimiter, strictLimiter } from '../middleware/rate-limit';
import { requireOwnership } from '../middleware/auth';
import { logSecurityEvent } from '../lib/security-logger';
import { seedChartOfAccounts } from '../../prisma/seeders/coa.seeder';
import { getClientIp } from '../lib/client-ip';
import {
  DELAY_MS,
  isAdminOrHeadUser,
  markAttemptSucceeded,
  reserveLoginAttempt,
  sendAdminFailedLoginAlert,
  sleep,
  TURNSTILE_THRESHOLD,
  verifyTurnstileToken,
} from '../services/login-security.service';

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET as string;

if (!JWT_SECRET || JWT_SECRET === 'your_jwt_secret_here') {
  console.error('CRITICAL ERROR: JWT_SECRET must be set to a strong value in .env');
  // In production we would exit, but in dev we'll allow it with a loud warning
  // if (process.env.NODE_ENV === 'production') process.exit(1);
}

// Password Security Policy
const PASSWORD_EXPIRY_DAYS = 90;
const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
const DUMMY_PASSWORD_HASH = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 10);

/**
 * @route   POST /api/auth/impersonate/:userId
 * @desc    [SUPER_ADMIN] Generate a token for any user (impersonation)
 */
router.post('/impersonate/:userId', requireAuth, requireRole('SUPER_ADMIN'), async (req: AuthRequest, res) => {
  const userId = req.params.userId as string;

  try {
    const targetUser = await prisma.user.findFirst({
      where: { id: userId },
      include: { school: true }
    }) as any;

    if (!targetUser) return res.status(404).json({ error: 'User not found' });

    const token = jwt.sign(
      { 
        id: targetUser.id, 
        email: targetUser.email, 
        name: targetUser.name,
        role: targetUser.role, 
        secondaryRoles: targetUser.secondaryRoles || [],
        schoolId: targetUser.schoolId,
        schoolCode: targetUser.school?.code,
        isImpersonated: true,
        impersonatorId: req.user!.id
      },
      JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' } // Shorter duration for impersonation sessions
    );

    setAuthCookie(res, token, 60 * 60 * 1000);

    if (targetUser.schoolId) {
      logSecurityEvent({
        actorId: req.user!.id,
        action: 'SUPER_ADMIN_IMPERSONATE',
        entityType: 'User',
        entityId: targetUser.id,
        details: { targetEmail: targetUser.email, targetRole: targetUser.role },
        schoolId: targetUser.schoolId,
        ipAddress: getClientIp(req),
      });
    }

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
        impersonatorId: req.user!.id
      } 
    });
  } catch (error: any) {
    console.error('Impersonation error:', error);
    res.status(500).json({ error: 'Failed to generate impersonation token' });
  }
});

/**
 * @route   POST /api/auth/register
 * @desc    Registers a new school and its primary administrator with branding and details
 */
router.post('/register', authLimiter, async (_req, res) => {
  return res.status(403).json({
    error: 'Public school sign-up is disabled. Please use Request Trial and our ACADEX team will approve your school.',
    code: 'SELF_SIGNUP_DISABLED'
  });
});

/**
 * @route   POST /api/auth/register-user
 * @desc    Public registration for students, parents, teachers, etc.
 */
router.post('/register-user', authLimiter, validate(RegisterUserSchema), async (req, res) => {
  const clientIp = getClientIp(req);
  const turnstileOk = await verifyTurnstileToken(req.body?.turnstileToken, clientIp);
  if (!turnstileOk) {
    return res.status(400).json({ error: 'Please complete the security verification challenge.', requiresTurnstile: true });
  }
  const { 
    email, password, name, role, phone, schoolCode, avatar,
    // Role specific
    staffId, studentId, dob, gender, address, departmentId, religion,
    metadata // For role-specific custom fields
  } = req.body;
  const normalizedEmail = email?.trim().toLowerCase();
  const termsAccepted = req.body?.termsAccepted === true || req.body?.termsAccepted === 'true';
  if (!termsAccepted) {
    return res.status(400).json({ error: 'You must accept the Terms of Service and Privacy Policy to register.' });
  }

  const finalRole = role.toUpperCase();
  const INVITE_ONLY_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER', 'BURSAR', 'SECRETARY', 'LIBRARIAN', 'CLINIC', 'ANCILLARY', 'PARENT', 'STUDENT'];
  if (INVITE_ONLY_ROLES.includes(finalRole)) {
    return res.status(403).json({
      error: 'Public self sign-up is disabled. Accounts are created via invite link only.',
      code: 'SELF_SIGNUP_DISABLED'
    });
  }
  let calculatedAge: number | null = null;
  if (dob) {
    const birthDate = new Date(dob);
    if (!isNaN(birthDate.getTime())) {
      const today = new Date();
      calculatedAge = today.getFullYear() - birthDate.getFullYear();
      const m = today.getMonth() - birthDate.getMonth();
      if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) calculatedAge--;
    }
  } else if (req.body.age) {
    const parsed = parseInt(String(req.body.age), 10);
    if (!isNaN(parsed)) calculatedAge = parsed;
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
      const normalizedCode = normalizeSchoolCode(schoolCode);
      school = await prisma.school.findUnique({ where: { code: normalizedCode } });
      if (!school) return res.status(404).json({ error: 'Invalid school code' });
    } else if (role !== 'PARENT' && role !== 'SUPPLIER') {
      return res.status(400).json({ error: 'School code is required for this role' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const resolvedSchoolId = school ? school.id : null;
    
    // Handle avatar saving if provided as base64
    const avatarFilename = avatar ? saveBase64Image(avatar, 'avatar', 'images', school?.code) : null;
    
    // Define staff roles
    const STAFF_ROLES = ['TEACHER', 'BURSAR', 'LIBRARIAN', 'ANCILLARY', 'SCHOOL_ADMIN', 'CLINIC'];

    // Use transaction for atomic ID generation and record creation
    const result = await prisma.$transaction(async (tx) => {
      // 1. Resolve Class if grade name is provided (for direct registration)
      let resolvedClassId = req.body.classId || null;
      if (!resolvedClassId && req.body.grade && resolvedSchoolId) {
        const gradeName = req.body.grade.trim();
        const schoolClass = await tx.schoolClass.findFirst({
          where: { name: { equals: gradeName, mode: 'insensitive' }, schoolId: resolvedSchoolId }
        });
        if (schoolClass) resolvedClassId = schoolClass.id;
      }

      // 2. Generate IDs inside transaction
      const generatedId = resolvedSchoolId ? await generateSequentialId(resolvedSchoolId, finalRole, tx) : null;
      const globalId = (finalRole === 'SUPPLIER' || finalRole === 'PARENT') ? await generateSequentialId(null, finalRole, tx) : null;

      // Handle Documents (Base64)
      const staffDocs: any = {};
      if (STAFF_ROLES.includes(finalRole)) {
        if (req.body.idDoc) staffDocs.idDoc = saveBase64Image(req.body.idDoc, 'id', 'docs', school?.code, 'staff', generatedId || 'unknown');
        if (req.body.residenceDoc) staffDocs.residenceDoc = saveBase64Image(req.body.residenceDoc, 'residence', 'docs', school?.code, 'staff', generatedId || 'unknown');
        if (req.body.qualificationsDoc) staffDocs.qualificationsDoc = saveBase64Image(req.body.qualificationsDoc, 'qual', 'docs', school?.code, 'staff', generatedId || 'unknown');
      }

      // Handle Student Documents (Base64)
      let transferCertificateUrl = null;
      let birthCertificateUrl = null;
      if (finalRole === 'STUDENT') {
        if (req.body.transferCertificate) transferCertificateUrl = saveBase64Image(req.body.transferCertificate, 'transfer_cert', 'docs', school?.code, 'students', generatedId || 'unknown');
        if (req.body.birthCertificate) birthCertificateUrl = saveBase64Image(req.body.birthCertificate, 'birth_cert', 'docs', school?.code, 'students', generatedId || 'unknown');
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
          staffId: (finalRole !== 'STUDENT' && finalRole !== 'PARENT' && finalRole !== 'SUPPLIER') ? (staffId || (generatedId as string)) : (finalRole === 'SUPPLIER' ? (staffId || (generatedId as string)) : null),
          schoolId: resolvedSchoolId,
          metadata: {
            ...metadata,
            staffDocs
          },
          ...(finalRole === 'TEACHER' && resolvedSchoolId && {
            teacher: {
              create: {
                staffId: (staffId || generatedId) as string,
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
                staffDocuments: staffDocs as any,
                schoolId: resolvedSchoolId!
              }
            }
          })
        },
        include: { teacher: true }
      });

      // 4. Handle Teacher Subjects linkage
      if (finalRole === 'TEACHER' && req.body.subjects && user.teacher) {
        const subjectNames = (req.body.subjects as string).split(',').map(s => s.trim()).filter(s => !!s);
        const subjects = await tx.subject.findMany({
          where: {
            schoolId: resolvedSchoolId!,
            name: { in: subjectNames }
          }
        });

        if (subjects.length > 0) {
          await tx.teacherSubject.createMany({
            data: subjects.map(s => ({
              teacherId: user.teacher!.id,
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
                    isApproved = await bcrypt.compare(req.body.studentPassword, student.user.password);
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
  } catch (error: any) {
    console.error('Portal registration error:', error);
    if (error.code === 'P2002') {
      const target = error.meta?.target as string[];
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
router.post('/login', authLimiter, validate(LoginSchema), async (req, res) => {
  const { email, password, schoolCode, subdomain, portal, turnstileToken } = req.body;
  const normalizedPortal = typeof portal === 'string' ? portal.trim().toLowerCase() : '';
  const normalizedSubdomain = typeof subdomain === 'string' ? subdomain.trim().toLowerCase() : '';
  const deviceAgent = (req.headers['user-agent'] || 'unknown').slice(0, 250);

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const normalizedCode = normalizeSchoolCode(schoolCode);
  const clientIp = getClientIp(req);

  try {
    // 1. Lightweight user lookup before lockout & password checks (heavy relations loaded only after auth succeeds)
    const userAuth = await prisma.user.findFirst({
      where: { email: normalizedEmail },
      select: {
        id: true,
        email: true,
        name: true,
        password: true,
        role: true,
        superAdminRole: true,
        linkedStudentId: true,
        status: true,
        emailVerifiedAt: true,
        failedLoginAttempts: true,
        lockedUntil: true,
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
            slug: true,
            subdomain: true,
            name: true,
            type: true,
            status: true,
            branding: true,
            plan: { select: { name: true } },
          },
        },
      },
    });

    const isAdmin = isAdminOrHeadUser(userAuth);

    // 2. Atomically lock/reserve attempt slot BEFORE checking password to prevent parallel race conditions
    const reservation = await reserveLoginAttempt({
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

    if (reservation.action === 'REQUIRE_TURNSTILE' && process.env.TURNSTILE_SECRET_KEY) {
      return res.status(400).json({
        error: 'Please complete the security verification challenge.',
        requiresTurnstile: true,
      });
    }

    if (reservation.requiresDelay) {
      await sleep(DELAY_MS);
    }

    if (reservation.requiresTurnstile && process.env.TURNSTILE_SECRET_KEY) {
      const turnstileValid = await verifyTurnstileToken(turnstileToken, clientIp);
      if (!turnstileValid) {
        return res.status(400).json({
          error: 'Please complete the security verification challenge.',
          requiresTurnstile: true,
        });
      }
    }

    // 1b. Check 30-minute account lockout (5 failed attempts in 10 minutes)
    if (userAuth?.lockedUntil && new Date(userAuth.lockedUntil) > new Date()) {
      void prisma.loginHistory.create({
        data: {
          userId: userAuth.id,
          email: normalizedEmail,
          ipAddress: clientIp,
          device: deviceAgent,
          portal: normalizedPortal || null,
          success: false,
          failureReason: 'ACCOUNT_LOCKED_30M'
        }
      }).catch(() => {});
      return res.status(429).json({
        error: 'Account locked due to too many failed login attempts. Try again in 30 minutes.',
        code: 'ACCOUNT_LOCKED'
      });
    }

    // 3. Constant-work bcrypt comparison (uses dummy hash when email does not exist)
    const candidateHash = userAuth?.password || DUMMY_PASSWORD_HASH;
    const passwordValid = await bcrypt.compare(password, candidateHash);

    if (!userAuth || !passwordValid) {
      const newFailCount = reservation.recentFails + 1;

      await prisma.loginHistory.create({
        data: {
          userId: userAuth?.id || null,
          email: normalizedEmail,
          ipAddress: clientIp,
          device: deviceAgent,
          portal: normalizedPortal || null,
          success: false,
          failureReason: !userAuth ? 'USER_NOT_FOUND' : 'INVALID_PASSWORD'
        }
      }).catch(() => {});

      if (userAuth) {
        const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000);
        const recentFailsIn10m = await prisma.loginHistory.count({
          where: {
            userId: userAuth.id,
            success: false,
            createdAt: { gte: tenMinAgo }
          }
        });
        if (recentFailsIn10m >= 5) {
          const lockUntil = new Date(Date.now() + 30 * 60 * 1000);
          await prisma.user.update({
            where: { id: userAuth.id },
            data: { failedLoginAttempts: recentFailsIn10m, lockedUntil: lockUntil }
          }).catch(() => {});
          void sendAdminFailedLoginAlert({
            user: {
              id: userAuth.id,
              email: userAuth.email,
              name: userAuth.name,
              role: userAuth.role,
              schoolId: userAuth.schoolId,
            },
            ipAddress: clientIp,
            failCount: recentFailsIn10m,
          });
          return res.status(429).json({
            error: 'Account locked due to 5 failed login attempts in 10 minutes. Try again in 30 minutes.',
            code: 'ACCOUNT_LOCKED'
          });
        } else {
          await prisma.user.update({
            where: { id: userAuth.id },
            data: { failedLoginAttempts: recentFailsIn10m }
          }).catch(() => {});
        }
      }

      if (userAuth && isAdmin) {
        void sendAdminFailedLoginAlert({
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
        void logSecurityEvent({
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
        ...(newFailCount >= TURNSTILE_THRESHOLD ? { requiresTurnstile: true } : {}),
      });
    }

    // 4. Validate account status, portal/role match, and school scope
    const userRole = userAuth.role?.toUpperCase();
    const accountStatus = (userAuth.status || 'Active');

    if (accountStatus === 'Invited') {
      return res.status(403).json({
        error: 'Check your email for invite link or Resend Invite',
        code: 'ACCOUNT_INVITED'
      });
    }
    if (accountStatus === 'Suspended' || accountStatus === 'Deactivated' || userAuth.isLocked) {
      return res.status(403).json({
        error: 'Your account access is currently suspended. Please contact support.',
        code: 'ACCOUNT_SUSPENDED'
      });
    }
    if (accountStatus === 'Pending Verification') {
      return res.status(403).json({
        error: 'Please verify your email address before logging in.',
        code: 'EMAIL_NOT_VERIFIED'
      });
    }

    // Golden rule: if role is not Super Admin and schoolId is NULL, block login
    if (userRole !== 'SUPER_ADMIN' && !userAuth.schoolId) {
      return res.status(403).json({
        error: 'Account is not assigned to a school. Login blocked.',
        code: 'MISSING_SCHOOL_ID'
      });
    }

    // Portal isolation: Super Admin cannot log in on school portal and vice versa
    if (normalizedPortal === 'super_admin' && userRole !== 'SUPER_ADMIN') {
      return res.status(403).json({
        error: 'Access denied: School users cannot log in on the Super Admin portal.',
        code: 'PORTAL_MISMATCH'
      });
    }
    if ((normalizedPortal === 'school' || normalizedPortal === 'parent' || normalizedPortal === 'student') && userRole === 'SUPER_ADMIN') {
      return res.status(403).json({
        error: 'Access denied: Super Admins must log in on the Super Admin portal.',
        code: 'PORTAL_MISMATCH'
      });
    }

    if (userRole !== 'SUPER_ADMIN') {
      if (normalizedSubdomain && userAuth.school?.subdomain && userAuth.school.subdomain.toLowerCase() !== normalizedSubdomain) {
        return res.status(403).json({
          error: 'This account does not belong to this school portal.',
          code: 'SCHOOL_PORTAL_MISMATCH'
        });
      }
      const isGlobalRole = userRole === 'PARENT' || userRole === 'SUPPLIER';
      if (!isGlobalRole && normalizedCode && userAuth.school?.code !== normalizedCode) {
        return res.status(401).json({ error: 'Invalid school code' });
      }
      if (!isGlobalRole && !normalizedCode && !normalizedSubdomain) {
        return res.status(401).json({
          error: 'Please enter your School Access Code (e.g., AX-EMBAKWE) to log in. You can find this in your welcome email.',
        });
      }
      if (userAuth.school?.status?.toLowerCase() === 'deleted') {
        return res.status(403).json({ error: 'Your school account has been deleted.' });
      }
    }

    // Record successful login & reset failure counters
    await Promise.all([
      prisma.user.update({
        where: { id: userAuth.id },
        data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() }
      }),
      prisma.loginHistory.create({
        data: {
          userId: userAuth.id,
          email: normalizedEmail,
          ipAddress: clientIp,
          device: deviceAgent,
          portal: normalizedPortal || null,
          success: true
        }
      })
    ]).catch(() => {});

    // 5. Promote reserved login_attempts row to success=true (resets counter for email + IP)
    if (reservation.attemptId) {
      await markAttemptSucceeded(reservation.attemptId);
    }

    // Load full profile relations only after successful authentication
    const user = await prisma.user.findUniqueOrThrow({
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

    // Create UserSession (Super Admin 2h, School Staff 8h, Parent/Student 24h)
    const sessionExpiryHours = userRole === 'SUPER_ADMIN'
      ? 2
      : (userRole === 'PARENT' || userRole === 'STUDENT')
        ? 24
        : 8;
    
    const session = await prisma.userSession.create({
      data: {
        userId: user.id,
        ipAddress: clientIp || null,
        userAgent: req.headers['user-agent'] || null,
        expiresAt: new Date(Date.now() + sessionExpiryHours * 60 * 60 * 1000)
      }
    });

    const token = jwt.sign(
      { 
        id: user.id, 
        email: user.email, 
        name: user.name,
        role: user.role,
        superAdminRole: user.superAdminRole || null,
        linkedStudentId: user.linkedStudentId || null,
        secondaryRoles: user.secondaryRoles || [],
        schoolId: user.schoolId,
        schoolCode: user.school?.code,
        staffId: user.staffId,
        studentId: userRole === 'STUDENT' ? (user as any).student?.studentId : undefined,
        sessionId: session.id
      },
      JWT_SECRET,
      { algorithm: 'HS256', expiresIn: `${sessionExpiryHours}h` }
    );

    setAuthCookie(res, token, sessionExpiryHours * 60 * 60 * 1000);

    // Populate linkedEntities for frontend compatibility
    let linkedEntities: any[] = [];
    if (userRole === 'SUPPLIER' && user.supplier) {
        linkedEntities = user.supplier.schools.map(ps => ({
            id: ps.school.code,
            name: ps.school.name,
            schoolCode: ps.school.code,
            schoolName: ps.school.name,
            status: ps.status,
            roleSpecificId: ps.schoolSpecificId
        }));
    } else if (userRole === 'PARENT' && user.parent) {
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
        studentId: userRole === 'STUDENT' ? (user as any).student?.studentId : undefined,
        schoolName: user.school?.name,
        schoolCode: user.school?.code,
        schoolType: user.school?.type,
        schoolBranding: user.school?.branding,
        schoolPlan: (user.school as any)?.plan?.name || null,
        schoolBoardingMode: ((user.school as any)?.subscription as Record<string, any>)?.boardingMode || null,
        schoolModules: {
          ...((((user.school as any)?.subscription as Record<string, any>)?.modules as Record<string, boolean>) || {}),
          ...(user.school ? { transport: Boolean((user.school as any).transportEnabled || (((user.school as any)?.subscription as Record<string, any>)?.modules?.transport)) } : {})
        },
        linkedEntities,
        createdAt: user.createdAt.toISOString(),
        mustChangePassword: changePasswordRequired
      } 
    });
    // Audit login
    if (user.schoolId) {
      logSecurityEvent({ actorId: user.id, action: 'USER_LOGIN', entityType: 'User', entityId: user.id, details: { role: user.role, email: user.email }, schoolId: user.schoolId, ipAddress: clientIp });
    }
    } catch (error: any) {
      console.error('Login error:', error);
      res.status(500).json({ error: 'Internal server error during login' });
    }
});

/**
 * @route   POST /api/auth/logout
 * @desc    Logs out user by invalidating their specific session
 */
router.post('/logout', requireAuth, async (req: AuthRequest, res) => {
  try {
    const sessionId = req.user?.sessionId;
    if (sessionId) {
      await prisma.userSession.update({
        where: { id: sessionId },
        data: { isValid: false }
      });
      if (req.user?.schoolId) {
        logSecurityEvent({ 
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
    invalidateAuthCache(req.user?.id);
    clearAuthCookie(res);
    res.json({ success: true, message: 'Logged out successfully' });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ error: 'Failed to logout' });
  }
});

/**
 * @route   GET /api/auth/sessions
 * @desc    Gets active sessions for the current user
 */
router.get('/sessions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const sessions = await prisma.userSession.findMany({
      where: { 
        userId: req.user!.id,
        isValid: true,
        expiresAt: { gt: new Date() }
      },
      orderBy: { lastActiveAt: 'desc' }
    });
    res.json(sessions);
  } catch (error) {
    console.error('Fetch sessions error:', error);
    res.status(500).json({ error: 'Failed to fetch sessions' });
  }
});

/**
 * @route   DELETE /api/auth/sessions/:id
 * @desc    Revokes a specific session
 */
router.delete('/sessions/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const sessionId = req.params['id'] as string;
    const session = await prisma.userSession.findFirst({
      where: { id: sessionId, userId: req.user!.id }
    });

    if (!session) {
      return res.status(404).json({ error: 'Session not found or already revoked' });
    }

    await prisma.userSession.update({
      where: { id: sessionId },
      data: { isValid: false }
    });
    
    if (req.user?.schoolId) {
      logSecurityEvent({ 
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
  } catch (error) {
    console.error('Revoke session error:', error);
    res.status(500).json({ error: 'Failed to revoke session' });
  }
});

/**
 * @route   POST /api/auth/register-application
 * @desc    Submit an entrance application for prospective students
 */
router.post('/register-application', authLimiter, async (req, res) => {
  try {
    const clientIp = getClientIp(req);
    const turnstileOk = await verifyTurnstileToken(req.body?.turnstileToken, clientIp);
    if (!turnstileOk) {
      return res.status(400).json({ error: 'Please complete the security verification challenge.', requiresTurnstile: true });
    }
    const { schoolCode, applicantName, email: rawEmail, phone, dob, gender, appType, notes, password, classId, entryCategory, academicData } = req.body;
    const termsAccepted = req.body?.termsAccepted === true || req.body?.termsAccepted === 'true';
    if (!termsAccepted) {
      return res.status(400).json({ error: 'You must accept the Terms of Service and Admissions Policy to apply.' });
    }
    const email = rawEmail?.trim().toLowerCase();
    const normalizedCode = normalizeSchoolCode(schoolCode);
    const school = await prisma.school.findUnique({ where: { code: normalizedCode } });
    if (!school) return res.status(404).json({ error: 'Invalid school code' });

    const randomPassword = password || crypto.randomBytes(8).toString('hex');
    const hashedPassword = await bcrypt.hash(randomPassword, 10);

    let parsedDob: Date | null = null;
    let applicantAge: number | null = null;
    if (dob) {
      const d = new Date(dob);
      if (!isNaN(d.getTime()) && d.getFullYear() > 1900 && d.getFullYear() < 2100) {
        parsedDob = d;
        const today = new Date();
        applicantAge = today.getFullYear() - d.getFullYear();
        const m = today.getMonth() - d.getMonth();
        if (m < 0 || (m === 0 && today.getDate() < d.getDate())) applicantAge--;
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

    const result = await prisma.$transaction(async (tx) => {
      // 1. Generate unguessable Application ID to prevent enumeration
      const applicationNumber = `APP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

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
          const filename = saveBase64Image(doc.data, 'doc', 'docs', school.code, 'students', applicationNumber);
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
  } catch (error: any) {
    console.error('Application submission error:', error);
    res.status(500).json({ error: 'Submitting application failed. Email might already be registered.' });
  }
});

/**
 * @route   GET /api/auth/application-status/:appId
 * @desc    Check the status of an application
 */
router.get('/application-status/:appId', authLimiter, async (req, res) => {
  const { appId } = req.params;
  const { schoolCode } = req.query;
  const safeAppId = String(appId);

  try {
    const application = await prisma.application.findFirst({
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

    if (application && (!schoolCode || application.school.code === (schoolCode as string).toUpperCase())) {
      return res.json({
        status: application.status,
        applicantName: application.applicantName,
        type: application.appType,
        timeline: application.timeline
      });
    }

    // Fallback: Check Job Applications
    const jobApp = await prisma.jobApplication.findFirst({
      where: { id: safeAppId },
      include: {
        school: { select: { code: true } },
        vacancy: { select: { jobTitle: true } }
      }
    });

    if (jobApp && (!schoolCode || jobApp.school.code === (schoolCode as string).toUpperCase())) {
      const timeline: any[] = [];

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
        } else if (status === 'Shortlisted' || status === 'Interviewing' || status === 'Interviewed') {
          timeline.push({ id: 'interview', occurredAt: updateDate, event: 'Shortlisted for Interview', description: 'You have been shortlisted. The recruitment team will reach out for interviews.' });
        } else if (status === 'Offered') {
          timeline.push({ id: 'offered', occurredAt: updateDate, event: 'Formal Employment Offer Extended', description: 'Congratulations! An employment offer has been extended for this role.' });
        } else if (status === 'Hired' || status === 'Accepted') {
          timeline.push({ id: 'hired', occurredAt: updateDate, event: 'Application Approved (Hired)', description: 'Congratulations! You have been approved and hired for this position.' });
        } else if (status === 'Rejected' || status === 'Declined') {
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
  } catch (error) {
    console.error('Error tracking application:', error);
    res.status(500).json({ error: 'Searching for application failed.' });
  }
});

/**
 * @route   POST /api/auth/change-password
 * @desc    Mandatory or voluntary password update
 */
router.post('/change-password', requireAuth, strictLimiter, async (req: AuthRequest, res) => {
  const { oldPassword, newPassword } = req.body;

  try {
    const user = await prisma.user.findFirst({ where: { id: req.user!.id } });
    if (!user) return res.status(404).json({ error: 'User not found' });

    // Verify old password
    let valid = await bcrypt.compare(oldPassword, user.password);
    if (!valid && typeof oldPassword === 'string') {
      valid = await bcrypt.compare(oldPassword.trim(), user.password);
    }
    // For newly created accounts with mustChangePassword, also check common defaults if typed with slight variations
    if (!valid && user.mustChangePassword && typeof oldPassword === 'string') {
      const trimmed = oldPassword.trim();
      const fallbacks = ['Password', 'Password@1234', 'Admin@1234', `${user.role}@1234`, `${user.role.charAt(0) + user.role.slice(1).toLowerCase()}@1234`];
      for (const fb of fallbacks) {
        if (await bcrypt.compare(fb, user.password)) {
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

    const hashedNewPassword = await bcrypt.hash(newPassword, 10);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        password: hashedNewPassword,
        mustChangePassword: false,
        passwordLastChanged: new Date()
      }
    });

    res.json({ success: true, message: 'Password updated successfully' });
  } catch (error: any) {
    console.error('Password change error:', error);
    res.status(500).json({ error: 'Failed to update password' });
  }
});

/**
 * @route   GET /api/auth/same-school-students
 * @desc    [PARENT] Search students within the parent's current school for linking another child
 */
router.get('/same-school-students', requireAuth, async (req: AuthRequest, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const user = await prisma.user.findFirst({
      where: { id: req.user!.id },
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

    const students = await prisma.student.findMany({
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
  } catch (error) {
    console.error('Same-school student search error:', error);
    res.status(500).json({ error: 'Failed to search students in school' });
  }
});

/**
 * @route   POST /api/auth/link-entity
 * @desc    Submit a connection request to a school (either Parent or Supplier)
 */
router.post('/link-entity', requireAuth, async (req: AuthRequest, res) => {
  const { schoolCode, entityId, password } = req.body;
  const user = await prisma.user.findFirst({ 
    where: { id: req.user!.id },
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
  
  if (!user) return res.status(404).json({ error: 'User not found' });

  try {
    if (user.role === 'PARENT') {
      if (!user.parent) return res.status(400).json({ error: 'Parent record not found for this account' });
      if (!entityId || !String(entityId).trim()) return res.status(400).json({ error: 'Student ID or Name is required' });

      const lockedSchool = user.school || user.parent.students[0]?.student?.school || null;
      let targetSchool = lockedSchool;

      if (schoolCode && String(schoolCode).trim()) {
        const normalizedCode = normalizeSchoolCode(schoolCode);
        const requestedSchool = await prisma.school.findFirst({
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
      const student = await prisma.student.findFirst({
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

      let linkStatus: 'APPROVED' | 'PENDING' = 'PENDING';
      if (password && String(password).trim()) {
        if (!student.user) {
          return res.status(400).json({ error: 'This student does not have a portal password configured; leave the password field blank to request admin approval.' });
        }
        const valid = await bcrypt.compare(String(password), student.user.password);
        if (!valid) {
          return res.status(401).json({ error: 'Incorrect student portal password (or leave blank to request school admin approval)' });
        }
        linkStatus = 'APPROVED';
      } else {
        // Security: never auto-approve linking additional students without verification;
        // school administration must explicitly approve new guardian-student links.
        linkStatus = 'PENDING';
      }

      if (!user.schoolId) {
        await prisma.user.update({
          where: { id: user.id },
          data: { schoolId: targetSchool.id }
        });
      }

      await prisma.parentStudent.upsert({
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

    } else if (user.role === 'SUPPLIER') {
      if (!schoolCode) return res.status(400).json({ error: 'School code is required' });
      const normalizedCode = normalizeSchoolCode(schoolCode);
      const school = await prisma.school.findUnique({ where: { code: normalizedCode } });
      if (!school) return res.status(404).json({ error: 'School not found' });
      if (!user.supplier) return res.status(400).json({ error: 'Supplier record not found for this account' });

      await prisma.schoolSupplier.upsert({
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
    } else {
      return res.status(403).json({ error: 'Role not supported for entity linking' });
    }

    // Fetch updated linked entities to return to frontend
    let linkedEntities: any[] = [];
    const updatedUser = await prisma.user.findFirst({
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
    } else if (updatedUser?.role === 'PARENT' && updatedUser.parent) {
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
  } catch (error) {
    console.error('Link entity error:', error);
    res.status(500).json({ error: 'Failed to link entity' });
  }
});

export default router;
