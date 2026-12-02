import React, { useState, useEffect, useCallback } from 'react';
import { PaginatedTable } from '../../../components/shared/Pagination';
import { useParams, useNavigate, Link } from 'react-router-dom';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import { ConfirmDialog } from '../../../components/ui';
import '../../../styles/portal.css';

interface SchoolData {
  id: string;
  code: string;
  name: string;
  subdomain?: string | null;
  city?: string | null;
  logoUrl?: string | null;
  transportEnabled?: boolean;
  transportTier?: string;
  subscription?: { modules?: Record<string, boolean> } | null;
  type: string;
  schoolType?: string;
  payrollMode?: string;
  country: string;
  address?: string;
  phone?: string;
  email: string;
  website?: string;
  status: string;
  trialEndsAt?: string | null;
  plan?: {
    id: string;
    name: string;
    price: number;
    priceMonthly?: number;
    maxStorageMb?: number;
    features: string[];
  };
  branding?: Record<string, string | undefined> | null;
  createdAt: string;
  updatedAt: string;
}

interface SchoolUserRow {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  role: string;
  status: string;
  isLocked: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
}

interface AcademicPeriodRow {
  id: string;
  name: string;
  periodType: string;
  periodNumber: number;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  status: string;
}

interface AcademicYearRow {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: string;
  isCurrent: boolean;
  periods: AcademicPeriodRow[];
}

interface CalendarPayload {
  hasCalendar: boolean;
  setting: {
    billingModel: string | null;
    promotionModel: string | null;
    calendarTemplate: string | null;
  } | null;
  academicYears: AcademicYearRow[];
}

interface StatsData {
  totalStudents: number;
  activeStudents: number;
  totalTeachers: number;
  totalDepartments: number;
  totalClasses: number;
  totalUsers: number;
  supportTickets: number;
  openSupportTickets: number;
  maxStorageMb: number;
}

interface BillingData {
  ratePerStudent: number;
  activeStudents: number;
  monthlyPlatformBill: number;
  annualPlatformBill: number;
  currency: string;
  status: string;
  billingInterval: string;
  nextBillingDate: string | null;
  nextBillingSource: string;
  subscriptions: Array<{ id: string; status: string; billingInterval: string; startDate: string; endDate: string; amountPaid: number; plan?: { name: string } }>;
  invoices: Array<{ id: string; invoiceNumber: string; amount: number; status: string; dueDate: string; paidAt?: string | null; paymentMethod?: string | null }>;
  paymentProofs: Array<{ id: string; amount: number; paymentMethod: string; transactionCode: string; status: string; createdAt: string; invoice?: { invoiceNumber: string } }>;
}

interface SupportTicketRow {
  id: string;
  title: string;
  description: string;
  category: string;
  priority: string;
  status: string;
  createdAt: string;
  requester?: { name: string; email: string; role: string } | null;
}

interface LogItem {
  id: string;
  timestamp: string;
  action: string;
  actor: string;
  status: string;
  details?: Record<string, unknown> | null;
}

interface PayrollOversightData {
  readOnly: boolean;
  school: { id: string; name: string; payrollMode: string; schoolType: string };
  govtPaidStaff: Array<{ id: string; name: string; role: string; employmentType: string; ecNumber: string | null; salaryDisplay: string }>;
  schoolPaidStaff: Array<{ id: string; name: string; role: string; employmentType: string; salaryAmount: number }>;
  payslips: Array<{ id: string; periodLabel: string; grossSalary: number; netSalary: number; paymentMethod: string; status: string; createdAt: string; staff?: { name: string; role: string } }>;
}

type DetailTab = 'overview' | 'calendar' | 'payroll' | 'users' | 'billing' | 'tickets';

function getApiError(err: unknown, fallback: string): string {
  const apiErr = err as { response?: { data?: { error?: string } } };
  return apiErr?.response?.data?.error || fallback;
}

export default function AcadexSchoolDetails() {
  const { code, schoolId } = useParams();
  const targetId = code || schoolId;
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);

  const [school, setSchool] = useState<SchoolData | null>(null);
  const [users, setUsers] = useState<SchoolUserRow[]>([]);
  const [administrators, setAdministrators] = useState<SchoolUserRow[]>([]);
  const [stats, setStats] = useState<StatsData | null>(null);
  const [billing, setBilling] = useState<BillingData | null>(null);
  const [calendar, setCalendar] = useState<CalendarPayload | null>(null);
  const [supportTickets, setSupportTickets] = useState<SupportTicketRow[]>([]);
  const [recentLogs, setRecentLogs] = useState<LogItem[]>([]);

  // Payroll Oversight (Tab 3 — read-only)
  const [payrollData, setPayrollData] = useState<PayrollOversightData | null>(null);
  const [payrollLoading, setPayrollLoading] = useState(false);

  // Calendar Tab inline actions
  const [remindingCalendar, setRemindingCalendar] = useState(false);
  const [editingPeriod, setEditingPeriod] = useState<{ id: string; name: string; startDate: string; endDate: string } | null>(null);
  const [showNextYearForm, setShowNextYearForm] = useState(false);
  const [nextYearForm, setNextYearForm] = useState({
    name: `${new Date().getFullYear() + 1}`,
    startDate: `${new Date().getFullYear() + 1}-01-12`,
    endDate: `${new Date().getFullYear() + 1}-12-04`,
    periods: [
      { name: 'Term 1', periodType: 'Term', startDate: `${new Date().getFullYear() + 1}-01-12`, endDate: `${new Date().getFullYear() + 1}-04-10` },
      { name: 'Term 2', periodType: 'Term', startDate: `${new Date().getFullYear() + 1}-05-11`, endDate: `${new Date().getFullYear() + 1}-08-07` },
      { name: 'Term 3', periodType: 'Term', startDate: `${new Date().getFullYear() + 1}-09-07`, endDate: `${new Date().getFullYear() + 1}-12-04` }
    ]
  });

  // Users Tab filters & reset password modal
  const [userSearch, setUserSearch] = useState('');
  const [resetUser, setResetUser] = useState<SchoolUserRow | null>(null);
  const [newPassword, setNewPassword] = useState('');

  // Edit & Suspend Modals
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editTab, setEditTab] = useState<'profile' | 'plan' | 'modules'>('profile');
  const [availablePlans, setAvailablePlans] = useState<Array<{ id: string; name: string; priceMonthly: number }>>([]);
  const [editForm, setEditForm] = useState({
    name: '',
    subdomain: '',
    city: '',
    email: '',
    phone: '',
    address: '',
    type: 'secondary',
    status: 'Active',
    planId: '',
    logoUrl: '',
    transportEnabled: false,
    transportTier: 'basic',
    modules: { fees: true, exams: true, transport: false, boarding: false, dining: false, clinic: false, tuckshop: false, uniforms: false, farm: false } as Record<string, boolean>
  });
  const [isSuspendWarningOpen, setIsSuspendWarningOpen] = useState(false);
  const [isTerminateOpen, setIsTerminateOpen] = useState(false);

  const fetchDetails = useCallback(async () => {
    setLoading(true);
    try {
      const [{ data }, planRes] = await Promise.all([
        api.get(`/api/super-admin/overview/schools/${targetId}/full`),
        api.get('/api/saas-billing/admin/overview').catch(() => ({ data: { plans: [] } }))
      ]);
      setSchool(data.school);
      setUsers(data.users || []);
      setAdministrators(data.administrators || []);
      setStats(data.stats);
      setBilling(data.billing);
      setCalendar(data.calendar);
      setSupportTickets(data.supportTickets || []);
      setRecentLogs(data.recentLogs || []);
      setAvailablePlans(planRes.data?.plans || []);

      if (data.school) {
        const mods = data.school.subscription?.modules || {};
        setEditForm({
          name: data.school.name || '',
          subdomain: data.school.subdomain || '',
          city: data.school.city || '',
          email: data.school.email || '',
          phone: data.school.phone || '',
          address: data.school.address || '',
          type: data.school.type || 'secondary',
          status: data.school.status || 'Active',
          planId: data.school.plan?.id || '',
          logoUrl: data.school.logoUrl || '',
          transportEnabled: Boolean(data.school.transportEnabled || mods.transport),
          transportTier: data.school.transportTier || 'basic',
          modules: {
            fees: mods.fees !== false,
            exams: mods.exams !== false,
            transport: Boolean(data.school.transportEnabled || mods.transport),
            boarding: Boolean(mods.boarding),
            dining: Boolean(mods.dining),
            clinic: Boolean(mods.clinic),
            tuckshop: Boolean(mods.tuckshop),
            uniforms: Boolean(mods.uniforms),
            farm: Boolean(mods.farm)
          }
        });
      }
    } catch (err: unknown) {
      showToast(getApiError(err, 'Failed to load school profile'), 'error');
    } finally {
      setLoading(false);
    }
  }, [targetId, showToast]);

  useEffect(() => {
    if (targetId) fetchDetails();
  }, [targetId, fetchDetails]);

  useEffect(() => {
    if (activeTab === 'payroll' && school?.id && !payrollData && !payrollLoading) {
      setPayrollLoading(true);
      api
        .get('/api/payroll-mode/overview', { params: { schoolId: school.id } })
        .then(res => setPayrollData(res.data))
        .catch(err => showToast(getApiError(err, 'Failed to load payroll oversight'), 'error'))
        .finally(() => setPayrollLoading(false));
    }
  }, [activeTab, school?.id, payrollData, payrollLoading, showToast]);

  const handleStatusChange = async (newStatus: string) => {
    if (!school) return;
    setUpdating(true);
    try {
      const formatted = newStatus.charAt(0).toUpperCase() + newStatus.slice(1).toLowerCase();
      await api.patch(`/api/super-admin/schools/${school.id}/status`, { status: formatted });
      showToast(`School status updated to ${formatted}`, 'success');
      fetchDetails();
    } catch (err: unknown) {
      showToast(getApiError(err, 'Failed to update status'), 'error');
    } finally {
      setUpdating(false);
      setIsSuspendWarningOpen(false);
    }
  };

  const handleUpdateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!school) return;
    setUpdating(true);
    try {
      await api.put(`/api/super-admin/schools/${school.id}`, editForm);
      showToast('School profile & modules updated successfully', 'success');
      setIsEditOpen(false);
      fetchDetails();
    } catch (err: unknown) {
      showToast(getApiError(err, 'Failed to update school'), 'error');
    } finally {
      setUpdating(false);
    }
  };

  const handleImpersonate = async (userId: string) => {
    if (!userId) return;
    try {
      const { data } = await api.post(`/api/auth/impersonate/${userId}`);
      // Impersonation JWT is carried via HttpOnly cookie set by the backend
      localStorage.removeItem('acadex_token');
      localStorage.setItem('acadex_user', JSON.stringify(data.user));
      showToast(`Viewing as ${data.user.name}...`, 'info');
      window.location.href = '/admin/dashboard';
    } catch (err: unknown) {
      showToast(getApiError(err, 'Failed to start impersonation session'), 'error');
    }
  };

  const handleDelete = () => {
    if (!school) return;
    setIsTerminateOpen(true);
  };

  const confirmDelete = async (reason?: string) => {
    if (!school) return;
    setUpdating(true);
    try {
      await api.delete(`/api/super-admin/schools/${school.id}`, {
        data: reason ? { reason } : undefined,
      });
      setIsTerminateOpen(false);
      showToast('School instance terminated.', 'success');
      navigate('/acadex/schools');
    } catch (err: unknown) {
      showToast(getApiError(err, 'Failed to terminate school'), 'error');
    } finally {
      setUpdating(false);
    }
  };

  const handleRemindCalendar = async () => {
    if (!school) return;
    setRemindingCalendar(true);
    try {
      const res = await api.post(`/api/super-admin/overview/schools/${school.id}/remind-calendar`);
      showToast(res.data?.message || 'Academic calendar reminder sent.', 'success');
    } catch (err: unknown) {
      showToast(getApiError(err, 'Failed to send reminder'), 'error');
    } finally {
      setRemindingCalendar(false);
    }
  };

  const handleSavePeriodEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!school || !editingPeriod) return;
    setUpdating(true);
    try {
      await api.put(`/api/academic-calendar/periods/${editingPeriod.id}`, {
        schoolId: school.id,
        name: editingPeriod.name,
        startDate: editingPeriod.startDate,
        endDate: editingPeriod.endDate
      });
      showToast('Academic period dates updated.', 'success');
      setEditingPeriod(null);
      fetchDetails();
    } catch (err: unknown) {
      showToast(getApiError(err, 'Failed to update period'), 'error');
    } finally {
      setUpdating(false);
    }
  };

  const handleCreateNextYear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!school) return;
    setUpdating(true);
    try {
      await api.post('/api/academic-calendar/years/next', {
        schoolId: school.id,
        ...nextYearForm
      });
      showToast(`Academic year "${nextYearForm.name}" created.`, 'success');
      setShowNextYearForm(false);
      fetchDetails();
    } catch (err: unknown) {
      showToast(getApiError(err, 'Failed to create next academic year'), 'error');
    } finally {
      setUpdating(false);
    }
  };

  const handleResetUserPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUser) return;
    setUpdating(true);
    try {
      await api.post(`/api/super-admin/overview/users/${resetUser.id}/reset-password`, { newPassword });
      showToast(`Password reset & unlocked for ${resetUser.email}`, 'success');
      setResetUser(null);
      setNewPassword('');
      fetchDetails();
    } catch (err: unknown) {
      showToast(getApiError(err, 'Failed to reset password'), 'error');
    } finally {
      setUpdating(false);
    }
  };

  const handleToggleUserStatus = async (u: SchoolUserRow) => {
    const nextStatus = u.status === 'Active' && !u.isLocked ? 'Suspended' : 'Active';
    setUpdating(true);
    try {
      await api.patch(`/api/super-admin/overview/users/${u.id}/status`, { status: nextStatus });
      showToast(`${u.name} marked ${nextStatus}.`, 'success');
      fetchDetails();
    } catch (err: unknown) {
      showToast(getApiError(err, 'Failed to update user status'), 'error');
    } finally {
      setUpdating(false);
    }
  };

  const handleUpdateTicketStatus = async (ticketId: string, status: string) => {
    setUpdating(true);
    try {
      await api.patch(`/api/super-admin/overview/support-tickets/${ticketId}`, { status });
      showToast(`Ticket updated to ${status.replace('_', ' ')}`, 'success');
      fetchDetails();
    } catch (err: unknown) {
      showToast(getApiError(err, 'Failed to update support ticket'), 'error');
    } finally {
      setUpdating(false);
    }
  };

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: 80 }}>
        <i className="fas fa-spinner fa-spin" style={{ fontSize: '2.5rem', color: 'var(--portal-primary)' }}></i>
        <p style={{ marginTop: 15, color: '#64748b' }}>Loading school details...</p>
      </div>
    );
  }

  if (!school) {
    return (
      <div style={{ textAlign: 'center', padding: 80 }}>
        <i className="fas fa-exclamation-triangle" style={{ fontSize: '2.5rem', color: '#dc2626' }}></i>
        <h2 style={{ marginTop: 15 }}>School Not Found</h2>
        <button className="portal-btn-primary" style={{ marginTop: 20 }} onClick={() => navigate('/acadex/schools')}>
          Return to School Registry
        </button>
      </div>
    );
  }

  const primaryAdmin = administrators[0];
  const isSchoolActive = school.status.toLowerCase() === 'active';
  const filteredUsers = users.filter(u =>
    !userSearch.trim() ||
    u.name.toLowerCase().includes(userSearch.toLowerCase()) ||
    u.email.toLowerCase().includes(userSearch.toLowerCase()) ||
    u.role.toLowerCase().includes(userSearch.toLowerCase())
  );

  const tabs: Array<{ id: DetailTab; label: string; icon: string; badge?: number }> = [
    { id: 'overview', label: 'Overview', icon: 'fas fa-building' },
    { id: 'calendar', label: 'Academic Calendar', icon: 'fas fa-calendar-alt', badge: calendar && !calendar.hasCalendar ? 1 : undefined },
    { id: 'payroll', label: 'Payroll Oversight', icon: 'fas fa-money-check-alt' },
    { id: 'users', label: `Users (${users.length})`, icon: 'fas fa-users' },
    { id: 'billing', label: 'Billing & Invoices', icon: 'fas fa-file-invoice-dollar' },
    { id: 'tickets', label: 'Support Tickets', icon: 'fas fa-life-ring', badge: stats?.openSupportTickets || undefined }
  ];

  return (
    <div className="school-details-page">
      {/* Header */}
      <div className="portal-page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 15 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 15 }}>
          <button className="portal-btn-secondary" onClick={() => navigate('/acadex/schools')} style={{ padding: '8px 12px' }}>
            <i className="fas fa-arrow-left"></i>
          </button>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 style={{ margin: 0 }}>{school.name}</h1>
              <span className={`portal-badge ${isSchoolActive ? 'success' : school.status.toLowerCase() === 'trial' ? 'info' : 'danger'}`}>
                {school.status.toUpperCase()}
              </span>
              <span className="portal-badge info">{school.schoolType || school.type}</span>
              <span className="portal-badge" style={{ background: '#f1f5f9', color: '#334155' }}>
                Payroll: {school.payrollMode || 'Mixed'}
              </span>
            </div>
            <p style={{ margin: '4px 0 0', color: '#64748b' }}>
              License ID: <strong style={{ color: 'var(--portal-primary)', fontFamily: 'monospace' }}>{school.code}</strong> &bull; {school.city || school.country} &bull; {school.plan?.name || 'Standard'} Plan
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="portal-btn-secondary" onClick={() => setIsEditOpen(true)}>
            <i className="fas fa-edit" style={{ marginRight: 6 }}></i> Edit School Info
          </button>
          {primaryAdmin && (
            <button className="portal-btn-secondary" onClick={() => handleImpersonate(primaryAdmin.id)}>
              <i className="fas fa-user-secret" style={{ marginRight: 6 }}></i> View As Admin
            </button>
          )}
          {isSchoolActive ? (
            <button className="portal-btn-secondary" style={{ color: '#f59e0b' }} onClick={() => setIsSuspendWarningOpen(true)}>
              <i className="fas fa-pause-circle" style={{ marginRight: 6 }}></i> Suspend School
            </button>
          ) : (
            <button className="portal-btn-primary" onClick={() => handleStatusChange('Active')}>
              <i className="fas fa-play-circle" style={{ marginRight: 6 }}></i> Activate School
            </button>
          )}
        </div>
      </div>

      {/* 6-Tab Navigation Bar */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', borderBottom: '2px solid #e2e8f0', marginBottom: 20 }}>
        {tabs.map(t => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              style={{
                padding: '10px 16px',
                border: 'none',
                borderBottom: active ? '3px solid #2563eb' : '3px solid transparent',
                background: active ? '#eff6ff' : 'transparent',
                color: active ? '#1d4ed8' : '#475569',
                fontWeight: 800,
                fontSize: '0.84rem',
                borderRadius: '10px 10px 0 0',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 7
              }}
            >
              <i className={t.icon}></i>
              <span>{t.label}</span>
              {t.badge ? (
                <span style={{ background: '#dc2626', color: '#fff', borderRadius: 999, padding: '1px 6px', fontSize: '0.68rem', fontWeight: 800 }}>
                  {t.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {calendar && !calendar.hasCalendar && (
            <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 12, padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ color: '#991b1b', fontWeight: 700, fontSize: '0.9rem' }}>
                <i className="fas fa-exclamation-circle" style={{ marginRight: 8 }}></i>
                School has not set Academic Calendar yet.
              </div>
              <button type="button" className="portal-btn-primary" style={{ background: '#dc2626', padding: '7px 14px', fontSize: '0.82rem' }} onClick={handleRemindCalendar} disabled={remindingCalendar}>
                {remindingCalendar ? 'Sending...' : 'Remind School'}
              </button>
            </div>
          )}

          {/* KPI Grid */}
          <div className="portal-stats-grid">
            <div className="portal-stat-card">
              <div className="portal-stat-icon" style={{ backgroundColor: 'rgba(56, 189, 248, 0.15)', color: '#0284c7' }}>
                <i className="fas fa-user-graduate"></i>
              </div>
              <div className="portal-stat-info">
                <h3>{(stats?.activeStudents || 0).toLocaleString()}</h3>
                <p>Active Students ({stats?.totalStudents || 0} Total)</p>
              </div>
            </div>
            <div className="portal-stat-card">
              <div className="portal-stat-icon" style={{ backgroundColor: 'rgba(192, 132, 252, 0.15)', color: '#7c3aed' }}>
                <i className="fas fa-chalkboard-teacher"></i>
              </div>
              <div className="portal-stat-info">
                <h3>{(stats?.totalTeachers || 0).toLocaleString()}</h3>
                <p>Teachers &bull; {stats?.totalClasses || 0} Classes</p>
              </div>
            </div>
            <div className="portal-stat-card">
              <div className="portal-stat-icon" style={{ backgroundColor: 'rgba(52, 211, 153, 0.15)', color: '#059669' }}>
                <i className="fas fa-dollar-sign"></i>
              </div>
              <div className="portal-stat-info">
                <h3>${(billing?.monthlyPlatformBill || 0).toFixed(2)}</h3>
                <p>Monthly Est. &bull; Next Bill: {billing?.nextBillingDate ? new Date(billing.nextBillingDate).toLocaleDateString() : '—'}</p>
              </div>
            </div>
            <div className="portal-stat-card">
              <div className="portal-stat-icon" style={{ backgroundColor: 'rgba(245, 158, 11, 0.15)', color: '#d97706' }}>
                <i className="fas fa-hdd"></i>
              </div>
              <div className="portal-stat-info">
                <h3>{stats?.maxStorageMb || 2048} MB</h3>
                <p>Storage Quota &bull; {stats?.openSupportTickets || 0} Open Tickets</p>
              </div>
            </div>
          </div>

          <div className="portal-grid-2">
            <div className="portal-card">
              <div className="portal-card-header">
                <h2><i className="fas fa-info-circle" style={{ marginRight: 8, color: 'var(--portal-primary)' }}></i>School Profile</h2>
              </div>
              <div className="portal-card-body">
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                  <div><label style={{ fontSize: '0.75rem', color: '#64748b', display: 'block' }}>Official Email</label><strong>{school.email}</strong></div>
                  <div><label style={{ fontSize: '0.75rem', color: '#64748b', display: 'block' }}>Phone</label><strong>{school.phone || '—'}</strong></div>
                  <div><label style={{ fontSize: '0.75rem', color: '#64748b', display: 'block' }}>School Type</label><strong>{school.schoolType || school.type}</strong></div>
                  <div><label style={{ fontSize: '0.75rem', color: '#64748b', display: 'block' }}>Payroll Mode</label><strong>{school.payrollMode || 'Mixed'}</strong></div>
                  <div><label style={{ fontSize: '0.75rem', color: '#64748b', display: 'block' }}>City / Country</label><strong>{school.city || '—'}, {school.country}</strong></div>
                  <div><label style={{ fontSize: '0.75rem', color: '#64748b', display: 'block' }}>Provisioned</label><span>{new Date(school.createdAt).toLocaleDateString()}</span></div>
                  <div style={{ gridColumn: 'span 2' }}><label style={{ fontSize: '0.75rem', color: '#64748b', display: 'block' }}>Address</label><strong>{school.address || '—'}</strong></div>
                </div>
              </div>
            </div>

            <div className="portal-card">
              <div className="portal-card-header">
                <h2><i className="fas fa-shield-alt" style={{ marginRight: 8, color: '#f59e0b' }}></i>Administrative Controls</h2>
              </div>
              <div className="portal-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {primaryAdmin && (
                  <button className="portal-btn-secondary" style={{ justifyContent: 'flex-start' }} onClick={() => handleImpersonate(primaryAdmin.id)}>
                    <i className="fas fa-user-secret" style={{ marginRight: 8 }}></i> View As Primary Admin ({primaryAdmin.name})
                  </button>
                )}
                <button className="portal-btn-secondary" style={{ justifyContent: 'flex-start' }} onClick={() => setIsEditOpen(true)}>
                  <i className="fas fa-sliders-h" style={{ marginRight: 8 }}></i> Edit School Info, Plan &amp; Modules
                </button>
                <button
                  className="portal-btn-secondary"
                  style={{ justifyContent: 'flex-start', color: isSchoolActive ? '#f59e0b' : '#059669' }}
                  onClick={() => isSchoolActive ? setIsSuspendWarningOpen(true) : handleStatusChange('Active')}
                  disabled={updating}
                >
                  <i className={isSchoolActive ? 'fas fa-pause-circle' : 'fas fa-play-circle'} style={{ marginRight: 8 }}></i>
                  {isSchoolActive ? 'Suspend Tenant Access' : 'Reactivate Tenant Access'}
                </button>
                <hr style={{ border: 'none', borderTop: '1px solid #e2e8f0', margin: '4px 0' }} />
                <button className="portal-btn-secondary" style={{ justifyContent: 'flex-start', color: '#dc2626' }} onClick={handleDelete} disabled={updating}>
                  <i className="fas fa-trash-alt" style={{ marginRight: 8 }}></i> Terminate School Instance
                </button>
              </div>
            </div>
          </div>

          <div className="portal-card">
            <div className="portal-card-header">
              <h2><i className="fas fa-history" style={{ marginRight: 8, color: 'var(--portal-primary)' }}></i>Recent Activity &amp; Audit Logs</h2>
            </div>
            <div className="portal-card-body" style={{ padding: 0 }}>
              {recentLogs.length > 0 ? (
                <PaginatedTable className="portal-table">
                  <thead>
                    <tr><th>Timestamp</th><th>Action</th><th>Actor</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {recentLogs.map(log => (
                      <tr key={log.id}>
                        <td style={{ fontSize: '0.8rem', color: '#64748b', fontFamily: 'monospace' }}>{new Date(log.timestamp).toLocaleString()}</td>
                        <td style={{ fontWeight: 600 }}>{log.action}</td>
                        <td style={{ fontSize: '0.85rem' }}>{log.actor}</td>
                        <td><span className={`portal-badge ${log.status === 'SUCCESS' ? 'success' : 'danger'}`}>{log.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </PaginatedTable>
              ) : (
                <p style={{ padding: 20, color: '#64748b', margin: 0 }}>No audit logs recorded for this school yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ACADEMIC CALENDAR */}
      {activeTab === 'calendar' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {!calendar?.hasCalendar ? (
            <div style={{ background: '#fef2f2', border: '2px solid #fca5a5', borderRadius: 14, padding: 22, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14 }}>
              <div>
                <h3 style={{ margin: 0, color: '#991b1b', fontWeight: 900 }}>School has not set Academic Calendar</h3>
                <p style={{ margin: '6px 0 0', color: '#7f1d1d', fontSize: '0.88rem' }}>
                  This school has not completed Step 2 of onboarding. Send a reminder to the school admin or create an initial academic year below.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="button" className="portal-btn-primary" style={{ background: '#dc2626' }} onClick={handleRemindCalendar} disabled={remindingCalendar}>
                  {remindingCalendar ? 'Sending...' : 'Remind School'}
                </button>
                <button type="button" className="portal-btn-secondary" onClick={() => setShowNextYearForm(v => !v)}>
                  + Create Academic Year
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 14 }}>
              <div style={{ fontSize: '0.86rem', color: '#334155' }}>
                <strong>Billing Model:</strong> {calendar.setting?.billingModel || 'Per Term/Semester'} &bull;{' '}
                <strong>Promotion Model:</strong> {calendar.setting?.promotionModel || 'Per Year'} &bull;{' '}
                <strong>Template:</strong> {calendar.setting?.calendarTemplate || 'Custom'}
              </div>
              <button type="button" className="portal-btn-primary" onClick={() => setShowNextYearForm(v => !v)}>
                + Create Next Academic Year
              </button>
            </div>
          )}

          {showNextYearForm && (
            <div className="portal-modal-overlay" style={{ backdropFilter: 'blur(4px)' }} onClick={() => setShowNextYearForm(false)}>
              <div className="portal-modal" style={{ maxWidth: 640, width: '95%', borderRadius: 18, overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
                <div style={{ background: 'linear-gradient(135deg, #0f172a, #1e293b)', color: '#fff', padding: '18px 22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}>Create Next Academic Year — {school.name}</h3>
                  <button type="button" onClick={() => setShowNextYearForm(false)} style={{ background: 'rgba(255,255,255,0.12)', border: 'none', color: '#fff', width: 32, height: 32, borderRadius: 8, fontSize: '1.2rem', cursor: 'pointer' }}>&times;</button>
                </div>
                <form onSubmit={handleCreateNextYear}>
                  <div style={{ padding: 20, maxHeight: '65vh', overflowY: 'auto' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, marginBottom: 14 }}>
                      <div>
                        <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Year Name</label>
                        <input className="portal-input" value={nextYearForm.name} onChange={e => setNextYearForm({ ...nextYearForm, name: e.target.value })} required />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Year Start</label>
                        <input type="date" className="portal-input" value={nextYearForm.startDate} onChange={e => setNextYearForm({ ...nextYearForm, startDate: e.target.value })} required />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Year End</label>
                        <input type="date" className="portal-input" value={nextYearForm.endDate} onChange={e => setNextYearForm({ ...nextYearForm, endDate: e.target.value })} required />
                      </div>
                    </div>
                    <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#475569', marginBottom: 8 }}>Academic Periods</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {nextYearForm.periods.map((p, idx) => (
                        <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: 10 }}>
                          <input
                            className="portal-input"
                            value={p.name}
                            onChange={e => {
                              const copy = [...nextYearForm.periods];
                              copy[idx] = { ...copy[idx], name: e.target.value };
                              setNextYearForm({ ...nextYearForm, periods: copy });
                            }}
                            required
                          />
                          <input
                            type="date"
                            className="portal-input"
                            value={p.startDate}
                            onChange={e => {
                              const copy = [...nextYearForm.periods];
                              copy[idx] = { ...copy[idx], startDate: e.target.value };
                              setNextYearForm({ ...nextYearForm, periods: copy });
                            }}
                            required
                          />
                          <input
                            type="date"
                            className="portal-input"
                            value={p.endDate}
                            onChange={e => {
                              const copy = [...nextYearForm.periods];
                              copy[idx] = { ...copy[idx], endDate: e.target.value };
                              setNextYearForm({ ...nextYearForm, periods: copy });
                            }}
                            required
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                  <div style={{ padding: '14px 20px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                    <button type="button" className="portal-btn-secondary" onClick={() => setShowNextYearForm(false)}>Cancel</button>
                    <button type="submit" className="portal-btn-primary" disabled={updating}>{updating ? 'Creating...' : 'Save Next Academic Year'}</button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {(calendar?.academicYears || []).map(year => (
            <div key={year.id} className="portal-card">
              <div className="portal-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0 }}>
                  {year.name} ({new Date(year.startDate).toLocaleDateString()} &ndash; {new Date(year.endDate).toLocaleDateString()})
                </h2>
                <span className={`portal-badge ${year.isCurrent ? 'success' : year.status === 'Closed' ? 'danger' : 'info'}`}>
                  {year.isCurrent ? 'CURRENT' : year.status.toUpperCase()}
                </span>
              </div>
              <div className="portal-card-body" style={{ padding: 0 }}>
                <table className="portal-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Period</th>
                      <th>Type</th>
                      <th>Start Date</th>
                      <th>End Date</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {year.periods.map(p => (
                      <tr key={p.id}>
                        <td>{p.periodNumber}</td>
                        <td style={{ fontWeight: 700 }}>{p.name}</td>
                        <td>{p.periodType}</td>
                        <td>{new Date(p.startDate).toLocaleDateString()}</td>
                        <td>{new Date(p.endDate).toLocaleDateString()}</td>
                        <td>
                          <span className={`portal-badge ${p.isCurrent ? 'success' : p.status === 'Closed' ? 'danger' : 'info'}`}>
                            {p.isCurrent ? 'ACTIVE' : p.status.toUpperCase()}
                          </span>
                        </td>
                        <td>
                          {p.status !== 'Closed' && year.status !== 'Closed' ? (
                            <button
                              type="button"
                              className="portal-btn-secondary"
                              style={{ padding: '4px 10px', fontSize: '0.76rem' }}
                              onClick={() =>
                                setEditingPeriod({
                                  id: p.id,
                                  name: p.name,
                                  startDate: p.startDate.slice(0, 10),
                                  endDate: p.endDate.slice(0, 10)
                                })
                              }
                            >
                              Edit Dates
                            </button>
                          ) : (
                            <span style={{ fontSize: '0.76rem', color: '#94a3b8' }}>Locked</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}

          {editingPeriod && (
            <div className="portal-modal-overlay">
              <div className="portal-modal" style={{ maxWidth: 440 }}>
                <div className="portal-modal-header"><h3>Edit Period Dates</h3></div>
                <form onSubmit={handleSavePeriodEdit}>
                  <div className="portal-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div>
                      <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Period Name</label>
                      <input className="portal-input" value={editingPeriod.name} onChange={e => setEditingPeriod({ ...editingPeriod, name: e.target.value })} required />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Start Date</label>
                      <input type="date" className="portal-input" value={editingPeriod.startDate} onChange={e => setEditingPeriod({ ...editingPeriod, startDate: e.target.value })} required />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>End Date</label>
                      <input type="date" className="portal-input" value={editingPeriod.endDate} onChange={e => setEditingPeriod({ ...editingPeriod, endDate: e.target.value })} required />
                    </div>
                  </div>
                  <div className="portal-modal-footer">
                    <button type="button" className="portal-btn-secondary" onClick={() => setEditingPeriod(null)}>Cancel</button>
                    <button type="submit" className="portal-btn-primary" disabled={updating}>{updating ? 'Saving...' : 'Save Dates'}</button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PAYROLL OVERSIGHT (READ-ONLY) */}
      {activeTab === 'payroll' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 12, padding: '12px 16px', fontSize: '0.84rem', color: '#1e40af', fontWeight: 700 }}>
            <i className="fas fa-lock" style={{ marginRight: 8 }}></i>
            Read-Only Payroll Oversight — Super Admin can monitor payroll mode, staff split, and school-paid payslips, but cannot edit salaries or generate payslips.
          </div>

          {payrollLoading ? (
            <div style={{ padding: 30, textAlign: 'center', color: '#64748b' }}>Loading payroll oversight...</div>
          ) : payrollData ? (
            <>
              <div className="portal-stats-grid">
                <div className="portal-stat-card">
                  <div className="portal-stat-info">
                    <h3>{payrollData.school.payrollMode}</h3>
                    <p>Configured Payroll Mode</p>
                  </div>
                </div>
                <div className="portal-stat-card">
                  <div className="portal-stat-info">
                    <h3>{payrollData.govtPaidStaff.length}</h3>
                    <p>Government-Paid Staff (Salary Hidden)</p>
                  </div>
                </div>
                <div className="portal-stat-card">
                  <div className="portal-stat-info">
                    <h3>{payrollData.schoolPaidStaff.length}</h3>
                    <p>School-Paid Staff</p>
                  </div>
                </div>
                <div className="portal-stat-card">
                  <div className="portal-stat-info">
                    <h3>{payrollData.payslips.length}</h3>
                    <p>Generated School-Paid Payslips</p>
                  </div>
                </div>
              </div>

              <div className="portal-card">
                <div className="portal-card-header">
                  <h2>School-Paid Payslips (Read-Only)</h2>
                </div>
                <div className="portal-card-body" style={{ padding: 0 }}>
                  {payrollData.payslips.length === 0 ? (
                    <p style={{ padding: 20, color: '#64748b', margin: 0 }}>No school-paid payslips generated yet.</p>
                  ) : (
                    <table className="portal-table" style={{ width: '100%' }}>
                      <thead>
                        <tr><th>Staff</th><th>Period</th><th>Gross</th><th>Net</th><th>Method</th><th>Status</th></tr>
                      </thead>
                      <tbody>
                        {payrollData.payslips.map(ps => (
                          <tr key={ps.id}>
                            <td style={{ fontWeight: 700 }}>{ps.staff?.name || 'Staff'} <span style={{ color: '#64748b', fontSize: '0.76rem' }}>({ps.staff?.role})</span></td>
                            <td>{ps.periodLabel}</td>
                            <td>${ps.grossSalary.toFixed(2)}</td>
                            <td style={{ fontWeight: 800, color: '#059669' }}>${ps.netSalary.toFixed(2)}</td>
                            <td>{ps.paymentMethod}</td>
                            <td><span className="portal-badge success">{ps.status}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div style={{ padding: 20, color: '#dc2626' }}>Could not load payroll data.</div>
          )}
        </div>
      )}

      {/* TAB 4: USERS */}
      {activeTab === 'users' && (
        <div className="portal-card">
          <div className="portal-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <h2 style={{ margin: 0 }}>School Users ({filteredUsers.length})</h2>
            <input
              type="text"
              className="portal-input"
              style={{ width: 260, padding: '7px 12px', fontSize: '0.84rem' }}
              placeholder="Search name, email, role..."
              value={userSearch}
              onChange={e => setUserSearch(e.target.value)}
            />
          </div>
          <div className="portal-card-body" style={{ padding: 0 }}>
            {filteredUsers.length === 0 ? (
              <p style={{ padding: 20, color: '#64748b', margin: 0 }}>No users found for this school.</p>
            ) : (
              <PaginatedTable className="portal-table">
                <thead>
                  <tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Last Login</th><th>Actions</th></tr>
                </thead>
                <tbody>
                  {filteredUsers.map(u => (
                    <tr key={u.id}>
                      <td style={{ fontWeight: 700 }}>{u.name}</td>
                      <td style={{ fontSize: '0.84rem' }}>{u.email}</td>
                      <td><span className="portal-badge info">{u.role}</span></td>
                      <td>
                        <span className={`portal-badge ${u.isLocked || u.status !== 'Active' ? 'danger' : 'success'}`}>
                          {u.isLocked ? 'LOCKED' : u.status.toUpperCase()}
                        </span>
                      </td>
                      <td style={{ fontSize: '0.78rem', color: '#64748b' }}>{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleDateString() : 'Never'}</td>
                      <td style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button type="button" className="portal-btn-secondary" style={{ padding: '4px 8px', fontSize: '0.74rem' }} onClick={() => setResetUser(u)}>
                          Reset Password
                        </button>
                        <button type="button" className="portal-btn-secondary" style={{ padding: '4px 8px', fontSize: '0.74rem', color: u.status === 'Active' && !u.isLocked ? '#d97706' : '#059669' }} onClick={() => handleToggleUserStatus(u)} disabled={updating}>
                          {u.status === 'Active' && !u.isLocked ? 'Suspend' : 'Activate'}
                        </button>
                        <button type="button" className="portal-btn-secondary" style={{ padding: '4px 8px', fontSize: '0.74rem' }} onClick={() => handleImpersonate(u.id)}>
                          View As
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </PaginatedTable>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: BILLING & INVOICES */}
      {activeTab === 'billing' && billing && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16, flexWrap: 'wrap', gap: 10 }}>
            <div>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>{school.plan?.name || 'Standard'} Plan ({billing.billingInterval})</div>
              <div style={{ fontSize: '0.84rem', color: '#64748b', marginTop: 4 }}>
                Next Billing Date: <strong>{billing.nextBillingDate ? new Date(billing.nextBillingDate).toLocaleDateString() : 'Not scheduled'}</strong> ({billing.nextBillingSource})
              </div>
            </div>
            <Link to="/acadex/billing" className="portal-btn-primary" style={{ textDecoration: 'none', padding: '8px 14px', fontSize: '0.84rem' }}>
              Open Payments To Verify &rarr;
            </Link>
          </div>

          <div className="portal-card">
            <div className="portal-card-header"><h2>SaaS Invoices ({billing.invoices.length})</h2></div>
            <div className="portal-card-body" style={{ padding: 0 }}>
              {billing.invoices.length === 0 ? (
                <p style={{ padding: 20, color: '#64748b', margin: 0 }}>No SaaS invoices generated yet.</p>
              ) : (
                <table className="portal-table" style={{ width: '100%' }}>
                  <thead>
                    <tr><th>Invoice #</th><th>Amount</th><th>Due Date</th><th>Paid At</th><th>Method</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {billing.invoices.map(inv => (
                      <tr key={inv.id}>
                        <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{inv.invoiceNumber}</td>
                        <td style={{ fontWeight: 800 }}>${inv.amount.toFixed(2)}</td>
                        <td>{new Date(inv.dueDate).toLocaleDateString()}</td>
                        <td>{inv.paidAt ? new Date(inv.paidAt).toLocaleDateString() : '—'}</td>
                        <td>{inv.paymentMethod || '—'}</td>
                        <td><span className={`portal-badge ${inv.status === 'Paid' ? 'success' : inv.status === 'Overdue' ? 'danger' : 'info'}`}>{inv.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          <div className="portal-card">
            <div className="portal-card-header"><h2>Submitted Payment Proofs ({billing.paymentProofs.length})</h2></div>
            <div className="portal-card-body" style={{ padding: 0 }}>
              {billing.paymentProofs.length === 0 ? (
                <p style={{ padding: 20, color: '#64748b', margin: 0 }}>No payment proofs submitted yet.</p>
              ) : (
                <table className="portal-table" style={{ width: '100%' }}>
                  <thead>
                    <tr><th>Invoice</th><th>Amount</th><th>Method</th><th>Reference</th><th>Date</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {billing.paymentProofs.map(p => (
                      <tr key={p.id}>
                        <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{p.invoice?.invoiceNumber || '—'}</td>
                        <td style={{ fontWeight: 800 }}>${p.amount.toFixed(2)}</td>
                        <td>{p.paymentMethod}</td>
                        <td>{p.transactionCode}</td>
                        <td>{new Date(p.createdAt).toLocaleDateString()}</td>
                        <td><span className={`portal-badge ${p.status === 'Approved' ? 'success' : p.status === 'Pending' ? 'info' : 'danger'}`}>{p.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: SUPPORT TICKETS */}
      {activeTab === 'tickets' && (
        <div className="portal-card">
          <div className="portal-card-header">
            <h2>Support Tickets ({supportTickets.length})</h2>
          </div>
          <div className="portal-card-body" style={{ padding: 0 }}>
            {supportTickets.length === 0 ? (
              <p style={{ padding: 20, color: '#64748b', margin: 0 }}>No support tickets logged by this school.</p>
            ) : (
              <table className="portal-table" style={{ width: '100%' }}>
                <thead>
                  <tr><th>Title</th><th>Category</th><th>Priority</th><th>Requester</th><th>Status</th><th>Update</th></tr>
                </thead>
                <tbody>
                  {supportTickets.map(t => (
                    <tr key={t.id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{t.title}</div>
                        <div style={{ fontSize: '0.76rem', color: '#64748b' }}>{t.description}</div>
                      </td>
                      <td style={{ textTransform: 'capitalize' }}>{t.category}</td>
                      <td>
                        <span className={`portal-badge ${t.priority === 'urgent' || t.priority === 'high' ? 'danger' : 'info'}`}>
                          {t.priority.toUpperCase()}
                        </span>
                      </td>
                      <td style={{ fontSize: '0.82rem' }}>{t.requester?.name || 'User'}</td>
                      <td>
                        <span className={`portal-badge ${t.status === 'resolved' || t.status === 'closed' ? 'success' : 'info'}`}>
                          {t.status.replace('_', ' ').toUpperCase()}
                        </span>
                      </td>
                      <td>
                        <select
                          className="portal-input"
                          style={{ padding: '4px 8px', fontSize: '0.78rem', width: 'auto' }}
                          value={t.status}
                          onChange={e => handleUpdateTicketStatus(t.id, e.target.value)}
                          disabled={updating}
                        >
                          <option value="open">Open</option>
                          <option value="in_progress">In Progress</option>
                          <option value="resolved">Resolved</option>
                          <option value="closed">Closed</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Reset User Password Modal */}
      {resetUser && (
        <div className="portal-modal-overlay">
          <div className="portal-modal" style={{ maxWidth: 420 }}>
            <div className="portal-modal-header"><h3>Reset Password — {resetUser.name}</h3></div>
            <form onSubmit={handleResetUserPassword}>
              <div className="portal-modal-body">
                <p style={{ fontSize: '0.84rem', color: '#64748b', marginTop: 0 }}>
                  This unlocks the account, invalidates active sessions, and forces a password change on next login.
                </p>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, display: 'block', marginBottom: 4 }}>Temporary Password *</label>
                <input
                  type="text"
                  className="portal-input"
                  placeholder="Min 8 chars, 1 uppercase, 1 number"
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  required
                />
              </div>
              <div className="portal-modal-footer">
                <button type="button" className="portal-btn-secondary" onClick={() => { setResetUser(null); setNewPassword(''); }}>Cancel</button>
                <button type="submit" className="portal-btn-primary" disabled={updating}>{updating ? 'Resetting...' : 'Reset & Unlock'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit School Information Modal */}
      {isEditOpen && (
        <div className="portal-modal-overlay" style={{ backdropFilter: 'blur(4px)' }}>
          <div className="portal-modal" style={{ maxWidth: 660, borderRadius: 20, overflow: 'hidden', border: '1px solid #e2e8f0' }}>
            <div style={{ background: 'linear-gradient(135deg, #0f172a, #1e293b)', color: '#fff', padding: '20px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#38bdf8' }}>
                  Tenant Configuration &bull; {school.code}
                </div>
                <h2 style={{ margin: '4px 0 0', fontSize: '1.2rem', fontWeight: 800 }}>Edit {school.name}</h2>
              </div>
              <button type="button" onClick={() => setIsEditOpen(false)} style={{ background: 'rgba(255,255,255,0.1)', border: 'none', color: '#fff', width: 34, height: 34, borderRadius: 10, fontSize: '1.2rem', cursor: 'pointer' }}>&times;</button>
            </div>

            <div style={{ display: 'flex', gap: 6, padding: '12px 24px 0', background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
              {([
                { id: 'profile', label: 'Profile & Subdomain' },
                { id: 'plan', label: 'Plan & Status' },
                { id: 'modules', label: 'Modules & Transport' }
              ] as const).map(t => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setEditTab(t.id)}
                  style={{
                    padding: '9px 14px',
                    border: 'none',
                    borderBottom: editTab === t.id ? '3px solid #2563eb' : '3px solid transparent',
                    background: 'transparent',
                    color: editTab === t.id ? '#1d4ed8' : '#64748b',
                    fontWeight: 700,
                    fontSize: '0.84rem',
                    cursor: 'pointer'
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleUpdateSchool}>
              <div style={{ padding: 24, maxHeight: '62vh', overflowY: 'auto' }}>
                {editTab === 'profile' ? (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                    <div style={{ gridColumn: '1 / -1' }}>
                      <label style={{ fontWeight: 700, fontSize: '0.8rem', display: 'block', marginBottom: 4 }}>School Name *</label>
                      <input type="text" className="portal-input" value={editForm.name} onChange={e => setEditForm({ ...editForm, name: e.target.value })} required />
                    </div>
                    <div>
                      <label style={{ fontWeight: 700, fontSize: '0.8rem', display: 'block', marginBottom: 4 }}>Subdomain (.acadex.co.zw)</label>
                      <input type="text" className="portal-input" value={editForm.subdomain} onChange={e => setEditForm({ ...editForm, subdomain: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} />
                    </div>
                    <div>
                      <label style={{ fontWeight: 700, fontSize: '0.8rem', display: 'block', marginBottom: 4 }}>City / Town</label>
                      <input type="text" className="portal-input" value={editForm.city} onChange={e => setEditForm({ ...editForm, city: e.target.value })} />
                    </div>
                    <div>
                      <label style={{ fontWeight: 700, fontSize: '0.8rem', display: 'block', marginBottom: 4 }}>Official Email *</label>
                      <input type="email" className="portal-input" value={editForm.email} onChange={e => setEditForm({ ...editForm, email: e.target.value })} required />
                    </div>
                    <div>
                      <label style={{ fontWeight: 700, fontSize: '0.8rem', display: 'block', marginBottom: 4 }}>Phone</label>
                      <input type="text" className="portal-input" value={editForm.phone} onChange={e => setEditForm({ ...editForm, phone: e.target.value })} />
                    </div>
                    <div>
                      <label style={{ fontWeight: 700, fontSize: '0.8rem', display: 'block', marginBottom: 4 }}>Institution Type</label>
                      <select className="portal-input" value={editForm.type} onChange={e => setEditForm({ ...editForm, type: e.target.value })}>
                        <option value="primary">Primary School</option>
                        <option value="secondary">Secondary / High School</option>
                        <option value="combined">Combined (ECD – Form 6)</option>
                        <option value="college">College / Tertiary</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontWeight: 700, fontSize: '0.8rem', display: 'block', marginBottom: 4 }}>Logo URL (Optional)</label>
                      <input type="text" className="portal-input" value={editForm.logoUrl} onChange={e => setEditForm({ ...editForm, logoUrl: e.target.value })} />
                    </div>
                    <div style={{ gridColumn: '1 / -1' }}>
                      <label style={{ fontWeight: 700, fontSize: '0.8rem', display: 'block', marginBottom: 4 }}>Physical Address</label>
                      <input type="text" className="portal-input" value={editForm.address} onChange={e => setEditForm({ ...editForm, address: e.target.value })} />
                    </div>
                  </div>
                ) : editTab === 'plan' ? (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                    <div>
                      <label style={{ fontWeight: 700, fontSize: '0.8rem', display: 'block', marginBottom: 4 }}>Subscription Plan</label>
                      <select className="portal-input" value={editForm.planId} onChange={e => setEditForm({ ...editForm, planId: e.target.value })}>
                        {availablePlans.map(p => (
                          <option key={p.id} value={p.id}>{p.name} (${p.priceMonthly}/mo)</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ fontWeight: 700, fontSize: '0.8rem', display: 'block', marginBottom: 4 }}>Account Status</label>
                      <select className="portal-input" value={editForm.status} onChange={e => setEditForm({ ...editForm, status: e.target.value })}>
                        <option value="Trial">Trial</option>
                        <option value="Active">Active</option>
                        <option value="Overdue">Overdue</option>
                        <option value="Suspended">Suspended</option>
                        <option value="Blocked">Blocked</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
                    {(['fees', 'exams', 'transport', 'boarding', 'dining', 'clinic', 'tuckshop', 'uniforms', 'farm'] as const).map(mod => (
                      <label key={mod} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, fontSize: '0.86rem', fontWeight: 700, textTransform: 'capitalize', cursor: 'pointer' }}>
                        <span>{mod} Module</span>
                        <input
                          type="checkbox"
                          checked={Boolean(editForm.modules[mod])}
                          onChange={e => {
                            const checked = e.target.checked;
                            setEditForm(prev => ({
                              ...prev,
                              ...(mod === 'transport' ? { transportEnabled: checked } : {}),
                              modules: { ...prev.modules, [mod]: checked }
                            }));
                          }}
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div style={{ padding: '16px 24px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" className="portal-btn-secondary" onClick={() => setIsEditOpen(false)} style={{ padding: '9px 16px', borderRadius: 10 }}>Cancel</button>
                <button type="submit" className="portal-btn-primary" disabled={updating} style={{ padding: '9px 18px', borderRadius: 10 }}>
                  {updating ? 'Saving...' : 'Save School Configuration'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={isSuspendWarningOpen}
        onClose={() => setIsSuspendWarningOpen(false)}
        onConfirm={() => handleStatusChange('Suspended')}
        title="Suspend school access"
        recordName={`${school.name} (${school.code})`}
        consequence="All users, staff, and students under this tenant will be blocked from signing in until reactivated."
        confirmLabel="Suspend school"
        variant="danger"
        loading={updating}
      />

      <ConfirmDialog
        isOpen={isTerminateOpen}
        onClose={() => setIsTerminateOpen(false)}
        onConfirm={confirmDelete}
        title="Terminate school tenant"
        recordName={`${school.name} (${school.code})`}
        consequence="This tenant will be permanently marked terminated and all users will lose access immediately."
        confirmLabel="Terminate tenant"
        requireReason
        reasonLabel="Audit reason for termination"
        reasonPlaceholder="Explain why this school tenant is being terminated..."
        variant="danger"
        loading={updating}
      />
    </div>
  );
}
