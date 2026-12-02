import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { getFriendlyApiError } from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import { ConfirmDialog } from '../../../components/ui';

interface SchoolRow {
  id: string;
  code: string;
  name: string;
  subdomain: string | null;
  city: string | null;
  email: string;
  logoUrl: string | null;
  status: string;
  plan?: { id: string; name: string; priceMonthly: number } | null;
  studentsCount: number;
  teachersCount: number;
  trialExtendedOnce: boolean;
  expiryDate: string | null;
  adminUser?: { id: string; name: string; email: string; status: string } | null;
}

interface PlanOption {
  id: string;
  name: string;
  priceMonthly: number;
}

export default function SuperAdminSchoolsPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [schools, setSchools] = useState<SchoolRow[]>([]);
  const [plans, setPlans] = useState<PlanOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [planFilter, setPlanFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');

  const [showAddModal, setShowAddModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [createdInviteUrl, setCreatedInviteUrl] = useState('');
  const [addForm, setAddForm] = useState({
    name: '',
    subdomain: '',
    city: '',
    planId: '',
    status: 'Trial',
    trialDays: 14,
    adminName: '',
    adminEmail: '',
    adminPhone: '+263'
  });

  const fetchSchools = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ status: statusFilter });
      if (search.trim()) qs.set('search', search.trim());
      if (planFilter) qs.set('planId', planFilter);
      if (cityFilter.trim()) qs.set('city', cityFilter.trim());
      const { data } = await api.get(`/api/super-admin/schools?${qs.toString()}`);
      setSchools(data.items || []);
      setPlans(data.plans || []);
    } catch {
      showToast('Failed to load schools', 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, planFilter, cityFilter, showToast]);

  useEffect(() => {
    fetchSchools();
  }, [fetchSchools]);

  const handleCreateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const { data } = await api.post('/api/super-admin/schools', addForm);
      showToast('School created & invite generated!', 'success');
      setCreatedInviteUrl(data.inviteUrl || '');
      fetchSchools();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to create school', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSuspend = async (school: SchoolRow) => {
    const isSuspended = school.status.toLowerCase() === 'suspended';
    const nextStatus = isSuspended ? 'Active' : 'Suspended';
    if (!window.confirm(`${isSuspended ? 'Activate' : 'Suspend'} "${school.name}"?`)) return;
    try {
      await api.patch(`/api/super-admin/schools/${school.id}/status`, { status: nextStatus });
      showToast(`School marked ${nextStatus}`, 'success');
      fetchSchools();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to update status', 'error');
    }
  };

  const [confirmAction, setConfirmAction] = useState<{
    type: 'extend-trial' | 'impersonate' | 'delete';
    school: SchoolRow;
  } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const handleExtendTrial = (school: SchoolRow) => {
    setConfirmAction({ type: 'extend-trial', school });
  };

  const handleLoginAsSchool = (school: SchoolRow) => {
    setConfirmAction({ type: 'impersonate', school });
  };

  const handleDelete = (school: SchoolRow) => {
    setConfirmAction({ type: 'delete', school });
  };

  const executeConfirmAction = async (reason?: string) => {
    if (!confirmAction) return;
    const { type, school } = confirmAction;
    setConfirmLoading(true);
    try {
      if (type === 'extend-trial') {
        await api.post(`/api/super-admin/schools/${school.id}/extend-trial`);
        showToast('Trial extended by 7 days.', 'success');
        fetchSchools();
      } else if (type === 'impersonate') {
        const { data } = await api.post(`/api/super-admin/schools/${school.id}/impersonate`);
        // Impersonation JWT is carried via HttpOnly cookie set by the backend
        localStorage.removeItem('acadex_token');
        localStorage.setItem('acadex_user', JSON.stringify(data.user));
        window.open('/admin/dashboard', '_blank', 'noopener,noreferrer');
        showToast(`Opened impersonation session for ${school.name}.`, 'info');
      } else if (type === 'delete') {
        await api.delete(`/api/super-admin/schools/${school.id}`, {
          data: reason ? { reason } : undefined,
        });
        showToast('School cancelled.', 'warning');
        fetchSchools();
      }
      setConfirmAction(null);
    } catch (err: unknown) {
      const fallback =
        type === 'extend-trial'
          ? 'Failed to extend trial.'
          : type === 'impersonate'
            ? 'Failed to start impersonation session.'
            : 'Only Platform Owners can delete schools.';
      showToast(getFriendlyApiError(err, fallback), 'error');
    } finally {
      setConfirmLoading(false);
    }
  };

  const statusColor = (status: string): React.CSSProperties => {
    const s = status.toLowerCase();
    if (s === 'active') return { background: '#dcfce7', color: '#166534' };
    if (s === 'trial') return { background: '#dbeafe', color: '#1e40af' };
    if (s === 'overdue') return { background: '#fef3c7', color: '#92400e' };
    return { background: '#fee2e2', color: '#991b1b' };
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800, color: '#0f172a' }}>Schools Management</h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>
            Search, filter, add schools, extend trials (+7d once), suspend/activate, or impersonate a school admin.
          </p>
        </div>
        <button
          type="button"
          onClick={() => { setCreatedInviteUrl(''); setShowAddModal(true); }}
          className="portal-btn-primary"
          style={{ padding: '9px 16px', borderRadius: 10 }}
        >
          + Add School
        </button>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', background: '#fff', padding: 14, borderRadius: 12, border: '1px solid #e2e8f0' }}>
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search name, code, subdomain, email..."
          className="portal-input"
          style={{ width: 240 }}
        />
        <select className="portal-input" style={{ width: 150 }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="All">All Statuses</option>
          <option value="Trial">Trial</option>
          <option value="Active">Active</option>
          <option value="Overdue">Overdue</option>
          <option value="Suspended">Suspended</option>
          <option value="Cancelled">Cancelled</option>
        </select>
        <select className="portal-input" style={{ width: 160 }} value={planFilter} onChange={e => setPlanFilter(e.target.value)}>
          <option value="">All Plans</option>
          {plans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <input
          value={cityFilter}
          onChange={e => setCityFilter(e.target.value)}
          placeholder="Filter by city..."
          className="portal-input"
          style={{ width: 160 }}
        />
      </div>

      {/* Table */}
      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: 36, textAlign: 'center', color: '#94a3b8' }}>Loading schools...</div>
        ) : schools.length === 0 ? (
          <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8' }}>No schools match your filters.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="portal-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: 12, textAlign: 'left' }}>School</th>
                  <th style={{ padding: 12, textAlign: 'left' }}>City</th>
                  <th style={{ padding: 12, textAlign: 'left' }}>Plan</th>
                  <th style={{ padding: 12, textAlign: 'left' }}>Students</th>
                  <th style={{ padding: 12, textAlign: 'left' }}>Status</th>
                  <th style={{ padding: 12, textAlign: 'left' }}>Expiry</th>
                  <th style={{ padding: 12, textAlign: 'left' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {schools.map(s => (
                  <tr key={s.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: 12 }}>
                      <div style={{ fontWeight: 700, color: '#0f172a' }}>{s.name}</div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                        {s.code}{s.subdomain ? ` • ${s.subdomain}.acadex.co.zw` : ''}
                      </div>
                    </td>
                    <td style={{ padding: 12 }}>{s.city || '—'}</td>
                    <td style={{ padding: 12 }}>{s.plan?.name || '—'}</td>
                    <td style={{ padding: 12 }}>{s.studentsCount}</td>
                    <td style={{ padding: 12 }}>
                      <span style={{ ...statusColor(s.status), padding: '3px 10px', borderRadius: 999, fontSize: '0.74rem', fontWeight: 800 }}>
                        {s.status}
                      </span>
                    </td>
                    <td style={{ padding: 12, fontSize: '0.78rem', color: '#475569' }}>
                      {s.expiryDate ? new Date(s.expiryDate).toLocaleDateString() : '—'}
                    </td>
                    <td style={{ padding: 12 }}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button type="button" onClick={() => navigate(`/acadex/schools/${s.code}`)} className="portal-btn-secondary" style={{ padding: '4px 9px', fontSize: '0.75rem' }}>
                          View
                        </button>
                        <button type="button" onClick={() => handleLoginAsSchool(s)} className="portal-btn-secondary" style={{ padding: '4px 9px', fontSize: '0.75rem' }}>
                          Login As
                        </button>
                        {s.status.toLowerCase() === 'trial' && !s.trialExtendedOnce && (
                          <button type="button" onClick={() => handleExtendTrial(s)} className="portal-btn-secondary" style={{ padding: '4px 9px', fontSize: '0.75rem', color: '#2563eb' }}>
                            +7d Trial
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleToggleSuspend(s)}
                          className="portal-btn-secondary"
                          style={{ padding: '4px 9px', fontSize: '0.75rem', color: s.status.toLowerCase() === 'suspended' ? '#059669' : '#d97706' }}
                        >
                          {s.status.toLowerCase() === 'suspended' ? 'Activate' : 'Suspend'}
                        </button>
                        <button type="button" onClick={() => handleDelete(s)} className="portal-btn-secondary" style={{ padding: '4px 9px', fontSize: '0.75rem', color: '#dc2626' }}>
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add School Modal */}
      {showAddModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 16 }}>
          <div style={{ background: '#fff', borderRadius: 16, maxWidth: 520, width: '100%', padding: 24 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '1.08rem', fontWeight: 800 }}>Add New School</h3>
            {createdInviteUrl ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ background: '#ecfdf5', padding: 14, borderRadius: 10, color: '#065f46', fontSize: '0.86rem' }}>
                  <strong>School provisioned!</strong> Share this 24-hour invite link with the School Admin:
                </div>
                <code style={{ background: '#f8fafc', padding: 10, borderRadius: 8, wordBreak: 'break-all', fontSize: '0.8rem' }}>{createdInviteUrl}</code>
                <button type="button" onClick={() => setShowAddModal(false)} className="portal-btn-primary" style={{ padding: '8px 16px', borderRadius: 8 }}>Done</button>
              </div>
            ) : (
              <form onSubmit={handleCreateSchool} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>School Name *</label>
                  <input required className="portal-input" value={addForm.name} onChange={e => setAddForm(f => ({ ...f, name: e.target.value }))} />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Subdomain</label>
                  <input className="portal-input" placeholder="auto-generated" value={addForm.subdomain} onChange={e => setAddForm(f => ({ ...f, subdomain: e.target.value }))} />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>City</label>
                  <input className="portal-input" value={addForm.city} onChange={e => setAddForm(f => ({ ...f, city: e.target.value }))} />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Plan</label>
                  <select className="portal-input" value={addForm.planId} onChange={e => setAddForm(f => ({ ...f, planId: e.target.value }))}>
                    <option value="">Default (Pro)</option>
                    {plans.map(p => <option key={p.id} value={p.id}>{p.name} (${p.priceMonthly}/mo)</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Initial Status</label>
                  <select className="portal-input" value={addForm.status} onChange={e => setAddForm(f => ({ ...f, status: e.target.value }))}>
                    <option value="Trial">Trial (14 days)</option>
                    <option value="Active">Active (Paid)</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Admin Name *</label>
                  <input required className="portal-input" value={addForm.adminName} onChange={e => setAddForm(f => ({ ...f, adminName: e.target.value }))} />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Admin Phone</label>
                  <input className="portal-input" value={addForm.adminPhone} onChange={e => setAddForm(f => ({ ...f, adminPhone: e.target.value }))} />
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Admin Email *</label>
                  <input required type="email" className="portal-input" value={addForm.adminEmail} onChange={e => setAddForm(f => ({ ...f, adminEmail: e.target.value }))} />
                </div>
                <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                  <button type="button" onClick={() => setShowAddModal(false)} className="portal-btn-secondary" style={{ padding: '8px 14px', borderRadius: 8 }}>Cancel</button>
                  <button type="submit" disabled={saving} className="portal-btn-primary" style={{ padding: '8px 16px', borderRadius: 8 }}>
                    {saving ? 'Creating...' : 'Create School'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={executeConfirmAction}
        title={
          confirmAction?.type === 'delete'
            ? 'Cancel school tenant'
            : confirmAction?.type === 'impersonate'
              ? 'Sign in as school admin'
              : 'Extend trial period'
        }
        recordName={
          confirmAction ? `${confirmAction.school.name} (${confirmAction.school.code})` : ''
        }
        consequence={
          confirmAction?.type === 'delete'
            ? 'This school subscription will be cancelled (Platform Owner only). Existing data is preserved in archive.'
            : confirmAction?.type === 'impersonate'
              ? 'Opens an audited School Admin session in a new tab. All actions are logged under your super-admin account.'
              : 'Extends the trial window by 7 days. This one-time extension cannot be repeated.'
        }
        confirmLabel={
          confirmAction?.type === 'delete'
            ? 'Cancel school'
            : confirmAction?.type === 'impersonate'
              ? 'Open admin session'
              : 'Extend 7 days'
        }
        variant={confirmAction?.type === 'delete' ? 'danger' : 'primary'}
        requireReason={confirmAction?.type === 'delete'}
        reasonLabel="Audit reason for cancellation"
        reasonPlaceholder="Enter the reason for cancelling this school..."
        loading={confirmLoading}
      />
    </div>
  );
}

