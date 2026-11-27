"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const crypto_1 = __importDefault(require("crypto"));
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const prisma_1 = __importDefault(require("../lib/prisma"));
const auth_1 = require("../middleware/auth");
const id_generator_1 = require("../lib/id-generator");
const upload_1 = require("../middleware/upload");
const rate_limit_1 = require("../middleware/rate-limit");
const validation_1 = require("../middleware/validation");
const student_schema_1 = require("../schemas/student.schema");
const multer_1 = __importDefault(require("multer"));
const xlsx_utils_1 = require("../lib/xlsx-utils");
const migration_service_1 = require("../services/migration.service");
const fees_1 = require("./fees");
const academicMode_1 = require("../utils/academicMode");
const upload = (0, multer_1.default)({ storage: multer_1.default.memoryStorage() });
const router = (0, express_1.Router)();
/**
 * @route   GET /api/students/template
 * @desc    Download the Excel template for student imports
 */
router.get('/template', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
    try {
        const buffer = await (0, xlsx_utils_1.generateStudentTemplateBuffer)();
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename=student_import_template.xlsx');
        res.send(buffer);
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to generate template' });
    }
});
/**
 * @route   POST /api/students/import
 * @desc    Bulk import students from an Excel file
 */
router.post('/import', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'SUPER_ADMIN'), upload.single('file'), async (req, res) => {
    if (!req.file)
        return res.status(400).json({ error: 'No file uploaded' });
    try {
        const data = await (0, xlsx_utils_1.parseExcelBuffer)(req.file.buffer);
        const schoolId = req.user.schoolId || req.query.schoolId || (await prisma_1.default.school.findFirst())?.id;
        if (!schoolId)
            return res.status(400).json({ error: 'School ID required for student import' });
        const results = {
            created: 0,
            skipped: 0,
            errors: []
        };
        // Pre-fetch classes for this school to map Class Name to classId
        const schoolClasses = await prisma_1.default.schoolClass.findMany({
            where: { schoolId }
        });
        const classMap = new Map(schoolClasses.map(c => [c.name.toLowerCase(), c.id]));
        await prisma_1.default.$transaction(async (tx) => {
            for (const [index, row] of data.entries()) {
                const studentId = row['Student ID']?.toString() || `STU-IMPORT-${Date.now()}-${index}`;
                const name = row['Name']?.toString();
                const email = row['Email']?.toString();
                const phone = row['Phone']?.toString();
                const classNameRaw = row['Class Name']?.toString() || '';
                const gender = row['Gender']?.toString();
                const dobStr = row['DOB (YYYY-MM-DD)']?.toString();
                const address = row['Address']?.toString();
                const guardianName = row['Guardian Name']?.toString();
                if (!name) {
                    results.errors.push(`Row ${index + 2}: Missing student name`);
                    continue;
                }
                let classId = null;
                if (classNameRaw) {
                    classId = classMap.get(classNameRaw.toLowerCase()) || null;
                    if (!classId) {
                        results.errors.push(`Row ${index + 2}: Class "${classNameRaw}" not found in this school`);
                        continue;
                    }
                }
                try {
                    // Check if student with this email or studentId already exists
                    const existing = await tx.student.findFirst({
                        where: {
                            schoolId,
                            OR: [
                                { studentId },
                                ...(email ? [{ email }] : [])
                            ]
                        }
                    });
                    if (existing) {
                        results.errors.push(`Row ${index + 2}: Student with ID ${studentId} or Email ${email} already exists`);
                        continue;
                    }
                    let parsedDob = undefined;
                    if (dobStr) {
                        parsedDob = new Date(dobStr);
                        if (isNaN(parsedDob.getTime())) {
                            parsedDob = undefined;
                            results.errors.push(`Row ${index + 2}: Invalid DOB format, ignored.`);
                        }
                    }
                    await tx.student.create({
                        data: {
                            schoolId,
                            studentId,
                            name,
                            email: email || null,
                            phone: phone || null,
                            classId,
                            gender: gender || null,
                            dob: parsedDob,
                            address: address || null,
                            guardianName: guardianName || null,
                        }
                    });
                    results.created++;
                }
                catch (err) {
                    results.errors.push(`Row ${index + 2}: ${err.message}`);
                }
            }
            if (results.errors.length > 0) {
                const err = new Error('IMPORT_VALIDATION_FAILED');
                err.details = results;
                throw err;
            }
        });
        res.json({
            success: true,
            summary: `Successfully imported ${results.created} students.`,
            details: results
        });
    }
    catch (error) {
        if (error.message === 'IMPORT_VALIDATION_FAILED') {
            return res.status(400).json({ error: 'Student import failed due to validation errors. Entire import was rolled back.', details: error.details });
        }
        console.error('Import error:', error);
        res.status(500).json({ error: error.message || 'Failed to process Excel file' });
    }
});
/**
 * @route   GET /api/students

 * @desc    List students in the current user's school (paginated)
 */
router.get('/', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'SUPER_ADMIN', 'TEACHER', 'BURSAR', 'LIBRARIAN', 'ANCILLARY', 'CLINIC'), async (req, res) => {
    const { page = '1', limit = '50', search = '', leadersOnly = 'false', classId, status, boardingStatus, gender, hostelId } = req.query;
    const schoolId = req.user.schoolId;
    const skip = (parseInt(page) - 1) * parseInt(limit);
    try {
        const whereCondition = {
            schoolId: schoolId
        };
        const andConditions = [];
        if (leadersOnly === 'true') {
            andConditions.push({
                OR: [
                    { leadershipAssignments: { some: { isActive: true } } },
                    { user: { secondaryRoles: { isEmpty: false } } }
                ]
            });
        }
        if (classId)
            whereCondition.classId = classId;
        if (status)
            whereCondition.status = status;
        if (boardingStatus)
            whereCondition.boardingStatus = boardingStatus;
        if (gender)
            whereCondition.gender = gender;
        if (hostelId)
            whereCondition.hostelId = hostelId;
        if (search && search.trim()) {
            const q = search.trim();
            andConditions.push({
                OR: [
                    { studentId: { contains: q, mode: 'insensitive' } },
                    { name: { contains: q, mode: 'insensitive' } },
                    { nationalId: { contains: q, mode: 'insensitive' } },
                    { email: { contains: q, mode: 'insensitive' } },
                    { phone: { contains: q, mode: 'insensitive' } },
                ]
            });
        }
        if (andConditions.length > 0) {
            whereCondition.AND = andConditions;
        }
        const [students, total] = await Promise.all([
            prisma_1.default.student.findMany({
                where: whereCondition,
                include: {
                    class: { select: { id: true, name: true, level: true } },
                    hostel: { select: { id: true, name: true } },
                    house: { select: { id: true, name: true } },
                    fees: { select: { id: true, amount: true, paid: true, dueDate: true, status: true } },
                    leadershipAssignments: {
                        where: { isActive: true },
                        include: { hostel: { select: { id: true, name: true } } }
                    },
                    user: {
                        select: {
                            id: true, name: true, role: true, isLocked: true,
                            avatar: true, secondaryRoles: true, email: true,
                            phone: true, staffId: true, metadata: true,
                            departmentId: true, dept: { select: { id: true, name: true } }
                        }
                    }
                },
                orderBy: { name: 'asc' },
                skip,
                take: parseInt(limit),
            }),
            prisma_1.default.student.count({ where: whereCondition }),
        ]);
        res.json({ students, total, page: parseInt(page), totalPages: Math.ceil(total / parseInt(limit)) });
    }
    catch {
        res.status(500).json({ error: 'Failed to fetch students' });
    }
});
/**
 * @route   GET /api/students/me/dashboard
 * @desc    Get the logged-in student's own dashboard data
 */
router.get('/me/dashboard', auth_1.requireAuth, (0, auth_1.requireRole)('STUDENT'), async (req, res) => {
    try {
        const student = await prisma_1.default.student.findFirst({
            where: { userId: req.user.id, schoolId: req.user.schoolId },
            include: {
                class: true,
                house: { select: { name: true } },
                hostel: { select: { name: true } },
                school: { select: { id: true, name: true, type: true, levels: true, settings: true } },
                user: { select: { avatar: true, name: true } },
                grades: { include: { subject: { select: { id: true, name: true, code: true, credits: true } } } },
                fees: { include: { feeGroup: { select: { name: true } }, lineItems: true, payments: true }, orderBy: { createdAt: 'desc' } },
                attendance: { orderBy: { date: 'desc' }, take: 30 },
            },
        });
        if (!student)
            return res.status(404).json({ error: 'Student record not found' });
        const isTertiary = (0, academicMode_1.isTertiarySchool)(student.school);
        const releaseConfig = (0, academicMode_1.getAcademicReleaseConfig)(student.school?.settings);
        const publishedStudentReports = await prisma_1.default.academicReport.findMany({
            where: {
                schoolId: student.schoolId,
                OR: [{ studentId: student.id }, { studentId: req.user.id }],
                publishedStudent: true
            },
            select: { term: true, year: true }
        });
        const releasedPeriods = new Set(publishedStudentReports.map(r => `${String(r.term).trim()}::${String(r.year).trim()}`));
        // Compute stats strictly from released/visible grades
        const attendance = student.attendance || [];
        const rawGrades = student.grades || [];
        const grades = rawGrades.filter((g) => (0, academicMode_1.evaluateMarksVisibility)({
            isTertiary,
            config: releaseConfig,
            classId: student.classId,
            subjectId: g.subjectId,
            term: g.term,
            year: g.year,
            hasPublishedReportSnapshot: releasedPeriods.has(`${String(g.term).trim()}::${String(g.year).trim()}`)
        }).visible);
        const fees = (0, fees_1.buildConsolidatedStudentInvoices)(student.fees || []);
        const present = attendance.filter((a) => ['present', 'late'].includes(a.status)).length;
        const attendanceRate = attendance.length ? Math.round((present / attendance.length) * 100) : 0;
        const avgScore = grades.length
            ? Math.round(grades.reduce((sum, g) => sum + g.score, 0) / grades.length)
            : 0;
        const totalFees = fees.reduce((s, f) => s + f.amount, 0);
        const paidFees = fees.reduce((s, f) => s + f.paid, 0);
        const feeBalance = totalFees - paidFees;
        const announcements = await prisma_1.default.announcement.findMany({
            where: { schoolId: student.schoolId, targetRole: { in: ['ALL', 'STUDENT'] } },
            orderBy: { publishedAt: 'desc' },
            take: 5,
        });
        const assignments = await prisma_1.default.assignment.findMany({
            where: {
                classId: student.classId,
                schoolId: student.schoolId,
                isAccepting: true
            },
            include: {
                subject: { select: { name: true } },
                submissions: { where: { studentId: student.id } }
            },
            orderBy: { dueDate: 'asc' },
            take: 5,
        });
        // Only fetch timetable if student is assigned to a class
        let timetable = [];
        if (student.classId) {
            timetable = await prisma_1.default.timetableSlot.findMany({
                where: { classId: student.classId, schoolId: student.schoolId },
                include: { subject: { select: { name: true } } },
                orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
            });
        }
        res.json({
            student: {
                id: student.id,
                name: student.name,
                studentId: student.studentId,
                avatar: student.user?.avatar || null,
                boardingStatus: student.boardingStatus || 'Day Scholar',
                house: student.house?.name || null,
                hostel: student.hostel?.name || null,
                class: student.class,
                attendance: student.attendance || []
            },
            stats: {
                attendanceRate,
                avgScore,
                feeBalance,
                pendingAssignments: assignments.filter((a) => a.dueDate && new Date(a.dueDate) > new Date()).length
            },
            grades,
            isTertiary,
            fees,
            attendance: student.attendance || [],
            timetable,
            assignments,
            announcements,
        });
    }
    catch (e) {
        console.error('Student Dashboard Fetch Error:', e);
        res.status(500).json({ error: 'Failed to fetch dashboard data' });
    }
});
/**
 * @route   GET /api/students/me/research
 * @desc    Get postgraduate research details for the logged-in student
 */
router.get('/me/research', auth_1.requireAuth, (0, auth_1.requireRole)('STUDENT'), async (req, res) => {
    try {
        const student = await prisma_1.default.student.findFirst({
            where: { userId: req.user.id, schoolId: req.user.schoolId },
            include: {
                supervisors: {
                    include: {
                        teacher: {
                            include: { user: { select: { name: true } } }
                        }
                    }
                },
                progressReports: {
                    orderBy: { submittedAt: 'desc' }
                },
                extensionRequests: {
                    orderBy: { createdAt: 'desc' }
                }
            }
        });
        if (!student)
            return res.status(404).json({ error: 'Student record not found' });
        res.json({
            student: {
                researchTitle: student.researchTitle,
                programLevel: student.programLevel,
                studyMode: student.studyMode,
                startDate: student.startDate,
                maxCompletionDate: student.maxCompletionDate,
                extensionMonths: student.extensionMonths
            },
            supervisors: student.supervisors,
            progressReports: student.progressReports,
            extensions: student.extensionRequests
        });
    }
    catch (error) {
        console.error('Research data error:', error);
        res.status(500).json({ error: 'Failed to fetch research details' });
    }
});
/**
 * @route   GET /api/students/me/portfolio
 * @desc    Aggregate all student records and reports for the logged-in user (Cross-School History)
 */
router.get('/me/portfolio', auth_1.requireAuth, async (req, res) => {
    try {
        const userId = req.user.id;
        const [enrollments, reports, transferRequests] = await Promise.all([
            // 1. All student records for this user (past and present)
            prisma_1.default.student.findMany({
                where: { userId },
                include: {
                    school: { select: { name: true, code: true, branding: true } },
                    class: { select: { name: true } }
                },
                orderBy: { enrollmentDate: 'desc' }
            }),
            // 2. All academic reports for this user (globally)
            prisma_1.default.academicReport.findMany({
                where: { studentId: userId },
                orderBy: { createdAt: 'desc' }
            }),
            // 3. Relevant transfer requests
            prisma_1.default.transferAuthorization.findMany({
                where: { studentUserId: userId },
                include: {
                    originSchool: { select: { name: true } },
                    targetSchool: { select: { name: true } }
                },
                orderBy: { createdAt: 'desc' }
            })
        ]);
        res.json({
            enrollments: enrollments.map(e => ({
                school: e.school,
                studentId: e.studentId,
                class: e.class?.name || 'Graduated/Inactive',
                status: e.status,
                enrollmentDate: e.enrollmentDate
            })),
            reports,
            transferRequests
        });
    }
    catch (error) {
        console.error('[Portfolio] Aggregation failed:', error);
        res.status(500).json({ error: 'Failed to fetch academic history portfolio' });
    }
});
/**
 * @route   GET /api/students/assignments
 * @desc    [STUDENT] List assignments for the student's class
 */
router.get('/assignments', auth_1.requireAuth, (0, auth_1.requireRole)('STUDENT'), async (req, res) => {
    const userId = req.user.id;
    try {
        const schoolId = req.user.schoolId;
        const student = await prisma_1.default.student.findFirst({
            where: { userId, schoolId },
            select: { id: true, classId: true }
        });
        if (!student || !student.classId)
            return res.json([]);
        const assignments = await prisma_1.default.assignment.findMany({
            where: {
                classId: student.classId,
                schoolId
            },
            include: {
                subject: { select: { id: true, name: true } },
                teacher: { select: { user: { select: { name: true } } } }
            },
            orderBy: { dueDate: 'asc' }
        });
        const studentRecord = student;
        // Filter assignments and attach student submission (with unreleased grades protected)
        const validAssignments = [];
        for (const a of assignments) {
            const meta = a.attachments || {};
            // Exclude draft assignments
            if (meta.status === 'draft')
                continue;
            // Check student-specific targeting
            if (meta.targetType === 'student' && Array.isArray(meta.targetStudentIds) && meta.targetStudentIds.length > 0) {
                if (!meta.targetStudentIds.includes(studentRecord.id))
                    continue;
            }
            const submission = await prisma_1.default.assignmentSubmission.findFirst({
                where: {
                    assignmentId: a.id,
                    studentId: studentRecord.id,
                    schoolId
                }
            });
            const gradesReleased = meta.gradesReleased === true;
            let safeSubmission = null;
            if (submission) {
                const subData = submission.attachments || {};
                const subFiles = Array.isArray(subData) ? subData : (subData.files || []);
                const submissionText = subData.submissionText || null;
                const history = subData.history || [];
                safeSubmission = {
                    ...submission,
                    attachments: subFiles,
                    submissionText,
                    submissionHistory: history,
                    // Conceal grade and feedback until explicit release by teacher
                    grade: gradesReleased ? submission.grade : null,
                    feedback: gradesReleased ? submission.feedback : null,
                    gradesReleased,
                    status: gradesReleased ? submission.status : (submission.status === 'GRADED' ? 'SUBMITTED' : submission.status)
                };
            }
            const files = meta.files || (Array.isArray(a.attachments) ? a.attachments : []);
            validAssignments.push({
                ...a,
                type: meta.type || (a.category ? a.category.toLowerCase() : 'homework'),
                status: meta.status || (a.isAccepting ? 'published' : 'closed'),
                allowResubmission: meta.allowResubmission ?? true,
                latePenaltyPercent: meta.latePenaltyPercent ?? 0,
                targetType: meta.targetType || 'class',
                gradesReleased,
                files,
                submissions: safeSubmission ? [safeSubmission] : []
            });
        }
        res.json(validAssignments);
    }
    catch (error) {
        console.error('Fetch student assignments error:', error);
        res.status(500).json({ error: 'Failed to fetch assignments' });
    }
});
/**
 * @route   GET /api/students/my-children
 * @desc    [PARENT] Get all students linked to the logged-in parent
 */
router.get('/my-children', auth_1.requireAuth, (0, auth_1.requireRole)('PARENT'), async (req, res) => {
    try {
        const parentLinks = await prisma_1.default.parentStudent.findMany({
            where: {
                parent: { userId: req.user.id }
            },
            include: {
                student: {
                    select: {
                        id: true,
                        name: true,
                        studentId: true,
                        class: { select: { id: true, name: true } }
                    }
                }
            }
        });
        const students = parentLinks.map(link => link.student);
        res.json(students);
    }
    catch (error) {
        console.error('Error fetching parent children:', error);
        res.status(500).json({ error: 'Failed to fetch linked students' });
    }
});
/**
 * @route   GET /api/students/:id
 * @desc    Get a single student's full profile including grades, fees, attendance summary
 */
router.get('/:id', auth_1.requireAuth, async (req, res) => {
    const { id } = req.params;
    const user = req.user;
    // Ownership check for students
    if (user.role === 'STUDENT') {
        // A student can only view their own record by student.userId
        const student = await prisma_1.default.student.findFirst({
            where: { id: String(id), schoolId: user.schoolId }
        });
        if (!student || student.userId !== user.id) {
            return res.status(403).json({ error: 'Access denied: You can only view your own records' });
        }
    }
    try {
        const student = await prisma_1.default.student.findFirst({
            where: { id: String(id), schoolId: req.user.schoolId },
            include: {
                user: true,
                class: true,
                house: true,
                club: true,
                hostel: true,
                room: true,
                healthProfile: true,
                grades: { include: { subject: { select: { name: true, code: true } } }, orderBy: { createdAt: 'desc' } },
                fees: { include: { feeGroup: { select: { name: true } }, lineItems: true, payments: true }, orderBy: { createdAt: 'desc' } },
                attendance: { orderBy: { date: 'desc' }, take: 30 },
                bookLoans: { include: { book: { select: { title: true, author: true } } }, orderBy: { borrowedAt: 'desc' } },
                parents: { include: { parent: { include: { user: true } } } },
            },
        });
        if (!student)
            return res.status(404).json({ error: 'Student not found' });
        // Calculate attendance rate
        const attendance = student.attendance || [];
        const total = attendance.length;
        const present = attendance.filter((a) => a.status === 'present' || a.status === 'late').length;
        const attendanceRate = total ? Math.round((present / total) * 100) : 0;
        const consolidatedFees = (0, fees_1.buildConsolidatedStudentInvoices)(student.fees || []);
        res.json({ ...student, fees: consolidatedFees, attendanceRate });
    }
    catch {
        res.status(500).json({ error: 'Failed to fetch student' });
    }
});
/**
 * @route   POST /api/students
 * @desc    Create a new student record (SCHOOL_ADMIN only)
 */
router.post('/', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN'), (0, validation_1.validate)(student_schema_1.CreateStudentSchema), async (req, res) => {
    const { studentId, name, email, phone, dob, gender, address, classId } = req.body;
    const schoolId = req.user.schoolId;
    try {
        // Check if email already exists
        const existingUser = await prisma_1.default.user.findFirst({ where: { email: email?.trim().toLowerCase() } });
        if (existingUser) {
            return res.status(400).json({ error: 'This email is already registered to another account. Please use a unique email.' });
        }
        const randomPassword = crypto_1.default.randomBytes(8).toString('hex');
        const hashedPassword = await bcryptjs_1.default.hash(randomPassword, 10);
        const result = await prisma_1.default.$transaction(async (tx) => {
            // 1. Generate sequential ID if not provided
            const generatedId = await (0, id_generator_1.generateSequentialId)(schoolId, 'STUDENT', tx);
            const studentEmail = email?.trim().toLowerCase() || `${generatedId.toLowerCase()}@school.com`;
            // 2. Create User account
            const user = await tx.user.create({
                data: {
                    email: studentEmail,
                    password: hashedPassword,
                    name,
                    role: 'STUDENT',
                    phone,
                    staffId: studentId || generatedId, // <-- preserve sequential ID on user
                    schoolId,
                    mustChangePassword: true
                }
            });
            // 3. Create Student record linked to User
            const student = await tx.student.create({
                data: {
                    studentId: studentId || generatedId,
                    name,
                    email: studentEmail,
                    phone,
                    dob: dob ? new Date(dob) : undefined,
                    gender,
                    address,
                    classId,
                    userId: user.id,
                    schoolId
                }
            });
            return student;
        });
        res.status(201).json(result);
    }
    catch (error) {
        console.error('Student creation failed:', error);
        res.status(500).json({ error: 'Failed to create student and user account.' });
    }
});
/**
 * @route   PATCH /api/students/:id
 * @desc    Update a student record
 */
router.patch('/:id', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'TEACHER'), (0, validation_1.validate)(student_schema_1.UpdateStudentSchema), async (req, res) => {
    const { id } = req.params;
    const { name, email, phone, dob, gender, address, classId, status, part, standing } = req.body;
    try {
        const student = await prisma_1.default.student.update({
            where: { id: String(id), schoolId: req.user.schoolId },
            data: {
                name,
                email,
                phone,
                dob: dob ? new Date(dob) : undefined,
                gender,
                address,
                classId,
                status,
                part: part ? parseInt(part) : undefined,
                standing
            },
        });
        res.json(student);
    }
    catch {
        res.status(500).json({ error: 'Failed to update student' });
    }
});
/**
 * @route   POST /api/students/:id/calculate-standing
 * @desc    [ADMIN/TEACHER] Automated standing calculation based on NUST regs
 */
router.post('/:id/calculate-standing', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'TEACHER'), (0, validation_1.validate)(student_schema_1.GenerateReportSchema), async (req, res) => {
    const { id } = req.params;
    const { term, year } = req.body;
    try {
        const student = await prisma_1.default.student.findFirst({
            where: { id: String(id), schoolId: req.user.schoolId },
            include: {
                grades: { where: { term: String(term), year: parseInt(year) } },
                class: true
            }
        });
        if (!student)
            return res.status(404).json({ error: 'Student not found' });
        const totalModules = student.grades.length;
        if (totalModules === 0)
            return res.json({ standing: student.standing, message: 'No grades found for this period' });
        const passedModules = student.grades.filter(g => g.score >= 50).length;
        const failedModules = totalModules - passedModules;
        const failRate = (failedModules / totalModules) * 100;
        const aggregate = student.grades.reduce((sum, g) => sum + g.score, 0) / totalModules;
        let standing = 'Normal';
        let reasons = [];
        // NUST Regulation logic (matching academic.ts)
        if (passedModules / totalModules < 0.25)
            standing = 'Withdraw';
        else if (failRate > 50 || aggregate < 35)
            standing = 'Discontinue';
        else if (failRate > 25)
            standing = 'Repeat';
        else if (failedModules > 0)
            standing = 'Carry Over';
        const updated = await prisma_1.default.student.update({
            where: { id: student.id, schoolId: req.user.schoolId },
            data: { standing }
        });
        res.json(updated);
    }
    catch (error) {
        res.status(500).json({ error: 'Standing calculation failed' });
    }
});
/**
 * @route   DELETE /api/students/:id
 * @desc    Permanently delete a student record
 */
router.delete('/:id', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN'), async (req, res) => {
    const { id } = req.params;
    try {
        await prisma_1.default.student.deleteMany({
            where: { id: String(id), schoolId: req.user.schoolId },
        });
        res.json({ message: 'Student deleted successfully' });
    }
    catch {
        res.status(500).json({ error: 'Failed to delete student' });
    }
});
/**
 * @route   POST /api/students/:id/reset-password
 * @desc    Reset a student's password to "Password"
 */
router.post('/:id/reset-password', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN'), async (req, res) => {
    const { id } = req.params;
    try {
        const student = await prisma_1.default.student.findFirst({
            where: { id: String(id), schoolId: req.user.schoolId },
            select: { email: true, userId: true }
        });
        if (!student || !student.userId) {
            return res.status(404).json({ error: 'Student user record not found' });
        }
        // Update the corresponding User record
        const randomPassword = crypto_1.default.randomBytes(8).toString('hex');
        const hashedPassword = await bcryptjs_1.default.hash(randomPassword, 10);
        await prisma_1.default.user.update({
            where: { id: student.userId },
            data: {
                password: hashedPassword,
                mustChangePassword: true,
                passwordLastChanged: new Date()
            }
        });
        res.json({ message: 'Password has been reset to the system default successfully' });
    }
    catch {
        res.status(500).json({ error: 'Failed to reset password' });
    }
});
// Moved /assignments above /:id to prevent shadowing
/**
 * @route   POST /api/students/assignments/:id/start
 * @desc    [STUDENT] Mark an assignment as started (starts the timer for timed quizzes)
 */
router.post('/assignments/:id/start', auth_1.requireAuth, (0, auth_1.requireRole)('STUDENT'), async (req, res) => {
    const id = req.params.id;
    const userId = req.user.id;
    try {
        const student = await prisma_1.default.student.findFirst({ where: { userId } });
        if (!student)
            return res.status(404).json({ error: 'Student record not found' });
        // Initial check: is it already started?
        let submission = await prisma_1.default.assignmentSubmission.findFirst({
            where: {
                assignmentId: id,
                studentId: student.id,
                schoolId: req.user.schoolId
            }
        });
        if (!submission) {
            submission = await prisma_1.default.assignmentSubmission.create({
                data: {
                    assignmentId: id,
                    studentId: student.id,
                    schoolId: req.user.schoolId,
                    startedAt: new Date(),
                    status: 'IN_PROGRESS'
                }
            });
        }
        else if (!submission.startedAt) {
            submission = await prisma_1.default.assignmentSubmission.update({
                where: {
                    id: submission.id,
                    schoolId: req.user.schoolId
                },
                data: { startedAt: new Date(), status: 'IN_PROGRESS' }
            });
        }
        res.json(submission);
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to start assignment' });
    }
});
/**
 * @route   POST /api/students/assignments/:id/submit
 * @desc    [STUDENT] Submit work for an assignment (Supports files or Quiz answers)
 */
router.post('/assignments/:id/submit', auth_1.requireAuth, (0, auth_1.requireRole)('STUDENT'), rate_limit_1.uploadLimiter, upload_1.submissionUpload.array('files', 10), (0, validation_1.validate)(student_schema_1.SubmitAssignmentSchema), async (req, res) => {
    const id = req.params.id;
    const userId = req.user.id;
    // Handle multiple file storage
    const files = req.files;
    const uploadPath = req.uploadCategoryPath || 'global/submissions';
    const attachments = files ? files.map(f => ({
        name: f.originalname,
        url: `${uploadPath}/${f.filename}`.replace(/\\/g, '/')
    })) : [];
    try {
        const student = await prisma_1.default.student.findFirst({ where: { userId } });
        if (!student)
            return res.status(404).json({ error: 'Student record not found' });
        const assignment = await prisma_1.default.assignment.findFirst({
            where: { id, schoolId: req.user.schoolId },
            include: { class: true }
        });
        if (!assignment)
            return res.status(404).json({ error: 'Assignment not found' });
        const meta = assignment.attachments || {};
        // 1. Check if submissions are manually closed
        if (!assignment.isAccepting || meta.status === 'closed') {
            return res.status(403).json({ error: 'This assignment is no longer accepting submissions.' });
        }
        // 2. Check hard deadline
        const now = new Date();
        const isLate = assignment.dueDate ? now > new Date(assignment.dueDate) : false;
        if (isLate && !assignment.allowLate) {
            return res.status(403).json({ error: 'The deadline has passed and late submissions are disabled.' });
        }
        // 3. Check Resubmission Policy and preserve Version History
        const existingSubmission = await prisma_1.default.assignmentSubmission.findFirst({
            where: { assignmentId: id, studentId: student.id, schoolId: req.user.schoolId }
        });
        if (existingSubmission) {
            const allowResubmission = meta.allowResubmission ?? true;
            if (!allowResubmission) {
                return res.status(403).json({ error: 'Resubmissions are not permitted for this assignment.' });
            }
        }
        // Ensure non-quiz submission has at least text or a file
        if (!assignment.questions && attachments.length === 0 && !(req.body.submissionText && req.body.submissionText.trim()) && !(req.body.notes && req.body.notes.trim())) {
            return res.status(400).json({ error: 'Please enter your response text or attach at least one file.' });
        }
        // 4. Automated Quiz Grading (if quiz)
        let autoScore = null;
        let quizAnswers = null;
        if (assignment.questions && req.body.answers) {
            quizAnswers = typeof req.body.answers === 'string' ? JSON.parse(req.body.answers) : req.body.answers;
            const questions = assignment.questions;
            let totalPoints = 0;
            let earnedPoints = 0;
            questions.forEach(q => {
                totalPoints += q.points || 0;
                const studentAns = quizAnswers[q.id];
                if (studentAns === q.answer) {
                    earnedPoints += q.points || 0;
                }
            });
            autoScore = totalPoints > 0 ? (earnedPoints / totalPoints) * 100 : 0;
        }
        // 5. Version History Preservation
        const priorMeta = existingSubmission ? (existingSubmission.attachments || {}) : {};
        const priorHistory = Array.isArray(priorMeta.history) ? priorMeta.history : [];
        if (existingSubmission) {
            priorHistory.push({
                version: priorHistory.length + 1,
                submittedAt: existingSubmission.submittedAt,
                files: priorMeta.files || (Array.isArray(existingSubmission.attachments) ? existingSubmission.attachments : []),
                submissionText: priorMeta.submissionText || null,
                grade: existingSubmission.grade,
                feedback: existingSubmission.feedback,
                status: existingSubmission.status
            });
        }
        const submissionPayload = {
            files: attachments,
            submissionText: req.body.submissionText || req.body.notes || null,
            answers: quizAnswers,
            history: priorHistory,
            isResubmission: !!existingSubmission
        };
        const submission = await prisma_1.default.assignmentSubmission.upsert({
            where: {
                assignmentId_studentId: { assignmentId: id, studentId: student.id },
                schoolId: req.user.schoolId
            },
            update: {
                attachments: submissionPayload,
                submittedAt: now,
                status: isLate ? 'LATE' : 'SUBMITTED',
                autoScore: autoScore,
                // Reset grade for new review on student resubmission
                grade: null,
                feedback: null,
                gradedAt: null
            },
            create: {
                assignmentId: id,
                studentId: student.id,
                schoolId: req.user.schoolId,
                attachments: submissionPayload,
                submittedAt: now,
                status: isLate ? 'LATE' : 'SUBMITTED',
                autoScore: autoScore
            }
        });
        res.json({
            ...submission,
            attachments: attachments,
            submissionText: submissionPayload.submissionText,
            submissionHistory: priorHistory,
            isResubmission: !!existingSubmission
        });
    }
    catch (error) {
        console.error('Submission error:', error);
        res.status(500).json({ error: 'Failed to submit assignment' });
    }
});
/**
 * @route   GET /api/students/me/books
 * @desc    [STUDENT] List books currently issued to the student
 */
router.get('/me/books', auth_1.requireAuth, (0, auth_1.requireRole)('STUDENT'), async (req, res) => {
    const userId = req.user.id;
    try {
        const student = await prisma_1.default.student.findFirst({ where: { userId } });
        if (!student)
            return res.status(404).json({ error: 'Student record not found' });
        const loans = await prisma_1.default.bookLoan.findMany({
            where: {
                studentId: student.id,
                schoolId: req.user.schoolId,
                status: { in: ['borrowed', 'overdue'] }
            },
            include: {
                book: {
                    select: {
                        title: true,
                        author: true,
                        isbn: true,
                        category: true,
                        coverUrl: true
                    }
                }
            },
            orderBy: { dueDate: 'asc' }
        });
        res.json(loans);
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to fetch issued books' });
    }
});
/**
 * @route   GET /api/students/by-class/:classId
 * @desc    [SCHOOL_ADMIN/TEACHER] Get students for a specific class for migration
 */
router.get('/by-class/:classId', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'SUPER_ADMIN', 'TEACHER', 'BURSAR', 'ANCILLARY', 'CLINIC'), async (req, res) => {
    try {
        const enrichedStudents = await migration_service_1.MigrationService.getClassRegistrySummary(req.user.schoolId, req.params.classId);
        res.json(enrichedStudents);
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to fetch students for class' });
    }
});
/**
 * @route   POST /api/students/migrate
 * @desc    [SCHOOL_ADMIN] Bulk migrate students to a new class/year
 */
router.post('/migrate', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'BURSAR'), (0, validation_1.validate)(student_schema_1.BulkClassAssignmentSchema), async (req, res) => {
    const { studentIds, targetClassId, targetPart } = req.body;
    const schoolId = req.user.schoolId;
    try {
        const result = await prisma_1.default.$transaction(async (tx) => {
            const targetClass = await tx.schoolClass.findFirst({
                where: { id: targetClassId }
            });
            const targetClassName = targetClass ? targetClass.name : 'Unknown Class';
            const students = await tx.student.findMany({
                where: { id: { in: studentIds }, schoolId },
                include: { class: true }
            });
            for (const student of students) {
                let history = student.academicHistory;
                if (!history || typeof history !== 'object') {
                    history = { migrations: [] };
                }
                else if (Array.isArray(history)) {
                    history = { previousGrades: history, migrations: [] };
                }
                else if (!history.migrations) {
                    history.migrations = [];
                }
                history.migrations.push({
                    date: new Date().toISOString(),
                    fromClassId: student.classId || null,
                    fromClassName: student.class?.name || 'Unassigned',
                    fromPart: student.part,
                    toClassId: targetClassId,
                    toClassName: targetClassName,
                    toPart: targetPart ? parseInt(targetPart) : 1,
                    migratedBy: req.user.email || 'Admin'
                });
                await tx.student.update({
                    where: { id: student.id },
                    data: {
                        classId: targetClassId,
                        part: targetPart ? parseInt(targetPart) : undefined,
                        status: 'Enrolled',
                        academicHistory: history
                    }
                });
            }
            return { count: students.length };
        });
        res.json({ success: true, count: result.count });
    }
    catch (error) {
        res.status(500).json({ error: 'Migration failed: ' + error.message });
    }
});
/**
 * @route   POST /api/students/migration-wizard
 * @desc    [SCHOOL_ADMIN, BURSAR] Comprehensive Class Migration Wizard
 *          Supports PROMOTE / REPEAT / GRADUATE (with Alumni conversion),
 *          Fee Balance Carry-Over, Boarding Allocation Reset, and In-Place Updates (Zero Duplicate Records).
 */
router.post('/migration-wizard', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'BURSAR'), (0, validation_1.validate)(student_schema_1.ClassMigrationWizardSchema), async (req, res) => {
    try {
        const result = await migration_service_1.MigrationService.executeMigrationWizard({
            schoolId: req.user.schoolId,
            migratedByEmail: req.user.email || 'Admin',
            sourceClassId: req.body.sourceClassId,
            targetAcademicYear: req.body.targetAcademicYear,
            targetTerm: req.body.targetTerm,
            decisions: req.body.decisions,
            options: req.body.options
        });
        res.json({ success: true, ...result });
    }
    catch (error) {
        console.error('Migration Wizard error:', error);
        res.status(400).json({ error: error.message || 'Class migration wizard failed' });
    }
});
/**
 * @route   POST /api/students/bulk-migrate
 * @desc    [SCHOOL_ADMIN] Bulk migrate students based on class-to-class mapping
 */
router.post('/bulk-migrate', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'BURSAR'), (0, validation_1.validate)(student_schema_1.AutoPromoteSchema), async (req, res) => {
    const { mappings } = req.body; // mappings: Array of { sourceClassId: string, targetClassId: string, targetPart: number }
    const schoolId = req.user.schoolId;
    if (!Array.isArray(mappings) || mappings.length === 0) {
        return res.status(400).json({ error: 'Invalid mappings provided' });
    }
    try {
        const result = await prisma_1.default.$transaction(async (tx) => {
            let totalCount = 0;
            // Fetch snapshot of students before any migrations to prevent cascading promotions
            const sourceClassIds = mappings.map((m) => m.sourceClassId).filter(Boolean);
            const targetClassIds = mappings.map((m) => m.targetClassId).filter(Boolean);
            const allSourceStudents = await tx.student.findMany({
                where: { classId: { in: sourceClassIds }, schoolId }
            });
            const classes = await tx.schoolClass.findMany({
                where: { id: { in: [...sourceClassIds, ...targetClassIds] } }
            });
            const classMap = new Map(classes.map(c => [c.id, c]));
            for (const m of mappings) {
                if (!m.sourceClassId || !m.targetClassId)
                    continue;
                const sourceClass = classMap.get(m.sourceClassId);
                const targetClass = classMap.get(m.targetClassId);
                if (!targetClass)
                    continue;
                const sourceClassName = sourceClass ? sourceClass.name : 'Unknown Class';
                const targetClassName = targetClass.name;
                // Only process students who originally belonged to this class before any updates
                const students = allSourceStudents.filter(s => s.classId === m.sourceClassId);
                for (const student of students) {
                    let history = student.academicHistory;
                    if (!history || typeof history !== 'object') {
                        history = { migrations: [] };
                    }
                    else if (Array.isArray(history)) {
                        history = { previousGrades: history, migrations: [] };
                    }
                    else if (!history.migrations) {
                        history.migrations = [];
                    }
                    const currentYear = new Date().getFullYear();
                    const targetPart = m.targetPart ? parseInt(m.targetPart) : 1;
                    // Idempotency check: Skip if already migrated to this target class this year
                    const alreadyMigrated = history.migrations.some((mig) => mig.toClassId === m.targetClassId &&
                        new Date(mig.date).getFullYear() === currentYear);
                    if (alreadyMigrated) {
                        continue;
                    }
                    history.migrations.push({
                        date: new Date().toISOString(),
                        fromClassId: m.sourceClassId,
                        fromClassName: sourceClassName,
                        fromPart: student.part,
                        toClassId: m.targetClassId,
                        toClassName: targetClassName,
                        toPart: targetPart,
                        migratedBy: req.user.email || 'Admin'
                    });
                    // Fee rollover: close out previous year's ledger
                    const oldFees = await tx.fee.findMany({
                        where: {
                            studentId: student.id,
                            status: { notIn: ['paid', 'carried_forward'] }
                        }
                    });
                    let totalOutstanding = 0;
                    for (const fee of oldFees) {
                        totalOutstanding += (fee.amount - fee.paid - fee.discount);
                    }
                    if (totalOutstanding > 0) {
                        // Close old fees
                        await tx.fee.updateMany({
                            where: {
                                studentId: student.id,
                                status: { notIn: ['paid', 'carried_forward'] }
                            },
                            data: {
                                status: 'carried_forward'
                            }
                        });
                        // Create carried forward balance for new year
                        await tx.fee.create({
                            data: {
                                studentId: student.id,
                                schoolId: req.user.schoolId,
                                term: '1',
                                year: currentYear,
                                amount: totalOutstanding,
                                paid: 0,
                                discount: 0,
                                dueDate: new Date(currentYear, 8, 1), // e.g. Sept 1st
                                status: 'unpaid',
                                description: `Previous Year Balance Carried Forward (${currentYear - 1})`,
                                isLedger: true
                            }
                        });
                    }
                    await tx.student.update({
                        where: { id: student.id },
                        data: {
                            classId: m.targetClassId,
                            part: targetPart,
                            status: 'Enrolled',
                            academicHistory: history
                        }
                    });
                    totalCount++;
                }
            }
            return totalCount;
        });
        res.json({ success: true, count: result });
    }
    catch (error) {
        res.status(500).json({ error: 'Bulk migration failed: ' + error.message });
    }
});
exports.default = router;
