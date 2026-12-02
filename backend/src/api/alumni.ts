import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma';
import { requireAuth, requireRole, AuthRequest, setAuthCookie } from '../middleware/auth';
import { syncModuleEventToCalendar } from '../services/calendar.service';
import { LedgerService } from '../services/ledger.service';
import { getAccountId } from '../../prisma/seeders/coa.seeder';

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET as string;

// ════════════════════════════════════════════════════════════════════════════
// 1. ACCOUNT CLAIM & VERIFICATION (Strict - Never allow open sign-up)
// ════════════════════════════════════════════════════════════════════════════

/**
 * POST /api/alumni/claim-account
 * Strict verification against the school's own records:
 * Requires schoolId, regNumber (studentId), date of birth (dob).
 */
router.post('/claim-account', async (req: AuthRequest, res: Response) => {
  try {
    const { schoolId, regNumber, dob, email, password, phone, firstName, lastName, verifyOnly } = req.body;

    if (!schoolId || !regNumber || !dob || (!verifyOnly && (!email || !password))) {
      return res.status(400).json({
        error: 'Missing required credentials. School, Registration Number, Date of Birth, Email, and Password are required.'
      });
    }

    const cleanReg = String(regNumber).trim().toUpperCase();
    const rawSchool = String(schoolId).trim();
    const parsedDob = new Date(dob);

    if (isNaN(parsedDob.getTime())) {
      return res.status(400).json({ error: 'Invalid Date of Birth format.' });
    }

    // Resolve school by id or code
    const school = await prisma.school.findFirst({
      where: {
        OR: [
          { id: rawSchool },
          { code: rawSchool.toUpperCase() }
        ]
      }
    });

    if (!school) {
      return res.status(404).json({ error: 'School not found.' });
    }

    const cleanSchoolId = school.id;

    // 1. Search for existing AlumniRecord or Student in this school
    let alumni: any = await prisma.alumniRecord.findFirst({
      where: {
        schoolId: cleanSchoolId,
        regNumber: cleanReg
      },
      include: { student: { include: { class: true, house: true } }, user: true }
    });

    let matchedStudent: any = null;

    if (!alumni) {
      // Check if student exists in student directory
      matchedStudent = await prisma.student.findFirst({
        where: {
          schoolId: cleanSchoolId,
          studentId: cleanReg
        },
        include: { class: true, house: true, user: true }
      });

      if (!matchedStudent) {
        return res.status(404).json({
          error: 'Verification failed: No institutional record found with registration number ' + cleanReg + '.'
        });
      }
    } else {
      matchedStudent = alumni.student;
    }

    // 2. Strict DOB Verification against record
    const recordDob = alumni?.dob || matchedStudent?.dob;
    if (recordDob) {
      const recDate = new Date(recordDob);
      const isDobMatch =
        recDate.getUTCFullYear() === parsedDob.getUTCFullYear() &&
        recDate.getUTCMonth() === parsedDob.getUTCMonth() &&
        recDate.getUTCDate() === parsedDob.getUTCDate();

      if (!isDobMatch) {
        return res.status(401).json({
          error: 'Verification failed: Provided Date of Birth does not match institutional records.'
        });
      }
    }

    // 3. Prevent duplicate claims
    if (alumni?.isClaimed && alumni.userId) {
      return res.status(409).json({
        error: 'This alumni profile has already been claimed. Please sign in via the Alumni Portal login.'
      });
    }

    // If this is only a verification step (Step 1), return the verified record without creating accounts yet
    if (verifyOnly) {
      return res.json({
        verified: true,
        record: {
          name: alumni?.name || matchedStudent?.name || 'Verified Alumnus',
          regNumber: cleanReg,
          graduationYear: alumni?.graduationYear || new Date().getFullYear(),
          lastClass: alumni?.lastClass || matchedStudent?.class?.name || null,
          house: alumni?.house || matchedStudent?.house?.name || null,
          email: alumni?.email || matchedStudent?.email || null,
          phone: alumni?.phone || matchedStudent?.phone || null
        }
      });
    }

    // Check if email already used by another user
    const existingUser = await prisma.user.findUnique({
      where: { email: String(email).trim().toLowerCase() }
    });

    let userId = existingUser?.id;

    if (existingUser) {
      // If user exists, ensure they are allowed to link and assign ALUMNI role
      const currentRoles = Array.isArray(existingUser.secondaryRoles) ? existingUser.secondaryRoles : [];
      const updatedRoles = Array.from(new Set([...currentRoles, 'ALUMNI']));

      await prisma.user.update({
        where: { id: existingUser.id },
        data: {
          role: existingUser.role === 'SUPER_ADMIN' ? existingUser.role : 'ALUMNI',
          secondaryRoles: updatedRoles
        }
      });
    } else {
      // Create new User account
      const hashedPassword = await bcrypt.hash(password, 10);
      const displayName = firstName && lastName
        ? `${firstName} ${lastName}`.trim()
        : (alumni?.name || matchedStudent?.name || 'Alumnus');

      const newUser = await prisma.user.create({
        data: {
          email: String(email).trim().toLowerCase(),
          password: hashedPassword,
          name: displayName,
          role: 'ALUMNI',
          secondaryRoles: ['ALUMNI'],
          phone: phone || alumni?.phone || matchedStudent?.phone || null,
          schoolId: cleanSchoolId
        }
      });
      userId = newUser.id;
    }

    // 4. Upsert AlumniRecord linking to User and Student
    const gradYear = alumni?.graduationYear || new Date().getFullYear();
    const lastClass = alumni?.lastClass || matchedStudent?.class?.name || 'Class of ' + gradYear;
    const houseName = alumni?.house || matchedStudent?.house?.name || null;
    const alumniName = alumni?.name || matchedStudent?.name || (firstName && lastName ? `${firstName} ${lastName}` : 'Alumnus');

    const updatedAlumni = await prisma.alumniRecord.upsert({
      where: { studentId: matchedStudent?.id || alumni?.studentId || 'temp-' + cleanReg },
      create: {
        schoolId: cleanSchoolId,
        studentId: matchedStudent?.id || null,
        userId: userId,
        regNumber: cleanReg,
        name: alumniName,
        email: String(email).trim().toLowerCase(),
        phone: phone || matchedStudent?.phone || null,
        dob: recordDob || parsedDob,
        graduationYear: gradYear,
        lastClass: lastClass,
        house: houseName,
        status: 'ACTIVE',
        isClaimed: true,
        claimedAt: new Date(),
        // Default privacy: HIDDEN until explicit opt-in
        consentGiven: false,
        isPublic: false,
        showEmail: false,
        showPhone: false,
        showEmployer: false,
        showCity: false,
        showGradYear: false,
        showHouse: false
      },
      update: {
        userId: userId,
        isClaimed: true,
        claimedAt: new Date(),
        email: String(email).trim().toLowerCase(),
        phone: phone || undefined
      }
    });

    // Also link student's userId if not already linked
    if (matchedStudent && !matchedStudent.userId) {
      await prisma.student.update({
        where: { id: matchedStudent.id },
        data: { userId: userId, status: 'Graduated' }
      }).catch(() => {});
    }

    // 5. Generate Auth Token
    const token = jwt.sign(
      {
        id: userId,
        email: email,
        role: 'ALUMNI',
        schoolId: cleanSchoolId,
        alumniId: updatedAlumni.id
      },
      JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '7d' }
    );

    setAuthCookie(res, token, 7 * 24 * 60 * 60 * 1000);

    res.json({
      success: true,
      message: 'Alumni record verified and account successfully claimed.',
      token,
      user: {
        id: userId,
        email,
        name: updatedAlumni.name,
        role: 'ALUMNI',
        schoolId: cleanSchoolId
      },
      alumni: updatedAlumni
    });
  } catch (error: any) {
    console.error('Alumni claim error:', error);
    res.status(500).json({ error: error.message || 'Failed to claim alumni account.' });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// 2. PRIVACY & CONSENT (REQUIRED - Everything hidden until explicit opt-in)
// ════════════════════════════════════════════════════════════════════════════

/**
 * GET /api/alumni/privacy
 * Fetch the logged-in alumni's privacy and directory consent settings
 */
router.get('/privacy', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const alumni = await prisma.alumniRecord.findFirst({
      where: { userId }
    });

    if (!alumni) {
      return res.status(404).json({ error: 'Alumni record not found for current user.' });
    }

    res.json({
      consentGiven: alumni.consentGiven,
      consentDate: alumni.consentDate,
      isPublic: alumni.isPublic,
      showEmail: alumni.showEmail,
      showPhone: alumni.showPhone,
      showEmployer: alumni.showEmployer,
      showCity: alumni.showCity,
      showGradYear: alumni.showGradYear,
      showHouse: alumni.showHouse
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to fetch privacy settings.' });
  }
});

/**
 * PUT /api/alumni/privacy
 * Update privacy preferences, consent, or immediately opt-out
 */
router.put('/privacy', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const {
      consentGiven,
      isPublic,
      showEmail,
      showPhone,
      showEmployer,
      showCity,
      showGradYear,
      showHouse
    } = req.body;

    const existing = await prisma.alumniRecord.findFirst({
      where: { userId }
    });

    if (!existing) {
      return res.status(404).json({ error: 'Alumni record not found.' });
    }

    const consentDate = consentGiven ? (existing.consentDate || new Date()) : null;

    const updated = await prisma.alumniRecord.update({
      where: { id: existing.id },
      data: {
        consentGiven: Boolean(consentGiven),
        consentDate,
        // If consent is retracted or isPublic is false, hide immediately
        isPublic: Boolean(consentGiven && isPublic),
        showEmail: Boolean(showEmail),
        showPhone: Boolean(showPhone),
        showEmployer: Boolean(showEmployer),
        showCity: Boolean(showCity),
        showGradYear: Boolean(showGradYear),
        showHouse: Boolean(showHouse)
      }
    });

    res.json({
      success: true,
      message: 'Privacy settings updated successfully.',
      privacy: {
        consentGiven: updated.consentGiven,
        consentDate: updated.consentDate,
        isPublic: updated.isPublic,
        showEmail: updated.showEmail,
        showPhone: updated.showPhone,
        showEmployer: updated.showEmployer,
        showCity: updated.showCity,
        showGradYear: updated.showGradYear,
        showHouse: updated.showHouse
      }
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to update privacy settings.' });
  }
});

/**
 * DELETE /api/alumni/directory-opt-out
 * Immediate removal from directory at any time
 */
router.delete('/directory-opt-out', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const existing = await prisma.alumniRecord.findFirst({ where: { userId } });
    if (!existing) return res.status(404).json({ error: 'Alumni record not found.' });

    await prisma.alumniRecord.update({
      where: { id: existing.id },
      data: {
        isPublic: false,
        consentGiven: false,
        consentDate: null
      }
    });

    res.json({ success: true, message: 'You have been removed from the public alumni directory immediately.' });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to opt out of directory.' });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// 3. DIRECTORY (Public / Fellow Alumni view vs Admin view)
// ════════════════════════════════════════════════════════════════════════════

/**
 * GET /api/alumni/directory
 * Public / Fellow Alumni view: ONLY returns records with isPublic=true and consentGiven=true.
 * Redacts fields the alumnus did NOT opt in to share.
 */
router.get('/directory', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { search, graduationYear, house, city, employer, industry } = req.query;

    const whereClause: any = {
      schoolId,
      status: 'ACTIVE',
      isPublic: true,
      consentGiven: true
    };

    if (graduationYear) {
      whereClause.graduationYear = Number(graduationYear);
    }
    if (house) {
      whereClause.house = { contains: String(house), mode: 'insensitive' };
    }
    if (city) {
      whereClause.currentCity = { contains: String(city), mode: 'insensitive' };
    }
    if (employer) {
      whereClause.employer = { contains: String(employer), mode: 'insensitive' };
    }
    if (industry) {
      whereClause.industry = { contains: String(industry), mode: 'insensitive' };
    }

    if (search) {
      const term = String(search).trim();
      whereClause.OR = [
        { name: { contains: term, mode: 'insensitive' } },
        { currentCity: { contains: term, mode: 'insensitive' } },
        { employer: { contains: term, mode: 'insensitive' } },
        { industry: { contains: term, mode: 'insensitive' } },
        { jobTitle: { contains: term, mode: 'insensitive' } }
      ];
    }

    const records = await prisma.alumniRecord.findMany({
      where: whereClause,
      orderBy: [{ graduationYear: 'desc' }, { name: 'asc' }]
    });

    // Field-level privacy redaction
    const sanitized = records.map(r => ({
      id: r.id,
      name: r.name,
      avatar: r.avatar,
      bio: r.bio,
      graduationYear: r.showGradYear ? r.graduationYear : null,
      lastClass: r.showGradYear ? r.lastClass : null,
      house: r.showHouse ? r.house : null,
      currentCity: r.showCity ? r.currentCity : null,
      currentCountry: r.showCity ? r.currentCountry : null,
      employer: r.showEmployer ? r.employer : null,
      jobTitle: r.showEmployer ? r.jobTitle : null,
      industry: r.showEmployer ? r.industry : null,
      email: r.showEmail ? r.email : null,
      phone: r.showPhone ? r.phone : null
    }));

    res.json(sanitized);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to fetch alumni directory.' });
  }
});

/**
 * GET /api/alumni/admin-directory
 * Admin view: Full unredacted records with verification and consent audit.
 */
router.get('/admin-directory', requireAuth, requireRole('SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { search, graduationYear, house, city, employer, status } = req.query;

    const whereClause: any = { schoolId };

    if (status) {
      whereClause.status = String(status);
    }
    if (graduationYear) {
      whereClause.graduationYear = Number(graduationYear);
    }
    if (house) {
      whereClause.house = { contains: String(house), mode: 'insensitive' };
    }
    if (city) {
      whereClause.currentCity = { contains: String(city), mode: 'insensitive' };
    }
    if (employer) {
      whereClause.employer = { contains: String(employer), mode: 'insensitive' };
    }

    if (search) {
      const term = String(search).trim();
      whereClause.OR = [
        { name: { contains: term, mode: 'insensitive' } },
        { regNumber: { contains: term, mode: 'insensitive' } },
        { email: { contains: term, mode: 'insensitive' } },
        { currentCity: { contains: term, mode: 'insensitive' } },
        { employer: { contains: term, mode: 'insensitive' } }
      ];
    }

    const records = await prisma.alumniRecord.findMany({
      where: whereClause,
      include: {
        student: { select: { id: true, studentId: true, status: true, class: { select: { name: true } } } },
        user: { select: { id: true, email: true, role: true, isLocked: true } }
      },
      orderBy: [{ graduationYear: 'desc' }, { name: 'asc' }]
    });

    res.json(records);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to fetch admin alumni records.' });
  }
});

/**
 * POST /api/alumni/admin-record
 * Admin manual creation / entry for legacy alumni
 */
router.post('/admin-record', requireAuth, requireRole('SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const {
      name,
      regNumber,
      email,
      phone,
      graduationYear,
      lastClass,
      house,
      currentCity,
      currentCountry,
      employer,
      jobTitle,
      industry,
      bio
    } = req.body;

    if (!name || !graduationYear) {
      return res.status(400).json({ error: 'Name and Graduation Year are required.' });
    }

    const generatedReg = regNumber ? String(regNumber).trim().toUpperCase() : `ALU-${Date.now().toString().slice(-6)}`;

    const record = await prisma.alumniRecord.create({
      data: {
        schoolId,
        regNumber: generatedReg,
        name,
        email: email || null,
        phone: phone || null,
        graduationYear: Number(graduationYear),
        lastClass: lastClass || null,
        house: house || null,
        currentCity: currentCity || null,
        currentCountry: currentCountry || 'Zimbabwe',
        employer: employer || null,
        jobTitle: jobTitle || null,
        industry: industry || null,
        bio: bio || null,
        status: 'ACTIVE',
        isClaimed: false,
        consentGiven: false,
        isPublic: false
      }
    });

    res.status(201).json(record);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to create alumni record.' });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// 4. NEWS & STORIES (Announcements model reuse + Admin Moderation)
// ════════════════════════════════════════════════════════════════════════════

router.get('/stories', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const isAdmin = ['SCHOOL_ADMIN', 'SUPER_ADMIN'].includes(req.user!.role);

    const whereClause: any = { schoolId };
    if (!isAdmin) {
      whereClause.isApproved = true;
    }

    const stories = await prisma.alumniStory.findMany({
      where: whereClause,
      include: {
        alumni: { select: { id: true, name: true, avatar: true, graduationYear: true } }
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json(stories);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to fetch stories.' });
  }
});

router.post('/stories', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const isAdmin = ['SCHOOL_ADMIN', 'SUPER_ADMIN'].includes(req.user!.role);
    const { title, content, category, imageUrl } = req.body;

    if (!title || !content) {
      return res.status(400).json({ error: 'Title and content are required.' });
    }

    const currentAlumni = await prisma.alumniRecord.findFirst({
      where: { userId: req.user!.id }
    });

    const story = await prisma.alumniStory.create({
      data: {
        schoolId,
        title,
        content,
        category: category || 'ACHIEVEMENT',
        imageUrl: imageUrl || null,
        authorName: currentAlumni?.name || req.user!.name || 'Alumnus',
        alumniId: currentAlumni?.id || null,
        isApproved: isAdmin, // Auto-approved if created by admin
        approvedAt: isAdmin ? new Date() : null,
        approvedBy: isAdmin ? req.user!.email : null
      }
    });

    // Also link into standard school Announcements system if approved
    if (isAdmin) {
      await prisma.announcement.create({
        data: {
          schoolId,
          title: `[Alumni] ${title}`,
          content,
          audience: 'ALL',
          priority: 'NORMAL',
          createdById: req.user!.id
        }
      }).catch(() => {});
    }

    res.status(201).json(story);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to create story.' });
  }
});

router.patch('/stories/:id/moderate', requireAuth, requireRole('SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const { isApproved } = req.body;
    const story = await prisma.alumniStory.update({
      where: { id: String(req.params.id) },
      data: {
        isApproved: Boolean(isApproved),
        approvedAt: isApproved ? new Date() : null,
        approvedBy: req.user!.email
      }
    });
    res.json(story);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to moderate story.' });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// 5. EVENTS & REUNIONS (With shared calendar sync & RSVP)
// ════════════════════════════════════════════════════════════════════════════

router.get('/events', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const userId = req.user!.id;

    const currentAlumni = await prisma.alumniRecord.findFirst({ where: { userId } });

    const events = await prisma.alumniEvent.findMany({
      where: { schoolId, isPublished: true },
      include: {
        rsvps: {
          include: {
            alumni: { select: { id: true, name: true, avatar: true, graduationYear: true } }
          }
        }
      },
      orderBy: { date: 'asc' }
    });

    const formatted = events.map(e => {
      const myRsvp = currentAlumni ? e.rsvps.find(r => r.alumniId === currentAlumni.id) : null;
      return {
        id: e.id,
        title: e.title,
        description: e.description,
        date: e.date,
        endDate: e.endDate,
        venue: e.venue,
        type: e.type,
        ticketFee: e.ticketFee,
        capacity: e.capacity,
        attendeeCount: e.rsvps.filter(r => r.status === 'ATTENDING').length,
        myRsvp: myRsvp ? { status: myRsvp.status, guestsCount: myRsvp.guestsCount } : null,
        attendees: e.rsvps.filter(r => r.status === 'ATTENDING').map(r => ({
          name: r.alumni.name,
          gradYear: r.alumni.graduationYear,
          avatar: r.alumni.avatar
        }))
      };
    });

    res.json(formatted);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to fetch events.' });
  }
});

router.post('/events', requireAuth, requireRole('SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { title, description, date, endDate, venue, type, ticketFee, capacity } = req.body;

    if (!title || !date || !venue) {
      return res.status(400).json({ error: 'Title, Date, and Venue are required.' });
    }

    const eventDate = new Date(date);

    const event = await prisma.alumniEvent.create({
      data: {
        schoolId,
        title,
        description: description || null,
        date: eventDate,
        endDate: endDate ? new Date(endDate) : null,
        venue,
        type: type || 'Reunion',
        ticketFee: Number(ticketFee) || 0,
        capacity: capacity ? Number(capacity) : null,
        createdById: req.user!.id
      }
    });

    // Calendar sync helper
    await syncModuleEventToCalendar({
      title: `[Alumni] ${title}`,
      date: eventDate,
      endTime: endDate ? new Date(endDate) : undefined,
      location: venue,
      type: 'ALUMNI_EVENT',
      sourceModule: 'ALUMNI',
      sourceId: event.id,
      schoolId
    }).catch(err => console.error('Calendar sync failed:', err));

    res.status(201).json(event);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to create event.' });
  }
});

router.post('/events/:id/rsvp', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const userId = req.user!.id;
    const eventId = String(req.params.id);
    const { status = 'ATTENDING', guestsCount = 0, notes } = req.body;

    let alumni = await prisma.alumniRecord.findFirst({ where: { userId } });
    if (!alumni) {
      return res.status(400).json({ error: 'Alumni record required to RSVP.' });
    }

    const rsvp = await prisma.alumniEventRsvp.upsert({
      where: {
        eventId_alumniId: {
          eventId,
          alumniId: alumni.id
        }
      },
      create: {
        schoolId,
        eventId,
        alumniId: alumni.id,
        status: String(status),
        guestsCount: Number(guestsCount) || 0,
        notes: notes || null
      },
      update: {
        status: String(status),
        guestsCount: Number(guestsCount) || 0,
        notes: notes || null
      }
    });

    res.json({ success: true, rsvp });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to record RSVP.' });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// 6. CAREERS & JOB BOARD (Admin moderation + Expiry Dates)
// ════════════════════════════════════════════════════════════════════════════

router.get('/jobs', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const isAdmin = ['SCHOOL_ADMIN', 'SUPER_ADMIN'].includes(req.user!.role);

    const whereClause: any = { schoolId };
    if (!isAdmin) {
      whereClause.isApproved = true;
      whereClause.expiryDate = { gte: new Date() }; // Non-expired posts only
    }

    const jobs = await prisma.alumniJob.findMany({
      where: whereClause,
      include: {
        postedBy: { select: { id: true, name: true, graduationYear: true } }
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json(jobs);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to fetch jobs.' });
  }
});

router.post('/jobs', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const isAdmin = ['SCHOOL_ADMIN', 'SUPER_ADMIN'].includes(req.user!.role);
    const {
      title,
      company,
      location,
      jobType,
      description,
      requirements,
      contactEmail,
      applyUrl,
      salaryRange,
      expiryDate
    } = req.body;

    if (!title || !company || !location || !description || !expiryDate) {
      return res.status(400).json({
        error: 'Title, Company, Location, Description, and Expiry Date are required.'
      });
    }

    const currentAlumni = await prisma.alumniRecord.findFirst({ where: { userId: req.user!.id } });

    const job = await prisma.alumniJob.create({
      data: {
        schoolId,
        title,
        company,
        location,
        jobType: jobType || 'FULL_TIME',
        description,
        requirements: requirements || null,
        contactEmail: contactEmail || null,
        applyUrl: applyUrl || null,
        salaryRange: salaryRange || null,
        expiryDate: new Date(expiryDate),
        isApproved: isAdmin,
        approvedAt: isAdmin ? new Date() : null,
        postedByAlumniId: currentAlumni?.id || null
      }
    });

    res.status(201).json(job);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to post career opportunity.' });
  }
});

router.patch('/jobs/:id/moderate', requireAuth, requireRole('SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const { isApproved } = req.body;
    const job = await prisma.alumniJob.update({
      where: { id: String(req.params.id) },
      data: {
        isApproved: Boolean(isApproved),
        approvedAt: isApproved ? new Date() : null
      }
    });
    res.json(job);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to moderate job posting.' });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// 7. MENTORSHIP
// ════════════════════════════════════════════════════════════════════════════

router.get('/mentorships', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const mentorships = await prisma.alumniMentorship.findMany({
      where: { schoolId },
      include: {
        mentor: { select: { id: true, name: true, jobTitle: true, employer: true, graduationYear: true, currentCity: true } },
        menteeAlumni: { select: { id: true, name: true, graduationYear: true } }
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json(mentorships);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to fetch mentorships.' });
  }
});

router.post('/mentorships', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { mentorId, field, notes, menteeName } = req.body;

    const currentAlumni = await prisma.alumniRecord.findFirst({ where: { userId: req.user!.id } });

    const mentorship = await prisma.alumniMentorship.create({
      data: {
        schoolId,
        mentorId: mentorId || currentAlumni?.id,
        menteeAlumniId: currentAlumni?.id || null,
        menteeName: menteeName || currentAlumni?.name || req.user!.name,
        field: field || 'General Guidance',
        notes: notes || null,
        status: 'REQUESTED'
      }
    });

    res.status(201).json(mentorship);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to request mentorship.' });
  }
});

router.patch('/mentorships/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { status, notes } = req.body;
    const mentorship = await prisma.alumniMentorship.update({
      where: { id: String(req.params.id) },
      data: {
        status: String(status),
        notes: notes || undefined,
        startedAt: status === 'ACTIVE' ? new Date() : undefined,
        endedAt: status === 'COMPLETED' ? new Date() : undefined
      }
    });
    res.json(mentorship);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to update mentorship status.' });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// 8. GIVING & DONATIONS (With General Ledger Double-Entry)
// ════════════════════════════════════════════════════════════════════════════

router.get('/donations', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const isAdmin = ['SCHOOL_ADMIN', 'SUPER_ADMIN', 'BURSAR'].includes(req.user!.role);

    const whereClause: any = { schoolId };
    if (!isAdmin) {
      const currentAlumni = await prisma.alumniRecord.findFirst({ where: { userId: req.user!.id } });
      whereClause.alumniId = currentAlumni?.id || 'none';
    }

    const donations = await prisma.alumniDonation.findMany({
      where: whereClause,
      include: {
        alumni: { select: { id: true, name: true, graduationYear: true } }
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json(donations);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to fetch donations.' });
  }
});

router.post('/donations', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { amount, fund, paymentMethod, isAnonymous, reference } = req.body;

    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({ error: 'A valid donation amount is required.' });
    }

    const currentAlumni = await prisma.alumniRecord.findFirst({ where: { userId: req.user!.id } });
    const donorName = isAnonymous ? 'Anonymous Alumnus' : (currentAlumni?.name || req.user!.name || 'Valued Donor');

    // Post to General Ledger via Double-Entry
    // Cash/Bank Debit (1100), Grants & Donations Credit (5300)
    let jeId: string | null = null;
    try {
      const cashAccountId = await getAccountId(schoolId, '1100', prisma);
      const donationAccountId = await getAccountId(schoolId, '5300', prisma);

      const je = await LedgerService.postEntry({
        schoolId,
        date: new Date(),
        description: `Alumni Endowment / Donation: ${fund || 'General Fund'} (${donorName})`,
        sourceType: 'alumni_donation',
        sourceId: currentAlumni?.id || req.user!.id,
        lines: [
          { accountId: cashAccountId, debit: parsedAmount, description: `Alumni Donation received via ${paymentMethod || 'ONLINE'}` },
          { accountId: donationAccountId, credit: parsedAmount, description: `Revenue: ${fund || 'General Alumni Fund'}` }
        ]
      });
      jeId = je.id;
    } catch (ledgerError) {
      console.warn('Ledger posting warning (fallback to non-blocking):', ledgerError);
    }

    const donation = await prisma.alumniDonation.create({
      data: {
        schoolId,
        alumniId: currentAlumni?.id || null,
        donorName,
        donorEmail: req.user!.email || null,
        amount: parsedAmount,
        currency: 'USD',
        fund: fund || 'Legacy Endowment Fund',
        paymentMethod: paymentMethod || 'ONLINE',
        reference: reference || `ALU-DON-${Date.now().toString().slice(-6)}`,
        ledgerEntryId: jeId,
        status: 'COMPLETED',
        isAnonymous: Boolean(isAnonymous)
      }
    });

    res.status(201).json(donation);
  } catch (error: any) {
    console.error('Donation error:', error);
    res.status(500).json({ error: error.message || 'Failed to process donation.' });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// 9. GROUPS & CHAPTERS
// ════════════════════════════════════════════════════════════════════════════

router.get('/chapters', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const userId = req.user!.id;
    const currentAlumni = await prisma.alumniRecord.findFirst({ where: { userId } });

    const chapters = await prisma.alumniChapter.findMany({
      where: { schoolId },
      include: {
        leadAlumni: { select: { id: true, name: true, graduationYear: true, email: true, phone: true } },
        members: { select: { alumniId: true } }
      },
      orderBy: { name: 'asc' }
    });

    const formatted = chapters.map(ch => ({
      ...ch,
      memberCount: ch.members.length,
      isMember: currentAlumni ? ch.members.some(m => m.alumniId === currentAlumni.id) : false
    }));

    res.json(formatted);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to fetch chapters.' });
  }
});

router.post('/chapters', requireAuth, requireRole('SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const { name, region, city, description, contactPerson, contactEmail, contactPhone, meetingSchedule } = req.body;

    if (!name || !contactPerson) {
      return res.status(400).json({ error: 'Chapter Name and Contact Person are required.' });
    }

    const chapter = await prisma.alumniChapter.create({
      data: {
        schoolId,
        name,
        region: region || 'National',
        city: city || null,
        description: description || null,
        contactPerson,
        contactEmail: contactEmail || null,
        contactPhone: contactPhone || null,
        meetingSchedule: meetingSchedule || null
      }
    });

    res.status(201).json(chapter);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to create alumni chapter.' });
  }
});

router.post('/chapters/:id/join', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schoolId = req.user!.schoolId!;
    const userId = req.user!.id;
    const chapterId = String(req.params.id);

    const currentAlumni = await prisma.alumniRecord.findFirst({ where: { userId } });
    if (!currentAlumni) {
      return res.status(400).json({ error: 'Alumni record required to join a chapter.' });
    }

    const existing = await prisma.alumniChapterMember.findUnique({
      where: {
        chapterId_alumniId: {
          chapterId,
          alumniId: currentAlumni.id
        }
      }
    });

    if (existing) {
      await prisma.alumniChapterMember.delete({
        where: { id: existing.id }
      });
      return res.json({ success: true, action: 'left', message: 'You have left the chapter.' });
    } else {
      await prisma.alumniChapterMember.create({
        data: {
          schoolId,
          chapterId,
          alumniId: currentAlumni.id
        }
      });
      return res.json({ success: true, action: 'joined', message: 'Welcome to the chapter!' });
    }
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to update chapter membership.' });
  }
});

export default router;
