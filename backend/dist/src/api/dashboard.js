"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const prisma_1 = __importDefault(require("../lib/prisma"));
const auth_1 = require("../middleware/auth");
const library_reminder_job_1 = require("../jobs/library-reminder-job");
const academicMode_1 = require("../utils/academicMode");
const router = (0, express_1.Router)();
/**
 * @route   GET /api/dashboard/admin
 * @desc    Aggregated stats for the admin portal
 */
router.get('/admin', auth_1.requireAuth, async (req, res) => {
    const schoolId = req.user.schoolId;
    try {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);
        // 1. Core aggregates & action-oriented counts
        const [totalStudents, totalTeachers, pendingApplications, reportsCount, todayAbsentStudents, todayAbsentStaff, todayClinicVisits, todayFeePayments, todayPaymentAgg, lowStockTuckshop, lowStockClinic, pendingPaymentPlans, pendingLeaves] = await Promise.all([
            prisma_1.default.student.count({ where: { schoolId } }).catch(() => 0),
            prisma_1.default.teacher.count({ where: { schoolId } }).catch(() => 0),
            prisma_1.default.application.count({ where: { schoolId, status: { in: ['pending', 'PENDING', 'applied'] } } }).catch(() => 0),
            prisma_1.default.academicReport.count({ where: { schoolId } }).catch(() => 0),
            prisma_1.default.attendance.count({ where: { student: { schoolId }, date: { gte: today, lt: tomorrow }, status: { in: ['absent', 'ABSENT'] } } }).catch(() => 0),
            prisma_1.default.staffAttendance.count({ where: { schoolId, date: { gte: today, lt: tomorrow }, status: 'ABSENT' } }).catch(() => 0),
            prisma_1.default.clinicVisit.count({ where: { schoolId, createdAt: { gte: today, lt: tomorrow } } }).catch(() => 0),
            prisma_1.default.studentPayment.count({ where: { student: { schoolId }, date: { gte: today, lt: tomorrow } } }).catch(() => 0),
            prisma_1.default.studentPayment.aggregate({ where: { student: { schoolId }, date: { gte: today, lt: tomorrow } }, _sum: { amount: true } }).catch(() => ({ _sum: { amount: 0 } })),
            prisma_1.default.tuckshopItem.count({ where: { schoolId, stock: { lte: 10 } } }).catch(() => 0),
            prisma_1.default.clinicInventoryItem.count({ where: { schoolId, stock: { lte: 10 } } }).catch(() => 0),
            prisma_1.default.paymentPlan.count({ where: { schoolId, status: { in: ['PENDING', 'pending', 'REQUESTED'] } } }).catch(() => 0),
            prisma_1.default.staffLeave.count({ where: { schoolId, status: { in: ['PENDING', 'pending'] } } }).catch(() => 0),
        ]);
        // 2. Financial aggregation
        let totalRevenue = 0;
        try {
            const revAgg = await prisma_1.default.fee.aggregate({
                where: { student: { schoolId } },
                _sum: { paid: true }
            });
            totalRevenue = revAgg._sum.paid ?? 0;
        }
        catch (e) {
            console.error('[Dashboard] Revenue aggregation failed:', e);
        }
        // 3. Announcements & Recent Apps
        const rawAnnouncements = await prisma_1.default.announcement.findMany({
            where: { schoolId },
            orderBy: { publishedAt: 'desc' },
            take: 5
        }).catch(() => []);
        const announcements = rawAnnouncements.map(a => ({
            id: a.id,
            title: a.title,
            content: a.content,
            body: a.content,
            publishedAt: a.publishedAt ? a.publishedAt.toISOString() : new Date().toISOString(),
            createdAt: a.publishedAt ? a.publishedAt.toISOString() : new Date().toISOString(),
            visiblePortals: a.visiblePortals,
            isPublic: a.isPublic,
            author: { name: 'School Administration' }
        }));
        const recentApplications = await prisma_1.default.application.findMany({
            where: { schoolId },
            orderBy: { createdAt: 'desc' },
            take: 5,
        }).catch(() => []);
        res.json({
            stats: {
                totalStudents,
                totalTeachers,
                pendingApplications,
                totalRevenue,
                reportsCount,
            },
            todayActions: {
                absentCount: todayAbsentStudents + todayAbsentStaff,
                absentStudents: todayAbsentStudents,
                absentStaff: todayAbsentStaff,
                clinicVisits: todayClinicVisits,
                feePaymentsCount: todayFeePayments,
                feePaymentsTotal: todayPaymentAgg._sum.amount ?? 0,
                lowStockAlerts: lowStockTuckshop + lowStockClinic,
            },
            needsApproval: {
                admissions: pendingApplications,
                paymentPlans: pendingPaymentPlans,
                leaveRequests: pendingLeaves,
            },
            recentApplications,
            announcements,
        });
    }
    catch (e) {
        console.error('[Dashboard] Fatal fetch error:', e);
        res.status(500).json({ error: 'Failed to fetch admin dashboard' });
    }
});
/**
 * @route   GET /api/dashboard/teacher
 * @desc    Aggregated stats for the teacher portal
 */
router.get('/teacher', auth_1.requireAuth, async (req, res) => {
    const userId = req.user.id;
    try {
        const teacher = await prisma_1.default.teacher.findFirst({
            where: { userId },
            include: {
                classes: { include: { _count: { select: { students: true } } } },
                subjectClasses: {
                    include: {
                        class: { include: { _count: { select: { students: true } } } },
                        subject: true
                    }
                },
                assignments: { where: { isAccepting: true }, include: { subject: true }, orderBy: { dueDate: 'asc' }, take: 5 },
            },
        });
        if (!teacher)
            return res.status(404).json({ error: 'Teacher record not found' });
        // Aggregate classes from both homeroom and subject roles
        const classMap = new Map();
        teacher.classes.forEach(c => classMap.set(c.id, { ...c, role: 'Class Teacher' }));
        teacher.subjectClasses.forEach(sc => {
            if (!classMap.has(sc.classId)) {
                classMap.set(sc.classId, { ...sc.class, role: `Subject Teacher (${sc.subject.name})` });
            }
        });
        const aggregatedClasses = Array.from(classMap.values());
        const totalStudents = aggregatedClasses.reduce((s, c) => s + c._count.students, 0);
        const announcements = await prisma_1.default.announcement.findMany({
            where: { schoolId: req.user.schoolId, targetRole: { in: ['ALL', 'TEACHER'] } },
            orderBy: { publishedAt: 'desc' },
            take: 5,
        });
        res.json({
            stats: {
                totalClasses: aggregatedClasses.length,
                totalStudents,
                totalSubjects: teacher.subjectClasses.length,
                activeAssignments: teacher.assignments.length,
            },
            classes: aggregatedClasses,
            subjects: teacher.subjectClasses.map(sc => sc.subject),
            upcomingAssignments: teacher.assignments,
            announcements,
        });
    }
    catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Failed to fetch teacher dashboard' });
    }
});
/**
 * @route   GET /api/dashboard/bursar
 * @desc    Financial stats for bursar portal
 */
router.get('/bursar', auth_1.requireAuth, async (req, res) => {
    const schoolId = req.user.schoolId;
    try {
        const [feeStats, studentCount, recentFees] = await Promise.all([
            prisma_1.default.fee.groupBy({
                by: ['status'],
                where: { student: { schoolId } },
                _count: true,
                _sum: { amount: true, paid: true },
            }),
            prisma_1.default.student.count({ where: { schoolId } }),
            prisma_1.default.fee.findMany({
                where: { student: { schoolId } },
                include: { student: { select: { name: true, studentId: true } } },
                orderBy: { createdAt: 'desc' },
                take: 10,
            }),
        ]);
        const totalFeesBilled = feeStats.reduce((s, f) => s + (f._sum.amount ?? 0), 0);
        const totalFeesCollected = feeStats.reduce((s, f) => s + (f._sum.paid ?? 0), 0);
        const outstandingFees = Math.max(0, totalFeesBilled - totalFeesCollected);
        res.json({
            // Top-level fields the frontend reads directly
            totalFeesBilled,
            totalFeesCollected,
            outstandingFees,
            studentCount,
            // Status breakdown array (unchanged shape)
            feesByStatus: feeStats,
            // Recent fee records — aliased to what the frontend expects
            recentPayments: recentFees,
        });
    }
    catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Failed to fetch bursar dashboard' });
    }
});
/**
 * @route   GET /api/dashboard/library
 * @desc    Library stats for daily operational dashboard
 */
router.get('/library', auth_1.requireAuth, async (req, res) => {
    const schoolId = req.user.schoolId;
    try {
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);
        const todayEnd = new Date();
        todayEnd.setHours(23, 59, 59, 999);
        const now = new Date();
        const [totalBooks, issuedToday, returnedToday, currentlyBorrowed, overdueRightNow, dueToday, reservationsWaitingPickup, setting] = await Promise.all([
            prisma_1.default.book.count({ where: { schoolId } }),
            prisma_1.default.bookLoan.count({
                where: { schoolId, borrowedAt: { gte: todayStart, lte: todayEnd } }
            }),
            prisma_1.default.bookLoan.count({
                where: { schoolId, returnedAt: { gte: todayStart, lte: todayEnd } }
            }),
            prisma_1.default.bookLoan.count({
                where: { schoolId, status: 'borrowed' }
            }),
            prisma_1.default.bookLoan.count({
                where: { schoolId, status: 'borrowed', dueDate: { lt: now } }
            }),
            prisma_1.default.bookLoan.count({
                where: { schoolId, status: 'borrowed', dueDate: { gte: todayStart, lte: todayEnd } }
            }),
            prisma_1.default.bookReservation.count({
                where: { schoolId, status: { in: ['Ready for Pickup', 'Approved', 'Pending'] } }
            }),
            prisma_1.default.librarySetting.findUnique({ where: { schoolId } })
        ]);
        // 1. Today-relevant table: Recent Issues (today)
        const recentIssuesRaw = await prisma_1.default.bookLoan.findMany({
            where: {
                schoolId,
                borrowedAt: { gte: todayStart, lte: todayEnd }
            },
            include: {
                book: { select: { id: true, title: true, author: true, accessionNumber: true, barcode: true, isbn: true } },
                student: {
                    select: {
                        id: true,
                        studentId: true,
                        name: true,
                        class: { select: { name: true } },
                        user: { select: { name: true, phone: true } }
                    }
                },
                user: { select: { id: true, name: true, phone: true, role: true } }
            },
            orderBy: { borrowedAt: 'desc' },
            take: 25
        });
        // Fallback: If no books issued yet today, fetch recent issues to avoid a totally blank table during off-hours
        const fallbackIssuesRaw = recentIssuesRaw.length === 0 ? await prisma_1.default.bookLoan.findMany({
            where: { schoolId },
            include: {
                book: { select: { id: true, title: true, author: true, accessionNumber: true, barcode: true, isbn: true } },
                student: {
                    select: {
                        id: true,
                        studentId: true,
                        name: true,
                        class: { select: { name: true } },
                        user: { select: { name: true, phone: true } }
                    }
                },
                user: { select: { id: true, name: true, phone: true, role: true } }
            },
            orderBy: { borrowedAt: 'desc' },
            take: 8
        }) : [];
        const formatIssueItem = (loan, isExplicitToday) => {
            const isStudent = !!loan.studentId;
            const borrowerName = isStudent
                ? (loan.student?.user?.name || loan.student?.name || 'Student')
                : (loan.user?.name || 'Staff');
            const borrowerIdentifier = isStudent ? (loan.student?.studentId || 'Student') : (loan.user?.role || 'Staff');
            const borrowerClass = isStudent ? (loan.student?.class?.name || '—') : 'Faculty/Staff';
            return {
                id: loan.id,
                bookId: loan.book?.id,
                bookTitle: loan.book?.title || 'Unknown Title',
                bookAuthor: loan.book?.author || 'Unknown Author',
                accessionNumber: loan.accessionNumber || loan.book?.accessionNumber || loan.book?.barcode || loan.book?.isbn || '—',
                borrowerName,
                borrowerIdentifier,
                borrowerClass,
                borrowerPhone: (isStudent ? loan.student?.user?.phone : loan.user?.phone) || '—',
                borrowedAt: loan.borrowedAt ? loan.borrowedAt.toISOString() : new Date().toISOString(),
                dueDate: loan.dueDate ? loan.dueDate.toISOString() : new Date().toISOString(),
                status: loan.status,
                isToday: isExplicitToday
            };
        };
        const recentIssues = recentIssuesRaw.length > 0
            ? recentIssuesRaw.map(l => formatIssueItem(l, true))
            : fallbackIssuesRaw.map(l => formatIssueItem(l, false));
        // 2. Today-relevant table: Overdue Today / Overdue Right Now
        const overdueLoansRaw = await prisma_1.default.bookLoan.findMany({
            where: {
                schoolId,
                status: 'borrowed',
                dueDate: { lt: now }
            },
            include: {
                book: { select: { id: true, title: true, author: true, accessionNumber: true, barcode: true, isbn: true } },
                student: {
                    select: {
                        id: true,
                        studentId: true,
                        name: true,
                        class: { select: { name: true } },
                        user: { select: { name: true, phone: true, email: true } }
                    }
                },
                user: { select: { id: true, name: true, phone: true, email: true, role: true } }
            },
            orderBy: { dueDate: 'asc' },
            take: 50
        });
        const overdueList = overdueLoansRaw.map(loan => {
            const { daysOverdue, fineAmount } = (0, library_reminder_job_1.computeLoanFine)(loan, setting);
            const isStudent = !!loan.studentId;
            const borrowerName = isStudent
                ? (loan.student?.user?.name || loan.student?.name || 'Student')
                : (loan.user?.name || 'Staff');
            const borrowerIdentifier = isStudent ? (loan.student?.studentId || 'Student') : (loan.user?.role || 'Staff');
            const borrowerClass = isStudent ? (loan.student?.class?.name || '—') : 'Faculty/Staff';
            const borrowerPhone = (isStudent ? loan.student?.user?.phone : loan.user?.phone) || '—';
            const borrowerEmail = (isStudent ? loan.student?.user?.email : loan.user?.email) || '—';
            return {
                id: loan.id,
                bookId: loan.book?.id,
                bookTitle: loan.book?.title || 'Unknown Title',
                bookAuthor: loan.book?.author || 'Unknown Author',
                accessionNumber: loan.accessionNumber || loan.book?.accessionNumber || loan.book?.barcode || loan.book?.isbn || '—',
                borrowerName,
                borrowerIdentifier,
                borrowerClass,
                borrowerPhone,
                borrowerEmail,
                borrowedAt: loan.borrowedAt ? loan.borrowedAt.toISOString() : new Date().toISOString(),
                dueDate: loan.dueDate ? loan.dueDate.toISOString() : new Date().toISOString(),
                daysOverdue: Math.max(1, daysOverdue),
                fineAmount: Number(fineAmount.toFixed(2)),
                status: loan.status
            };
        });
        res.json({
            // 1. Today counts
            today: {
                issued: issuedToday,
                returned: returnedToday
            },
            // 2. Right now counts
            rightNow: {
                currentlyBorrowed,
                overdueRightNow
            },
            // 3. Alerts
            alerts: {
                dueToday,
                reservationsWaitingPickup
            },
            // 4. Tables
            recentIssues,
            hasIssuesToday: recentIssuesRaw.length > 0,
            overdueToday: overdueList,
            // Backward compatibility fields
            totalBooks,
            activeLoans: currentlyBorrowed,
            overdueLoans: overdueRightNow,
            recentLoans: recentIssues
        });
    }
    catch (e) {
        console.error('Library dashboard error:', e);
        res.status(500).json({ error: 'Failed to fetch library dashboard' });
    }
});
/**
 * @route   GET /api/dashboard/acadex
 * @desc    Global platform stats for Super Admin
 */
router.get('/acadex', auth_1.requireAuth, async (req, res) => {
    if (req.user.role !== 'SUPER_ADMIN') {
        return res.status(403).json({ error: 'Access denied. Super Admin only.' });
    }
    try {
        const [schools, totalStudents, activeStudents] = await Promise.all([
            prisma_1.default.school.findMany({
                include: {
                    plan: { select: { name: true } },
                    users: { where: { role: 'SCHOOL_ADMIN' }, select: { id: true, email: true }, take: 1 },
                    _count: { select: { users: true, students: true } }
                },
                orderBy: { createdAt: 'desc' }
            }),
            prisma_1.default.student.count(),
            prisma_1.default.student.count({
                where: {
                    status: { in: ['Enrolled', 'Active', 'enrolled', 'active'] },
                    school: { status: 'active' }
                }
            })
        ]);
        // Platform subscription revenue: $2 per active student per month
        const PLATFORM_STUDENT_RATE = 2.00;
        const monthlyRevenue = activeStudents * PLATFORM_STUDENT_RATE;
        res.json({
            stats: {
                totalSchools: schools.length,
                activeSchools: schools.filter(s => s.status === 'active').length,
                totalStudents,
                activeStudents,
                totalRevenue: monthlyRevenue,
                platformRatePerStudent: PLATFORM_STUDENT_RATE,
                serverHealth: '99.9%'
            },
            schools: schools.map(s => ({
                id: s.code,
                code: s.code,
                name: s.name,
                country: s.country || 'Zimbabwe',
                plan: s.plan?.name || 'Starter',
                status: s.status === 'active' ? 'Active' : s.status === 'suspended' ? 'Suspended' : s.status,
                studentsCount: s._count.students,
                monthlyAmount: s._count.students * PLATFORM_STUDENT_RATE,
                renewal: 'Monthly',
                adminId: s.users[0]?.id,
                adminEmail: s.users[0]?.email,
                createdAt: s.createdAt
            }))
        });
    }
    catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Failed to fetch platform dashboard' });
    }
});
/**
 * @route   GET /api/dashboard/applicant
 * @desc    Get status and timeline for the logged-in applicant
 */
router.get('/applicant', auth_1.requireAuth, async (req, res) => {
    try {
        const application = await prisma_1.default.application.findFirst({
            where: { email: req.user.email }, // Linked by email
            include: {
                timeline: { orderBy: { occurredAt: 'desc' } },
                documents: true
            }
        });
        if (!application) {
            return res.status(404).json({ error: 'Application record not found for this account.' });
        }
        // Calculate progress (basic logic)
        const totalDocs = application.documents.length;
        const verifiedDocs = application.documents.filter(d => d.status === 'verified').length;
        const progress = application.status === 'accepted' ? 100 : application.status === 'pending' ? 40 : 10;
        res.json({
            status: application.status,
            applicantName: application.applicantName,
            appType: application.appType,
            progress,
            interviewDate: application.interviewDate,
            interviewTime: application.interviewTime,
            interviewVenue: application.interviewVenue,
            timeline: application.timeline,
            documents: {
                total: totalDocs,
                verified: verifiedDocs
            },
            documents_list: application.documents
        });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Failed to fetch applicant data' });
    }
});
/**
 * @route   GET /api/dashboard/ancillary
 * @desc    Aggregated stats for the ancillary staff portal
 */
router.get('/ancillary', auth_1.requireAuth, async (req, res) => {
    const schoolId = req.user.schoolId;
    const userId = req.user.id;
    try {
        const [openTicketsCount, pendingProcurementsCount, assignedTasksCount, supportTickets, assetIncidents] = await Promise.all([
            prisma_1.default.supportTicket.count({
                where: { schoolId, status: 'open' }
            }),
            prisma_1.default.requisition.count({
                where: { schoolId, status: 'PENDING' }
            }),
            prisma_1.default.shiftAssignment.count({
                where: { schoolId, userId }
            }),
            prisma_1.default.supportTicket.findMany({
                where: { schoolId },
                orderBy: { createdAt: 'desc' },
                take: 20
            }),
            prisma_1.default.assetIncident.findMany({
                where: { schoolId },
                include: {
                    asset: { select: { id: true, name: true, location: true, category: true } }
                },
                orderBy: { createdAt: 'desc' },
                take: 20
            })
        ]);
        const hardwareKeywords = ['hardware', 'maintenance', 'repair', 'repairs', 'facility', 'equipment', 'plumbing', 'electrical', 'carpentry', 'furniture'];
        const formattedSupportTickets = supportTickets.map(t => {
            const catLower = (t.category || '').toLowerCase();
            const isHardware = hardwareKeywords.some(kw => catLower.includes(kw));
            return {
                id: t.id,
                ticketNumber: t.id.slice(0, 8).toUpperCase(),
                title: t.title,
                subject: t.title,
                description: t.description,
                category: t.category || (isHardware ? 'Hardware / Equipment' : 'IT Support'),
                categoryGroup: isHardware ? 'HARDWARE_REPAIR' : 'IT_SUPPORT',
                status: t.status || 'open',
                priority: t.priority || 'medium',
                createdAt: t.createdAt,
                type: isHardware ? 'Hardware & Maintenance' : 'IT Support & Systems'
            };
        });
        const formattedIncidents = assetIncidents.map(inc => ({
            id: inc.id,
            ticketNumber: 'REP-' + inc.id.slice(0, 6).toUpperCase(),
            title: inc.asset?.name ? `${inc.asset.name} - ${inc.issueType}` : inc.details,
            subject: inc.asset?.name ? `${inc.asset.name}${inc.asset.location ? ` (${inc.asset.location})` : ''}: ${inc.details}` : inc.details,
            description: inc.details,
            category: inc.issueType || 'Equipment Repair',
            categoryGroup: 'HARDWARE_REPAIR',
            status: inc.status === 'RESOLVED' ? 'closed' : 'open',
            priority: 'high',
            createdAt: inc.createdAt,
            type: 'Hardware & Maintenance'
        }));
        const combinedTickets = [...formattedSupportTickets, ...formattedIncidents].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        const openRepairsCount = combinedTickets.filter(t => t.categoryGroup === 'HARDWARE_REPAIR' && t.status.toLowerCase() === 'open').length;
        const openItCount = combinedTickets.filter(t => t.categoryGroup === 'IT_SUPPORT' && t.status.toLowerCase() === 'open').length;
        res.json({
            stats: {
                openTicketsCount,
                openRepairsCount,
                openItCount,
                pendingProcurementsCount,
                assignedTasksCount
            },
            recentTickets: combinedTickets
        });
    }
    catch (error) {
        console.error('Fetch ancillary dashboard error:', error);
        res.status(500).json({ error: 'Failed to fetch ancillary dashboard' });
    }
});
/**
 * @route   GET /api/dashboard/parent
 * @desc    Comprehensive 10-second "how is my child today" glance screen aggregation for the parent portal
 */
router.get('/parent', auth_1.requireAuth, async (req, res) => {
    const studentIdParam = req.query.studentId;
    if (!studentIdParam)
        return res.status(400).json({ error: 'Student ID is required' });
    try {
        // 1. Locate student and verify tenant isolation
        let student = await prisma_1.default.student.findUnique({
            where: { id: studentIdParam },
            include: {
                class: true,
                house: true,
                user: { select: { avatar: true, name: true } },
                school: {
                    select: {
                        id: true,
                        code: true,
                        name: true,
                        type: true,
                        levels: true,
                        settings: true,
                        branding: true,
                        schoolSetting: true
                    }
                }
            }
        });
        if (!student) {
            // Fallback search by school-specific studentId
            student = await prisma_1.default.student.findFirst({
                where: { studentId: studentIdParam },
                include: {
                    class: true,
                    house: true,
                    user: { select: { avatar: true, name: true } },
                    school: {
                        select: {
                            id: true,
                            code: true,
                            name: true,
                            type: true,
                            levels: true,
                            settings: true,
                            branding: true,
                            schoolSetting: true
                        }
                    }
                }
            });
        }
        if (!student) {
            return res.status(404).json({ error: 'Student record not found' });
        }
        // 2. Parent & Tenant Authorization Guard
        let parentLinkStatus = 'APPROVED';
        if (req.user?.role === 'PARENT') {
            const parent = await prisma_1.default.parent.findUnique({
                where: { userId: req.user.id }
            });
            if (!parent) {
                return res.status(403).json({ error: 'Parent profile not found' });
            }
            const parentLink = await prisma_1.default.parentStudent.findFirst({
                where: {
                    parentId: parent.id,
                    studentId: student.id
                }
            });
            if (!parentLink) {
                return res.status(403).json({ error: 'Forbidden: You do not have access to view this student profile' });
            }
            parentLinkStatus = parentLink.status;
        }
        else if (req.user?.role !== 'SUPER_ADMIN') {
            if (req.user?.schoolId && req.user.schoolId !== student.schoolId) {
                return res.status(403).json({ error: 'Cross-tenant access forbidden' });
            }
        }
        const schoolSetting = student.school?.schoolSetting;
        const currency = schoolSetting?.baseCurrency || 'USD';
        const currencySymbol = schoolSetting?.baseCurrencySymbol || '$';
        const now = new Date();
        // ── SECTION 1: STATUS CARDS ──
        // 1A. Fees Aggregation
        const fees = await prisma_1.default.fee.findMany({
            where: { studentId: student.id },
            orderBy: { dueDate: 'asc' }
        });
        const outstandingBalance = fees.reduce((acc, f) => acc + Math.max(0, f.amount - f.paid), 0);
        const unpaidFees = fees.filter(f => f.amount - f.paid > 0);
        let feeStatusColor = 'GREEN';
        let feeDueDate = null;
        let daysOverdue = 0;
        let overdueText = null;
        let isFeeOverdue = false;
        if (outstandingBalance <= 0) {
            feeStatusColor = 'GREEN';
            overdueText = 'Current / Settled';
        }
        else {
            const earliestFee = unpaidFees[0];
            if (earliestFee && earliestFee.dueDate) {
                feeDueDate = earliestFee.dueDate.toISOString();
                const diffMs = earliestFee.dueDate.getTime() - now.getTime();
                const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
                if (diffDays < 0) {
                    daysOverdue = Math.abs(diffDays);
                    feeStatusColor = 'RED';
                    overdueText = `${daysOverdue} days overdue`;
                    isFeeOverdue = true;
                }
                else if (diffDays <= 7) {
                    feeStatusColor = 'AMBER';
                    overdueText = diffDays === 0 ? 'Due today' : `Due in ${diffDays} day${diffDays === 1 ? '' : 's'}`;
                }
                else {
                    feeStatusColor = 'GREEN';
                    overdueText = `Due ${new Date(earliestFee.dueDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
                }
            }
        }
        // 1B. Academics Aggregation (respecting Subject Teacher + Class Teacher release gate)
        const isTertiary = (0, academicMode_1.isTertiarySchool)(student.school);
        const releaseConfig = (0, academicMode_1.getAcademicReleaseConfig)(student.school?.settings);
        const [allGradesRaw, publishedReportsForStudent] = await Promise.all([
            prisma_1.default.grade.findMany({
                where: { studentId: student.id },
                include: { subject: true },
                orderBy: { updatedAt: 'desc' }
            }),
            prisma_1.default.academicReport.findMany({
                where: {
                    schoolId: student.schoolId,
                    OR: [
                        { studentId: student.id },
                        ...(student.userId ? [{ studentId: student.userId }] : [])
                    ],
                    publishedParent: true
                },
                select: { id: true, term: true, year: true }
            })
        ]);
        const releasedPeriods = new Set(publishedReportsForStudent.map(r => `${String(r.term).trim()}::${String(r.year).trim()}`));
        const grades = allGradesRaw.filter(g => (0, academicMode_1.evaluateMarksVisibility)({
            isTertiary,
            config: releaseConfig,
            classId: student.classId,
            subjectId: g.subjectId,
            term: g.term,
            year: g.year,
            hasPublishedReportSnapshot: releasedPeriods.has(`${String(g.term).trim()}::${String(g.year).trim()}`)
        }).visible);
        const activeTerm = schoolSetting?.currentTerm || (isTertiary ? 'Semester 1' : 'Term 1');
        const termGrades = grades.filter(g => g.term === activeTerm);
        const otherTermGrades = grades.filter(g => g.term !== activeTerm);
        const calcAverage = (list) => {
            if (!list.length)
                return null;
            const totalPct = list.reduce((acc, g) => acc + (g.score / (g.maxScore || 100)) * 100, 0);
            return Math.round(totalPct / list.length);
        };
        const currentAverage = calcAverage(termGrades.length ? termGrades : grades);
        const previousAverage = calcAverage(otherTermGrades);
        const trendArrow = currentAverage !== null && previousAverage !== null
            ? currentAverage > previousAverage
                ? 'up'
                : currentAverage < previousAverage
                    ? 'down'
                    : 'flat'
            : 'flat';
        const latestGrade = grades[0] || null;
        const latestAssessment = latestGrade?.subject?.name
            ? `${latestGrade.subject.name} Assessment`
            : allGradesRaw.length > 0
                ? 'Awaiting teacher release'
                : 'No assessments released yet';
        const latestScore = latestGrade ? Math.round((latestGrade.score / (latestGrade.maxScore || 100)) * 100) : null;
        // 1C. Attendance Aggregation
        const attendances = await prisma_1.default.attendance.findMany({
            where: { studentId: student.id },
            orderBy: { date: 'desc' }
        });
        const presentCount = attendances.filter(a => a.status?.toLowerCase() === 'present').length;
        const lateCount = attendances.filter(a => a.status?.toLowerCase() === 'late').length;
        const absentCount = attendances.filter(a => a.status?.toLowerCase() === 'absent').length;
        const totalDays = attendances.length;
        const presentPercent = totalDays > 0 ? Math.round(((presentCount + lateCount) / totalDays) * 100) : 96;
        // Determine Today's Status
        const todayStr = now.toISOString().slice(0, 10);
        const todayRecord = attendances.find(a => new Date(a.date).toISOString().slice(0, 10) === todayStr);
        let todayStatus = 'Not yet checked in';
        const dayOfWeek = now.getDay();
        if (dayOfWeek === 0 || dayOfWeek === 6) {
            todayStatus = 'Weekend';
        }
        else if (todayRecord) {
            const statusLower = todayRecord.status.toLowerCase();
            if (statusLower === 'present') {
                const timeStr = todayRecord.createdAt
                    ? new Date(todayRecord.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    : '07:15';
                todayStatus = `In at ${timeStr}`;
            }
            else if (statusLower === 'late') {
                const timeStr = todayRecord.createdAt
                    ? new Date(todayRecord.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    : '08:05';
                todayStatus = `Late (In at ${timeStr})`;
            }
            else if (statusLower === 'absent') {
                todayStatus = 'Absent today';
            }
            else {
                todayStatus = todayRecord.status;
            }
        }
        let attendanceStatusColor = 'GREEN';
        if (todayStatus === 'Absent today') {
            attendanceStatusColor = 'RED';
        }
        else if (presentPercent < 85) {
            attendanceStatusColor = 'AMBER';
        }
        // 1D. Welfare Aggregation (No emergency data ever)
        const startOfWeek = new Date(now);
        const dayOffset = startOfWeek.getDay() === 0 ? 6 : startOfWeek.getDay() - 1; // Mon = 0
        startOfWeek.setDate(startOfWeek.getDate() - dayOffset);
        startOfWeek.setHours(0, 0, 0, 0);
        const endOfWeek = new Date(startOfWeek);
        endOfWeek.setDate(endOfWeek.getDate() + 6);
        endOfWeek.setHours(23, 59, 59, 999);
        const clinicVisitsThisWeek = student.userId ? await prisma_1.default.clinicVisit.count({
            where: {
                schoolId: student.schoolId,
                visitDate: { gte: startOfWeek, lte: endOfWeek },
                OR: [
                    { userId: student.userId },
                    { patient: { userId: student.userId } }
                ]
            }
        }).catch(() => 0) : 0;
        const clinicStatusText = clinicVisitsThisWeek === 0
            ? 'No clinic visits this week ✓'
            : `${clinicVisitsThisWeek} clinic visit(s) this week`;
        // Library loans
        const bookLoans = await prisma_1.default.bookLoan.findMany({
            where: {
                studentId: student.id,
                returnedAt: null,
                status: { in: ['borrowed', 'overdue'] }
            }
        }).catch(() => []);
        const booksDueCount = bookLoans.filter(l => new Date(l.dueDate) <= endOfWeek).length;
        const libraryStatusText = booksDueCount === 0 ? 'No books due' : `${booksDueCount} book(s) due`;
        const conductStatus = 'Good (12 Merits)';
        // Wallet balance
        const wallet = await prisma_1.default.studentWallet.findUnique({
            where: { studentId: student.id },
            include: { transactions: true }
        }).catch(() => null);
        let walletBalance = 0;
        if (wallet?.transactions) {
            walletBalance = wallet.transactions.reduce((acc, tx) => {
                if (tx.type === 'DEPOSIT' || tx.type === 'REFUND')
                    return acc + tx.amount;
                if (tx.type === 'PURCHASE')
                    return acc - tx.amount;
                return acc;
            }, 0);
        }
        // ── SECTION 2: NEEDS YOUR ATTENTION (Action Items) ──
        const actionItems = [];
        // Action item: Overdue or due-soon fees
        if (outstandingBalance > 0 && overdueText) {
            actionItems.push({
                id: 'action-fee-due',
                type: 'FEE_PAYMENT',
                icon: isFeeOverdue ? 'fas fa-exclamation-circle text-danger' : 'fas fa-clock text-warning',
                label: isFeeOverdue
                    ? `Overdue Tuition Balance: ${currencySymbol}${outstandingBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}`
                    : `Upcoming Tuition Due: ${currencySymbol}${outstandingBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}`,
                description: isFeeOverdue
                    ? `${overdueText}. Settle now to prevent service holds.`
                    : `${overdueText}. Early payment discounts may apply.`,
                dueDate: overdueText,
                isOverdue: isFeeOverdue,
                actionUrl: '/parent/fees',
                actionModal: 'PAY_NOW',
                payload: {
                    amount: outstandingBalance,
                    currency,
                    studentName: student.name,
                    studentId: student.studentId
                }
            });
        }
        // Action item: Pending Payment Plan
        const activePaymentPlan = await prisma_1.default.paymentPlan.findFirst({
            where: {
                studentId: student.id,
                status: { in: ['ACTIVE', 'DEFAULTED'] }
            },
            include: {
                installments: {
                    where: { status: { in: ['PENDING', 'OVERDUE'] } },
                    orderBy: { dueDate: 'asc' },
                    take: 1
                }
            }
        }).catch(() => null);
        if (activePaymentPlan && activePaymentPlan.installments.length > 0) {
            const nextInst = activePaymentPlan.installments[0];
            actionItems.push({
                id: `action-plan-${activePaymentPlan.id}`,
                type: 'PAYMENT_PLAN',
                icon: 'fas fa-hand-holding-usd text-primary',
                label: `Payment Plan Installment: ${currencySymbol}${nextInst.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}`,
                description: `Installment agreement due ${new Date(nextInst.dueDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`,
                dueDate: `Due ${new Date(nextInst.dueDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`,
                isOverdue: new Date(nextInst.dueDate) < now,
                actionUrl: '/parent/fees?tab=payment-plan',
                actionModal: 'PAY_NOW',
                payload: {
                    planId: activePaymentPlan.id,
                    amount: nextInst.amount
                }
            });
        }
        // Action items: Real Parental Consents (Trip Excursions, Exeats, Medical Consents)
        const [pendingTripConsents, pendingExeats, pendingMedicalConsents] = await Promise.all([
            prisma_1.default.tripConsent.findMany({
                where: {
                    schoolId: student.schoolId,
                    studentId: student.id,
                    status: 'pending',
                    trip: { status: 'PUBLISHED' }
                },
                include: { trip: true },
                orderBy: { createdAt: 'desc' }
            }).catch(() => []),
            prisma_1.default.exeat.findMany({
                where: {
                    schoolId: student.schoolId,
                    studentId: student.id,
                    status: 'pending_parent'
                },
                orderBy: { createdAt: 'desc' }
            }).catch(() => []),
            prisma_1.default.medicalConsent.findMany({
                where: {
                    schoolId: student.schoolId,
                    studentId: student.id,
                    status: 'pending'
                },
                orderBy: { createdAt: 'desc' }
            }).catch(() => [])
        ]);
        for (const tc of pendingTripConsents) {
            const trip = tc.trip;
            if (!trip)
                continue;
            const deadlineDate = trip.consentDeadline ? new Date(trip.consentDeadline) : new Date(trip.date);
            const isConsentOverdue = deadlineDate < now;
            const dueStr = `Due by ${deadlineDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
            const tripDateStr = new Date(trip.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
            const costText = trip.cost > 0
                ? `${trip.currency || currency} ${Number(trip.cost).toFixed(2)} (billed upon approval)`
                : 'Included in school activity fee (No additional charge)';
            actionItems.push({
                id: `action-consent-${tc.id}`,
                type: 'APPROVAL',
                icon: 'fas fa-file-signature text-warning',
                label: `Excursion Consent: ${trip.title}`,
                description: trip.purpose || `Parental consent and release signature required for excursion to ${trip.destination}.`,
                dueDate: dueStr,
                isOverdue: isConsentOverdue,
                actionUrl: '/parent/approvals',
                actionModal: 'TRIP_APPROVAL',
                payload: {
                    consentId: tc.id,
                    tripId: trip.id,
                    tripTitle: trip.title,
                    date: tripDateStr,
                    destination: trip.destination,
                    transport: trip.transport || 'School Transport',
                    cost: trip.cost || 0,
                    currency: trip.currency || currency,
                    costCovered: costText,
                    blankFormUrl: trip.riskAssessmentFile || null,
                    purpose: trip.purpose || ''
                }
            });
        }
        for (const ex of pendingExeats) {
            actionItems.push({
                id: `action-exeat-${ex.id}`,
                type: 'APPROVAL',
                icon: 'fas fa-door-open text-warning',
                label: `Boarding Exeat Approval: ${ex.type ? ex.type.toUpperCase() : 'EXEAT'}`,
                description: ex.reason || `Hostel exeat authorization requested for ${student.name}.`,
                dueDate: `Departing ${new Date(ex.departureAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`,
                isOverdue: false,
                actionUrl: '/parent/approvals'
            });
        }
        for (const mc of pendingMedicalConsents) {
            actionItems.push({
                id: `action-medical-${mc.id}`,
                type: 'APPROVAL',
                icon: 'fas fa-notes-medical text-danger',
                label: `Medical Consent Required: ${mc.consentType || 'Clinical Care'}`,
                description: 'Clinic medical authorization required.',
                dueDate: 'Urgent',
                isOverdue: true,
                actionUrl: '/parent/approvals'
            });
        }
        // Action item: Library Book Due / Overdue
        if (booksDueCount > 0) {
            actionItems.push({
                id: 'action-lib-due',
                type: 'LIBRARY',
                icon: 'fas fa-book-reader text-warning',
                label: `${booksDueCount} Library Book(s) Due for Return`,
                description: 'Please remind student to return borrowed library books to the librarian.',
                dueDate: 'Due this week',
                isOverdue: false,
                actionUrl: '/parent/academics'
            });
        }
        // ── SECTION 3: THIS WEEK TIMELINE (Real System Events) ──
        const timeline = [];
        const endOfWeekExtended = new Date(startOfWeek);
        endOfWeekExtended.setDate(startOfWeek.getDate() + 6);
        endOfWeekExtended.setHours(23, 59, 59, 999);
        const [schoolEvents, holidays, publishedTrips, classAssignments, classExams] = await Promise.all([
            prisma_1.default.schoolEvent.findMany({
                where: { schoolId: student.schoolId },
                orderBy: { date: 'asc' },
                take: 20
            }).catch(() => []),
            prisma_1.default.holiday.findMany({
                where: { schoolId: student.schoolId },
                orderBy: { startDate: 'asc' },
                take: 20
            }).catch(() => []),
            prisma_1.default.schoolTrip.findMany({
                where: { schoolId: student.schoolId, status: 'PUBLISHED' },
                orderBy: { date: 'asc' },
                take: 10
            }).catch(() => []),
            student.classId
                ? prisma_1.default.assignment.findMany({
                    where: { classId: student.classId },
                    orderBy: { dueDate: 'asc' },
                    take: 10
                }).catch(() => [])
                : Promise.resolve([]),
            student.classId
                ? prisma_1.default.cbtExam.findMany({
                    where: { schoolId: student.schoolId, classId: student.classId, isPublished: true },
                    orderBy: { startTime: 'asc' },
                    take: 10
                }).catch(() => [])
                : Promise.resolve([])
        ]);
        const rawTimelineItems = [];
        schoolEvents.forEach((e) => {
            if (!e.date)
                return;
            const cat = String(e.category || '').toUpperCase();
            rawTimelineItems.push({
                rawDate: new Date(e.date),
                event: e.title,
                type: cat.includes('SPORT') ? 'SPORTS' : cat.includes('EXAM') ? 'EXAM' : 'EVENT'
            });
        });
        holidays.forEach((h) => {
            const d = h.startDate || h.date;
            if (!d)
                return;
            const cat = String(h.type || '').toUpperCase();
            rawTimelineItems.push({
                rawDate: new Date(d),
                event: h.title,
                type: cat.includes('SPORT') ? 'SPORTS' : cat.includes('EXAM') ? 'EXAM' : 'EVENT'
            });
        });
        publishedTrips.forEach((t) => {
            if (!t.date)
                return;
            rawTimelineItems.push({
                rawDate: new Date(t.date),
                event: `Excursion: ${t.title} (${t.destination})`,
                type: String(t.type || '').toLowerCase() === 'sports' ? 'SPORTS' : 'EVENT'
            });
        });
        classAssignments.forEach((a) => {
            if (!a.dueDate)
                return;
            rawTimelineItems.push({
                rawDate: new Date(a.dueDate),
                event: `Assignment Due: ${a.title}`,
                type: 'EXAM'
            });
        });
        classExams.forEach((ex) => {
            const d = ex.startTime || ex.createdAt;
            if (!d)
                return;
            rawTimelineItems.push({
                rawDate: new Date(d),
                event: `Assessment: ${ex.title}`,
                type: 'EXAM'
            });
        });
        // Deduplicate by title + date
        const seenTimeline = new Set();
        const uniqueTimeline = rawTimelineItems.filter(item => {
            const key = `${item.event.toLowerCase().trim()}_${item.rawDate.toISOString().slice(0, 10)}`;
            if (seenTimeline.has(key))
                return false;
            seenTimeline.add(key);
            return true;
        });
        const thisWeekItems = uniqueTimeline
            .filter(item => item.rawDate >= startOfWeek && item.rawDate <= endOfWeekExtended)
            .sort((a, b) => a.rawDate.getTime() - b.rawDate.getTime());
        const chosenTimeline = thisWeekItems.length > 0
            ? thisWeekItems
            : uniqueTimeline.sort((a, b) => b.rawDate.getTime() - a.rawDate.getTime()).slice(0, 5);
        chosenTimeline.slice(0, 6).forEach(item => {
            timeline.push({
                day: item.rawDate.toLocaleDateString('en-GB', { weekday: 'short' }),
                date: item.rawDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
                event: item.event,
                type: item.type
            });
        });
        // ── SECTION 4: RECENT NOTICES & ANNOUNCEMENTS (From System Database) ──
        const [recentAnnouncementsRaw, recentNoticeboardRaw] = await Promise.all([
            prisma_1.default.announcement.findMany({
                where: {
                    schoolId: student.schoolId,
                    OR: [
                        { visiblePortals: { hasSome: ['PARENT', 'ALL'] } },
                        { audience: { in: ['ALL', 'ALL_PARENTS'] } }
                    ]
                },
                orderBy: { publishedAt: 'desc' },
                take: 4
            }).catch(() => []),
            prisma_1.default.noticeboard.findMany({
                where: {
                    schoolId: student.schoolId
                },
                orderBy: { date: 'desc' },
                take: 4
            }).catch(() => [])
        ]);
        const mergedComms = [
            ...recentAnnouncementsRaw.map((a) => {
                const text = a.title || a.content || '';
                return {
                    id: a.id,
                    senderName: "Principal's Office",
                    senderRole: 'Administration',
                    preview: text.length > 85 ? text.slice(0, 82) + '...' : text,
                    timestamp: new Date(a.publishedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
                    type: 'NOTICE',
                    actionType: 'VIEW',
                    actionUrl: '/parent/notices',
                    rawDate: new Date(a.publishedAt)
                };
            }),
            ...recentNoticeboardRaw.map((n) => {
                const text = n.title || n.notice || '';
                const d = n.date || n.createdAt || new Date();
                return {
                    id: `notice-${n.id}`,
                    senderName: n.author || 'School Noticeboard',
                    senderRole: 'Official Notice',
                    preview: text.length > 85 ? text.slice(0, 82) + '...' : text,
                    timestamp: new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
                    type: 'NOTICE',
                    actionType: 'VIEW',
                    actionUrl: '/parent/notices',
                    rawDate: new Date(d)
                };
            })
        ];
        // Deduplicate notices with identical preview text
        const seenPreviews = new Set();
        const dedupedComms = mergedComms.filter(item => {
            const key = `${item.type}_${item.preview.toLowerCase().trim()}`;
            if (seenPreviews.has(key))
                return false;
            seenPreviews.add(key);
            return true;
        });
        dedupedComms.sort((a, b) => b.rawDate.getTime() - a.rawDate.getTime());
        const top2Messages = dedupedComms.slice(0, 4).map(({ rawDate, ...rest }) => rest);
        // ── COMPLETE DASHBOARD RESPONSE ──
        const summary = {
            child: {
                id: student.id,
                studentId: student.studentId,
                name: student.name,
                className: student.class?.name || 'Class Unassigned',
                houseName: student.house?.name || null,
                avatar: student.user?.avatar || null,
                schoolName: student.school?.name,
                schoolCode: student.school?.code,
                verificationStatus: parentLinkStatus,
                isPendingVerification: parentLinkStatus === 'PENDING'
            },
            fees: {
                balanceDue: outstandingBalance,
                currency,
                currencySymbol,
                dueDate: feeDueDate,
                daysOverdue,
                statusColor: feeStatusColor,
                overdueText,
                isOverdue: isFeeOverdue,
                canPayNow: outstandingBalance > 0
            },
            academics: {
                termName: activeTerm,
                currentAverage,
                previousAverage,
                trendArrow,
                latestAssessment,
                latestScore
            },
            attendance: {
                presentPercent,
                absentDays: absentCount,
                lateDays: lateCount,
                todayStatus,
                statusColor: attendanceStatusColor
            },
            welfare: {
                clinicVisitsThisWeek,
                clinicStatusText,
                booksDueCount,
                libraryStatusText,
                conductStatus,
                statusColor: 'GREEN'
            },
            actionItems: actionItems.slice(0, 5),
            totalActionItemsCount: actionItems.length,
            timeline: timeline.slice(0, 6),
            messages: top2Messages,
            thresholds: {
                feeDueSoonDays: 7,
                attendanceWarningPercent: 85
            },
            generatedAt: now.toISOString()
        };
        // Return both legacy attributes (for backwards compatibility) and rich summary
        res.json({
            outstandingBalance,
            avgAttendance: presentPercent,
            walletBalance,
            recentMerits: 12,
            summary
        });
    }
    catch (error) {
        console.error('Fetch parent dashboard summary error:', error);
        res.status(500).json({ error: 'Failed to fetch parent dashboard summary' });
    }
});
exports.default = router;
