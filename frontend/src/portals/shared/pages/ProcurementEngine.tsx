import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../../lib/api';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { formatCurrency } from '../../../utils/formatters';
import { SearchInput, ExportButton, SkeletonLoader } from '../../../components/shared';
import type { ExportColumn } from '../../../utils/exportService';

export type ProcurementMode = 'REQUEST_ONLY' | 'ADMIN_APPROVE' | 'BURSAR_APPROVE' | 'STORE_ISSUE' | 'FULL';

interface Props {
  mode?: ProcurementMode;
}

interface RequisitionItem {
  sku?: string;
  name?: string;
  itemName?: string;
  category?: string;
  itemCategory?: string;
  quantity?: number;
  qty?: number;
  unitPrice?: number;
  price?: number;
  total?: number;
  reason?: string;
}

interface FormLineItem {
  id: string;
  name: string;
  category: string;
  quantity: number;
  unitPrice: number;
}

export interface ItemCategoryOption {
  code: string;
  label: string;
  shortBadge: string;
  targetGroup: 'ASSET' | 'TUCKSHOP' | 'STORE';
  coaCode: string;
}

export const ITEM_CATEGORY_OPTIONS: ItemCategoryOption[] = [
  { code: 'ASSET_FURNITURE', label: 'Capital Asset: Furniture & Fixtures (GL 1530 → Asset Register)', shortBadge: 'Asset • GL 1530', targetGroup: 'ASSET', coaCode: '1530' },
  { code: 'ASSET_ICT', label: 'Capital Asset: IT & Computers (GL 1540 → Asset Register)', shortBadge: 'Asset • GL 1540', targetGroup: 'ASSET', coaCode: '1540' },
  { code: 'ASSET_LAB', label: 'Capital Asset: Lab & Science Equipment (GL 1550 → Asset Register)', shortBadge: 'Asset • GL 1550', targetGroup: 'ASSET', coaCode: '1550' },
  { code: 'ASSET_MACHINERY', label: 'Capital Asset: Machinery & Vehicles (GL 1560 → Asset Register)', shortBadge: 'Asset • GL 1560', targetGroup: 'ASSET', coaCode: '1560' },
  { code: 'EXP_MAINTENANCE', label: 'Consumable: Maintenance, Plumbing & Electrical (GL 5044 → Store)', shortBadge: 'Maint • GL 5044', targetGroup: 'STORE', coaCode: '5044' },
  { code: 'EXP_STATIONERY', label: 'Consumable: Stationery & Classroom Supplies (GL 5062 → Store)', shortBadge: 'Stationery • GL 5062', targetGroup: 'STORE', coaCode: '5062' },
  { code: 'EXP_BOOKS', label: 'Consumable: Books & Learning Resources (GL 5061 → Store)', shortBadge: 'Books • GL 5061', targetGroup: 'STORE', coaCode: '5061' },
  { code: 'EXP_BOARDING', label: 'Consumable: Boarding & Cleaning Supplies (GL 5032 → Store)', shortBadge: 'Boarding • GL 5032', targetGroup: 'STORE', coaCode: '5032' },
  { code: 'EXP_KITCHEN', label: 'Consumable: Kitchen & Dining Provisions (GL 5030 → Store)', shortBadge: 'Kitchen • GL 5030', targetGroup: 'STORE', coaCode: '5030' },
  { code: 'STOCK_TUCKSHOP', label: 'Resale Stock: Tuckshop & Canteen Goods (GL 1200 → Tuckshop)', shortBadge: 'Tuckshop • GL 1200', targetGroup: 'TUCKSHOP', coaCode: '1200' },
  { code: 'STOCK_UNIFORMS', label: 'Resale Stock: Uniforms & Apparel (GL 1201 → Uniform Store)', shortBadge: 'Uniforms • GL 1201', targetGroup: 'STORE', coaCode: '1201' },
  { code: 'EXP_ADMIN', label: 'Expense: General Office & Admin Supplies (GL 5090 → Store)', shortBadge: 'Admin • GL 5090', targetGroup: 'STORE', coaCode: '5090' },
];


interface Requisition {
  id: string;
  refNumber: string;
  title: string;
  description?: string;
  requisitionType?: string;
  status: string;
  estimatedAmount?: number;
  requesterRole?: string;
  items?: RequisitionItem[] | string;
  department?: { id: string; name: string };
  rejectionReason?: string;
  createdAt: string;
  requester?: { id: string; name: string; role: string };
  requestedByStudent?: { id: string; name: string };
  hostelReq?: { id: string; name: string };
  matronApprovedBy?: { name: string };
  issuedBy?: { name: string };
  bursar?: { name: string };
  admin?: { name: string };
}

const STATUS_CONFIG: Record<string, { label: string; bg: string; color: string }> = {
  PENDING_HOD_BOARDING: { label: 'Waiting for Matron', bg: '#fef3c7', color: '#b45309' },
  PENDING_ADMIN: { label: 'Waiting for Admin', bg: '#e0f2fe', color: '#0369a1' },
  PENDING_BURSAR: { label: 'Waiting for Bursar', bg: '#f3e8ff', color: '#7e22ce' },
  APPROVED: { label: 'Approved (Pending Issue)', bg: '#dcfce7', color: '#15803d' },
  ISSUED: { label: 'Ready for Collection', bg: '#ccfbf1', color: '#0f766e' },
  RECEIVED: { label: 'Received & Completed', bg: '#f1f5f9', color: '#475569' },
  REJECTED: { label: 'Declined', bg: '#fee2e2', color: '#b91c1c' },
  PENDING: { label: 'Pending HOD', bg: '#fef3c7', color: '#b45309' },
  HOD_APPROVED: { label: 'HOD Approved', bg: '#e0f2fe', color: '#0369a1' },
  BURSAR_APPROVED: { label: 'Bursar Approved', bg: '#f3e8ff', color: '#7e22ce' }
};

// Helper to safely extract error message from unknown catch error
function getErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const response = (err as { response?: { data?: { error?: string } } }).response;
    if (response?.data?.error && typeof response.data.error === 'string') {
      return response.data.error;
    }
    const message = (err as { message?: string }).message;
    if (typeof message === 'string') {
      return message;
    }
  }
  return fallback;
}

export default function ProcurementEngine({ mode: initialMode }: Props) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  // Determine effective mode based on user role if not strictly passed
  const effectiveMode: ProcurementMode = initialMode || (
    user?.role === 'SCHOOL_ADMIN' ? 'ADMIN_APPROVE' :
    user?.role === 'BURSAR' ? 'BURSAR_APPROVE' :
    'REQUEST_ONLY'
  );

  const [activeTab, setActiveTab] = useState<'requests' | 'approvals' | 'history'>(
    (searchParams.get('tab') as 'requests' | 'approvals' | 'history') || (effectiveMode === 'REQUEST_ONLY' ? 'requests' : 'approvals')
  );

  const [requisitions, setRequisitions] = useState<Requisition[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Detect user registered department
  const userRegisteredDept = useMemo(() => {
    if (user?.dept?.name) return user.dept.name;
    const u = user as Record<string, unknown> | null | undefined;
    if (typeof u?.department === 'string') return u.department;
    if (u?.teacher && typeof u.teacher === 'object') {
      const t = u.teacher as Record<string, unknown>;
      if (t.dept && typeof t.dept === 'object') {
        const d = t.dept as Record<string, unknown>;
        if (typeof d.name === 'string') return d.name;
      }
    }
    if (u?.ancillaryStaff && typeof u.ancillaryStaff === 'object') {
      const a = u.ancillaryStaff as Record<string, unknown>;
      if (typeof a.department === 'string') return a.department;
    }
    if (Array.isArray(u?.headedDepartments) && u.headedDepartments.length > 0) {
      const hd = u.headedDepartments[0] as Record<string, unknown> | undefined;
      if (typeof hd?.name === 'string') return hd.name;
    }
    const secRoles = (user?.secondaryRoles || []).map((r: string) => r.toLowerCase());
    if (secRoles.some((r: string) => r.includes('maintenance') || r.includes('facility') || r.includes('handyman'))) {
      return 'Grounds & Maintenance';
    }
    if (user?.role === 'ANCILLARY') return 'Grounds & Maintenance';
    return '';
  }, [user]);

  const [departmentsList, setDepartmentsList] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    api.get('/api/departments')
      .then(res => {
        if (Array.isArray(res.data)) {
          setDepartmentsList(res.data.map((d: { id: string; name: string }) => ({ id: d.id, name: d.name })));
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Modal State for New Request
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [reqTitle, setReqTitle] = useState('');
  const [reqDescription, setReqDescription] = useState('');
  const [reqEstimatedAmount, setReqEstimatedAmount] = useState('');
  const [reqDepartment, setReqDepartment] = useState('');
  const [reqType, setReqType] = useState('ASSET_FURNITURE');
  const [lineItems, setLineItems] = useState<FormLineItem[]>([
    { id: '1', name: '', category: 'ASSET_FURNITURE', quantity: 1, unitPrice: 0 }
  ]);

  // View Items Modal State
  const [viewingItemsReq, setViewingItemsReq] = useState<Requisition | null>(null);

  // Rejection Modal State
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [selectedReqForReject, setSelectedReqForReject] = useState<Requisition | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejecting, setRejecting] = useState(false);

  // Auto-calculated total from items
  const calculatedItemsTotal = useMemo(() => {
    return lineItems.reduce((acc, item) => {
      const q = Math.max(0, Number(item.quantity) || 0);
      const p = Math.max(0, Number(item.unitPrice) || 0);
      return acc + (q * p);
    }, 0);
  }, [lineItems]);

  const categorySplitSummary = useMemo(() => {
    let assetTotal = 0;
    let assetUnits = 0;
    let tuckshopTotal = 0;
    let tuckshopUnits = 0;
    let storeTotal = 0;
    let storeUnits = 0;
    const coaSet = new Set<string>();

    for (const item of lineItems) {
      const q = Math.max(1, Number(item.quantity) || 1);
      const sub = q * (Math.max(0, Number(item.unitPrice) || 0));
      const opt = ITEM_CATEGORY_OPTIONS.find(o => o.code === item.category) || ITEM_CATEGORY_OPTIONS[0];
      coaSet.add(opt.coaCode);
      if (opt.targetGroup === 'ASSET') {
        assetTotal += sub;
        assetUnits += q;
      } else if (opt.targetGroup === 'TUCKSHOP') {
        tuckshopTotal += sub;
        tuckshopUnits += q;
      } else {
        storeTotal += sub;
        storeUnits += q;
      }
    }
    return {
      assetTotal,
      assetUnits,
      tuckshopTotal,
      tuckshopUnits,
      storeTotal,
      storeUnits,
      coaCodes: Array.from(coaSet)
    };
  }, [lineItems]);

  const handleAddItemRow = () => {
    setLineItems(prev => [
      ...prev,
      { id: Date.now().toString(), name: '', category: reqType || 'ASSET_FURNITURE', quantity: 1, unitPrice: 0 }
    ]);
  };

  const handleRemoveItemRow = (index: number) => {
    if (lineItems.length <= 1) return;
    setLineItems(prev => prev.filter((_, i) => i !== index));
  };

  const handleItemFieldChange = (index: number, field: keyof FormLineItem, value: string | number) => {
    setLineItems(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  const handleOpenNewModal = () => {
    setReqDepartment(userRegisteredDept || '');
    setReqTitle('');
    setReqDescription('');
    setReqEstimatedAmount('');
    setLineItems([{ id: '1', name: '', category: 'ASSET_FURNITURE', quantity: 1, unitPrice: 0 }]);
    setShowModal(true);
  };

  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      const deptParam = searchParams.get('dept');
      setReqDepartment(deptParam || userRegisteredDept || '');
      setLineItems([{ id: '1', name: '', category: 'ASSET_FURNITURE', quantity: 1, unitPrice: 0 }]);
      setShowModal(true);
    }
  }, [searchParams, userRegisteredDept]);

  const fetchRequisitions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/procurement/requisitions');
      setRequisitions(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('Failed to load requisitions', err);
      showToast('Failed to load requisitions', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchRequisitions();
  }, [effectiveMode, activeTab, fetchRequisitions]);

  const handleTabChange = (tab: 'requests' | 'approvals' | 'history') => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  // Actions
  const handleApprove = async (req: Requisition) => {
    try {
      const res = await api.patch(`/api/procurement/requisitions/${req.id}/approve`, { action: 'APPROVE' });
      if (res.data?.syncResult && !res.data.syncResult.alreadySynced) {
        const sr = res.data.syncResult;
        const targets: string[] = [];
        if (sr.createdAssetsCount > 0) targets.push(`${sr.createdAssetsCount} Asset unit(s)`);
        if (sr.tuckshopItemsSynced > 0) targets.push(`${sr.tuckshopItemsSynced} Tuckshop item(s)`);
        if (sr.storeItemsSynced > 0) targets.push(`${sr.storeItemsSynced} Store item(s)`);
        showToast(
          `Approved & Synced to GL (${sr.debitCoaCode})${targets.length ? ' + ' + targets.join(', ') : ''}!`,
          'success'
        );
      } else {
        showToast(`Request ${req.refNumber || req.title} approved`, 'success');
      }
      fetchRequisitions();
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to approve request'), 'error');
    }
  };

  const handleIssue = async (req: Requisition) => {
    try {
      await api.post(`/api/procurement/requisitions/${req.id}/issue`);
      showToast(`Supplies for ${req.refNumber} marked as ISSUED`, 'success');
      fetchRequisitions();
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to issue items'), 'error');
    }
  };

  const handleOpenReject = (req: Requisition) => {
    setSelectedReqForReject(req);
    setRejectionReason('');
    setShowRejectModal(true);
  };

  const handleConfirmReject = async () => {
    if (!selectedReqForReject) return;
    setRejecting(true);
    try {
      await api.patch(`/api/procurement/requisitions/${selectedReqForReject.id}/approve`, {
        action: 'REJECT',
        reason: rejectionReason
      });
      showToast('Requisition has been declined', 'info');
      setShowRejectModal(false);
      fetchRequisitions();
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to decline request'), 'error');
    } finally {
      setRejecting(false);
    }
  };

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqTitle.trim()) {
      showToast('Title is required', 'warning');
      return;
    }

    const validItems = lineItems
      .filter(item => item.name.trim())
      .map(item => {
        const qty = Math.max(1, Number(item.quantity) || 1);
        const price = Math.max(0, Number(item.unitPrice) || 0);
        const opt = ITEM_CATEGORY_OPTIONS.find(o => o.code === item.category) || ITEM_CATEGORY_OPTIONS[0];
        return {
          name: item.name.trim(),
          category: item.category || 'ASSET_FURNITURE',
          categoryLabel: opt.shortBadge,
          coaCode: opt.coaCode,
          quantity: qty,
          unitPrice: price,
          total: qty * price
        };
      });

    const finalAmount = calculatedItemsTotal > 0
      ? calculatedItemsTotal
      : parseFloat(reqEstimatedAmount) || 0;

    const chosenDept = (reqDepartment || userRegisteredDept || 'General').trim();
    const matchedDeptObj = departmentsList.find(d => d.name.toLowerCase() === chosenDept.toLowerCase());

    setSubmitting(true);
    try {
      await api.post('/api/procurement/requisitions', {
        title: reqTitle.trim(),
        description: reqDescription.trim(),
        requisitionType: Array.from(new Set(lineItems.map(li => (ITEM_CATEGORY_OPTIONS.find(o => o.code === li.category) || ITEM_CATEGORY_OPTIONS[0]).shortBadge))).join(' + '),
        estimatedAmount: finalAmount,
        department: chosenDept,
        departmentId: matchedDeptObj?.id || undefined,
        items: validItems.length > 0 ? validItems : undefined
      });
      showToast('Requisition submitted for approval', 'success');
      setShowModal(false);
      setReqTitle('');
      setReqDescription('');
      setReqEstimatedAmount('');
      setLineItems([{ id: '1', name: '', category: 'ASSET_FURNITURE', quantity: 1, unitPrice: 0 }]);
      fetchRequisitions();
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to submit requisition'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Filtered requisitions with debounced search
  const filtered = requisitions.filter(r => {
    const q = debouncedSearch.trim().toLowerCase();
    const matchesSearch = 
      !q ||
      (r.refNumber || '').toLowerCase().includes(q) ||
      (r.title || '').toLowerCase().includes(q) ||
      (r.requester?.name || '').toLowerCase().includes(q) ||
      (r.requestedByStudent?.name || '').toLowerCase().includes(q) ||
      (r.department?.name || '').toLowerCase().includes(q);

    const matchesStatus = statusFilter === 'ALL' || r.status === statusFilter;

    if (activeTab === 'approvals') {
      if (effectiveMode === 'ADMIN_APPROVE') {
        return matchesSearch && matchesStatus && (r.status === 'PENDING' || r.status === 'PENDING_ADMIN' || r.status === 'BURSAR_APPROVED');
      }
      if (effectiveMode === 'BURSAR_APPROVE') {
        return matchesSearch && matchesStatus && (r.status === 'PENDING' || r.status === 'PENDING_BURSAR' || r.status === 'HOD_APPROVED');
      }
      if (effectiveMode === 'STORE_ISSUE') {
        return matchesSearch && matchesStatus && r.status === 'APPROVED';
      }
      return matchesSearch && matchesStatus && (r.status === 'PENDING' || r.status === 'PENDING_HOD');
    }

    return matchesSearch && matchesStatus;
  });

  const requisitionExportColumns: ExportColumn<Requisition>[] = useMemo(() => [
    { header: 'Requisition Ref', key: 'refNumber' },
    { header: 'Title & Scope', key: 'title' },
    { header: 'Department', formatter: r => r.department?.name || 'General' },
    { header: 'Requester', formatter: r => r.requestedByStudent?.name ? `${r.requestedByStudent.name} (Student Leader)` : r.requester?.name ? `${r.requester.name} (${r.requester.role})` : 'Staff' },
    { header: 'Estimated Amount ($)', formatter: r => formatCurrency(r.estimatedAmount || 0) },
    { header: 'Status', formatter: r => STATUS_CONFIG[r.status]?.label || r.status },
    { header: 'Created Date', formatter: r => r.createdAt ? new Date(r.createdAt).toLocaleDateString() : '—' },
  ], []);

  const canApproveHOD = Boolean(
    user?.role === 'TEACHER' || 
    (user as Record<string, unknown>)?.isHOD || 
    user?.role === 'HOD' || 
    user?.role === 'BURSAR' || 
    user?.role === 'SCHOOL_ADMIN' || 
    user?.role === 'SUPER_ADMIN'
  );
  const canApprove = user?.role === 'SCHOOL_ADMIN' || user?.role === 'SUPER_ADMIN';
  const canReleaseFunds = user?.role === 'BURSAR' || user?.role === 'SCHOOL_ADMIN' || user?.role === 'SUPER_ADMIN';
  const canIssue = user?.role === 'ANCILLARY' || user?.role === 'SCHOOL_ADMIN' || user?.role === 'BURSAR';

  // Helper to safely parse items from requisition
  const parseRequisitionItems = (raw: unknown): RequisitionItem[] => {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  };

  return (
    <div className="portal-container" style={{ padding: '16px 0', width: '100%', maxWidth: '100%', boxSizing: 'border-box', minWidth: 0 }}>
      {/* Header */}
      <div className="portal-page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h1 style={{ fontSize: '1.6rem', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 10, margin: 0 }}>
            <i className="fas fa-boxes" style={{ color: 'var(--school-primary, #0284c7)' }} />
            Procurement & Requisitions Hub
          </h1>
          <p style={{ color: '#64748b', fontSize: '0.95rem', marginTop: 4, marginBottom: 0 }}>
            Centralized requisition tracking, itemized bills of quantities, multi-tier approvals, and stock issuance.
          </p>
        </div>
        <div>
          <button
            type="button"
            className="portal-btn portal-btn-primary"
            onClick={handleOpenNewModal}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 20px',
              fontWeight: 800,
              whiteSpace: 'nowrap',
              boxShadow: '0 4px 14px rgba(2, 132, 199, 0.35)'
            }}
          >
            <i className="fas fa-plus" />
            Raise Requisition
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 8, borderBottom: '2px solid #e2e8f0', marginBottom: 20, overflowX: 'auto', WebkitOverflowScrolling: 'touch', flexWrap: 'nowrap' }}>
        <button
          type="button"
          onClick={() => handleTabChange('requests')}
          style={{
            padding: '10px 18px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'requests' ? 700 : 500,
            color: activeTab === 'requests' ? 'var(--school-primary, #0284c7)' : '#64748b',
            borderBottom: activeTab === 'requests' ? '3px solid var(--school-primary, #0284c7)' : '3px solid transparent',
            marginBottom: '-2px',
            fontSize: '0.95rem',
            whiteSpace: 'nowrap',
            flexShrink: 0
          }}
        >
          <i className="fas fa-list-alt" style={{ marginRight: 8 }} />
          All Requisitions ({requisitions.length})
        </button>

        {(canApprove || canReleaseFunds || canIssue) && (
          <button
            type="button"
            onClick={() => handleTabChange('approvals')}
            style={{
              padding: '10px 18px',
              border: 'none',
              background: 'none',
              cursor: 'pointer',
              fontWeight: activeTab === 'approvals' ? 700 : 500,
              color: activeTab === 'approvals' ? 'var(--school-primary, #0284c7)' : '#64748b',
              borderBottom: activeTab === 'approvals' ? '3px solid var(--school-primary, #0284c7)' : '3px solid transparent',
              marginBottom: '-2px',
              fontSize: '0.95rem',
              whiteSpace: 'nowrap',
              flexShrink: 0
            }}
          >
            <i className="fas fa-stamp" style={{ marginRight: 8 }} />
            Approval Queue
          </button>
        )}
      </div>

      {/* Filters and Search Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, marginBottom: 16, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', flex: 1, minWidth: 0 }}>
          <div style={{ flex: '1 1 min(100%, 220px)', minWidth: 0, maxWidth: '100%' }}>
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search by ref, title, requester, or department..."
            />
          </div>

          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            style={{ padding: '9px 14px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.88rem', background: '#fff', fontWeight: 600, color: '#334155' }}
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING">Pending HOD</option>
            <option value="HOD_APPROVED">HOD Approved</option>
            <option value="BURSAR_APPROVED">Bursar Approved</option>
            <option value="APPROVED">Approved (Ready to Issue)</option>
            <option value="ISSUED">Issued</option>
            <option value="REJECTED">Declined</option>
          </select>
        </div>

        <div>
          <ExportButton
            data={filtered}
            columns={requisitionExportColumns}
            filename="requisitions_export"
          />
        </div>
      </div>

      {/* Main Table */}
      {loading ? (
        <SkeletonLoader rows={6} />
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 20px', background: '#fff', borderRadius: 12, border: '1px dashed #cbd5e1', color: '#64748b' }}>
          <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', color: '#94a3b8', fontSize: '1.4rem' }}>
            <i className="fas fa-clipboard-list" />
          </div>
          <div style={{ fontWeight: 700, fontSize: '1.05rem', color: '#334155' }}>No Requisitions Found</div>
          <p style={{ margin: '6px 0 16px 0', fontSize: '0.88rem' }}>
            {search ? 'Try adjusting your search criteria' : 'Raise a new requisition to request equipment or materials.'}
          </p>
          <button
            type="button"
            onClick={handleOpenNewModal}
            className="portal-btn portal-btn-primary"
            style={{ padding: '8px 18px', fontSize: '0.85rem' }}
          >
            <i className="fas fa-plus mr-1" /> Raise Requisition
          </button>
        </div>
      ) : (
        <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', overflowX: 'auto', WebkitOverflowScrolling: 'touch', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.02)' }}>
          <table style={{ width: '100%', minWidth: 780, borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Ref #</th>
                <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Title & Scope</th>
                <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Department</th>
                <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Requester</th>
                <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Est. Cost</th>
                <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Status</th>
                <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Date</th>
                <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(r => {
                const badge = STATUS_CONFIG[r.status] || { label: r.status, bg: '#f1f5f9', color: '#475569' };
                const isStudentReq = r.requesterRole === 'STUDENT_LEADER';
                const requesterName = isStudentReq ? r.requestedByStudent?.name : r.requester?.name;
                const itemsList = parseRequisitionItems(r.items);

                return (
                  <tr key={r.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '12px 16px', fontWeight: 700, color: '#0f172a', fontSize: '0.9rem', whiteSpace: 'nowrap' }}>
                      {r.refNumber || `REQ-${r.id.slice(-6).toUpperCase()}`}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ fontWeight: 600, color: '#1e293b' }}>{r.title}</div>
                      {itemsList.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setViewingItemsReq(r)}
                          style={{
                            marginTop: 4,
                            background: '#f0f9ff',
                            color: '#0284c7',
                            border: '1px solid #bae6fd',
                            borderRadius: 6,
                            padding: '2px 8px',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5
                          }}
                        >
                          <i className="fas fa-layer-group" />
                          <span>{itemsList.length} {itemsList.length === 1 ? 'item' : 'items'} (View Breakdown)</span>
                        </button>
                      )}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{ background: '#f8fafc', border: '1px solid #e2e8f0', color: '#334155', padding: '3px 8px', borderRadius: 6, fontSize: '0.78rem', fontWeight: 600 }}>
                        {r.department?.name || 'General'}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px', color: '#475569', fontSize: '0.9rem' }}>
                      <div style={{ fontWeight: 500 }}>{requesterName || 'Staff Member'}</div>
                      <span style={{ fontSize: '0.75rem', color: isStudentReq ? '#b45309' : '#64748b' }}>
                        {isStudentReq ? 'Student Leader' : r.requester?.role || 'Staff'}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px', fontWeight: 700, color: '#0f172a', fontSize: '0.92rem' }}>
                      {isStudentReq ? (
                        <span style={{ color: '#64748b', fontSize: '0.85rem' }}>Store Requisition (0.00)</span>
                      ) : (
                        formatCurrency(r.estimatedAmount || 0)
                      )}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{
                        padding: '4px 10px',
                        borderRadius: 12,
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        background: badge.bg,
                        color: badge.color,
                        display: 'inline-block'
                      }}>
                        {badge.label}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px', color: '#64748b', fontSize: '0.85rem' }}>
                      {new Date(r.createdAt).toLocaleDateString()}
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                        {/* HOD Approval Button */}
                        {canApproveHOD && (r.status === 'PENDING' || r.status === 'PENDING_HOD') && (
                          <button
                            type="button"
                            onClick={() => handleApprove(r)}
                            style={{ padding: '6px 14px', background: '#0284c7', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}
                            title="Approve Departmental Requisition"
                          >
                            <i className="fas fa-check-circle" />
                            <span>Approve HOD</span>
                          </button>
                        )}

                        {/* Admin Approval Button */}
                        {canApprove && (r.status === 'PENDING_ADMIN' || r.status === 'BURSAR_APPROVED') && (
                          <button
                            type="button"
                            onClick={() => handleApprove(r)}
                            style={{ padding: '6px 14px', background: '#10b981', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}
                          >
                            <i className="fas fa-check" />
                            <span>Approve Admin</span>
                          </button>
                        )}

                        {/* Bursar Release Funds Button */}
                        {canReleaseFunds && (r.status === 'PENDING_BURSAR' || r.status === 'HOD_APPROVED') && (
                          <button
                            type="button"
                            onClick={() => handleApprove(r)}
                            style={{ padding: '6px 14px', background: '#8b5cf6', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}
                          >
                            <i className="fas fa-money-bill-wave" />
                            <span>Release Funds</span>
                          </button>
                        )}

                        {/* Store Issue Button */}
                        {canIssue && r.status === 'APPROVED' && (
                          <button
                            type="button"
                            onClick={() => handleIssue(r)}
                            style={{ padding: '6px 14px', background: '#059669', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}
                          >
                            <i className="fas fa-box-open" />
                            <span>Issue Items</span>
                          </button>
                        )}

                        {/* Decline Button */}
                        {(canApprove || canReleaseFunds || canApproveHOD) && (r.status === 'PENDING' || r.status === 'PENDING_HOD' || r.status === 'PENDING_ADMIN' || r.status === 'PENDING_BURSAR' || r.status === 'HOD_APPROVED') && (
                          <button
                            type="button"
                            onClick={() => handleOpenReject(r)}
                            style={{ padding: '6px 12px', background: '#fff', color: '#ef4444', border: '1px solid #fca5a5', borderRadius: 6, fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            <i className="fas fa-times" />
                            <span>Decline</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal: New Requisition (Multi-Item with Real-time Auto-Calculation) */}
      {showModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 16 }}>
          <div style={{ background: '#fff', borderRadius: 16, padding: '20px', width: '100%', maxWidth: 740, maxHeight: '92vh', overflowY: 'auto', boxSizing: 'border-box', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 18 }}>
              <div>
                <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a', margin: '0 0 4px 0' }}>
                  Raise New Departmental Requisition
                </h2>
                <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b' }}>
                  Specify required materials, quantities, and estimated unit rates. Amounts auto-calculate in real time.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                style={{ background: 'none', border: 'none', fontSize: '1.4rem', color: '#94a3b8', cursor: 'pointer', padding: 4 }}
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleCreateRequest}>
              {/* Row 1: Title & Department */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 16, marginBottom: 18 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, color: '#334155', marginBottom: 6 }}>
                    Requisition Title <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Campus Electrical Fittings & Bulb Replacements"
                    value={reqTitle}
                    onChange={e => setReqTitle(e.target.value)}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem', boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <label style={{ fontSize: '0.85rem', fontWeight: 700, color: '#334155', margin: 0 }}>
                      Department / Unit <span style={{ color: '#ef4444' }}>*</span>
                    </label>
                    {userRegisteredDept && (
                      <span style={{ fontSize: '0.72rem', background: '#dcfce7', color: '#15803d', border: '1px solid #bbf7d0', padding: '2px 8px', borderRadius: 6, fontWeight: 700 }}>
                        <i className="fas fa-check-circle mr-1"></i> Auto-populated
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    list="registered-departments-list"
                    placeholder="e.g. Maintenance, Science, Boarding, IT"
                    value={reqDepartment}
                    onChange={e => setReqDepartment(e.target.value)}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem', boxSizing: 'border-box' }}
                  />
                  <datalist id="registered-departments-list">
                    {userRegisteredDept && <option value={userRegisteredDept} />}
                    <option value="Grounds & Maintenance" />
                    <option value="Facility & Repairs" />
                    <option value="Hostel & Boarding" />
                    <option value="Kitchen & Dining" />
                    <option value="Science Department" />
                    <option value="Administration" />
                    {departmentsList.map(d => (
                      <option key={d.id} value={d.name} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* Multi-Item Line Items (Bill of Quantities with Per-Item Category & Sync Target) */}
              <div style={{ marginBottom: 20, background: '#f8fafc', padding: 16, borderRadius: 12, border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <h3 style={{ fontSize: '0.95rem', fontWeight: 800, color: '#0f172a', margin: '0 0 2px 0', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <i className="fas fa-list-ol" style={{ color: '#0284c7' }} />
                      Requisition Items, Categories &amp; Quantities
                    </h3>
                    <p style={{ margin: 0, fontSize: '0.78rem', color: '#64748b' }}>
                      Each item can have its own category (e.g. mix Capital Assets, Maintenance Supplies, Stationery, or Tuckshop Stock in one requisition).
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <select
                      value={reqType}
                      onChange={e => setReqType(e.target.value)}
                      title="Default category for newly added rows"
                      style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.78rem', fontWeight: 600, color: '#334155', background: '#fff' }}
                    >
                      {ITEM_CATEGORY_OPTIONS.map(opt => (
                        <option key={opt.code} value={opt.code}>Default: {opt.shortBadge}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleAddItemRow}
                      style={{
                        background: '#e0f2fe',
                        color: '#0369a1',
                        border: '1px solid #bae6fd',
                        borderRadius: 8,
                        padding: '6px 14px',
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6
                      }}
                    >
                      <i className="fas fa-plus"></i>
                      Add Item Row
                    </button>
                  </div>
                </div>

                {/* Items Table */}
                <div style={{ overflowX: 'auto', marginBottom: 12 }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid #cbd5e1' }}>
                        <th style={{ padding: '8px 6px', fontSize: '0.76rem', fontWeight: 700, color: '#475569', width: 28 }}>#</th>
                        <th style={{ padding: '8px 8px', fontSize: '0.76rem', fontWeight: 700, color: '#475569', minWidth: 180 }}>Item Name / Description *</th>
                        <th style={{ padding: '8px 8px', fontSize: '0.76rem', fontWeight: 700, color: '#475569', minWidth: 210 }}>Item Category &amp; Sync Target *</th>
                        <th style={{ padding: '8px 8px', fontSize: '0.76rem', fontWeight: 700, color: '#475569', width: 76 }}>Qty</th>
                        <th style={{ padding: '8px 8px', fontSize: '0.76rem', fontWeight: 700, color: '#475569', width: 105 }}>Unit Price ($)</th>
                        <th style={{ padding: '8px 8px', fontSize: '0.76rem', fontWeight: 700, color: '#475569', width: 95, textAlign: 'right' }}>Subtotal ($)</th>
                        <th style={{ padding: '8px 6px', width: 36, textAlign: 'center' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {lineItems.map((item, idx) => {
                        const lineSubtotal = (Math.max(0, Number(item.quantity) || 0)) * (Math.max(0, Number(item.unitPrice) || 0));
                        return (
                          <tr key={item.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                            <td style={{ padding: '8px 6px', fontSize: '0.84rem', color: '#64748b', fontWeight: 700 }}>
                              {idx + 1}
                            </td>
                            <td style={{ padding: '8px 8px' }}>
                              <input
                                type="text"
                                required
                                placeholder="e.g. Office Desk, LED Tube, A4 Paper"
                                value={item.name}
                                onChange={e => handleItemFieldChange(idx, 'name', e.target.value)}
                                style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.85rem', boxSizing: 'border-box' }}
                              />
                            </td>
                            <td style={{ padding: '8px 8px' }}>
                              <select
                                value={item.category || 'ASSET_FURNITURE'}
                                onChange={e => handleItemFieldChange(idx, 'category', e.target.value)}
                                style={{ width: '100%', padding: '8px 8px', borderRadius: 6, border: '1px solid #93c5fd', fontSize: '0.8rem', fontWeight: 700, color: '#1e3a8a', background: '#eff6ff', boxSizing: 'border-box' }}
                              >
                                {ITEM_CATEGORY_OPTIONS.map(opt => (
                                  <option key={opt.code} value={opt.code}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td style={{ padding: '8px 8px' }}>
                              <input
                                type="number"
                                min="1"
                                required
                                value={item.quantity}
                                onChange={e => handleItemFieldChange(idx, 'quantity', Math.max(1, parseInt(e.target.value) || 1))}
                                style={{ width: '100%', padding: '8px 6px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.85rem', boxSizing: 'border-box', textAlign: 'center' }}
                              />
                            </td>
                            <td style={{ padding: '8px 8px' }}>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                placeholder="0.00"
                                value={item.unitPrice || ''}
                                onChange={e => handleItemFieldChange(idx, 'unitPrice', parseFloat(e.target.value) || 0)}
                                style={{ width: '100%', padding: '8px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.85rem', boxSizing: 'border-box', textAlign: 'right' }}
                              />
                            </td>
                            <td style={{ padding: '8px 8px', textAlign: 'right', fontWeight: 700, color: '#0f172a', fontSize: '0.88rem' }}>
                              {formatCurrency(lineSubtotal)}
                            </td>
                            <td style={{ padding: '8px 6px', textAlign: 'center' }}>
                              {lineItems.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveItemRow(idx)}
                                  style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: '0.9rem', padding: 4 }}
                                  title="Remove item"
                                >
                                  <i className="fas fa-trash-alt"></i>
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Live Multi-Category System Sync Split Summary + Total */}
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    background: '#ffffff',
                    padding: '12px 16px',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: '0.76rem', fontWeight: 700 }}>
                      <span style={{ color: '#475569' }}>
                        <i className="fas fa-calculator mr-1" style={{ color: '#0284c7' }}></i>
                        Items: <strong>{lineItems.length}</strong>
                      </span>
                      {categorySplitSummary.assetUnits > 0 && (
                        <span style={{ background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', padding: '2px 8px', borderRadius: 6 }}>
                          Asset Register ({categorySplitSummary.assetUnits} units): {formatCurrency(categorySplitSummary.assetTotal)}
                        </span>
                      )}
                      {categorySplitSummary.storeUnits > 0 && (
                        <span style={{ background: '#ecfdf5', color: '#047857', border: '1px solid #a7f3d0', padding: '2px 8px', borderRadius: 6 }}>
                          Store / Expense ({categorySplitSummary.storeUnits} units): {formatCurrency(categorySplitSummary.storeTotal)}
                        </span>
                      )}
                      {categorySplitSummary.tuckshopUnits > 0 && (
                        <span style={{ background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a', padding: '2px 8px', borderRadius: 6 }}>
                          Tuckshop Stock ({categorySplitSummary.tuckshopUnits} units): {formatCurrency(categorySplitSummary.tuckshopTotal)}
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontSize: '0.85rem', color: '#64748b', fontWeight: 700 }}>
                        Auto-Calculated Budget:
                      </span>
                      <span style={{ fontSize: '1.25rem', fontWeight: 900, color: '#0369a1' }}>
                        {formatCurrency(calculatedItemsTotal)}
                      </span>
                    </div>
                  </div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                    <i className="fas fa-sync-alt mr-1 text-blue-600" />
                    On approval, posts a consolidated multi-line Journal Entry to GL accounts (<strong>{categorySplitSummary.coaCodes.join(', ')}</strong>) and routes each item to its respective register automatically.
                  </div>
                </div>
              </div>

              {/* Justification & Description */}
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, color: '#334155', marginBottom: 6 }}>
                  Description & Operational Justification
                </label>
                <textarea
                  rows={3}
                  placeholder="State the location, urgency, or specific work order requiring these supplies..."
                  value={reqDescription}
                  onChange={e => setReqDescription(e.target.value)}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.9rem', resize: 'vertical', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  style={{ padding: '10px 18px', background: '#f1f5f9', color: '#475569', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 700, fontSize: '0.88rem' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="portal-btn portal-btn-primary"
                  style={{ padding: '10px 24px', fontWeight: 800, fontSize: '0.88rem', opacity: submitting ? 0.7 : 1 }}
                >
                  {submitting ? 'Submitting...' : 'Submit Requisition'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: View Items Breakdown */}
      {viewingItemsReq && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 16 }}>
          <div style={{ background: '#fff', borderRadius: 16, padding: '26px 30px', width: '100%', maxWidth: 640, maxHeight: '85vh', overflowY: 'auto', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
              <div>
                <span style={{ fontSize: '0.78rem', background: '#e0f2fe', color: '#0369a1', fontWeight: 800, padding: '3px 8px', borderRadius: 6 }}>
                  {viewingItemsReq.refNumber}
                </span>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: '#0f172a', margin: '6px 0 2px' }}>
                  {viewingItemsReq.title}
                </h3>
                <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b' }}>
                  Department: <strong>{viewingItemsReq.department?.name || 'General'}</strong> • Requester: <strong>{viewingItemsReq.requester?.name || 'Staff'}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingItemsReq(null)}
                style={{ background: 'none', border: 'none', fontSize: '1.3rem', color: '#94a3b8', cursor: 'pointer', padding: 4 }}
              >
                &times;
              </button>
            </div>

            <div style={{ marginBottom: 18, background: '#f8fafc', padding: 14, borderRadius: 10, border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: 4 }}>
                Justification / Notes
              </div>
              <div style={{ fontSize: '0.88rem', color: '#334155' }}>
                {viewingItemsReq.description || 'No additional justification notes provided.'}
              </div>
            </div>

            <div style={{ overflowX: 'auto', marginBottom: 18 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #cbd5e1' }}>
                    <th style={{ padding: '8px 10px', fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>#</th>
                    <th style={{ padding: '8px 10px', fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>Item Description</th>
                    <th style={{ padding: '8px 10px', fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>Category &amp; GL Sync</th>
                    <th style={{ padding: '8px 10px', fontSize: '0.78rem', fontWeight: 700, color: '#475569', textAlign: 'center' }}>Qty</th>
                    <th style={{ padding: '8px 10px', fontSize: '0.78rem', fontWeight: 700, color: '#475569', textAlign: 'right' }}>Est. Unit Price</th>
                    <th style={{ padding: '8px 10px', fontSize: '0.78rem', fontWeight: 700, color: '#475569', textAlign: 'right' }}>Line Total</th>
                  </tr>
                </thead>
                <tbody>
                  {parseRequisitionItems(viewingItemsReq.items).map((item, idx) => {
                    const q = Number(item.quantity ?? item.qty) || 1;
                    const p = Number(item.unitPrice ?? item.price) || 0;
                    const lineTot = item.total !== undefined ? Number(item.total) : q * p;
                    return (
                      <tr key={idx} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '10px', fontSize: '0.85rem', color: '#64748b', fontWeight: 700 }}>{idx + 1}</td>
                        <td style={{ padding: '10px', fontSize: '0.88rem', fontWeight: 600, color: '#1e293b' }}>{item.name || item.itemName || 'Item'}</td>
                        <td style={{ padding: '10px', fontSize: '0.78rem' }}>
                          <span style={{ background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', padding: '2px 7px', borderRadius: 4, fontWeight: 700 }}>
                            {(ITEM_CATEGORY_OPTIONS.find(o => o.code === (item.category || item.itemCategory))?.shortBadge) || (item as any).categoryLabel || viewingItemsReq.requisitionType || 'General (GL 5090)'}
                          </span>
                        </td>
                        <td style={{ padding: '10px', fontSize: '0.88rem', textAlign: 'center', fontWeight: 600 }}>{q}</td>
                        <td style={{ padding: '10px', fontSize: '0.88rem', textAlign: 'right', color: '#64748b' }}>{p > 0 ? formatCurrency(p) : '—'}</td>
                        <td style={{ padding: '10px', fontSize: '0.88rem', textAlign: 'right', fontWeight: 700, color: '#0f172a' }}>{formatCurrency(lineTot)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '2px solid #e2e8f0', paddingTop: 14 }}>
              <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#475569' }}>
                Total Estimated Budget:
              </span>
              <span style={{ fontSize: '1.25rem', fontWeight: 900, color: '#0369a1' }}>
                {formatCurrency(viewingItemsReq.estimatedAmount || 0)}
              </span>
            </div>

            <div style={{ marginTop: 20, display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setViewingItemsReq(null)}
                style={{ padding: '8px 20px', background: '#0284c7', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 700, cursor: 'pointer', fontSize: '0.88rem' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Decline Requisition */}
      {showRejectModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 20 }}>
          <div style={{ background: '#fff', borderRadius: 12, padding: 28, width: '100%', maxWidth: 460 }}>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#991b1b', marginBottom: 12 }}>
              Decline Requisition
            </h3>
            <p style={{ color: '#64748b', fontSize: '0.9rem', marginBottom: 16 }}>
              Please provide a specific reason for declining request <strong>{selectedReqForReject?.refNumber}</strong>:
            </p>
            <textarea
              rows={3}
              value={rejectionReason}
              onChange={e => setRejectionReason(e.target.value)}
              placeholder="e.g. Budget ceiling reached, item already in store, or defer to Term 2..."
              style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid #cbd5e1', marginBottom: 18 }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                onClick={() => setShowRejectModal(false)}
                style={{ padding: '8px 16px', background: '#f1f5f9', color: '#475569', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 600 }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={rejecting}
                onClick={handleConfirmReject}
                style={{ padding: '8px 18px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 600 }}
              >
                {rejecting ? 'Declining...' : 'Confirm Decline'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
