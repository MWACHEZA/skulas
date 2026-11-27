import React, { useState, useEffect, useCallback } from 'react';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';

interface GlobalUser {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  role: string;
  superAdminRole?: string | null;
  status: string;
  lastLoginAt?: string | null;
  school?: { name: string; code: string } | null;
}

export default function SuperAdminUsersPage() {
  const { showToast } = useToast();
  const [users, setUsers] = useState<GlobalUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');

  const [showInviteAdmin, setShowInviteAdmin] = useState(false);
  const [inviteForm, setInviteForm] = useState({ fullName: '', email: '', phone: '+263', superAdminRole: 'Support' });
  const [inviteLink, setInviteLink] = useState('');

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ role: roleFilter });
      if (search.trim()) qs.set('search', search.trim());
      const { data } = await api.get(`/api/super-admin/overview/users?${qs.toString()}`);
      setUsers(data.users || []);
    } catch {
      showToast('Failed to load users', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, showToast]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const handleResetPassword = async (u: GlobalUser) => {
    const pw = window.prompt(`Enter a new temporary password for ${u.email} (min 8 chars, 1 capital, 1 number):`);
    if (!pw) return;
    try {
      await api.post(`/api/super-admin/overview/users/${u.id}/reset-password`, { newPassword: pw });
      showToast(`Password reset for ${u.email}`, 'success');
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to reset password', 'error');
    }
  };

  const handleToggleStatus = async (u: GlobalUser) => {
    const next = u.status === 'Active' ? 'Suspended' : 'Active';
    if (!window.confirm(`Mark ${u.email} as ${next}?`)) return;
    try {
      await api.patch(`/api/super-admin/overview/users/${u.id}/status`, { status: next });
      showToast(`User marked ${next}`, 'success');
      fetchUsers();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to update status', 'error');
    }
  };

  const handleInviteSuperAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const { data } = await api.post('/api/super-admin/overview/super-admins/invite', inviteForm);
      setInviteLink(data.inviteUrl || '');
      showToast('Super Admin invite created!', 'success');
      fetchUsers();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Only Platform Owners can invite Super Admins', 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800 }}>Global Users &amp; Access</h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#64748b' }}>
            Search across all schools, reset passwords, suspend accounts, or invite Super Admins (Owner only).
          </p>
        </div>
        <button type="button" onClick={() => { setInviteLink(''); setShowInviteAdmin(true); }} className="portal-btn-primary" style={{ padding: '8px 14px', borderRadius: 10 }}>
          + Invite Super Admin
        </button>
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, email, or phone..." className="portal-input" style={{ width: 260 }} />
        <select className="portal-input" style={{ width: 180 }} value={roleFilter} onChange={e => setRoleFilter(e.target.value)}>
          <option value="ALL">All Roles</option>
          <option value="SUPER_ADMIN">Super Admin</option>
          <option value="SCHOOL_ADMIN">School Admin</option>
          <option value="TEACHER">Teacher</option>
          <option value="BURSAR">Bursar</option>
          <option value="PARENT">Parent</option>
          <option value="STUDENT">Student</option>
        </select>
      </div>

      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: 32, textAlign: 'center', color: '#94a3b8' }}>Loading users...</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="portal-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: 12, textAlign: 'left' }}>User</th>
                  <th style={{ padding: 12, textAlign: 'left' }}>Role</th>
                  <th style={{ padding: 12, textAlign: 'left' }}>School</th>
                  <th style={{ padding: 12, textAlign: 'left' }}>Status</th>
                  <th style={{ padding: 12, textAlign: 'left' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map(u => (
                  <tr key={u.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: 12 }}>
                      <div style={{ fontWeight: 700 }}>{u.name}</div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{u.email}{u.phone ? ` • ${u.phone}` : ''}</div>
                    </td>
                    <td style={{ padding: 12 }}>{u.role}{u.superAdminRole ? ` (${u.superAdminRole})` : ''}</td>
                    <td style={{ padding: 12 }}>{u.school ? `${u.school.name} (${u.school.code})` : 'Platform'}</td>
                    <td style={{ padding: 12, fontWeight: 700, color: u.status === 'Active' ? '#059669' : '#dc2626' }}>{u.status}</td>
                    <td style={{ padding: 12 }}>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" onClick={() => handleResetPassword(u)} className="portal-btn-secondary" style={{ padding: '4px 9px', fontSize: '0.75rem' }}>
                          Reset Password
                        </button>
                        <button type="button" onClick={() => handleToggleStatus(u)} className="portal-btn-secondary" style={{ padding: '4px 9px', fontSize: '0.75rem' }}>
                          {u.status === 'Active' ? 'Disable' : 'Activate'}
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

      {showInviteAdmin && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 16 }}>
          <div style={{ background: '#fff', borderRadius: 16, maxWidth: 440, width: '100%', padding: 24 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '1.05rem', fontWeight: 800 }}>Invite Super Admin (Owner Only)</h3>
            {inviteLink ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ color: '#065f46', fontWeight: 700 }}>24-hour invite link generated:</div>
                <code style={{ background: '#f8fafc', padding: 10, borderRadius: 8, wordBreak: 'break-all', fontSize: '0.8rem' }}>{inviteLink}</code>
                <button type="button" onClick={() => setShowInviteAdmin(false)} className="portal-btn-primary" style={{ padding: '8px 14px', borderRadius: 8 }}>Close</button>
              </div>
            ) : (
              <form onSubmit={handleInviteSuperAdmin} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <input required placeholder="Full Name" className="portal-input" value={inviteForm.fullName} onChange={e => setInviteForm(f => ({ ...f, fullName: e.target.value }))} />
                <input required type="email" placeholder="Email" className="portal-input" value={inviteForm.email} onChange={e => setInviteForm(f => ({ ...f, email: e.target.value }))} />
                <select className="portal-input" value={inviteForm.superAdminRole} onChange={e => setInviteForm(f => ({ ...f, superAdminRole: e.target.value }))}>
                  <option value="Support">Support (View schools/tickets, no billing/suspend)</option>
                  <option value="Finance">Finance (Billing &amp; invoices, no delete)</option>
                  <option value="Sales">Sales (View schools/plans, no suspend/audit)</option>
                  <option value="Owner">Owner (Full access)</option>
                </select>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                  <button type="button" onClick={() => setShowInviteAdmin(false)} className="portal-btn-secondary" style={{ padding: '8px 14px', borderRadius: 8 }}>Cancel</button>
                  <button type="submit" className="portal-btn-primary" style={{ padding: '8px 16px', borderRadius: 8 }}>Send Invite</button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

