"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const prisma_1 = __importDefault(require("../lib/prisma"));
const auth_1 = require("../middleware/auth");
const pdf_generator_1 = require("../lib/pdf-generator");
const upload_1 = require("../middleware/upload");
const weighting_service_1 = require("../services/weighting.service");
const audit_1 = require("../utils/audit");
const academicMode_1 = require("../utils/academicMode");
const router = (0, express_1.Router)();
/**
 * @route   GET /api/reports/enriched/:studentId
 * @desc    Get enriched academic report card with CA breakdown, exam mark, ranking, attendance %, discipline, and fee withholding check
 */
router.get('/enriched/:studentId', auth_1.requireAuth, async (req, res) => {
    const schoolId = req.user?.schoolId;
    const studentId = req.params.studentId;
    const { term, year } = req.query;
    if (!schoolId)
        return res.status(400).json({ error: 'School ID missing from user session' });
    if (!term || !year)
        return res.status(400).json({ error: 'term and year are required query parameters' });
    try {
        const reportData = await weighting_service_1.WeightingService.generateEnrichedReportCard(studentId, String(term), Number(year), schoolId);
        const userRole = (req.user?.role || '').toUpperCase();
        const isStudentOrParent = userRole === 'STUDENT' || userRole === 'PARENT';
        // If report is withheld due to fee defaulter rule and user is student or parent
        if (reportData.financialStatus.isWithheld && isStudentOrParent) {
            return res.status(403).json({
                error: reportData.financialStatus.withholdReason || 'Report card withheld due to overdue balance.',
                isWithheld: true,
                financialStatus: reportData.financialStatus
            });
        }
        return res.json({ success: true, report: reportData });
    }
    catch (error) {
        console.error('Error generating enriched report card:', error);
        return res.status(500).json({ error: 'Failed to generate enriched report card: ' + error.message });
    }
});
/**
 * @route   GET /api/reports/classes
 * @desc    [TEACHER/ADMIN] Get list of classes for the school with Class Teacher / Subject Teacher role context
 */
router.get('/classes', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'TEACHER'), async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const userRole = req.user.role.toUpperCase();
        const secondaryRoles = (req.user.secondaryRoles || []).map(r => String(r).toLowerCase());
        const isAdmin = userRole === 'SCHOOL_ADMIN' ||
            secondaryRoles.some(r => r.includes('senior teacher') || r.includes('admin') || r.includes('principal') || r.includes('registrar'));
        const teacher = await prisma_1.default.teacher.findFirst({
            where: { userId: req.user.id, schoolId }
        });
        if (!isAdmin && !teacher) {
            return res.json([]);
        }
        const classes = await prisma_1.default.schoolClass.findMany({
            where: isAdmin
                ? { schoolId }
                : {
                    schoolId,
                    OR: [
                        { teacherId: teacher.id },
                        { subjectTeachers: { some: { teacherId: teacher.id } } }
                    ]
                },
            select: {
                id: true,
                name: true,
                level: true,
                teacherId: true,
                _count: { select: { students: true } }
            },
            orderBy: { name: 'asc' }
        });
        res.json(classes.map(c => ({
            id: c.id,
            name: c.name,
            level: c.level,
            studentCount: c._count?.students || 0,
            isClassTeacher: isAdmin || (teacher ? c.teacherId === teacher.id : false)
        })));
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to fetch classes' });
    }
});
/**
 * @route   GET /api/reports/release-status
 * @desc    [TEACHER/ADMIN] Get marks visibility & report card/transcript release status for a class (and optionally subject)
 */
router.get('/release-status', auth_1.requireAuth, (0, auth_1.requireRole)('TEACHER', 'SCHOOL_ADMIN'), async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const classId = req.query.classId ? String(req.query.classId) : '';
        const subjectId = req.query.subjectId ? String(req.query.subjectId) : '';
        const term = String(req.query.term || 'Term 1');
        const year = String(req.query.year || new Date().getFullYear());
        const [school, teacher] = await Promise.all([
            prisma_1.default.school.findUnique({
                where: { id: schoolId },
                select: { id: true, name: true, type: true, levels: true, settings: true }
            }),
            prisma_1.default.teacher.findFirst({ where: { userId: req.user.id, schoolId } })
        ]);
        if (!school)
            return res.status(404).json({ error: 'School not found' });
        const isTertiary = (0, academicMode_1.isTertiarySchool)(school);
        const config = (0, academicMode_1.getAcademicReleaseConfig)(school.settings);
        const userRole = req.user.role.toUpperCase();
        const secRoles = (req.user.secondaryRoles || []).map(r => String(r).toLowerCase());
        const isAdmin = userRole === 'SCHOOL_ADMIN' ||
            secRoles.some(r => r.includes('senior teacher') || r.includes('admin') || r.includes('principal') || r.includes('registrar'));
        let targetClass = null;
        if (classId) {
            targetClass = await prisma_1.default.schoolClass.findFirst({
                where: { id: classId, schoolId },
                include: {
                    teacher: { include: { user: { select: { name: true } } } },
                    subjectTeachers: {
                        include: {
                            subject: { select: { id: true, name: true, code: true } },
                            teacher: { include: { user: { select: { name: true } } } }
                        }
                    }
                }
            });
        }
        const isClassTeacher = Boolean(isAdmin || (teacher && targetClass && targetClass.teacherId === teacher.id));
        const classTermKey = (0, academicMode_1.buildClassTermKey)(classId || 'all', term, year);
        const classReportEntry = config.classReports[classTermKey];
        // Single subject query
        if (classId && subjectId) {
            const { subjectEntry, classEntry } = (0, academicMode_1.resolveSubjectReleaseEntry)(config, classId, subjectId, term, year);
            const tEntry = config.tertiaryCourseMarks[(0, academicMode_1.buildTertiaryCourseKey)(subjectId, term, year)];
            let isSubjectTeacher = isAdmin || isClassTeacher;
            if (!isSubjectTeacher && teacher) {
                const assigned = await prisma_1.default.classSubjectTeacher.findFirst({
                    where: { classId, subjectId, teacherId: teacher.id }
                }) || await prisma_1.default.teacherSubject.findFirst({
                    where: { subjectId, teacherId: teacher.id }
                });
                isSubjectTeacher = Boolean(assigned);
            }
            const subjectTeacherReleased = isTertiary
                ? Boolean(tEntry?.released)
                : Boolean(subjectEntry?.subjectTeacherReleased);
            const classTeacherReleased = isTertiary
                ? Boolean(tEntry?.transcriptReleased ?? tEntry?.released)
                : Boolean(subjectEntry?.classTeacherReleased || classEntry?.classMarksVisibleToParents);
            return res.json({
                isTertiary,
                classId,
                subjectId,
                term,
                year,
                subjectTeacherReleased,
                classTeacherReleased,
                visibleToParents: isTertiary ? Boolean(tEntry ? tEntry.released : false) : (subjectTeacherReleased && classTeacherReleased),
                reportsReleased: Boolean(classReportEntry?.reportsReleased),
                permissions: { isAdmin, isClassTeacher, isSubjectTeacher }
            });
        }
        // Class-wide overview for Class Teacher Release Desk
        if (!targetClass) {
            return res.json({
                isTertiary,
                classId: '',
                term,
                year,
                reportsReleased: false,
                releasedReportsCount: 0,
                totalStudents: 0,
                classMarksVisibleToParents: false,
                permissions: { isAdmin, isClassTeacher: isAdmin },
                subjects: []
            });
        }
        const students = await prisma_1.default.student.findMany({
            where: { classId: targetClass.id, schoolId },
            select: {
                id: true,
                userId: true,
                grades: {
                    where: { term, year: parseInt(year) || new Date().getFullYear() },
                    select: {
                        subjectId: true,
                        subject: { select: { id: true, name: true, code: true } },
                        teacher: { include: { user: { select: { name: true } } } }
                    }
                }
            }
        });
        const studentUserIds = students.map(s => s.userId).filter(Boolean);
        const releasedReportsCount = studentUserIds.length > 0
            ? await prisma_1.default.academicReport.count({
                where: {
                    schoolId,
                    studentId: { in: studentUserIds },
                    term,
                    year: String(year),
                    publishedParent: true
                }
            })
            : 0;
        // Collect all subjects for this class (from ClassSubjectTeacher + recorded grades)
        const subjectMap = new Map();
        for (const cst of targetClass.subjectTeachers || []) {
            const existing = subjectMap.get(cst.subjectId) || {
                subjectId: cst.subjectId,
                subjectName: cst.subject.name,
                subjectCode: cst.subject.code || null,
                subjectTeacherName: cst.teacher?.user?.name || null,
                assignedTeacherIds: [],
                gradedCount: 0
            };
            if (cst.teacherId)
                existing.assignedTeacherIds.push(String(cst.teacherId));
            subjectMap.set(cst.subjectId, existing);
        }
        for (const st of students) {
            for (const g of st.grades) {
                const existing = subjectMap.get(g.subjectId) || {
                    subjectId: g.subjectId,
                    subjectName: g.subject.name,
                    subjectCode: g.subject.code || null,
                    subjectTeacherName: g.teacher?.user?.name || null,
                    assignedTeacherIds: [],
                    gradedCount: 0
                };
                existing.gradedCount += 1;
                if (!existing.subjectTeacherName && g.teacher?.user?.name) {
                    existing.subjectTeacherName = g.teacher.user.name;
                }
                subjectMap.set(g.subjectId, existing);
            }
        }
        const subjectsStatus = Array.from(subjectMap.values()).map(sub => {
            const { subjectEntry, classEntry } = (0, academicMode_1.resolveSubjectReleaseEntry)(config, targetClass.id, sub.subjectId, term, year);
            const tEntry = config.tertiaryCourseMarks[(0, academicMode_1.buildTertiaryCourseKey)(sub.subjectId, term, year)];
            const subjectTeacherReleased = isTertiary
                ? Boolean(tEntry?.released)
                : Boolean(subjectEntry?.subjectTeacherReleased);
            const classTeacherReleased = isTertiary
                ? Boolean(tEntry?.transcriptReleased ?? tEntry?.released)
                : Boolean(subjectEntry?.classTeacherReleased || classEntry?.classMarksVisibleToParents);
            return {
                subjectId: sub.subjectId,
                subjectName: sub.subjectName,
                subjectCode: sub.subjectCode,
                subjectTeacherName: sub.subjectTeacherName || 'Assigned Teacher',
                gradedCount: sub.gradedCount,
                totalStudents: students.length,
                canToggleAsSubjectTeacher: Boolean(isAdmin || isClassTeacher || (teacher && sub.assignedTeacherIds.includes(teacher.id))),
                canToggleAsClassTeacher: isClassTeacher,
                subjectTeacherReleased,
                classTeacherReleased,
                visibleToParents: isTertiary ? subjectTeacherReleased : (subjectTeacherReleased && classTeacherReleased),
                subjectTeacherAt: subjectEntry?.subjectTeacherAt || tEntry?.releasedAt || null,
                classTeacherAt: subjectEntry?.classTeacherAt || null
            };
        });
        res.json({
            isTertiary,
            classId: targetClass.id,
            className: targetClass.name,
            classTeacherName: targetClass.teacher?.user?.name || 'Class Teacher',
            term,
            year,
            totalStudents: students.length,
            reportsReleased: Boolean(classReportEntry?.reportsReleased || (students.length > 0 && releasedReportsCount > 0)),
            releasedReportsCount,
            releasedAt: classReportEntry?.releasedAt || null,
            releasedByName: classReportEntry?.releasedByName || null,
            globalComment: classReportEntry?.globalComment || '',
            classMarksVisibleToParents: Boolean(classReportEntry?.classMarksVisibleToParents),
            permissions: { isAdmin, isClassTeacher },
            subjects: subjectsStatus
        });
    }
    catch (error) {
        console.error('Release status fetch error:', error);
        res.status(500).json({ error: 'Failed to load release status: ' + error.message });
    }
});
/**
 * @route   POST /api/reports/release-marks
 * @desc    [TEACHER/ADMIN] Toggle marks availability to parents (Subject Teacher step and/or Class Teacher step)
 */
router.post('/release-marks', auth_1.requireAuth, (0, auth_1.requireRole)('TEACHER', 'SCHOOL_ADMIN'), async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const { classId, subjectId, term, year, scope, released } = req.body;
        if (!term || !year) {
            return res.status(400).json({ error: 'term and year are required.' });
        }
        const [school, teacher] = await Promise.all([
            prisma_1.default.school.findUnique({ where: { id: schoolId }, select: { id: true, type: true, levels: true, settings: true } }),
            prisma_1.default.teacher.findFirst({ where: { userId: req.user.id, schoolId } })
        ]);
        if (!school)
            return res.status(404).json({ error: 'School not found' });
        const userRole = req.user.role.toUpperCase();
        const secRoles = (req.user.secondaryRoles || []).map(r => String(r).toLowerCase());
        const isAdmin = userRole === 'SCHOOL_ADMIN' ||
            secRoles.some(r => r.includes('senior teacher') || r.includes('admin') || r.includes('principal') || r.includes('registrar'));
        let isClassTeacher = isAdmin;
        if (!isClassTeacher && classId && teacher) {
            const cls = await prisma_1.default.schoolClass.findFirst({ where: { id: String(classId), schoolId, teacherId: teacher.id } });
            if (cls)
                isClassTeacher = true;
        }
        if ((scope === 'CLASS_TEACHER' || scope === 'CLASS_ALL') && !isClassTeacher) {
            return res.status(403).json({ error: 'Only the assigned Class Teacher, Senior Teacher, or Admin can approve class mark visibility to parents.' });
        }
        const settingsJson = school.settings || {};
        const config = (0, academicMode_1.getAcademicReleaseConfig)(settingsJson);
        const nowIso = new Date().toISOString();
        const actorName = req.user.name || req.user.email;
        if (scope === 'TERTIARY_COURSE' && subjectId) {
            const tKey = (0, academicMode_1.buildTertiaryCourseKey)(String(subjectId), String(term), String(year));
            config.tertiaryCourseMarks[tKey] = {
                ...(config.tertiaryCourseMarks[tKey] || {}),
                released: Boolean(released),
                releasedBy: req.user.id,
                releasedByName: actorName,
                releasedAt: nowIso
            };
        }
        else if (scope === 'CLASS_ALL' && classId) {
            const classTermKey = (0, academicMode_1.buildClassTermKey)(String(classId), String(term), String(year));
            config.classReports[classTermKey] = {
                ...(config.classReports[classTermKey] || { reportsReleased: false }),
                classMarksVisibleToParents: Boolean(released)
            };
            // Also update all subject entries belonging to this class/term/year
            const prefix = `${String(classId)}::`;
            const suffix = `::${String(term).trim()}::${String(year).trim()}`;
            for (const k of Object.keys(config.subjectMarks)) {
                if (k.startsWith(prefix) && k.endsWith(suffix)) {
                    config.subjectMarks[k] = {
                        ...config.subjectMarks[k],
                        classTeacherReleased: Boolean(released),
                        classTeacherBy: req.user.id,
                        classTeacherByName: actorName,
                        classTeacherAt: nowIso
                    };
                }
            }
            // Also add entries for all assigned subjects in the class so state stays consistent
            const classSubjects = await prisma_1.default.classSubjectTeacher.findMany({
                where: { classId: String(classId) },
                select: { subjectId: true }
            });
            for (const cs of classSubjects) {
                const skey = (0, academicMode_1.buildSubjectReleaseKey)(String(classId), cs.subjectId, String(term), String(year));
                const cur = config.subjectMarks[skey] || { subjectTeacherReleased: false, classTeacherReleased: false };
                config.subjectMarks[skey] = {
                    ...cur,
                    classTeacherReleased: Boolean(released),
                    classTeacherBy: req.user.id,
                    classTeacherByName: actorName,
                    classTeacherAt: nowIso
                };
            }
        }
        else if (subjectId) {
            const skey = (0, academicMode_1.buildSubjectReleaseKey)(classId ? String(classId) : 'all', String(subjectId), String(term), String(year));
            const cur = config.subjectMarks[skey] || { subjectTeacherReleased: false, classTeacherReleased: false };
            if (scope === 'SUBJECT_TEACHER') {
                config.subjectMarks[skey] = {
                    ...cur,
                    subjectTeacherReleased: Boolean(released),
                    subjectTeacherBy: req.user.id,
                    subjectTeacherByName: actorName,
                    subjectTeacherAt: nowIso
                };
            }
            else if (scope === 'CLASS_TEACHER') {
                config.subjectMarks[skey] = {
                    ...cur,
                    classTeacherReleased: Boolean(released),
                    classTeacherBy: req.user.id,
                    classTeacherByName: actorName,
                    classTeacherAt: nowIso
                };
            }
        }
        else {
            return res.status(400).json({ error: 'subjectId or classId with scope CLASS_ALL is required.' });
        }
        await prisma_1.default.school.update({
            where: { id: schoolId },
            data: {
                settings: {
                    ...settingsJson,
                    academicRelease: config
                }
            }
        });
        await (0, audit_1.logAction)(req, released ? 'RELEASE_MARKS_PARENTS' : 'HIDE_MARKS_PARENTS', 'AcademicRelease', `${classId || 'all'}-${subjectId || 'all'}`, {
            scope,
            classId,
            subjectId,
            term,
            year,
            released: Boolean(released)
        });
        res.json({ success: true, released: Boolean(released), scope });
    }
    catch (error) {
        console.error('Release marks error:', error);
        res.status(500).json({ error: 'Failed to update marks visibility: ' + error.message });
    }
});
/**
 * @route   POST /api/reports/release-class-reports
 * @desc    [CLASS TEACHER / ADMIN] Release or withdraw official Term Report Cards (K-12) or Official Transcripts (Tertiary)
 */
router.post('/release-class-reports', auth_1.requireAuth, (0, auth_1.requireRole)('TEACHER', 'SCHOOL_ADMIN'), async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const { classId, term, year, released, publishStudent = true, publishParent = true, globalComment } = req.body;
        if (!classId || !term || !year) {
            return res.status(400).json({ error: 'classId, term, and year are required.' });
        }
        const [school, teacher, targetClass] = await Promise.all([
            prisma_1.default.school.findUnique({ where: { id: schoolId }, select: { id: true, type: true, levels: true, settings: true } }),
            prisma_1.default.teacher.findFirst({ where: { userId: req.user.id, schoolId } }),
            prisma_1.default.schoolClass.findFirst({ where: { id: String(classId), schoolId } })
        ]);
        if (!school || !targetClass) {
            return res.status(404).json({ error: 'Class not found.' });
        }
        const isTertiary = (0, academicMode_1.isTertiarySchool)(school);
        const userRole = req.user.role.toUpperCase();
        const secRoles = (req.user.secondaryRoles || []).map(r => String(r).toLowerCase());
        const isAdmin = userRole === 'SCHOOL_ADMIN' ||
            secRoles.some(r => r.includes('senior teacher') || r.includes('admin') || r.includes('principal') || r.includes('registrar'));
        const isClassTeacher = isAdmin || Boolean(teacher && targetClass.teacherId === teacher.id) || secRoles.some(r => r.includes('class teacher'));
        if (!isClassTeacher) {
            return res.status(403).json({
                error: isTertiary
                    ? 'Only authorized faculty/registrars or administrators can release official transcripts.'
                    : 'Only the Class Teacher for this class or an Administrator can release official Term Report Cards.'
            });
        }
        const settingsJson = school.settings || {};
        const config = (0, academicMode_1.getAcademicReleaseConfig)(settingsJson);
        const classTermKey = (0, academicMode_1.buildClassTermKey)(targetClass.id, String(term), String(year));
        const nowIso = new Date().toISOString();
        config.classReports[classTermKey] = {
            ...(config.classReports[classTermKey] || {}),
            reportsReleased: Boolean(released),
            releasedBy: req.user.id,
            releasedByName: req.user.name || req.user.email,
            releasedAt: nowIso,
            ...(globalComment !== undefined ? { globalComment } : {})
        };
        await prisma_1.default.school.update({
            where: { id: schoolId },
            data: {
                settings: {
                    ...settingsJson,
                    academicRelease: config
                }
            }
        });
        const parsedYear = parseInt(String(year)) || new Date().getFullYear();
        const studentsInClass = await prisma_1.default.student.findMany({
            where: { classId: targetClass.id, schoolId },
            include: {
                user: { select: { id: true, name: true } },
                class: true,
                termlyComments: { where: { term: String(term), year: parsedYear } },
                grades: {
                    where: { term: String(term), year: parsedYear },
                    include: {
                        subject: { select: { id: true, name: true, code: true, credits: true } },
                        teacher: { include: { user: { select: { name: true } } } }
                    }
                },
                attendance: {
                    where: {
                        date: {
                            gte: new Date(`${parsedYear}-01-01`),
                            lte: new Date(`${parsedYear}-12-31`)
                        }
                    }
                }
            }
        });
        const userIds = studentsInClass.map(s => s.userId).filter(Boolean);
        let affectedCount = 0;
        if (released) {
            const ops = studentsInClass
                .filter(s => Boolean(s.userId))
                .map(st => {
                // Only snapshot subjects released by Subject Teachers (for K-12) or published (for Tertiary)
                const filteredGrades = st.grades.filter(g => {
                    if (isTertiary) {
                        const tEntry = config.tertiaryCourseMarks[(0, academicMode_1.buildTertiaryCourseKey)(g.subjectId, String(term), String(year))];
                        return tEntry === undefined ? true : Boolean(tEntry.released || tEntry.transcriptReleased);
                    }
                    const { subjectEntry } = (0, academicMode_1.resolveSubjectReleaseEntry)(config, targetClass.id, g.subjectId, String(term), String(year));
                    // Include if subject teacher published it (or if no lock was set)
                    return subjectEntry ? Boolean(subjectEntry.subjectTeacherReleased) : true;
                });
                const mappedGrades = filteredGrades.map(g => ({
                    subjectId: g.subjectId,
                    subject: g.subject?.name || 'Subject',
                    subjectName: g.subject?.name || 'Subject',
                    subjectCode: g.subject?.code || '',
                    credits: g.subject?.credits || 3,
                    score: g.score,
                    grade: g.grade,
                    gradePoint: g.gradePoint ?? (0, academicMode_1.getGpaPoint)(g.score),
                    comment: g.comment,
                    teacher: g.teacher,
                    classAverage: g.classAverage,
                    classPosition: g.classPosition
                }));
                const commentRec = st.termlyComments?.[0];
                const snapshotPayload = {
                    id: st.userId,
                    name: st.name,
                    studentId: st.studentId,
                    dob: st.dob,
                    gender: st.gender,
                    class: st.class,
                    grades: mappedGrades,
                    globalComment: globalComment || undefined,
                    classTeacherComment: commentRec?.classTeacherComment || undefined,
                    principalComment: commentRec?.principalComment || undefined,
                    schoolType: school.type,
                    isTertiary,
                    student: {
                        id: st.id,
                        name: st.name,
                        studentId: st.studentId,
                        class: st.class,
                        grades: mappedGrades,
                        attendance: st.attendance
                    }
                };
                return prisma_1.default.academicReport.upsert({
                    where: { id: `${st.userId}-${term}-${year}` },
                    update: {
                        data: snapshotPayload,
                        publishedStudent: Boolean(publishStudent),
                        publishedParent: Boolean(publishParent)
                    },
                    create: {
                        id: `${st.userId}-${term}-${year}`,
                        studentId: st.userId,
                        term: String(term),
                        year: String(year),
                        data: snapshotPayload,
                        publishedStudent: Boolean(publishStudent),
                        publishedParent: Boolean(publishParent),
                        schoolId
                    }
                });
            });
            const created = await prisma_1.default.$transaction(ops);
            affectedCount = created.length;
        }
        else if (userIds.length > 0) {
            const updated = await prisma_1.default.academicReport.updateMany({
                where: {
                    schoolId,
                    studentId: { in: userIds },
                    term: String(term),
                    year: String(year)
                },
                data: {
                    publishedParent: false,
                    publishedStudent: false
                }
            });
            affectedCount = updated.count;
        }
        await (0, audit_1.logAction)(req, released ? 'RELEASE_TERM_REPORTS' : 'WITHDRAW_TERM_REPORTS', 'AcademicReport', classTermKey, {
            classId: targetClass.id,
            className: targetClass.name,
            term,
            year,
            released: Boolean(released),
            affectedCount
        });
        res.json({
            success: true,
            released: Boolean(released),
            count: affectedCount,
            isTertiary,
            message: released
                ? `${affectedCount} ${isTertiary ? 'official transcript(s)' : 'term report card(s)'} released.`
                : `Official reports withdrawn from parent/student portals.`
        });
    }
    catch (error) {
        console.error('Release class reports error:', error);
        res.status(500).json({ error: 'Failed to update report release status: ' + error.message });
    }
});
/**
 * @route   GET /api/reports/preview
 * @desc    [TEACHER/ADMIN] Get student data for report preview
 */
router.get('/preview', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'TEACHER'), async (req, res) => {
    const { type, classId, term, year, studentId } = req.query;
    const schoolId = req.user.schoolId;
    const userRole = req.user.role.toUpperCase();
    const secondaryRoles = (req.user.secondaryRoles || []).map(r => String(r).toLowerCase());
    const isAdmin = userRole === 'SCHOOL_ADMIN' ||
        secondaryRoles.some(r => r.includes('senior teacher') || r.includes('admin') || r.includes('principal') || r.includes('registrar'));
    try {
        // Security check for non-admin teachers: allow classes they are Class Teacher OR Subject Teacher of
        if (!isAdmin && classId) {
            const teacher = await prisma_1.default.teacher.findFirst({ where: { userId: req.user.id, schoolId } });
            const targetClass = teacher
                ? await prisma_1.default.schoolClass.findFirst({
                    where: {
                        id: String(classId),
                        schoolId,
                        OR: [
                            { teacherId: teacher.id },
                            { subjectTeachers: { some: { teacherId: teacher.id } } }
                        ]
                    }
                })
                : null;
            if (!targetClass)
                return res.status(403).json({ error: 'Access denied to this class' });
        }
        let data = [];
        switch (type) {
            case 'ACADEMIC':
            case 'TERMLY_REPORTS':
            case 'BROADSHEET':
            case 'SUBJECT_ANALYSIS':
            case 'MERIT_FAILURE':
            case 'CA_SUMMARY':
            case 'ATTENDANCE':
            case 'ENROLLMENT':
                const students = await prisma_1.default.user.findMany({
                    where: {
                        role: 'STUDENT',
                        schoolId,
                        ...(studentId ? { id: String(studentId) } : (classId ? { student: { classId: String(classId) } } : {}))
                    },
                    include: {
                        student: {
                            include: {
                                class: true,
                                grades: {
                                    where: { term: String(term), year: parseInt(String(year)) },
                                    include: {
                                        subject: { select: { id: true, name: true, code: true } },
                                        teacher: { include: { user: { select: { name: true } } } }
                                    }
                                },
                                attendance: {
                                    where: {
                                        date: {
                                            gte: new Date(`${year}-01-01`),
                                            lte: new Date(`${year}-12-31`)
                                        }
                                    }
                                }
                            }
                        }
                    }
                });
                data = students.map(u => {
                    const rawGrades = u.student?.grades || [];
                    const grades = rawGrades.map((g) => ({
                        ...g,
                        subject: g.subject?.name || g.subjectId,
                        subjectName: g.subject?.name || g.subjectId,
                        subjectCode: g.subject?.code || ''
                    }));
                    const avgScore = grades.length > 0
                        ? Math.round(grades.reduce((acc, g) => acc + (g.score || 0), 0) / grades.length)
                        : 0;
                    let statusText = `${grades.length} subjects graded`;
                    if (type === 'BROADSHEET')
                        statusText = `${grades.length} entries (Avg: ${avgScore}%)`;
                    else if (type === 'SUBJECT_ANALYSIS')
                        statusText = grades.length > 0 ? `Avg: ${avgScore}%` : 'No marks yet';
                    else if (type === 'MERIT_FAILURE')
                        statusText = avgScore >= 50 ? `Pass (${avgScore}%)` : `Needs Support (${avgScore}%)`;
                    else if (type === 'CA_SUMMARY')
                        statusText = `${grades.length} assessments on record`;
                    else if (type === 'ATTENDANCE')
                        statusText = `${u.student?.attendance.length || 0} records`;
                    else if (type === 'ENROLLMENT')
                        statusText = 'Enrolled';
                    return {
                        id: u.id,
                        name: u.name,
                        studentId: u.student?.studentId,
                        complete: grades.length > 0,
                        statusText,
                        grades,
                        attendance: u.student?.attendance,
                        class: u.student?.class,
                        averageScore: avgScore
                    };
                });
                break;
            case 'FEES':
                const feeStudents = await prisma_1.default.student.findMany({
                    where: {
                        schoolId,
                        ...(classId ? { classId: String(classId) } : {})
                    },
                    include: {
                        user: { select: { name: true } },
                        fees: {
                            where: { term: String(term), year: parseInt(String(year)) }
                        }
                    }
                });
                data = feeStudents.map(s => {
                    const totalFee = Math.round(s.fees.reduce((sum, f) => sum + f.amount, 0) * 100) / 100;
                    const totalPaid = Math.round(s.fees.reduce((sum, f) => sum + f.paid, 0) * 100) / 100;
                    const balance = Math.round((totalFee - totalPaid) * 100) / 100;
                    return {
                        id: s.id,
                        name: s.user?.name || s.name,
                        studentId: s.studentId,
                        complete: balance <= 0,
                        statusText: balance <= 0 ? 'Fully Paid' : `$${balance.toLocaleString()} Outstanding`,
                        fees: s.fees,
                        totalFee,
                        totalPaid,
                        balance
                    };
                });
                break;
            case 'STAFF':
                const staff = await prisma_1.default.user.findMany({
                    where: {
                        schoolId,
                        role: { in: ['TEACHER', 'BURSAR', 'LIBRARIAN', 'ANCILLARY'] }
                    }
                });
                data = staff.map(u => ({
                    id: u.id,
                    name: u.name,
                    staffId: u.staffId,
                    statusText: u.role,
                    complete: true,
                    role: u.role,
                    email: u.email,
                    phone: u.phone
                }));
                break;
            case 'ASSETS':
                const assets = await prisma_1.default.asset.findMany({
                    where: { schoolId },
                    include: { custodian: { select: { name: true } } }
                });
                data = assets.map(a => ({
                    id: a.id,
                    name: a.name,
                    assetId: a.serialNumber || a.id,
                    statusText: a.condition.toUpperCase(),
                    complete: a.condition === 'good',
                    category: a.category,
                    location: a.location,
                    custodian: a.custodian?.name
                }));
                break;
            default:
                return res.status(400).json({ error: 'Invalid report type' });
        }
        res.json(data);
    }
    catch (error) {
        console.error('API Error:', error);
        res.status(500).json({ error: 'Failed to fetch report preview data' });
    }
});
/**
 * @route   POST /api/reports/snapshot
 * @desc    [TEACHER/ADMIN] Bulk generate and save reports
 */
router.post('/snapshot', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'TEACHER'), async (req, res) => {
    const { studentIds, term, year, publishStudent, publishParent, globalComment } = req.body;
    if (!studentIds || !Array.isArray(studentIds)) {
        return res.status(400).json({ error: 'List of student IDs is required' });
    }
    try {
        const schoolId = req.user.schoolId;
        const gteDate = term === 'Term 1' ? new Date(`${year}-01-01`) :
            term === 'Term 2' ? new Date(`${year}-05-01`) :
                term === 'Term 3' ? new Date(`${year}-09-01`) :
                    new Date(`${year}-01-01`);
        const lteDate = term === 'Term 1' ? new Date(`${year}-04-30`) :
            term === 'Term 2' ? new Date(`${year}-08-31`) :
                term === 'Term 3' ? new Date(`${year}-12-31`) :
                    new Date(`${year}-12-31`);
        const school = await prisma_1.default.school.findUnique({
            where: { id: schoolId },
            select: { id: true, type: true, levels: true, settings: true }
        });
        const isTertiary = (0, academicMode_1.isTertiarySchool)(school);
        const studentsData = await prisma_1.default.user.findMany({
            where: {
                schoolId,
                OR: [
                    { id: { in: studentIds } },
                    { student: { id: { in: studentIds } } }
                ]
            },
            include: {
                student: {
                    include: {
                        class: true,
                        termlyComments: { where: { term: String(term), year: parseInt(String(year)) } },
                        grades: {
                            where: { term: term, year: parseInt(year) },
                            include: {
                                subject: { select: { id: true, name: true, code: true, credits: true } },
                                teacher: { include: { user: { select: { name: true } } } }
                            }
                        },
                        attendance: {
                            where: {
                                date: {
                                    gte: gteDate,
                                    lte: lteDate
                                }
                            }
                        }
                    }
                }
            }
        });
        // Prepare bulk upsert operations
        const affectedClassIds = new Set();
        const upsertOperations = studentsData.map(studentData => {
            const sid = studentData.id;
            if (studentData.student?.classId)
                affectedClassIds.add(studentData.student.classId);
            const commentRec = studentData.student?.termlyComments?.[0];
            const enrichedPayload = {
                ...studentData,
                globalComment: globalComment || undefined,
                classTeacherComment: commentRec?.classTeacherComment || undefined,
                principalComment: commentRec?.principalComment || undefined,
                schoolType: school?.type,
                isTertiary
            };
            return prisma_1.default.academicReport.upsert({
                where: {
                    id: `${sid}-${term}-${year}`
                },
                update: {
                    data: enrichedPayload,
                    publishedStudent: !!publishStudent,
                    publishedParent: !!publishParent,
                },
                create: {
                    id: `${sid}-${term}-${year}`,
                    studentId: sid,
                    term,
                    year: String(year),
                    data: enrichedPayload,
                    publishedStudent: !!publishStudent,
                    publishedParent: !!publishParent,
                    schoolId
                }
            });
        });
        const reports = await prisma_1.default.$transaction(upsertOperations);
        // Sync academicRelease.classReports for affected classes when publishing
        if ((publishParent || publishStudent) && school && affectedClassIds.size > 0) {
            const settingsJson = school.settings || {};
            const config = (0, academicMode_1.getAcademicReleaseConfig)(settingsJson);
            for (const cid of affectedClassIds) {
                const key = (0, academicMode_1.buildClassTermKey)(cid, String(term), String(year));
                config.classReports[key] = {
                    ...(config.classReports[key] || {}),
                    reportsReleased: true,
                    releasedBy: req.user.id,
                    releasedByName: req.user.name || req.user.email,
                    releasedAt: new Date().toISOString()
                };
            }
            await prisma_1.default.school.update({
                where: { id: schoolId },
                data: { settings: { ...settingsJson, academicRelease: config } }
            });
        }
        res.json({ success: true, count: reports.length });
    }
    catch (error) {
        console.error('Report generation error:', error);
        res.status(500).json({ error: 'Failed to generate reports' });
    }
});
/**
 * @route   GET /api/reports/parent-summary
 * @desc    [PARENT] Comprehensive 4-tab summary for parent academics
 *          Strict tenant isolation + parent-child linkage verification
 *          Zero classmate identity/grade leakage
 */
router.get('/parent-summary', auth_1.requireAuth, async (req, res) => {
    try {
        let studentId = req.query.studentId;
        const userRole = req.user?.role;
        const userId = req.user.id;
        const schoolId = req.user?.schoolId;
        // 1. Authorization & Tenant Isolation
        if (userRole === 'PARENT') {
            const parent = await prisma_1.default.parent.findUnique({
                where: { userId },
                include: {
                    students: {
                        include: { student: true }
                    }
                }
            });
            if (!parent || parent.students.length === 0) {
                return res.status(403).json({ error: 'No student link found for this parent.' });
            }
            if (!studentId) {
                studentId = parent.students[0].studentId;
            }
            else {
                const isAuthorized = parent.students.some(ps => ps.studentId === studentId || ps.student.id === studentId || ps.student.userId === studentId);
                if (!isAuthorized) {
                    return res.status(403).json({ error: 'Unauthorized: Student is not linked to your parent account.' });
                }
            }
        }
        else if (userRole === 'STUDENT') {
            const student = await prisma_1.default.student.findFirst({
                where: { OR: [{ userId }, { id: studentId || userId }] }
            });
            if (!student) {
                return res.status(403).json({ error: 'Student record not found.' });
            }
            studentId = student.id;
        }
        else if (userRole !== 'SUPER_ADMIN' && userRole !== 'SCHOOL_ADMIN' && userRole !== 'TEACHER') {
            return res.status(403).json({ error: 'Access denied.' });
        }
        if (!studentId) {
            return res.status(400).json({ error: 'studentId is required.' });
        }
        // 2. Fetch Student with Tenant Check
        const student = await prisma_1.default.student.findUnique({
            where: { id: studentId },
            include: {
                class: true,
                school: {
                    include: {
                        schoolSetting: true
                    }
                }
            }
        });
        if (!student) {
            return res.status(404).json({ error: 'Student not found.' });
        }
        // Strict Tenant Isolation check
        if (schoolId && student.schoolId !== schoolId) {
            return res.status(403).json({ error: 'Tenant isolation violation: Access denied.' });
        }
        const effectiveSchoolId = student.schoolId;
        const schoolSetting = student.school.schoolSetting;
        const isTertiary = (0, academicMode_1.isTertiarySchool)(student.school);
        const releaseConfig = (0, academicMode_1.getAcademicReleaseConfig)(student.school.settings);
        // 3. Load Published Official Reports / Transcripts (strictly role-scoped)
        const publishedReportFilter = userRole === 'STUDENT'
            ? { publishedStudent: true }
            : { publishedParent: true };
        const publishedReports = await prisma_1.default.academicReport.findMany({
            where: {
                schoolId: effectiveSchoolId,
                OR: [
                    { studentId: student.id },
                    ...(student.userId ? [{ studentId: student.userId }] : [])
                ],
                ...publishedReportFilter
            },
            orderBy: [{ year: 'desc' }, { term: 'desc' }, { createdAt: 'desc' }]
        });
        const releasedReportPeriodKeys = new Set(publishedReports.map(r => `${String(r.term).trim()}::${String(r.year).trim()}`));
        // 4. Fetch Grades & Apply Visibility Gate (K-12: Subject Teacher + Class Teacher release; Tertiary: Course/Transcript release)
        const allRawGrades = await prisma_1.default.grade.findMany({
            where: {
                schoolId: effectiveSchoolId,
                studentId: student.id
            },
            include: {
                subject: { select: { id: true, name: true, code: true, credits: true } },
                teacher: { include: { user: { select: { name: true } } } }
            },
            orderBy: [{ year: 'desc' }, { term: 'desc' }, { createdAt: 'desc' }]
        });
        const visibleGrades = allRawGrades.filter(g => {
            const periodKey = `${String(g.term).trim()}::${String(g.year).trim()}`;
            return (0, academicMode_1.evaluateMarksVisibility)({
                isTertiary,
                config: releaseConfig,
                classId: student.classId,
                subjectId: g.subjectId,
                term: g.term,
                year: g.year,
                hasPublishedReportSnapshot: releasedReportPeriodKeys.has(periodKey)
            }).visible;
        });
        // 5. Determine active Term / Semester and Year
        let activeTerm = schoolSetting?.currentTerm || (isTertiary ? 'Semester 1' : 'Term 1');
        if (isTertiary && /^Term \d/i.test(activeTerm) && !schoolSetting?.currentTerm) {
            activeTerm = 'Semester 1';
        }
        let activeYear = schoolSetting?.runningSession ? parseInt(schoolSetting.runningSession) : new Date().getFullYear();
        if (isNaN(activeYear))
            activeYear = new Date().getFullYear();
        if (visibleGrades.length > 0) {
            const hasVisibleInCurrent = visibleGrades.some(g => g.term === activeTerm && g.year === activeYear);
            if (!hasVisibleInCurrent) {
                activeTerm = visibleGrades[0].term;
                activeYear = visibleGrades[0].year;
            }
        }
        else if (publishedReports.length > 0) {
            activeTerm = publishedReports[0].term;
            activeYear = parseInt(publishedReports[0].year) || activeYear;
        }
        else if (allRawGrades.length > 0) {
            const hasRawInCurrent = allRawGrades.some(g => g.term === activeTerm && g.year === activeYear);
            if (!hasRawInCurrent) {
                activeTerm = allRawGrades[0].term;
                activeYear = allRawGrades[0].year;
            }
        }
        // Current Term Visible Grades & Pending Counts (without leaking marks/scores)
        const currentTermRawGrades = allRawGrades.filter(g => g.term === activeTerm && g.year === activeYear);
        const currentTermGrades = visibleGrades.filter(g => g.term === activeTerm && g.year === activeYear);
        let awaitingSubjectTeacherCount = 0;
        let awaitingClassTeacherCount = 0;
        const currentPeriodKey = `${String(activeTerm).trim()}::${String(activeYear).trim()}`;
        const hasCurrentPublishedSnapshot = releasedReportPeriodKeys.has(currentPeriodKey);
        for (const g of currentTermRawGrades) {
            const status = (0, academicMode_1.evaluateMarksVisibility)({
                isTertiary,
                config: releaseConfig,
                classId: student.classId,
                subjectId: g.subjectId,
                term: g.term,
                year: g.year,
                hasPublishedReportSnapshot: hasCurrentPublishedSnapshot
            });
            if (!status.visible) {
                if (!status.subjectTeacherReleased)
                    awaitingSubjectTeacherCount++;
                else if (!status.classTeacherReleased)
                    awaitingClassTeacherCount++;
            }
        }
        const marksPendingCount = awaitingSubjectTeacherCount + awaitingClassTeacherCount;
        const marksReleased = currentTermGrades.length > 0;
        // Class aggregates strictly without leaking classmate identity
        let totalClassStudents = 1;
        if (student.classId) {
            totalClassStudents = await prisma_1.default.student.count({
                where: { classId: student.classId, schoolId: effectiveSchoolId, status: 'Enrolled' }
            });
            if (totalClassStudents === 0)
                totalClassStudents = 1;
        }
        const currentAverage = marksReleased
            ? Math.round(currentTermGrades.reduce((acc, g) => acc + (g.score / (g.maxScore || 100)) * 100, 0) / currentTermGrades.length)
            : null;
        // GPA & Credits for Tertiary (using all visible grades cumulatively AND semester GPA)
        let semesterGpa = null;
        let cumulativeGpa = null;
        let totalCreditsEarned = 0;
        if (isTertiary && visibleGrades.length > 0) {
            let semPts = 0;
            let semCr = 0;
            for (const g of currentTermGrades) {
                const pct = Math.round((g.score / (g.maxScore || 100)) * 100);
                const cr = Number(g.subject?.credits || 3) || 3;
                const pts = typeof g.gradePoint === 'number' ? g.gradePoint : (0, academicMode_1.getGpaPoint)(pct);
                semPts += pts * cr;
                semCr += cr;
            }
            semesterGpa = semCr > 0 ? Math.round((semPts / semCr) * 100) / 100 : null;
            let cumPts = 0;
            let cumCr = 0;
            for (const g of visibleGrades) {
                const pct = Math.round((g.score / (g.maxScore || 100)) * 100);
                const cr = Number(g.subject?.credits || 3) || 3;
                const pts = typeof g.gradePoint === 'number' ? g.gradePoint : (0, academicMode_1.getGpaPoint)(pct);
                cumPts += pts * cr;
                cumCr += cr;
                if (pct >= 50)
                    totalCreditsEarned += cr;
            }
            cumulativeGpa = cumCr > 0 ? Math.round((cumPts / cumCr) * 100) / 100 : null;
        }
        // Previous Term Average Calculation (using only visible grades)
        const termOrder = isTertiary
            ? ['Semester 1', 'Semester 2', 'Term 1', 'Term 2', 'Term 3']
            : ['Term 1', 'Term 2', 'Term 3', 'Semester 1', 'Semester 2'];
        const currentTermIdx = termOrder.indexOf(activeTerm);
        let prevTerm = null;
        let prevYear = activeYear;
        if (currentTermIdx > 0) {
            prevTerm = termOrder[currentTermIdx - 1];
        }
        else {
            prevTerm = isTertiary ? 'Semester 2' : 'Term 3';
            prevYear = activeYear - 1;
        }
        const previousTermGrades = visibleGrades.filter(g => g.term === prevTerm && g.year === prevYear);
        const previousAverage = previousTermGrades.length > 0
            ? Math.round(previousTermGrades.reduce((acc, g) => acc + (g.score / (g.maxScore || 100)) * 100, 0) / previousTermGrades.length)
            : null;
        const trend = currentAverage !== null && previousAverage !== null ? currentAverage - previousAverage : null;
        // Overall rank/position in class (K-12 only, strictly when marks are visible)
        let classPosition = null;
        if (!isTertiary && student.classId && marksReleased) {
            const peersGrades = await prisma_1.default.grade.findMany({
                where: {
                    schoolId: effectiveSchoolId,
                    term: activeTerm,
                    year: activeYear,
                    student: { classId: student.classId }
                },
                select: { studentId: true, subjectId: true, score: true, maxScore: true }
            });
            const visiblePeerGrades = peersGrades.filter(pg => (0, academicMode_1.evaluateMarksVisibility)({
                isTertiary: false,
                config: releaseConfig,
                classId: student.classId,
                subjectId: pg.subjectId,
                term: activeTerm,
                year: activeYear,
                hasPublishedReportSnapshot: hasCurrentPublishedSnapshot
            }).visible);
            const peerAverages = new Map();
            for (const pg of visiblePeerGrades) {
                const item = peerAverages.get(pg.studentId) || { total: 0, count: 0 };
                item.total += (pg.score / (pg.maxScore || 100)) * 100;
                item.count += 1;
                peerAverages.set(pg.studentId, item);
            }
            const rankList = [];
            peerAverages.forEach((val, sid) => {
                rankList.push({ studentId: sid, avg: val.count > 0 ? val.total / val.count : 0 });
            });
            rankList.sort((a, b) => b.avg - a.avg);
            const foundIdx = rankList.findIndex(r => r.studentId === student.id);
            if (foundIdx !== -1) {
                classPosition = foundIdx + 1;
            }
            if (!classPosition) {
                const withPos = currentTermGrades.find(g => g.classPosition);
                if (withPos && withPos.classPosition) {
                    classPosition = withPos.classPosition;
                }
            }
        }
        // Best Subject & Needs Help Subject
        let bestSubject = null;
        let needsHelpSubject = null;
        const attentionThreshold = 50;
        if (currentTermGrades.length > 0) {
            const sortedByScore = [...currentTermGrades].sort((a, b) => (b.score / (b.maxScore || 100)) - (a.score / (a.maxScore || 100)));
            const top = sortedByScore[0];
            const topScorePct = Math.round((top.score / (top.maxScore || 100)) * 100);
            bestSubject = {
                name: top.subject.name,
                score: topScorePct,
                grade: top.grade || (0, academicMode_1.getAcademicLetterGrade)(topScorePct, isTertiary)
            };
            const lowest = sortedByScore[sortedByScore.length - 1];
            const lowestScorePct = Math.round((lowest.score / (lowest.maxScore || 100)) * 100);
            if (lowestScorePct < attentionThreshold) {
                needsHelpSubject = {
                    name: lowest.subject.name,
                    score: lowestScorePct,
                    grade: lowest.grade || (0, academicMode_1.getAcademicLetterGrade)(lowestScorePct, isTertiary),
                    threshold: attentionThreshold
                };
            }
        }
        // Conduct Status & Termly Comment (only surface termly comment for released reports)
        const latestCommentEver = publishedReports.length > 0
            ? await prisma_1.default.termlyComment.findFirst({
                where: {
                    schoolId: effectiveSchoolId,
                    studentId: student.id
                },
                orderBy: [{ year: 'desc' }, { term: 'desc' }, { createdAt: 'desc' }]
            })
            : null;
        let conductStatus = marksReleased ? 'Good' : 'Pending';
        if (currentAverage !== null) {
            if (currentAverage >= 80)
                conductStatus = 'Excellent';
            else if (currentAverage >= 60)
                conductStatus = 'Satisfactory';
            else
                conductStatus = 'Needs Attention';
        }
        // Sparkline progression across recent terms (visible marks only)
        const progressionMap = new Map();
        for (const g of visibleGrades) {
            const key = `${g.year}-${g.term}`;
            const item = progressionMap.get(key) || { term: g.term, year: g.year, total: 0, count: 0 };
            item.total += (g.score / (g.maxScore || 100)) * 100;
            item.count += 1;
            progressionMap.set(key, item);
        }
        const progressionList = [];
        progressionMap.forEach((val) => {
            progressionList.push({
                label: `${val.term} ${val.year}`,
                term: val.term,
                year: val.year,
                score: Math.round(val.total / (val.count || 1))
            });
        });
        progressionList.sort((a, b) => {
            if (a.year !== b.year)
                return a.year - b.year;
            return termOrder.indexOf(a.term) - termOrder.indexOf(b.term);
        });
        const sparklineData = progressionList.slice(-4);
        // Check Official Report release state (MUST be explicitly released by Class Teacher / Registrar / Admin)
        const classReportEntry = releaseConfig.classReports[(0, academicMode_1.buildClassTermKey)(student.classId, activeTerm, activeYear)];
        const reportsReleased = Boolean(publishedReports.length > 0 || classReportEntry?.reportsReleased);
        const latestReport = publishedReports[0] || null;
        // Subject Breakdown Details (ONLY for visible/released grades!)
        let classAssignments = [];
        if (student.classId && marksReleased) {
            classAssignments = await prisma_1.default.assignment.findMany({
                where: {
                    schoolId: effectiveSchoolId,
                    classId: student.classId
                },
                include: {
                    submissions: {
                        where: { studentId: student.id }
                    }
                },
                orderBy: { dueDate: 'desc' }
            });
        }
        const subjectBreakdown = currentTermGrades.map(g => {
            const scorePct = Math.round((g.score / (g.maxScore || 100)) * 100);
            const credits = Number(g.subject?.credits || 3) || 3;
            const gradePoint = typeof g.gradePoint === 'number' ? g.gradePoint : (0, academicMode_1.getGpaPoint)(scorePct);
            let recentAssessments = [];
            if (Array.isArray(g.assessmentEntries)) {
                recentAssessments = g.assessmentEntries.map((ae, i) => ({
                    id: `ae-${i}`,
                    title: ae.title || ae.name || `Assessment ${i + 1}`,
                    category: ae.type || ae.category || 'Assessment',
                    date: ae.date || ae.createdAt || '',
                    score: ae.score ?? null,
                    maxScore: ae.maxScore || 100,
                    status: 'Graded'
                }));
            }
            const subjAssignments = classAssignments.filter(a => a.subjectId === g.subjectId);
            const missingWork = [];
            for (const assign of subjAssignments) {
                const sub = assign.submissions?.[0];
                if (sub) {
                    recentAssessments.push({
                        id: assign.id,
                        title: assign.title,
                        category: assign.category || 'Assignment',
                        date: sub.submittedAt ? new Date(sub.submittedAt).toLocaleDateString() : '',
                        score: sub.grade !== null && sub.grade !== undefined ? sub.grade : null,
                        maxScore: assign.maxScore || 100,
                        status: sub.status === 'GRADED' ? 'Graded' : 'Submitted'
                    });
                }
                else {
                    const isOverdue = new Date(assign.dueDate) < new Date();
                    if (isOverdue) {
                        missingWork.push({
                            id: assign.id,
                            title: assign.title,
                            dueDate: new Date(assign.dueDate).toLocaleDateString(),
                            category: assign.category || 'Assignment'
                        });
                    }
                }
            }
            const classAvg = !isTertiary ? (g.classAverage ?? null) : null;
            return {
                id: g.id,
                subjectId: g.subjectId,
                subjectName: g.subject.name,
                subjectCode: g.subject.code || null,
                credits,
                gradePoint,
                score: scorePct,
                maxScore: g.maxScore || 100,
                grade: g.grade || (0, academicMode_1.getAcademicLetterGrade)(scorePct, isTertiary),
                classAverage: classAvg,
                teacherComment: g.comment,
                teacherName: g.teacher?.user?.name || null,
                recentAssessments,
                missingWorkCount: missingWork.length,
                missingWork
            };
        });
        // Year-on-year History (Grouped by Year from visibleGrades only)
        const yearsMap = new Map();
        for (const g of visibleGrades) {
            const y = g.year;
            if (!yearsMap.has(y)) {
                yearsMap.set(y, {
                    year: y,
                    className: student.class?.name || 'Class',
                    terms: new Map()
                });
            }
            const yData = yearsMap.get(y);
            if (!yData.terms.has(g.term)) {
                yData.terms.set(g.term, { term: g.term, scores: [], credits: [], points: [] });
            }
            const scorePct = (g.score / (g.maxScore || 100)) * 100;
            const cr = Number(g.subject?.credits || 3) || 3;
            const pts = typeof g.gradePoint === 'number' ? g.gradePoint : (0, academicMode_1.getGpaPoint)(scorePct);
            const tBucket = yData.terms.get(g.term);
            tBucket.scores.push(scorePct);
            tBucket.credits.push(cr);
            tBucket.points.push(pts);
        }
        const history = [];
        const sortedYears = Array.from(yearsMap.keys()).sort((a, b) => b - a);
        for (const y of sortedYears) {
            const yData = yearsMap.get(y);
            let allScoresInYear = [];
            let totalCrYear = 0;
            let totalPtsYear = 0;
            const termsList = [];
            const termsInYear = Array.from(yData.terms.values()).sort((a, b) => termOrder.indexOf(a.term) - termOrder.indexOf(b.term));
            for (const t of termsInYear) {
                const termAvg = t.scores.length > 0
                    ? Math.round(t.scores.reduce((a, b) => a + b, 0) / t.scores.length)
                    : 0;
                const termCr = t.credits.reduce((a, b) => a + b, 0);
                const termPts = t.points.reduce((sum, p, i) => sum + p * t.credits[i], 0);
                const termGpa = termCr > 0 ? Math.round((termPts / termCr) * 100) / 100 : null;
                allScoresInYear = allScoresInYear.concat(t.scores);
                totalCrYear += termCr;
                totalPtsYear += termPts;
                termsList.push({
                    term: t.term,
                    average: termAvg,
                    gpa: termGpa,
                    credits: termCr,
                    grade: (0, academicMode_1.getAcademicLetterGrade)(termAvg, isTertiary),
                    subjectsCount: t.scores.length
                });
            }
            const yearAvg = allScoresInYear.length > 0
                ? Math.round(allScoresInYear.reduce((a, b) => a + b, 0) / allScoresInYear.length)
                : 0;
            const yearGpa = totalCrYear > 0 ? Math.round((totalPtsYear / totalCrYear) * 100) / 100 : null;
            const isCurrentYear = y === activeYear;
            history.push({
                year: y,
                className: yData.className,
                average: yearAvg,
                gpa: yearGpa,
                credits: totalCrYear,
                position: isTertiary
                    ? `${totalCrYear} Credits (${yearGpa?.toFixed(2) || '0.00'} GPA)`
                    : isCurrentYear && classPosition
                        ? `${classPosition} of ${totalClassStudents}`
                        : 'Completed',
                finalGrade: (0, academicMode_1.getAcademicLetterGrade)(yearAvg, isTertiary),
                status: isCurrentYear ? 'In Progress' : 'Completed',
                terms: termsList
            });
        }
        const overallGrade = currentAverage !== null ? (0, academicMode_1.getAcademicLetterGrade)(currentAverage, isTertiary) : 'Pending';
        const classification = currentAverage !== null ? (0, academicMode_1.getClassificationLabel)(currentAverage, isTertiary) : 'Pending';
        res.json({
            isTertiary,
            institutionType: student.school.type || 'secondary',
            student: {
                id: student.id,
                name: student.name,
                studentId: student.studentId,
                className: student.class?.name || 'Class',
                classId: student.classId,
                schoolName: student.school.name,
                standing: student.standing || 'Good Standing',
                part: student.part || 1
            },
            activeTerm,
            activeYear,
            overview: {
                term: activeTerm,
                year: activeYear,
                className: student.class?.name || 'Class',
                currentAverage,
                previousAverage,
                trend,
                classPosition,
                totalClassStudents,
                overallGrade,
                classification,
                conductStatus,
                bestSubject,
                needsHelpSubject,
                progression: sparklineData,
                targetAverage: 80,
                latestReportId: latestReport?.id || null,
                marksReleased,
                marksPendingCount,
                awaitingSubjectTeacherCount,
                awaitingClassTeacherCount,
                reportsReleased,
                gpa: semesterGpa,
                cumulativeGpa,
                totalCredits: totalCreditsEarned,
                studentStanding: student.standing || 'Good Standing'
            },
            subjectBreakdown,
            reportCards: publishedReports.map(r => ({
                id: r.id,
                term: r.term,
                year: r.year,
                publishedAt: r.createdAt,
                availableDate: new Date(r.createdAt).toLocaleDateString(),
                downloadUrl: `/api/reports/download/${r.id}`,
                documentType: isTertiary ? 'OFFICIAL_TRANSCRIPT' : 'TERM_REPORT'
            })),
            cumulativeTranscriptDownloadUrl: isTertiary && (visibleGrades.length > 0 || publishedReports.length > 0)
                ? `/api/reports/download/cumulative-transcript-${student.id}`
                : null,
            principalComment: latestCommentEver ? {
                term: latestCommentEver.term,
                year: latestCommentEver.year,
                comment: latestCommentEver.principalComment || null,
                classTeacherComment: latestCommentEver.classTeacherComment || null
            } : null,
            history
        });
    }
    catch (error) {
        console.error('Error fetching parent academics summary:', error);
        res.status(500).json({ error: 'Failed to fetch academic summary: ' + error.message });
    }
});
/**
 * @route   GET /api/reports/my
 * @desc    Get reports / transcripts for the current student or parent
 */
router.get('/my', auth_1.requireAuth, async (req, res) => {
    const userId = req.user.id;
    const role = req.user.role;
    try {
        let reports = [];
        if (role === 'STUDENT') {
            reports = await prisma_1.default.academicReport.findMany({
                where: { studentId: userId, publishedStudent: true },
                orderBy: [{ year: 'desc' }, { createdAt: 'desc' }]
            });
        }
        else if (role === 'PARENT') {
            const parent = await prisma_1.default.parent.findUnique({
                where: { userId },
                include: {
                    students: {
                        where: { status: 'APPROVED' },
                        include: { student: { select: { id: true, userId: true, name: true } } }
                    }
                }
            });
            if (parent) {
                const allIds = parent.students.flatMap(ps => [ps.studentId, ps.student?.userId].filter(Boolean));
                if (allIds.length > 0) {
                    reports = await prisma_1.default.academicReport.findMany({
                        where: {
                            studentId: { in: allIds },
                            publishedParent: true
                        },
                        include: { student: { select: { name: true, student: { select: { id: true, name: true } } } } },
                        orderBy: [{ year: 'desc' }, { createdAt: 'desc' }]
                    });
                }
            }
        }
        res.json(reports);
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to fetch reports' });
    }
});
/**
 * @route   POST /api/reports/template
 * @desc    [ADMIN] Update report template and signature
 */
router.post('/template', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN'), upload_1.signatureUpload.single('signature'), async (req, res) => {
    const { config } = req.body;
    const signatureUrl = req.file ? `/storage/${req.uploadCategoryPath}/${req.file.filename}` : undefined;
    try {
        const template = await prisma_1.default.reportTemplate.upsert({
            where: { schoolId: String(req.user.schoolId) },
            update: {
                config: config ? JSON.parse(config) : undefined,
                ...(signatureUrl && { signatureUrl })
            },
            create: {
                schoolId: String(req.user.schoolId),
                config: config ? JSON.parse(config) : { primaryColor: '#3182ce', showAttendance: true },
                signatureUrl: signatureUrl || null
            }
        });
        res.json(template);
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to update template' });
    }
});
/**
 * @route   GET /api/reports/template
 * @desc    Get school report template + school branding info
 */
router.get('/template', auth_1.requireAuth, async (req, res) => {
    try {
        const schoolId = String(req.user.schoolId);
        const [template, school] = await Promise.all([
            prisma_1.default.reportTemplate.findFirst({ where: { schoolId } }),
            prisma_1.default.school.findUnique({
                where: { id: schoolId },
                select: {
                    name: true,
                    address: true,
                    type: true,
                    phone: true,
                    email: true,
                    website: true,
                    branding: true,
                    customContent: true
                }
            })
        ]);
        const branding = school?.branding;
        const customContent = school?.customContent;
        const enriched = {
            ...(template || { config: { primaryColor: '#3182ce' } }),
            school: {
                name: school?.name || 'School',
                address: school?.address || '',
                type: school?.type || 'secondary',
                phone: school?.phone || '',
                email: school?.email || '',
                website: school?.website || '',
                motto: customContent?.motto || '',
                logoUrl: branding?.logo
                    ? (branding.logo.startsWith('http') ? branding.logo : `/api/storage/media/global/${branding.logo}`)
                    : null
            }
        };
        res.json(enriched);
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to fetch template' });
    }
});
/**
 * @route   PATCH /api/reports/cert-template
 * @desc    [ADMIN] Upload certificate background template
 */
router.patch('/cert-template', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'BURSAR'), upload_1.brandingUpload.single('template'), async (req, res) => {
    try {
        const templatePath = req.uploadCategoryPath && req.file
            ? `${req.uploadCategoryPath}/${req.file.filename}`
            : undefined;
        if (!templatePath)
            return res.status(400).json({ error: 'No template file uploaded' });
        const schoolId = String(req.user.schoolId);
        const existing = await prisma_1.default.reportTemplate.findFirst({ where: { schoolId } });
        const config = existing ? existing.config || {} : {};
        config.certTemplateUrl = templatePath;
        const updated = await prisma_1.default.reportTemplate.upsert({
            where: { schoolId },
            update: { config },
            create: { schoolId, config }
        });
        res.json({ success: true, certTemplateUrl: templatePath, config: updated.config });
    }
    catch (error) {
        console.error('Certificate Template upload error:', error);
        res.status(500).json({ error: 'Failed to update certificate template' });
    }
});
/**
 * @route   PATCH /api/reports/report-template
 * @desc    [ADMIN] Upload report background template
 */
router.patch('/report-template', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'BURSAR'), upload_1.brandingUpload.single('template'), async (req, res) => {
    try {
        const templatePath = req.uploadCategoryPath && req.file
            ? `${req.uploadCategoryPath}/${req.file.filename}`
            : undefined;
        if (!templatePath)
            return res.status(400).json({ error: 'No template file uploaded' });
        const schoolId = String(req.user.schoolId);
        const existing = await prisma_1.default.reportTemplate.findFirst({ where: { schoolId } });
        const config = existing ? existing.config || {} : {};
        config.reportTemplateUrl = templatePath;
        const updated = await prisma_1.default.reportTemplate.upsert({
            where: { schoolId },
            update: { config },
            create: { schoolId, config }
        });
        res.json({ success: true, reportTemplateUrl: templatePath, config: updated.config });
    }
    catch (error) {
        console.error('Report Template upload error:', error);
        res.status(500).json({ error: 'Failed to update report template' });
    }
});
/**
 * @route   PATCH /api/reports/receipt-logo
 * @desc    [ADMIN] Upload receipt logo
 */
router.patch('/receipt-logo', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'BURSAR'), upload_1.brandingUpload.single('logo'), async (req, res) => {
    try {
        const logoPath = req.uploadCategoryPath && req.file
            ? `${req.uploadCategoryPath}/${req.file.filename}`
            : undefined;
        if (!logoPath)
            return res.status(400).json({ error: 'No logo file uploaded' });
        const schoolId = String(req.user.schoolId);
        const existing = await prisma_1.default.reportTemplate.findFirst({ where: { schoolId } });
        const config = existing ? existing.config || {} : {};
        config.receiptLogoUrl = logoPath;
        const updated = await prisma_1.default.reportTemplate.upsert({
            where: { schoolId },
            update: { config },
            create: { schoolId, config }
        });
        res.json({ success: true, receiptLogoUrl: logoPath, config: updated.config });
    }
    catch (error) {
        console.error('Receipt Logo upload error:', error);
        res.status(500).json({ error: 'Failed to update receipt logo' });
    }
});
/**
 * @route   PATCH /api/reports/consultation-logo
 * @desc    [ADMIN] Upload consultation logo
 */
router.patch('/consultation-logo', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'CLINIC'), upload_1.brandingUpload.single('logo'), async (req, res) => {
    try {
        const logoPath = req.uploadCategoryPath && req.file
            ? `${req.uploadCategoryPath}/${req.file.filename}`
            : undefined;
        if (!logoPath)
            return res.status(400).json({ error: 'No logo file uploaded' });
        const schoolId = String(req.user.schoolId);
        const existing = await prisma_1.default.reportTemplate.findFirst({ where: { schoolId } });
        const config = existing ? existing.config || {} : {};
        config.consultationLogoUrl = logoPath;
        const updated = await prisma_1.default.reportTemplate.upsert({
            where: { schoolId },
            update: { config },
            create: { schoolId, config }
        });
        res.json({ success: true, consultationLogoUrl: logoPath, config: updated.config });
    }
    catch (error) {
        console.error('Consultation Logo upload error:', error);
        res.status(500).json({ error: 'Failed to update consultation logo' });
    }
});
/**
 * @route   GET /api/reports/download/:id
 * @desc    Generate and download PDF report card (K-12) or official academic transcript (Tertiary)
 */
router.get('/download/:id', auth_1.requireAuth, async (req, res) => {
    const id = String(req.params.id);
    const userId = req.user.id;
    const role = req.user.role;
    try {
        // Special route for Tertiary Cumulative Academic Transcript PDF
        if (id.startsWith('cumulative-transcript-')) {
            const targetStudentId = id.replace('cumulative-transcript-', '');
            const student = await prisma_1.default.student.findUnique({
                where: { id: targetStudentId },
                include: {
                    class: true,
                    school: true,
                    grades: {
                        include: {
                            subject: { select: { id: true, name: true, code: true, credits: true } }
                        },
                        orderBy: [{ year: 'asc' }, { term: 'asc' }]
                    },
                    termlyComments: { orderBy: [{ year: 'desc' }, { createdAt: 'desc' }], take: 1 }
                }
            });
            if (!student)
                return res.status(404).json({ error: 'Student not found' });
            if (role === 'STUDENT' && student.userId !== userId && student.id !== userId) {
                return res.status(403).json({ error: 'Access denied' });
            }
            if (role === 'PARENT') {
                const parent = await prisma_1.default.parent.findUnique({
                    where: { userId },
                    include: { students: { where: { status: 'APPROVED' } } }
                });
                if (!parent || !parent.students.some(ps => ps.studentId === student.id)) {
                    return res.status(403).json({ error: 'Access denied to this student transcript' });
                }
            }
            const isTertiary = (0, academicMode_1.isTertiarySchool)(student.school);
            const releaseConfig = (0, academicMode_1.getAcademicReleaseConfig)(student.school.settings);
            const publishedReports = await prisma_1.default.academicReport.findMany({
                where: {
                    schoolId: student.schoolId,
                    OR: [{ studentId: student.id }, ...(student.userId ? [{ studentId: student.userId }] : [])],
                    ...(role === 'STUDENT' ? { publishedStudent: true } : { publishedParent: true })
                }
            });
            const releasedPeriods = new Set(publishedReports.map(r => `${r.term.trim()}::${String(r.year).trim()}`));
            const visibleGrades = student.grades.filter(g => (0, academicMode_1.evaluateMarksVisibility)({
                isTertiary,
                config: releaseConfig,
                classId: student.classId,
                subjectId: g.subjectId,
                term: g.term,
                year: g.year,
                hasPublishedReportSnapshot: releasedPeriods.has(`${g.term.trim()}::${String(g.year).trim()}`)
            }).visible);
            const templateRec = await prisma_1.default.reportTemplate.findFirst({ where: { schoolId: student.schoolId } });
            const customContent = student.school.customContent || {};
            const mappedGrades = visibleGrades.map(g => {
                const pct = Math.round((g.score / (g.maxScore || 100)) * 100);
                return {
                    subject: {
                        name: `${g.subject?.name || 'Course'} (${g.term} ${g.year})`,
                        code: g.subject?.code || '',
                        credits: g.subject?.credits || 3
                    },
                    credits: g.subject?.credits || 3,
                    score: pct,
                    grade: g.grade || (0, academicMode_1.getAcademicLetterGrade)(pct, isTertiary),
                    gradePoint: g.gradePoint ?? (0, academicMode_1.getGpaPoint)(pct),
                    teacherComment: g.comment || undefined
                };
            });
            const avg = mappedGrades.length > 0
                ? Math.round(mappedGrades.reduce((s, g) => s + g.score, 0) / mappedGrades.length)
                : 0;
            await (0, pdf_generator_1.generateAcademicReportPDF)({
                student: {
                    name: student.name,
                    studentId: student.studentId,
                    class: student.class ? { name: student.class.name, level: student.class.level } : undefined
                },
                grades: mappedGrades,
                attendance: { present: 0, absent: 0, rate: 100 },
                school: {
                    name: student.school.name,
                    address: student.school.address || undefined,
                    email: student.school.email,
                    phone: student.school.phone || undefined,
                    type: student.school.type,
                    levels: student.school.levels,
                    motto: customContent.motto || undefined,
                    branding: student.school.branding
                },
                term: 'All Semesters',
                year: String(new Date().getFullYear()),
                isTertiary,
                isCumulativeTranscript: true,
                classification: (0, academicMode_1.getClassificationLabel)(avg, isTertiary),
                principalComment: student.termlyComments?.[0]?.principalComment || null,
                signatureUrl: templateRec?.signatureUrl || null
            }, res);
            return;
        }
        const report = await prisma_1.default.academicReport.findFirst({
            where: { id }
        });
        if (!report)
            return res.status(404).json({ error: 'Report not found' });
        // Security check: Only the student, their parent, or school staff
        if (role === 'STUDENT') {
            const stu = await prisma_1.default.student.findFirst({ where: { userId } });
            if (report.studentId !== userId && report.studentId !== stu?.id) {
                return res.status(403).json({ error: 'Access denied' });
            }
            if (!report.publishedStudent) {
                return res.status(403).json({ error: 'Report has not been released to students yet.' });
            }
        }
        if (role === 'PARENT') {
            const parent = await prisma_1.default.parent.findUnique({
                where: { userId },
                include: { students: { where: { status: 'APPROVED' }, include: { student: true } } }
            });
            if (!parent)
                return res.status(403).json({ error: 'Access denied: No linked parent profile' });
            const allowedStudentIds = parent.students.map(s => s.studentId);
            const allowedUserIds = parent.students.map(s => s.student.userId).filter(Boolean);
            if (!allowedStudentIds.includes(report.studentId) && !allowedUserIds.includes(report.studentId)) {
                return res.status(403).json({ error: 'Access denied to this student report card' });
            }
            if (!report.publishedParent) {
                return res.status(403).json({ error: 'Report has not been released by the Class Teacher yet.' });
            }
        }
        const reportData = report.data;
        // Enrich with school branding & report template signature
        const [school, templateRec] = await Promise.all([
            prisma_1.default.school.findUnique({ where: { id: report.schoolId } }),
            prisma_1.default.reportTemplate.findFirst({ where: { schoolId: report.schoolId } })
        ]);
        const isTertiary = (0, academicMode_1.isTertiarySchool)(school);
        const customContent = school?.customContent || {};
        const rawGrades = Array.isArray(reportData.grades)
            ? reportData.grades
            : Array.isArray(reportData.student?.grades)
                ? reportData.student.grades
                : [];
        const attendanceList = Array.isArray(reportData.attendance)
            ? reportData.attendance
            : Array.isArray(reportData.student?.attendance)
                ? reportData.student.attendance
                : [];
        const presentCount = attendanceList.filter((a) => String(a.status).toLowerCase() === 'present').length;
        const absentCount = attendanceList.filter((a) => String(a.status).toLowerCase() === 'absent').length;
        const totalAtt = presentCount + absentCount;
        const studentRecord = await prisma_1.default.student.findFirst({
            where: {
                schoolId: report.schoolId,
                OR: [{ userId: report.studentId }, { id: report.studentId }]
            },
            select: { id: true, standing: true }
        });
        const termComment = studentRecord
            ? await prisma_1.default.termlyComment.findFirst({
                where: {
                    schoolId: report.schoolId,
                    studentId: studentRecord.id,
                    term: report.term,
                    year: parseInt(report.year) || new Date().getFullYear()
                }
            })
            : null;
        // Map to PDF Generator Interface
        const mappedGrades = rawGrades.map((g) => {
            const scoreVal = typeof g.score === 'number' ? Math.round((g.score / (g.maxScore || 100)) * 100) : 0;
            const subjName = (typeof g.subject === 'object' ? g.subject?.name : g.subject) ||
                g.subjectName ||
                'Subject';
            const subjCode = (typeof g.subject === 'object' ? g.subject?.code : g.subjectCode) || '';
            const credits = g.credits || g.subject?.credits || 3;
            return {
                subject: { name: subjName, code: subjCode, credits },
                credits,
                score: scoreVal,
                grade: g.grade || (0, academicMode_1.getAcademicLetterGrade)(scoreVal, isTertiary),
                gradePoint: g.gradePoint ?? (0, academicMode_1.getGpaPoint)(scoreVal),
                teacherComment: g.comment || g.teacherComment || g.feedback || undefined
            };
        });
        const avg = mappedGrades.length > 0
            ? Math.round(mappedGrades.reduce((s, g) => s + g.score, 0) / mappedGrades.length)
            : 0;
        const pdfData = {
            student: {
                name: reportData.name || reportData.student?.name || 'Student',
                studentId: reportData.studentId || reportData.student?.studentId || 'N/A',
                class: reportData.class || reportData.student?.class
            },
            grades: mappedGrades,
            attendance: {
                present: presentCount,
                absent: absentCount,
                rate: totalAtt > 0 ? Math.round((presentCount / totalAtt) * 100) : 100
            },
            school: {
                name: school?.name || 'Academic Institution',
                address: school?.address || undefined,
                email: school?.email,
                phone: school?.phone || undefined,
                type: school?.type,
                levels: school?.levels,
                motto: customContent.motto || undefined,
                branding: school?.branding
            },
            term: report.term,
            year: report.year,
            isTertiary,
            classification: (0, academicMode_1.getClassificationLabel)(avg, isTertiary),
            classTeacherComment: reportData.classTeacherComment || termComment?.classTeacherComment || null,
            principalComment: reportData.principalComment || termComment?.principalComment || null,
            globalComment: reportData.globalComment || null,
            signatureUrl: templateRec?.signatureUrl || null
        };
        await (0, pdf_generator_1.generateAcademicReportPDF)(pdfData, res);
    }
    catch (error) {
        console.error('PDF Download Error:', error);
        res.status(500).json({ error: 'Failed to generate PDF' });
    }
});
/**
 * @route   GET /api/reports/principal-comments/:classId
 * @desc    [ADMIN/TEACHER] Get students and their principal comments for a class
 */
router.get('/principal-comments/:classId', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'TEACHER'), async (req, res) => {
    const { classId } = req.params;
    const { term, year, subjectId } = req.query;
    const schoolId = req.user.schoolId;
    try {
        const students = await prisma_1.default.student.findMany({
            where: { classId: String(classId), schoolId: String(schoolId) },
            include: {
                termlyComments: {
                    where: {
                        term: String(term),
                        year: parseInt(String(year))
                    }
                },
                grades: {
                    where: {
                        subjectId: String(subjectId),
                        term: String(term),
                        year: parseInt(String(year))
                    },
                    include: { subject: { select: { name: true } } }
                }
            },
            orderBy: { name: 'asc' }
        });
        res.json(students);
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to fetch principal comments' });
    }
});
/**
 * @route   POST /api/reports/principal-comments/bulk
 * @desc    [ADMIN] Bulk save principal comments
 */
router.post('/principal-comments/bulk', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN'), async (req, res) => {
    const { term, year, comments } = req.body;
    const schoolId = req.user.schoolId;
    // comments: Array<{ studentId: string, principalComment: string }>
    try {
        const operations = comments.map((c) => {
            return prisma_1.default.termlyComment.upsert({
                where: {
                    schoolId_studentId_term_year: {
                        schoolId,
                        studentId: c.studentId,
                        term,
                        year: parseInt(year)
                    }
                },
                update: {
                    principalComment: c.principalComment
                },
                create: {
                    schoolId,
                    studentId: c.studentId,
                    term,
                    year: parseInt(year),
                    principalComment: c.principalComment
                }
            });
        });
        await prisma_1.default.$transaction(operations);
        res.json({ success: true });
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to save comments: ' + error.message });
    }
});
exports.default = router;
