"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const path_1 = __importDefault(require("path"));
const prisma_1 = __importDefault(require("../lib/prisma"));
const auth_1 = require("../middleware/auth");
const upload_1 = require("../middleware/upload");
const procurement_service_1 = require("../services/procurement.service");
const ledger_service_1 = __importDefault(require("../services/ledger.service"));
const router = (0, express_1.Router)();
// Helper to determine financial permission
function isFinancialRole(role) {
    const r = (role || '').toUpperCase();
    return r === 'SCHOOL_ADMIN' || r === 'SUPER_ADMIN' || r === 'BURSAR';
}
// Helper to check if user has maintenance permissions
function canManageMaintenance(req) {
    const role = (req.user?.role || '').toUpperCase();
    if (['SCHOOL_ADMIN', 'SUPER_ADMIN', 'BURSAR'].includes(role))
        return true;
    if (role === 'ANCILLARY') {
        const secRoles = (req.user?.secondaryRoles || []).map((r) => r.toLowerCase());
        return secRoles.some((r) => r.includes('maintenance') ||
            r.includes('supervisor') ||
            r.includes('facility') ||
            r.includes('handyman') ||
            r.includes('technician') ||
            r.includes('carpenter') ||
            r.includes('electrician') ||
            r.includes('plumber') ||
            r.includes('grounds'));
    }
    return false;
}
/**
 * @route   GET /api/assets
 * @desc    Get assets with strict role-based server-side filtering
 */
router.get('/', auth_1.requireAuth, async (req, res) => {
    try {
        const schoolId = req.user.schoolId;
        const role = (req.user.role || '').toUpperCase();
        const isFinRole = isFinancialRole(role);
        const departmentQuery = req.query.department;
        const statusQuery = req.query.status;
        const searchQuery = (req.query.search || '').trim().toLowerCase();
        // Check if user is HOD
        const headedDepts = await prisma_1.default.department.findMany({
            where: { schoolId, headId: req.user.id }
        });
        const isHod = headedDepts.length > 0;
        const headedDeptNames = headedDepts.map(d => d.name.toLowerCase());
        let whereClause = { schoolId };
        // 1. Role-based Server-side Scoping
        if (role === 'SCHOOL_ADMIN' || role === 'SUPER_ADMIN') {
            // Admin sees everything across all departments
            if (departmentQuery && departmentQuery !== 'all') {
                whereClause.department = { equals: departmentQuery, mode: 'insensitive' };
            }
        }
        else if (role === 'BURSAR') {
            // Bursar sees everything across all departments (focused on valuation)
            if (departmentQuery && departmentQuery !== 'all') {
                whereClause.department = { equals: departmentQuery, mode: 'insensitive' };
            }
        }
        else if (role === 'LIBRARIAN') {
            // Librarian sees strictly Library assets
            whereClause.department = { equals: 'library', mode: 'insensitive' };
        }
        else if (role === 'TEACHER') {
            // Teacher sees only their department AND assigned to them (or headed if HOD)
            if (isHod) {
                whereClause.OR = [
                    { custodianId: req.user.id },
                    { department: { in: headedDeptNames, mode: 'insensitive' } }
                ];
            }
            else {
                whereClause.custodianId = req.user.id;
            }
        }
        else if (role === 'CLINIC') {
            // Clinic staff sees strictly Clinic department assets
            whereClause.department = { equals: 'clinic', mode: 'insensitive' };
        }
        else if (role === 'ANCILLARY') {
            const secondaryRoles = (req.user.secondaryRoles || []).map((r) => r.toLowerCase());
            const isMaintenanceSupervisor = secondaryRoles.some((r) => r.includes('maintenance') || r.includes('supervisor') || r.includes('facility') || r.includes('handyman'));
            if (isMaintenanceSupervisor) {
                // Maintenance supervisors see all assets across campus to inspect, repair, and verify
                if (departmentQuery && departmentQuery !== 'all') {
                    whereClause.department = { equals: departmentQuery, mode: 'insensitive' };
                }
            }
            else {
                // Ancillary staff: only assets assigned to them or their specific location
                whereClause.OR = [
                    { custodianId: req.user.id },
                    { location: { in: ['kitchen', 'grounds', 'maintenance', 'canteen', 'hostel', 'security', 'transport'], mode: 'insensitive' } }
                ];
            }
        }
        else {
            // Fallback: only assigned to them
            whereClause.custodianId = req.user.id;
        }
        if (statusQuery && statusQuery !== 'all') {
            if (statusQuery.toUpperCase() === 'NEEDS_INSPECTION') {
                whereClause.OR = [
                    { condition: 'pending_inspection' },
                    { incidents: { some: { status: { in: ['PENDING', 'PENDING_VERIFICATION'] } } } }
                ];
            }
            else {
                whereClause.status = statusQuery.toUpperCase();
            }
        }
        const rawAssets = await prisma_1.default.asset.findMany({
            where: whereClause,
            include: {
                custodian: { select: { id: true, name: true, role: true, email: true } },
                registeredBy: { select: { id: true, name: true, role: true } },
                incidents: {
                    include: { reporter: { select: { name: true } } },
                    orderBy: { createdAt: 'desc' }
                },
                maintenance: { orderBy: { scheduledDate: 'desc' } }
            },
            orderBy: { createdAt: 'desc' }
        });
        // 2. Filter by search query if provided
        let filtered = rawAssets;
        if (searchQuery) {
            filtered = rawAssets.filter(a => a.name.toLowerCase().includes(searchQuery) ||
                (a.assetNumber && a.assetNumber.toLowerCase().includes(searchQuery)) ||
                (a.category && a.category.toLowerCase().includes(searchQuery)) ||
                (a.location && a.location.toLowerCase().includes(searchQuery)) ||
                (a.custodian?.name && a.custodian.name.toLowerCase().includes(searchQuery)));
        }
        // 3. Server-side Field Masking for non-financial roles
        // Librarian, Teacher, Clinic, Ancillary cannot view financial figures if restricted
        const sanitized = filtered.map(asset => {
            if (!isFinRole) {
                return {
                    ...asset,
                    purchasePrice: undefined,
                    supplierName: undefined,
                    invoiceNumber: undefined,
                    depreciationRate: undefined,
                    warrantyExpiry: undefined
                };
            }
            return asset;
        });
        res.json(sanitized);
    }
    catch (error) {
        console.error('Error fetching assets:', error);
        res.status(500).json({ error: 'Failed to fetch assets' });
    }
});
/**
 * @route   GET /api/assets/users-search
 * @desc    Type-ahead search with live suggestions for 'Assigned To'
 */
router.get('/users-search', auth_1.requireAuth, async (req, res) => {
    const schoolId = req.user.schoolId;
    const query = (req.query.q || '').trim().toLowerCase();
    try {
        const users = await prisma_1.default.user.findMany({
            where: {
                schoolId,
                OR: [
                    { name: { contains: query, mode: 'insensitive' } },
                    { email: { contains: query, mode: 'insensitive' } },
                    { staffId: { contains: query, mode: 'insensitive' } }
                ]
            },
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                staffId: true,
                dept: { select: { name: true } }
            },
            take: 10
        });
        res.json(users.map(u => ({
            id: u.id,
            name: u.name,
            email: u.email,
            role: u.role,
            staffId: u.staffId || '—',
            department: u.dept?.name || 'General'
        })));
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to search users' });
    }
});
/**
 * @route   POST /api/assets
 * @desc    Register a new asset with bulk entry & multi-stage approval workflow
 */
router.post('/', auth_1.requireAuth, upload_1.assetUpload.array('attachments', 5), async (req, res) => {
    const schoolId = req.user.schoolId;
    const role = (req.user.role || '').toUpperCase();
    const isFinRole = isFinancialRole(role);
    // Requirement: Teachers cannot register new assets directly
    if (role === 'TEACHER') {
        return res.status(403).json({
            error: 'Teachers cannot register new assets directly. Please request asset procurement through your HOD, Bursar, or Admin.'
        });
    }
    const { name, category, quantity = 1, location, department: requestedDepartment, condition = 'good', serialNumber, 
    // Admin / Bursar extra fields
    supplierName, purchaseDate, purchasePrice, invoiceNumber, depreciationRate, warrantyExpiry, custodianId, nextMaintenance, maintenanceInterval, photoUrl } = req.body;
    if (!name || !category) {
        return res.status(400).json({ error: 'Asset Name and Category are required' });
    }
    const parsedQty = Math.max(1, Math.min(100, parseInt(quantity) || 1));
    try {
        const school = await prisma_1.default.school.findUnique({
            where: { id: schoolId },
            select: { code: true, name: true }
        });
        const schoolPrefix = school?.code || 'SKL';
        // Auto-set department based on registering user's role
        let assignedDepartment = requestedDepartment || 'General';
        if (role === 'LIBRARIAN')
            assignedDepartment = 'Library';
        else if (role === 'CLINIC')
            assignedDepartment = 'Clinic';
        else if (role === 'ANCILLARY')
            assignedDepartment = 'Ancillary';
        else if (isFinRole && requestedDepartment)
            assignedDepartment = requestedDepartment;
        // Approval workflow:
        // Admin / Bursar registrations are directly ACTIVE & APPROVED
        // Non-admin (Librarian, Ancillary, Clinic) registrations go to PENDING_APPROVAL -> PENDING_HOD
        const isDirectApproval = isFinRole;
        const initialStatus = isDirectApproval ? 'ACTIVE' : 'PENDING_APPROVAL';
        const initialApprovalStatus = isDirectApproval ? 'APPROVED' : 'PENDING_HOD';
        const files = req.files || [];
        const attachments = files.map(file => ({
            name: file.originalname,
            url: path_1.default.join(req.uploadCategoryPath || '', file.filename).replace(/\\/g, '/')
        }));
        // Generate unique sequential Asset IDs with school prefix
        const totalExistingAssets = await prisma_1.default.asset.count({ where: { schoolId } });
        const createdAssets = await prisma_1.default.$transaction(async (tx) => {
            const results = [];
            for (let i = 0; i < parsedQty; i++) {
                const uniqueAssetNumber = `${schoolPrefix}-AST-${String(totalExistingAssets + i + 1).padStart(4, '0')}`;
                const asset = await tx.asset.create({
                    data: {
                        assetNumber: uniqueAssetNumber,
                        name: parsedQty > 1 ? `${name} (Unit #${i + 1})` : name,
                        category,
                        quantity: 1, // each row is an individual tracked unit
                        location: location || 'Main Campus',
                        department: assignedDepartment,
                        condition: condition || 'good',
                        status: initialStatus,
                        approvalStatus: initialApprovalStatus,
                        serialNumber: serialNumber ? (parsedQty > 1 ? `${serialNumber}-${i + 1}` : serialNumber) : null,
                        photoUrl: photoUrl || (attachments.length > 0 ? attachments[0].url : null),
                        registeredById: req.user.id,
                        // Admin/Bursar fields only allowed if user is financial role
                        supplierName: isFinRole ? (supplierName || null) : null,
                        purchaseDate: isFinRole && purchaseDate ? new Date(purchaseDate) : null,
                        purchasePrice: isFinRole && purchasePrice ? parseFloat(purchasePrice) : null,
                        invoiceNumber: isFinRole ? (invoiceNumber || null) : null,
                        depreciationRate: isFinRole && depreciationRate ? parseFloat(depreciationRate) : null,
                        warrantyExpiry: isFinRole && warrantyExpiry ? new Date(warrantyExpiry) : null,
                        custodianId: custodianId ? String(custodianId) : null,
                        nextMaintenance: nextMaintenance ? new Date(nextMaintenance) : null,
                        maintenanceInterval: maintenanceInterval ? parseInt(maintenanceInterval) : null,
                        adminApprovedAt: isDirectApproval ? new Date() : null,
                        adminApprovedById: isDirectApproval ? req.user.id : null,
                        attachments,
                        schoolId
                    },
                    include: {
                        custodian: { select: { id: true, name: true } },
                        registeredBy: { select: { id: true, name: true } }
                    }
                });
                results.push(asset);
            }
            return results;
        });
        res.status(201).json({
            message: parsedQty > 1 ? `${parsedQty} assets successfully registered in bulk` : 'Asset registered successfully',
            assets: createdAssets,
            isPendingApproval: !isDirectApproval
        });
    }
    catch (error) {
        console.error('Asset registration error:', error);
        res.status(500).json({ error: 'Failed to register asset' });
    }
});
/**
 * @route   POST /api/assets/:id/approve-hod
 * @desc    HOD approval stage for pending assets
 */
router.post('/:id/approve-hod', auth_1.requireAuth, async (req, res) => {
    const { id } = req.params;
    const role = (req.user.role || '').toUpperCase();
    const schoolId = req.user.schoolId;
    try {
        const asset = await prisma_1.default.asset.findFirst({ where: { id: String(id), schoolId } });
        if (!asset)
            return res.status(404).json({ error: 'Asset not found' });
        // Must be HOD, have HOD secondary role, or Admin/Bursar
        const userSecRoles = (Array.isArray(req.user?.secondaryRoles) ? req.user.secondaryRoles : []).map((r) => String(r).toUpperCase());
        const hasHodSecRole = userSecRoles.some((r) => ['HOD', 'DEPARTMENT_HEAD', 'HEAD OF DEPARTMENT', 'SENIOR_TEACHER'].includes(r));
        const headedDepts = await prisma_1.default.department.findMany({ where: { schoolId, headId: req.user.id } });
        const isDeptHead = headedDepts.some(d => d.name.toLowerCase() === (asset.department || '').toLowerCase());
        const isAdmin = role === 'SCHOOL_ADMIN' || role === 'SUPER_ADMIN' || role === 'BURSAR';
        if (!isDeptHead && !hasHodSecRole && !isAdmin) {
            return res.status(403).json({ error: 'Only the relevant Department HOD, staff with HOD role, or School Admin/Bursar can perform this approval' });
        }
        const updated = await prisma_1.default.asset.update({
            where: { id: String(id) },
            data: {
                approvalStatus: 'PENDING_BURSAR_ADMIN',
                hodApprovedAt: new Date(),
                hodApprovedById: req.user.id
            }
        });
        res.json({ message: 'Asset approved by HOD. Now awaiting Bursar & Admin approval.', asset: updated });
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to approve asset' });
    }
});
/**
 * @route   POST /api/assets/:id/approve-bursar
 * @desc    Bursar approval stage for pending assets
 */
router.post('/:id/approve-bursar', auth_1.requireAuth, (0, auth_1.requireRole)('BURSAR', 'SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
    const { id } = req.params;
    const schoolId = req.user.schoolId || req.query.schoolId || (await prisma_1.default.school.findFirst())?.id;
    if (!schoolId)
        return res.status(400).json({ error: 'School ID required' });
    const { purchasePrice, depreciationRate, coaCode, creditAccountCode, financialReference, notes } = req.body;
    try {
        const asset = await prisma_1.default.asset.findFirst({ where: { id: String(id), ...(schoolId ? { schoolId } : {}) } });
        if (!asset)
            return res.status(404).json({ error: 'Asset not found' });
        const bursarApprovedAt = new Date();
        // Check if admin also approved
        const isFullyApproved = !!asset.adminApprovedAt;
        const parsedPrice = purchasePrice !== undefined && purchasePrice !== null && purchasePrice !== ''
            ? parseFloat(purchasePrice)
            : asset.purchasePrice;
        const parsedDepRate = depreciationRate !== undefined && depreciationRate !== null && depreciationRate !== ''
            ? parseFloat(depreciationRate)
            : asset.depreciationRate;
        const finalPrice = parsedPrice ?? 0;
        const updated = await prisma_1.default.asset.update({
            where: { id: String(id) },
            data: {
                purchasePrice: parsedPrice,
                bookValue: parsedPrice,
                depreciationRate: parsedDepRate,
                coaExpenseCode: coaCode || asset.coaExpenseCode || '5077',
                bursarApprovedAt,
                bursarApprovedById: req.user.id,
                approvalStatus: isFullyApproved ? 'APPROVED' : 'PENDING_BURSAR_ADMIN',
                status: isFullyApproved ? 'ACTIVE' : 'PENDING_APPROVAL'
            }
        });
        // Post double entry to GL if financial price is capitalized
        if (finalPrice > 0) {
            try {
                await ledger_service_1.default.postDoubleEntry({
                    tenantId: schoolId,
                    debitCode: coaCode || '1500', // Fixed Assets / PPE
                    creditCode: creditAccountCode || '1010', // Cash/Bank or AP
                    amount: finalPrice,
                    description: `Capitalized Asset Acquisition - ${asset.name} (${asset.assetNumber || 'NO-TAG'})`,
                    reference: financialReference || asset.assetNumber || `ASSET-${asset.id}`,
                    sourceModule: 'ASSET_REGISTER'
                });
            }
            catch (glErr) {
                console.warn('GL double entry posting note for asset approval:', glErr.message);
            }
        }
        res.json({
            message: isFullyApproved
                ? `Asset valuation ($${finalPrice.toLocaleString()}) recorded, GL posted, and asset added to active register.`
                : `Bursar valuation ($${finalPrice.toLocaleString()}) recorded. Awaiting Admin confirmation.`,
            asset: updated
        });
    }
    catch (error) {
        console.error('Failed to approve asset by Bursar:', error);
        res.status(500).json({ error: 'Failed to approve asset' });
    }
});
/**
 * @route   POST /api/assets/:id/approve-admin
 * @desc    Admin approval stage for pending assets
 */
router.post('/:id/approve-admin', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
    const { id } = req.params;
    const schoolId = req.user.schoolId;
    try {
        const asset = await prisma_1.default.asset.findFirst({ where: { id: String(id), schoolId } });
        if (!asset)
            return res.status(404).json({ error: 'Asset not found' });
        const adminApprovedAt = new Date();
        // Admin has authority to finalize directly or check bursar
        const updated = await prisma_1.default.asset.update({
            where: { id: String(id) },
            data: {
                adminApprovedAt,
                adminApprovedById: req.user.id,
                approvalStatus: 'APPROVED',
                status: 'ACTIVE'
            }
        });
        res.json({ message: 'Asset approved by Admin and activated on school register.', asset: updated });
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to approve asset' });
    }
});
/**
 * @route   POST /api/assets/:id/reject
 * @desc    Reject asset registration with reason
 */
router.post('/:id/reject', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'BURSAR', 'SUPER_ADMIN', 'TEACHER'), async (req, res) => {
    const { id } = req.params;
    const { reason } = req.body;
    const schoolId = req.user.schoolId;
    try {
        const updated = await prisma_1.default.asset.update({
            where: { id: String(id) },
            data: {
                status: 'REJECTED',
                approvalStatus: 'REJECTED',
                rejectionReason: reason || 'Registration rejected by administrator'
            }
        });
        res.json({ message: 'Asset registration rejected', asset: updated });
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to reject asset' });
    }
});
/**
 * @route   DELETE /api/assets/:id
 * @desc    Delete asset — STRICTLY RESTRICTED TO SCHOOL ADMIN
 */
router.delete('/:id', auth_1.requireAuth, async (req, res) => {
    const role = (req.user.role || '').toUpperCase();
    const { id } = req.params;
    const schoolId = req.user.schoolId;
    // Strict enforcement: Bursar and other roles CANNOT delete without Admin involvement
    if (role !== 'SCHOOL_ADMIN' && role !== 'SUPER_ADMIN') {
        return res.status(403).json({
            error: 'Deleting an asset from the school register requires School Administrator authorization. Bursars and department staff cannot delete assets unilaterally.'
        });
    }
    try {
        await prisma_1.default.$transaction([
            prisma_1.default.assetIncident.deleteMany({ where: { assetId: String(id) } }),
            prisma_1.default.assetMaintenance.deleteMany({ where: { assetId: String(id) } }),
            prisma_1.default.asset.delete({ where: { id: String(id), schoolId } })
        ]);
        res.json({ success: true, message: 'Asset permanently removed from register' });
    }
    catch (error) {
        console.error('Delete asset error:', error);
        res.status(500).json({ error: 'Failed to delete asset' });
    }
});
/**
 * @route   POST /api/assets/:id/transfer
 * @desc    Transfer asset location/department/custodian
 */
router.post('/:id/transfer', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'BURSAR', 'LIBRARIAN', 'SUPER_ADMIN'), async (req, res) => {
    const { id } = req.params;
    const { location, department, custodianId } = req.body;
    const schoolId = req.user.schoolId || req.query.schoolId || (await prisma_1.default.school.findFirst())?.id;
    try {
        const asset = await prisma_1.default.asset.findFirst({ where: { id: String(id), ...(schoolId ? { schoolId } : {}) } });
        if (!asset)
            return res.status(404).json({ error: 'Asset not found' });
        const updated = await prisma_1.default.asset.update({
            where: { id: String(id) },
            data: {
                location: location || asset.location,
                department: department || asset.department,
                custodianId: custodianId ? String(custodianId) : asset.custodianId,
                status: ['WRITTEN_OFF', 'DISPOSED'].includes(asset.status) ? asset.status : 'ACTIVE'
            }
        });
        res.json({ message: 'Asset transferred successfully', asset: updated });
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to transfer asset' });
    }
});
/**
 * @route   POST /api/assets/:id/dispose
 * @desc    Dispose asset (requires Admin or Bursar approval)
 */
router.post('/:id/dispose', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'BURSAR', 'SUPER_ADMIN'), async (req, res) => {
    const { id } = req.params;
    const { notes } = req.body;
    const schoolId = req.user.schoolId;
    try {
        const existing = await prisma_1.default.asset.findFirst({ where: { id: String(id), schoolId } });
        if (!existing)
            return res.status(404).json({ error: 'Asset not found' });
        const remainingBookValue = existing.bookValue ?? existing.purchasePrice ?? 0;
        const updated = await prisma_1.default.asset.update({
            where: { id: String(id), schoolId },
            data: {
                status: 'DISPOSED',
                condition: 'condemned',
                bookValue: 0
            }
        });
        // FINANCIAL SYSTEM INTEGRATION: Post loss on disposal / write-off double entry if asset had book value
        if (remainingBookValue > 0) {
            try {
                await ledger_service_1.default.postDoubleEntry({
                    tenantId: schoolId,
                    debitCode: '5078', // Bad Debts & Asset Write-Offs Expense
                    creditCode: existing.coaExpenseCode || '1500', // Fixed Assets
                    amount: remainingBookValue,
                    currency: 'USD',
                    description: `Asset Write-Off / Disposal: ${existing.name} (${existing.assetNumber || 'AST'})`,
                    reference: `DISPOSE-${existing.assetNumber || existing.id}`,
                    sourceModule: 'asset_disposal',
                    userId: req.user.id,
                    bypassApprovalCheck: true
                });
            }
            catch (glErr) {
                console.warn('GL double entry posting note for asset disposal:', glErr.message);
            }
        }
        res.json({
            message: remainingBookValue > 0
                ? `Asset marked as disposed. Remaining book value ($${remainingBookValue.toLocaleString()}) written off in GL.`
                : 'Asset successfully marked as disposed',
            asset: updated
        });
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to dispose asset' });
    }
});
/**
 * @route   POST /api/assets/:id/report-damage
 * @desc    Report asset damage or fault (accessible by all roles: Teacher, Librarian, Clinic, Ancillary)
 */
router.post('/:id/report-damage', auth_1.requireAuth, async (req, res) => {
    const { id } = req.params;
    const { details, issueType = 'DAMAGE' } = req.body;
    const schoolId = req.user.schoolId;
    if (!details) {
        return res.status(400).json({ error: 'Damage details are required' });
    }
    try {
        const [incident, updatedAsset] = await prisma_1.default.$transaction([
            prisma_1.default.assetIncident.create({
                data: {
                    assetId: String(id),
                    reporterId: req.user.id,
                    issueType: String(issueType),
                    details: String(details),
                    status: 'PENDING_VERIFICATION',
                    schoolId
                }
            }),
            // Condition marked as pending_inspection. An asset is only labeled DAMAGED after maintenance inspection!
            prisma_1.default.asset.update({
                where: { id: String(id) },
                data: { condition: 'pending_inspection' }
            })
        ]);
        res.status(201).json({
            message: 'Damage reported. Asset flagged for maintenance inspection.',
            incident,
            asset: updatedAsset
        });
    }
    catch (error) {
        console.error('Report damage error:', error);
        res.status(500).json({ error: 'Failed to report asset damage' });
    }
});
/**
 * @route   POST /api/assets/:id/verify-damage
 * @desc    Verify whether an asset is genuinely damaged, beyond repair, or operational (Maintenance Role)
 */
router.post('/:id/verify-damage', auth_1.requireAuth, async (req, res) => {
    if (!canManageMaintenance(req)) {
        return res.status(403).json({ error: 'Unauthorized: Only maintenance personnel or supervisors can verify asset damage' });
    }
    const { id } = req.params;
    const { finding, notes, incidentId } = req.body;
    // finding: 'DAMAGED' | 'BEYOND_REPAIR' | 'OPERATIONAL'
    if (!finding) {
        return res.status(400).json({ error: 'Verification finding is required' });
    }
    try {
        const asset = await prisma_1.default.asset.findFirst({
            where: { id: String(id), schoolId: req.user.schoolId }
        });
        if (!asset)
            return res.status(404).json({ error: 'Asset not found' });
        let newCondition = 'good';
        let newStatus = 'ACTIVE';
        let incidentStatus = 'RESOLVED';
        if (finding === 'DAMAGED') {
            newCondition = 'damaged';
            newStatus = 'DAMAGED';
            incidentStatus = 'VERIFIED_DAMAGED';
        }
        else if (finding === 'BEYOND_REPAIR') {
            newCondition = 'damaged';
            newStatus = 'BEYOND_REPAIR';
            incidentStatus = 'CONDEMNED';
        }
        else if (finding === 'OPERATIONAL') {
            newCondition = asset.condition === 'pending_inspection' ? 'good' : asset.condition;
            newStatus = 'ACTIVE';
            incidentStatus = 'RESOLVED';
        }
        const updatedAsset = await prisma_1.default.asset.update({
            where: { id: String(id) },
            data: {
                condition: newCondition,
                status: newStatus
            }
        });
        const resolutionNote = notes ? `[Verified by ${req.user.name}]: ${notes}` : `Verified by ${req.user.name} as ${finding}`;
        if (incidentId) {
            await prisma_1.default.assetIncident.update({
                where: { id: String(incidentId) },
                data: {
                    status: incidentStatus,
                    resolvedBy: req.user.name,
                    fixDetails: resolutionNote
                }
            });
        }
        else {
            await prisma_1.default.assetIncident.updateMany({
                where: {
                    assetId: String(id),
                    schoolId: req.user.schoolId,
                    status: { in: ['PENDING', 'PENDING_VERIFICATION'] }
                },
                data: {
                    status: incidentStatus,
                    resolvedBy: req.user.name,
                    fixDetails: resolutionNote
                }
            });
        }
        res.json({
            message: `Asset verification recorded: ${finding}`,
            asset: updatedAsset
        });
    }
    catch (error) {
        console.error('Verify damage error:', error);
        res.status(500).json({ error: 'Failed to verify asset damage' });
    }
});
/**
 * @route   POST /api/assets/:id/repair
 * @desc    Record maintenance / repair performed (in-house or external party, cost, issue, resolution)
 */
router.post('/:id/repair', auth_1.requireAuth, async (req, res) => {
    if (!canManageMaintenance(req)) {
        return res.status(403).json({ error: 'Unauthorized: Only maintenance personnel or supervisors can record repairs' });
    }
    const { id } = req.params;
    const { issue, fixType = 'IN_HOUSE', contractorName, contractorContact, technicianName, cost, actionTaken, resultingCondition = 'good', completionDate } = req.body;
    if (!issue || !actionTaken) {
        return res.status(400).json({ error: 'Issue description and action taken are required' });
    }
    try {
        const asset = await prisma_1.default.asset.findFirst({
            where: { id: String(id), schoolId: req.user.schoolId }
        });
        if (!asset)
            return res.status(404).json({ error: 'Asset not found' });
        const parsedCost = cost !== undefined && cost !== '' ? parseFloat(String(cost)) : 0;
        const performer = fixType === 'EXTERNAL'
            ? `External Contractor: ${contractorName || 'Third Party'}${contractorContact ? ` (${contractorContact})` : ''}`
            : `In-House: ${technicianName || req.user.name || 'Maintenance Staff'}`;
        const description = `[${fixType === 'EXTERNAL' ? 'EXTERNAL FIX' : 'IN-HOUSE FIX'}] Issue: ${issue} | Performed By: ${performer}`;
        const notes = `Action Taken: ${actionTaken}. Cost: ${parsedCost.toFixed(2)}. Condition restored to: ${resultingCondition}. Completed by: ${req.user.name}`;
        const perfDate = completionDate ? new Date(completionDate) : new Date();
        const [maintenanceRecord, updatedAsset] = await prisma_1.default.$transaction([
            prisma_1.default.assetMaintenance.create({
                data: {
                    assetId: String(id),
                    scheduledDate: perfDate,
                    performedDate: perfDate,
                    description,
                    notes,
                    cost: parsedCost,
                    schoolId: req.user.schoolId
                }
            }),
            prisma_1.default.asset.update({
                where: { id: String(id) },
                data: {
                    condition: resultingCondition,
                    status: 'ACTIVE'
                }
            })
        ]);
        // Automatically resolve any open incidents for this asset
        await prisma_1.default.assetIncident.updateMany({
            where: {
                assetId: String(id),
                schoolId: req.user.schoolId,
                status: { in: ['PENDING', 'PENDING_VERIFICATION', 'VERIFIED_DAMAGED'] }
            },
            data: {
                status: 'RESOLVED',
                resolvedBy: req.user.name,
                fixDetails: `Fixed via Maintenance: ${actionTaken} (${performer}, Cost: ${parsedCost.toFixed(2)})`
            }
        });
        res.status(201).json({
            message: 'Repair logged successfully and asset condition restored',
            maintenance: maintenanceRecord,
            asset: updatedAsset
        });
    }
    catch (error) {
        console.error('Log repair error:', error);
        res.status(500).json({ error: 'Failed to record maintenance repair' });
    }
});
/**
 * @route   PATCH /api/assets/:id
 * @desc    Update asset details and value
 */
router.patch('/:id', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'BURSAR', 'SUPER_ADMIN'), upload_1.assetUpload.array('attachments', 5), async (req, res) => {
    const { id } = req.params;
    const role = (req.user.role || '').toUpperCase();
    const isFinRole = isFinancialRole(role);
    const files = req.files || [];
    try {
        const existing = await prisma_1.default.asset.findFirst({ where: { id: String(id), schoolId: req.user.schoolId } });
        if (!existing)
            return res.status(404).json({ error: 'Asset not found' });
        const newAttachments = files.map(file => ({
            name: file.originalname,
            url: path_1.default.join(req.uploadCategoryPath || '', file.filename).replace(/\\/g, '/')
        }));
        const currentAttachments = existing.attachments || [];
        const { name, category, serialNumber, location, department, condition, status, custodianId, purchaseDate, purchasePrice, supplierName, invoiceNumber, depreciationRate, warrantyExpiry, nextMaintenance, maintenanceInterval } = req.body;
        const data = {};
        if (name)
            data.name = name;
        if (category)
            data.category = category;
        if (serialNumber !== undefined)
            data.serialNumber = serialNumber;
        if (location !== undefined)
            data.location = location;
        if (department !== undefined)
            data.department = department;
        if (condition)
            data.condition = condition;
        if (status)
            data.status = status;
        if (custodianId !== undefined)
            data.custodianId = custodianId ? String(custodianId) : null;
        if (nextMaintenance !== undefined)
            data.nextMaintenance = nextMaintenance ? new Date(nextMaintenance) : null;
        if (maintenanceInterval !== undefined)
            data.maintenanceInterval = maintenanceInterval ? parseInt(maintenanceInterval) : null;
        if (isFinRole) {
            if (purchasePrice !== undefined)
                data.purchasePrice = purchasePrice ? parseFloat(purchasePrice) : null;
            if (purchaseDate !== undefined)
                data.purchaseDate = purchaseDate ? new Date(purchaseDate) : null;
            if (supplierName !== undefined)
                data.supplierName = supplierName;
            if (invoiceNumber !== undefined)
                data.invoiceNumber = invoiceNumber;
            if (depreciationRate !== undefined)
                data.depreciationRate = depreciationRate ? parseFloat(depreciationRate) : null;
            if (warrantyExpiry !== undefined)
                data.warrantyExpiry = warrantyExpiry ? new Date(warrantyExpiry) : null;
        }
        if (newAttachments.length > 0) {
            data.attachments = [...currentAttachments, ...newAttachments];
        }
        const updated = await prisma_1.default.asset.update({
            where: { id: String(id) },
            data,
            include: {
                custodian: { select: { id: true, name: true } }
            }
        });
        res.json(updated);
    }
    catch (error) {
        console.error('Update asset error:', error);
        res.status(500).json({ error: 'Failed to update asset' });
    }
});
/**
 * @route   POST /api/assets/incident
 * @desc    Report an asset incident
 */
router.post('/incident', auth_1.requireAuth, upload_1.assetUpload.array('attachments', 5), async (req, res) => {
    const { assetId, issueType, details } = req.body;
    const files = req.files || [];
    if (!assetId || !issueType || !details) {
        return res.status(400).json({ error: 'Asset ID, issue type and details are required' });
    }
    try {
        const attachments = files.map(file => ({
            name: file.originalname,
            url: path_1.default.join(req.uploadCategoryPath || '', file.filename).replace(/\\/g, '/')
        }));
        const incident = await prisma_1.default.$transaction(async (tx) => {
            const newIncident = await tx.assetIncident.create({
                data: {
                    assetId: String(assetId),
                    reporterId: req.user.id,
                    issueType: String(issueType),
                    details: String(details),
                    status: 'PENDING',
                    attachments,
                    schoolId: req.user.schoolId
                }
            });
            if (issueType.toLowerCase().includes('damage') || issueType.toLowerCase().includes('theft') || issueType.toLowerCase().includes('fault')) {
                await tx.asset.update({
                    where: { id: String(assetId) },
                    data: { condition: 'damaged', status: 'DAMAGED' }
                });
            }
            return newIncident;
        });
        res.status(201).json(incident);
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to report incident' });
    }
});
/**
 * @route   PATCH /api/assets/incident/:id/resolve
 * @desc    [ADMIN] Resolve an asset incident
 */
router.patch('/incident/:id/resolve', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
    const { id } = req.params;
    const { fixDetails, newStatus } = req.body;
    try {
        const incident = await prisma_1.default.$transaction(async (tx) => {
            const updatedIncident = await tx.assetIncident.update({
                where: { id: String(id) },
                data: {
                    status: 'RESOLVED',
                    fixDetails,
                    resolvedBy: req.user.name,
                    updatedAt: new Date()
                }
            });
            await tx.asset.update({
                where: { id: updatedIncident.assetId },
                data: { condition: newStatus || 'good', status: 'ACTIVE' }
            });
            return updatedIncident;
        });
        res.json(incident);
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to resolve incident' });
    }
});
/**
 * @route   POST /api/assets/maintenance/perform
 * @desc    Record maintenance performance
 */
router.post('/maintenance/perform', auth_1.requireAuth, (0, auth_1.requireRole)('SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
    const { assetId, description, cost, performedDate } = req.body;
    const pDate = performedDate ? new Date(performedDate) : new Date();
    try {
        const asset = await prisma_1.default.asset.findFirst({ where: { id: String(assetId), schoolId: req.user.schoolId } });
        if (!asset)
            return res.status(404).json({ error: 'Asset not found' });
        let nextMaintenance = null;
        if (asset.maintenanceInterval) {
            nextMaintenance = new Date(pDate.getTime() + asset.maintenanceInterval * 24 * 60 * 60 * 1000);
        }
        await prisma_1.default.$transaction([
            prisma_1.default.assetMaintenance.create({
                data: {
                    assetId: String(assetId),
                    description: String(description),
                    cost: parseFloat(cost) || 0,
                    performedDate: pDate,
                    scheduledDate: asset.nextMaintenance || pDate,
                    schoolId: req.user.schoolId
                }
            }),
            prisma_1.default.asset.update({
                where: { id: String(assetId) },
                data: { nextMaintenance, status: 'ACTIVE' }
            })
        ]);
        res.json({ success: true, nextMaintenance });
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to record maintenance' });
    }
});
/**
 * @route   POST /api/assets/request-maintenance
 * @desc    Request maintenance for an asset
 */
router.post('/request-maintenance', auth_1.requireAuth, async (req, res) => {
    const { assetId, details } = req.body;
    try {
        const incident = await prisma_1.default.assetIncident.create({
            data: {
                assetId: String(assetId),
                reporterId: req.user.id,
                issueType: 'MAINTENANCE_REQUEST',
                details: String(details),
                status: 'PENDING',
                schoolId: req.user.schoolId
            }
        });
        res.status(201).json(incident);
    }
    catch (error) {
        res.status(500).json({ error: 'Failed to submit request' });
    }
});
/**
 * @route   POST /api/assets/:id/depreciate
 * @desc    Calculate and post asset depreciation to the General Ledger
 */
router.post('/:id/depreciate', auth_1.requireAuth, (0, auth_1.requireRole)('BURSAR', 'SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
    try {
        const schoolId = req.user?.schoolId;
        const userId = req.user?.id;
        const assetId = req.params.id;
        const { fiscalYear, fiscalPeriod } = req.body || {};
        if (!schoolId)
            return res.status(400).json({ error: 'School ID required' });
        const result = await procurement_service_1.ProcurementService.depreciateAsset({
            schoolId,
            assetId,
            fiscalYear: fiscalYear ? Number(fiscalYear) : undefined,
            fiscalPeriod,
            userId
        });
        res.json({
            message: 'Asset depreciation posted successfully to General Ledger',
            ...result
        });
    }
    catch (error) {
        console.error('Depreciate asset error:', error);
        res.status(400).json({ error: error.message || 'Failed to depreciate asset' });
    }
});
/**
 * @route   GET /api/assets/:id/depreciations
 * @desc    Get historical depreciation logs for an asset
 */
router.get('/:id/depreciations', auth_1.requireAuth, async (req, res) => {
    try {
        const schoolId = req.user?.schoolId;
        const assetId = req.params.id;
        if (!schoolId)
            return res.status(400).json({ error: 'School ID required' });
        const logs = await prisma_1.default.assetDepreciation.findMany({
            where: { assetId, schoolId },
            orderBy: { date: 'desc' }
        });
        res.json(logs);
    }
    catch (error) {
        console.error('List asset depreciations error:', error);
        res.status(500).json({ error: error.message || 'Failed to list asset depreciations' });
    }
});
/**
 * @route   POST /api/assets/depreciate-all
 * @desc    Batch process depreciation across all active depreciable assets
 */
router.post('/depreciate-all', auth_1.requireAuth, (0, auth_1.requireRole)('BURSAR', 'SCHOOL_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
    try {
        const schoolId = req.user?.schoolId;
        const userId = req.user?.id;
        const { fiscalYear, fiscalPeriod } = req.body || {};
        if (!schoolId)
            return res.status(400).json({ error: 'School ID required' });
        // Find all eligible active assets
        const assets = await prisma_1.default.asset.findMany({
            where: {
                schoolId,
                status: 'ACTIVE',
                purchasePrice: { gt: 0 },
                depreciationRate: { gt: 0 },
                OR: [
                    { bookValue: { gt: 0 } },
                    { bookValue: null }
                ]
            }
        });
        const results = [];
        let totalDepreciation = 0;
        for (const asset of assets) {
            try {
                const res = await procurement_service_1.ProcurementService.depreciateAsset({
                    schoolId,
                    assetId: asset.id,
                    fiscalYear: fiscalYear ? Number(fiscalYear) : undefined,
                    fiscalPeriod,
                    userId
                });
                results.push({
                    assetId: asset.id,
                    assetName: asset.name,
                    amount: res.depreciationRecord.depreciationAmount,
                    journalEntry: res.journalEntry.entryNumber,
                    success: true
                });
                totalDepreciation += res.depreciationRecord.depreciationAmount;
            }
            catch (itemErr) {
                results.push({
                    assetId: asset.id,
                    assetName: asset.name,
                    error: itemErr.message,
                    success: false
                });
            }
        }
        res.json({
            totalProcessed: results.filter(r => r.success).length,
            totalFailed: results.filter(r => !r.success).length,
            totalDepreciation: Math.round(totalDepreciation * 100) / 100,
            results
        });
    }
    catch (error) {
        console.error('Batch depreciation error:', error);
        res.status(500).json({ error: error.message || 'Failed to run batch depreciation' });
    }
});
exports.default = router;
