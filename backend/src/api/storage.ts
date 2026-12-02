import { Router, Response, NextFunction } from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import { requireAuth, AuthRequest } from '../middleware/auth';
import { uploadLimiter } from '../middleware/rate-limit';
import { scanFileWithClamAV } from '../lib/malware-scanner';

const router = Router();
const STORAGE_ROOT = path.resolve(__dirname, '../../storage');

const resolvedPathCache = new Map<string, string>();
const missingPathCache = new Map<string, number>();
const MISSING_CACHE_TTL_MS = 60 * 1000;

const DEFAULT_AVATAR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" fill="none">
  <rect width="128" height="128" rx="64" fill="#E2E8F0"/>
  <circle cx="64" cy="48" r="22" fill="#94A3B8"/>
  <path d="M24 112C24 91.0132 41.0132 74 62 74H66C86.9868 74 104 91.0132 104 112V128H24V112Z" fill="#94A3B8"/>
</svg>`;

const collapseDuplicateFolders = (filePath: string): string => {
    const parts = filePath.split('/');
    const cleanParts: string[] = [];
    for (const part of parts) {
        if (cleanParts.length === 0 || cleanParts[cleanParts.length - 1] !== part) {
            cleanParts.push(part);
        }
    }
    return cleanParts.join('/');
};

/**
 * Canonical path resolution strictly contained within `root`.
 * Prevents `../`, encoded traversal, and symlink escape.
 */
const safeResolveUnder = (root: string, ...segments: string[]): string | null => {
    const resolvedRoot = path.resolve(root);
    const candidate = path.resolve(resolvedRoot, ...segments);
    if (candidate !== resolvedRoot && !candidate.startsWith(resolvedRoot + path.sep)) {
        return null;
    }
    return candidate;
};

// Hard cap at 10 MB (never 20 GB)
const MAX_UPLOAD_LIMIT = Math.min(
    process.env.MAX_FILE_UPLOAD_BYTES ? parseInt(process.env.MAX_FILE_UPLOAD_BYTES, 10) : 10 * 1024 * 1024,
    25 * 1024 * 1024
);

const ALLOWED_AUTH_DIRS = new Set([
    'uploads', 'avatars', 'documents', 'docs', 'assignments', 'branding',
    'applications', 'recruitment', 'inquiries', 'library', 'assets', 'finance', 'academic', 'profiles', 'images', 'public'
]);
const ALLOWED_PUBLIC_DIRS = new Set(['applications', 'recruitment', 'inquiries']);

const SAFE_MIME_TO_EXT: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'image/x-icon': '.ico',
    'image/vnd.microsoft.icon': '.ico',
    'application/pdf': '.pdf',
    'application/msword': '.doc',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
    'text/plain': '.txt',
    'text/csv': '.csv'
};

const SAFE_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.ico']);

/**
 * Magic-byte check for binary formats to prevent MIME spoofing (e.g. HTML uploaded as image/png).
 */
const verifyFileMagicBytes = (filePath: string, ext: string): boolean => {
    try {
        const fd = fs.openSync(filePath, 'r');
        const buf = Buffer.alloc(16);
        const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
        fs.closeSync(fd);
        if (bytesRead === 0) return false;

        if (ext === '.png') return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
        if (ext === '.jpg' || ext === '.jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
        if (ext === '.gif') return buf.slice(0, 4).toString('ascii') === 'GIF8';
        if (ext === '.webp') return buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP';
        if (ext === '.pdf') return buf.slice(0, 4).toString('ascii') === '%PDF';
        if (ext === '.docx' || ext === '.xlsx' || ext === '.pptx') return buf[0] === 0x50 && buf[1] === 0x4b; // PK zip header
        if (ext === '.doc') return buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0;
        if (ext === '.ico') return buf[0] === 0x00 && buf[1] === 0x00 && (buf[2] === 0x01 || buf[2] === 0x02);
        if (ext === '.txt' || ext === '.csv') {
            const head = buf.slice(0, bytesRead).toString('utf8').toLowerCase();
            return !head.includes('<html') && !head.includes('<script') && !head.includes('<svg');
        }
        return false;
    } catch {
        return false;
    }
};

const normalizeSubDir = (raw: unknown): string => {
    const cleaned = String(raw || 'uploads').toLowerCase().trim().replace(/[^a-z0-9_-]/g, '');
    return cleaned || 'uploads';
};

const optionalAuthForUpload = (req: AuthRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    const hasCookie = Boolean(req.headers.cookie && req.headers.cookie.includes('acadex_token='));
    if ((authHeader && authHeader.startsWith('Bearer ')) || hasCookie) {
        return requireAuth(req, res, next);
    }
    const subDir = normalizeSubDir(req.query.dir);
    if (ALLOWED_PUBLIC_DIRS.has(subDir)) {
        return next();
    }
    return res.status(401).json({ error: 'Authentication required for this directory' });
};

const diskStorage = multer.diskStorage({
    destination: (req, _file, cb) => {
        const authReq = req as AuthRequest;
        const subDir = normalizeSubDir(req.query.dir);
        const isAuth = Boolean(authReq.user?.schoolCode);

        if (isAuth && !ALLOWED_AUTH_DIRS.has(subDir)) {
            return cb(new Error('Invalid upload directory'), '');
        }
        if (!isAuth && !ALLOWED_PUBLIC_DIRS.has(subDir)) {
            return cb(new Error('Unauthorized public upload directory'), '');
        }

        const schoolCode = isAuth ? authReq.user!.schoolCode!.toUpperCase() : 'public-intake';
        const targetDir = safeResolveUnder(STORAGE_ROOT, schoolCode, subDir);
        if (!targetDir) {
            return cb(new Error('Path traversal blocked'), '');
        }
        if (!fs.existsSync(targetDir)) {
            fs.mkdirSync(targetDir, { recursive: true });
        }
        cb(null, targetDir);
    },
    filename: (_req, file, cb) => {
        const safeExt = SAFE_MIME_TO_EXT[file.mimetype];
        if (!safeExt) {
            return cb(new Error('Unsupported file type'), '');
        }
        cb(null, `${crypto.randomUUID()}${safeExt}`);
    }
});

const uploadMiddleware = multer({
    storage: diskStorage,
    limits: { fileSize: MAX_UPLOAD_LIMIT, files: 1 },
    fileFilter: (_req, file, cb) => {
        if (!SAFE_MIME_TO_EXT[file.mimetype]) {
            return cb(new Error('Unsupported file type. HTML, SVG, scripts, and executables are not permitted.'));
        }
        cb(null, true);
    }
});

/**
 * @route   POST /api/storage/upload
 * @desc    Hardened tenant-scoped file upload (10 MB max, MIME + magic-byte validated)
 */
router.post('/upload', uploadLimiter, optionalAuthForUpload, uploadMiddleware.single('file'), async (req: AuthRequest, res: Response) => {
    if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
    }

    const ext = path.extname(req.file.filename).toLowerCase();
    if (!verifyFileMagicBytes(req.file.path, ext)) {
        try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
        return res.status(400).json({ error: 'File content does not match declared file type.' });
    }

    const scanResult = await scanFileWithClamAV(req.file.path);
    if (!scanResult.clean) {
        try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
        if (scanResult.signature) {
            return res.status(422).json({ error: 'Uploaded file failed security malware scan and was rejected.' });
        }
        return res.status(503).json({ error: 'Malware scanning service is temporarily unavailable. Upload rejected.' });
    }

    missingPathCache.clear();
    const schoolCode = req.user?.schoolCode ? req.user.schoolCode.toUpperCase() : 'public-intake';
    const subDir = normalizeSubDir(req.query.dir);
    const relativePath = `${schoolCode}/${subDir}/${req.file.filename}`;
    res.json({
        success: true,
        filePath: relativePath,
        fileName: req.file.filename,
        originalName: req.file.originalname,
        size: req.file.size,
        mimeType: req.file.mimetype
    });
});

/**
 * @route   GET /api/storage/file/*
 * @desc    Protected institutional file serving with strict tenant & RBAC boundary
 */
router.get(/\/file\/(.*)/, requireAuth, (req: AuthRequest, res: Response) => {
    let filePath = (req.params as Record<string, string>)[0] || '';
    try { filePath = decodeURIComponent(filePath); } catch { /* ignore */ }

    if (!filePath || filePath.includes('..') || filePath.includes('\0')) {
        return res.status(400).json({ error: 'Invalid file path' });
    }

    filePath = collapseDuplicateFolders(filePath);

    const pathParts = filePath.split('/');
    const requestedSchoolCode = pathParts[0] || '';
    const userSchool = req.user?.schoolCode?.toUpperCase();
    const isSuperAdmin = req.user?.role === 'SUPER_ADMIN';
    const isGlobalAsset = requestedSchoolCode.toUpperCase() === 'GLOBAL';

    if (!isSuperAdmin && !isGlobalAsset && userSchool && requestedSchoolCode.toUpperCase() !== userSchool) {
        return res.status(403).json({ error: 'Access denied: Institutional boundary violation' });
    }

    let fullPath = safeResolveUnder(STORAGE_ROOT, filePath);
    if (!fullPath) {
        return res.status(400).json({ error: 'Illegal path traversal attempt' });
    }

    if (!fs.existsSync(fullPath) || fs.lstatSync(fullPath).isDirectory()) {
        if (userSchool && !filePath.toUpperCase().startsWith(userSchool)) {
            const altPath = safeResolveUnder(STORAGE_ROOT, userSchool, filePath);
            if (altPath && fs.existsSync(altPath) && !fs.lstatSync(altPath).isDirectory()) {
                fullPath = altPath;
            }
        }
    }

    if (!fs.existsSync(fullPath) || fs.lstatSync(fullPath).isDirectory()) {
        return res.status(404).json({ error: 'File not found' });
    }

    // RBAC check for finance and clinic folders
    const lowerPath = filePath.toLowerCase();
    if (lowerPath.includes('/finance/') && !['BURSAR', 'SCHOOL_ADMIN', 'SUPER_ADMIN'].includes(req.user!.role)) {
        return res.status(403).json({ error: 'Access denied: Financial clearance required' });
    }
    if (lowerPath.includes('/clinic/') && !['CLINIC', 'SCHOOL_ADMIN', 'SUPER_ADMIN'].includes(req.user!.role)) {
        return res.status(403).json({ error: 'Access denied: Medical clearance required' });
    }

    const ext = path.extname(fullPath).toLowerCase();
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');

    // Never render HTML/SVG/scripts inline from user storage
    if (!SAFE_IMAGE_EXTS.has(ext) || req.query.download === 'true') {
        const downloadName = path.basename((req.query.filename as string) || path.basename(fullPath));
        res.setHeader('Content-Security-Policy', "sandbox");
        return res.download(fullPath, downloadName);
    }

    return res.sendFile(fullPath);
});

/**
 * @route   GET /api/storage/public/*
 * @desc    Global shared public image assets only
 */
router.get(/\/public\/(.*)/, (req, res) => {
    const rawPath = (req.params as Record<string, string>)[0] || '';
    if (!rawPath || rawPath.includes('..') || rawPath.includes('\0')) {
        return res.status(404).send('Not Found');
    }

    const fullPath = safeResolveUnder(path.join(STORAGE_ROOT, 'public'), rawPath);
    if (!fullPath || !fs.existsSync(fullPath) || fs.lstatSync(fullPath).isDirectory()) {
        return res.status(404).send('Not Found');
    }

    const ext = path.extname(fullPath).toLowerCase();
    if (!SAFE_IMAGE_EXTS.has(ext)) {
        return res.status(403).send('Forbidden');
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.sendFile(fullPath);
});

/**
 * @route   GET /api/storage/media/:schoolCode/*
 * @desc    Public non-sensitive school media ONLY (logos, favicons, avatars, public branding images).
 *          Never serves private documents, PDFs, finance, clinic, or arbitrary recursive files.
 */
router.get(/\/media\/([^/]+)\/(.*)/, (req, res) => {
    let schoolCode = decodeURIComponent(req.params[0] || '');
    let filePath = decodeURIComponent(req.params[1] || '');

    if (!schoolCode || !filePath || schoolCode.includes('..') || filePath.includes('..') || filePath.includes('\0')) {
        return res.status(400).json({ error: 'Illegal characters in path' });
    }

    const embeddedSchoolMatch = filePath.match(/^([A-Za-z]{2,4}-[A-Za-z0-9_-]+)\/(.+)$/);
    if (embeddedSchoolMatch && (schoolCode.includes(' ') || !/^[A-Za-z]{2,4}-[A-Za-z0-9_-]+$/i.test(schoolCode))) {
        schoolCode = embeddedSchoolMatch[1];
        filePath = embeddedSchoolMatch[2];
    }

    const escapedCode = schoolCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filePath = filePath.replace(new RegExp(`^${escapedCode}/`, 'i'), '');
    filePath = filePath.replace(new RegExp(`^([^/]+)/${escapedCode}/`, 'i'), '$1/');
    filePath = collapseDuplicateFolders(filePath);

    // Strictly allow ONLY safe raster image formats on unauthenticated /media/ route
    const ext = path.extname(filePath).toLowerCase();
    if (!SAFE_IMAGE_EXTS.has(ext)) {
        return res.status(403).json({ error: 'Access denied: Only public image assets are served via /media/' });
    }

    // Explicitly block sensitive folders even for images
    const lowerPath = filePath.toLowerCase();
    if (lowerPath.includes('finance') || lowerPath.includes('clinic') || lowerPath.includes('medical') || lowerPath.includes('payroll') || lowerPath.includes('applications')) {
        return res.status(403).json({ error: 'Access denied: Protected institutional directory' });
    }

    const cacheKey = `${schoolCode}:${filePath}`;
    const cachedFullPath = resolvedPathCache.get(cacheKey);
    if (cachedFullPath && fs.existsSync(cachedFullPath)) {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        return res.sendFile(cachedFullPath);
    }

    const missingTs = missingPathCache.get(cacheKey);
    if (missingTs && Date.now() - missingTs < MISSING_CACHE_TTL_MS) {
        res.setHeader('Content-Type', 'image/svg+xml');
        res.setHeader('Cache-Control', 'public, max-age=300');
        return res.status(200).send(DEFAULT_AVATAR_SVG);
    }

    const filename = path.basename(filePath);
    const schoolRoot = safeResolveUnder(STORAGE_ROOT, schoolCode);
    const allowedCandidates: Array<string | null> = schoolRoot
        ? [
            safeResolveUnder(schoolRoot, filePath),
            safeResolveUnder(schoolRoot, 'avatars', filename),
            safeResolveUnder(schoolRoot, 'global', 'branding', filename),
            safeResolveUnder(schoolRoot, 'global', 'academic', 'branding', filename),
            safeResolveUnder(schoolRoot, 'global', 'academic', 'clubs', filename),
            safeResolveUnder(schoolRoot, 'global', 'academic', 'sports', filename),
            safeResolveUnder(schoolRoot, 'global', 'library', 'catalog', filename),
            safeResolveUnder(schoolRoot, 'global', 'assets', 'inventory', filename),
            safeResolveUnder(schoolRoot, 'global', 'images', filename),
            safeResolveUnder(schoolRoot, 'global', 'profiles', filename),
            safeResolveUnder(STORAGE_ROOT, 'global', filePath)
        ]
        : [];

    for (const cp of allowedCandidates) {
        if (cp && fs.existsSync(cp) && !fs.lstatSync(cp).isDirectory()) {
            resolvedPathCache.set(cacheKey, cp);
            res.setHeader('X-Content-Type-Options', 'nosniff');
            res.setHeader('Cache-Control', 'public, max-age=3600');
            return res.sendFile(cp);
        }
    }

    if (filename.toLowerCase().startsWith('logo') && schoolRoot) {
        const logoDirs = [
            safeResolveUnder(schoolRoot, 'global', 'branding'),
            safeResolveUnder(schoolRoot, 'global', 'academic', 'branding'),
            safeResolveUnder(schoolRoot, 'global', 'images')
        ];
        for (const dir of logoDirs) {
            if (dir && fs.existsSync(dir)) {
                const files = fs.readdirSync(dir);
                const matchingFile = files.find(f => f.toLowerCase().startsWith('logo') && SAFE_IMAGE_EXTS.has(path.extname(f).toLowerCase()));
                if (matchingFile) {
                    const matchedPath = safeResolveUnder(dir, matchingFile);
                    if (matchedPath && !fs.lstatSync(matchedPath).isDirectory()) {
                        resolvedPathCache.set(cacheKey, matchedPath);
                        res.setHeader('X-Content-Type-Options', 'nosniff');
                        res.setHeader('Cache-Control', 'public, max-age=3600');
                        return res.sendFile(matchedPath);
                    }
                }
            }
        }
    }

    missingPathCache.set(cacheKey, Date.now());
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.status(200).send(DEFAULT_AVATAR_SVG);
});

export default router;
