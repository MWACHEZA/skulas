"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const prisma_1 = __importDefault(require("../lib/prisma"));
const auth_1 = require("../middleware/auth");
const audit_1 = require("../utils/audit");
const router = (0, express_1.Router)();
// All routes here require authentication; mutating routes require SCHOOL_ADMIN or SUPER_ADMIN role
router.use((req, res, next) => (0, auth_1.requireAuth)(req, res, next));
router.use((req, res, next) => {
    if (req.method === 'GET' && req.path.startsWith('/announcements')) {
        return next();
    }
    return (0, auth_1.requireRole)('SCHOOL_ADMIN', 'SUPER_ADMIN')(req, res, next);
});
/**
 * @route   PATCH /api/admin/branding
 * @desc    Update school branding (colors, logo)
 */
router.patch('/branding', async (req, res) => {
    const { branding } = req.body;
    const schoolId = req.user?.schoolId;
    if (!schoolId)
        return res.status(400).json({ error: 'No school associated with user' });
    try {
        const school = await prisma_1.default.school.update({
            where: { id: schoolId },
            data: { branding },
        });
        await (0, audit_1.logAction)(req, 'UPDATE_BRANDING', 'School', schoolId, { branding });
        res.json({ success: true, branding: school.branding });
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to update branding' });
    }
});
/**
 * @route   POST /api/admin/news
 * @desc    Add a news item
 */
router.post('/news', async (req, res) => {
    const { title, content, image } = req.body;
    const schoolId = req.user?.schoolId;
    if (!schoolId)
        return res.status(400).json({ error: 'No school associated with user' });
    try {
        const news = await prisma_1.default.news.create({
            data: {
                title,
                content,
                image, // Reference to stored file (URL)
                schoolId,
            },
        });
        await (0, audit_1.logAction)(req, 'CREATE_NEWS', 'News', news.id, { title });
        res.json(news);
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to create news' });
    }
});
/**
 * @route   DELETE /api/admin/news/:id
 * @desc    Delete a news item
 */
router.delete('/news/:id', async (req, res) => {
    const id = req.params.id;
    const schoolId = req.user?.schoolId;
    try {
        const news = await prisma_1.default.news.findFirst({ where: { id } });
        if (!news || news.schoolId !== schoolId) {
            return res.status(403).json({ error: 'Unauthorized to delete this news' });
        }
        await prisma_1.default.news.delete({ where: { id } });
        await (0, audit_1.logAction)(req, 'DELETE_NEWS', 'News', id);
        res.json({ success: true });
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to delete news' });
    }
});
/**
 * @route   GET /api/admin/announcements
 * @desc    Get all announcements
 */
router.get('/announcements', async (req, res) => {
    const { category } = req.query;
    try {
        let schoolId = req.user?.schoolId || req.headers['x-school-id'];
        if (!schoolId && req.user?.role === 'PARENT') {
            const parent = await prisma_1.default.parent.findUnique({
                where: { userId: req.user.id },
                include: { students: { include: { student: true } } }
            });
            if (parent && parent.students.length > 0) {
                schoolId = parent.students[0].student.schoolId;
            }
        }
        const where = schoolId ? { schoolId } : {};
        if (category && category !== 'ALL') {
            where.category = String(category);
        }
        const list = await prisma_1.default.announcement.findMany({
            where,
            orderBy: { publishedAt: 'desc' },
        });
        res.json(list);
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to fetch announcements' });
    }
});
/**
 * @route   POST /api/admin/announcements
 * @desc    Create announcement with multi-portal visibility and category
 */
router.post('/announcements', async (req, res) => {
    const { title, content, category, visiblePortals, isPublic, expiresAt, publishedAt } = req.body;
    const schoolId = req.user.schoolId;
    try {
        let parsedPublishedAt = new Date();
        if (publishedAt) {
            const d = new Date(publishedAt);
            if (!isNaN(d.getTime()))
                parsedPublishedAt = d;
        }
        const announcement = await prisma_1.default.announcement.create({
            data: {
                title,
                content,
                category: category || 'General',
                visiblePortals: visiblePortals || ['ALL'],
                isPublic: !!isPublic,
                publishedAt: parsedPublishedAt,
                expiresAt: expiresAt ? new Date(expiresAt) : null,
                schoolId,
            },
        });
        await (0, audit_1.logAction)(req, 'CREATE_ANNOUNCEMENT', 'Announcement', announcement.id, { title });
        res.json(announcement);
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to create announcement' });
    }
});
/**
 * @route   PUT /api/content/announcements/:id
 * @desc    Update announcement
 */
router.put('/announcements/:id', async (req, res) => {
    const id = req.params.id;
    const { title, content, category, visiblePortals, isPublic, expiresAt, publishedAt } = req.body;
    try {
        const updateData = {
            title,
            content,
            visiblePortals,
            isPublic,
            expiresAt: expiresAt ? new Date(expiresAt) : null,
        };
        if (category)
            updateData.category = category;
        if (publishedAt) {
            const d = new Date(publishedAt);
            if (!isNaN(d.getTime()))
                updateData.publishedAt = d;
        }
        await prisma_1.default.announcement.updateMany({
            where: { id, schoolId: req.user.schoolId },
            data: updateData
        });
        res.json({ success: true });
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to update announcement' });
    }
});
/**
 * @route   DELETE /api/admin/announcements/:id
 * @desc    Delete announcement
 */
router.delete('/announcements/:id', async (req, res) => {
    const id = req.params.id;
    try {
        await prisma_1.default.announcement.deleteMany({
            where: { id, schoolId: req.user.schoolId },
        });
        await (0, audit_1.logAction)(req, 'DELETE_ANNOUNCEMENT', 'Announcement', id);
        res.json({ success: true });
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to delete announcement' });
    }
});
// Similar routes for Gallery, Clubs, Sports...
// Placeholder for brevity but structure is identical: check schoolId isolation.
exports.default = router;
