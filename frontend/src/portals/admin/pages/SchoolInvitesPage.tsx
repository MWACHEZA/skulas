import React, { useState, useEffect, useCallback } from 'react';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';

interface SchoolInviteRow {
  id: string;
  email: string;
  role: string;
  status: string;
  expiresAt: string;
  createdAt: string;
  user?: { id: string; name: string; role: string; status: string } | null;
}

interface StudentOption {
  id: string;
  studentId: string;
  name: string;
  class?: { name: string } | null;
}

export default function SchoolInvitesPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'list' | 'staff' | 'parent'>('list');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [invites, setInvites] = useState<SchoolInviteRow[]>([]);
  const [teacherCount, setTeacherCount] = useState(0);
  const [maxTeachers, setMaxTeachers] = useState(50);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [lastInviteUrl, setLastInviteUrl] = useState('');

  const [staffForm, setStaffForm] = useState({
    fullName: '',
    email: '',
    phone: '+263',
    role: 'TEACHER',
    classes: '',
    subjects: ''
  });

  const [parentForm, setParentForm] = useState({
    studentId: '',
    fullName: '',
    email: '',
    phone: '+263'
  });

  const fetchInvites = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/api/school-invites');
      setInvites(data.invites || []);
      setTeacherCount(data.teacherCount || 0);
      setMaxTeachers(data.maxTeachers || 50);
      setStudents(data.students || []);
    } catch {
      showToast('Failed to load school invites', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchInvites();
  }, [fetchInvites]);

  const handleInviteStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setLastInviteUrl('');
    try {
      const { data } = await api.post('/api/school-invites/staff', staffForm);
      showToast(data.message || 'Invite sent', 'success');
      setLastInviteUrl(data.inviteUrl || '');
      setStaffForm({ fullName: '', email: '', phone: '+263', role: 'TEACHER', classes: '', subjects: '' });
      fetchInvites();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to invite staff', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleInviteParent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setLastInviteUrl('');
    try {
      const { data } = await api.post('/api/school-invites/parent', parentForm);
      showToast(data.message || 'Parent invite sent', 'success');
      setLastInviteUrl(data.inviteUrl || '');
      setParentForm({ studentId: '', fullName: '', email: '', phone: '+263' });
      fetchInvites();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to invite parent', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResend = async (id: string) => {
    try {
      const { data } = await api.post(`/api/school-invites/${id}/resend`);
      showToast('New invite link generated!', 'success');
      setLastInviteUrl(data.inviteUrl || '');
      fetchInvites();
    } catch {
      showToast('Failed to resend invite', 'error');
    }
  };

  const handleCancel = async (id: string) => {
    if (!window.confirm('Cancel this pending invite?')) return;
    try {
      await api.post(`/api/school-invites/${id}/cancel`);
      showToast('Invite cancelled', 'warning');
      fetchInvites();
    } catch {
      showToast('Failed to cancel invite', 'error');
    }
  };

  const handleDeactivateUser = async (userId: string) => {
    if (!window.confirm('Deactivate this user? They will no longer be able to log in.')) return;
    try {
      await api.patch(`/api/school-invites/users/${userId}`, { action: 'deactivate' });
      showToast('User deactivated', 'warning');
      fetchInvites();
    } catch {
      showToast('Failed to deactivate user', 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800, color: '#0f172a' }}>Staff &amp; Parent Invites</h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>
            Invite Teachers, Bursars, Secretaries (48h link) and Parents linked strictly to their child (72h link).
          </p>
        </div>
        <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1d4ed8', padding: '8px 14px', borderRadius: 10, fontSize: '0.84rem', fontWeight: 700 }}>
          Plan Teachers: {teacherCount} / {maxTeachers}
        </div>
      </div>

      {lastInviteUrl && (
        <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 12, padding: 14, fontSize: '0.84rem', color: '#065f46' }}>
          <strong>Invite link generated:</strong>{' '}
          <code style={{ wordBreak: 'break-all' }}>{lastInviteUrl}</code>
        </div>
      )}

      <div style={{ display: 'inline-flex', gap: 6, background: '#f1f5f9', padding: 5, borderRadius: 12, alignSelf: 'flex-start' }}>
        {([
          { id: 'list', label: `All Invites (${invites.length})` },
          { id: 'staff', label: '+ Invite Staff' },
          { id: 'parent', label: '+ Invite Parent' }
        ] as const).map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            style={{
              padding: '7px 14px',
              borderRadius: 8,
              border: 'none',
              background: tab === t.id ? '#0f172a' : 'transparent',
              color: tab === t.id ? '#fff' : '#475569',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'staff' ? (
        <form onSubmit={handleInviteStaff} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 20, maxWidth: 620, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Full Name *</label>
            <input required className="portal-input" value={staffForm.fullName} onChange={e => setStaffForm(f => ({ ...f, fullName: e.target.value }))} />
          </div>
          <div>
            <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Email *</label>
            <input required type="email" className="portal-input" value={staffForm.email} onChange={e => setStaffForm(f => ({ ...f, email: e.target.value }))} />
          </div>
          <div>
            <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Phone (WhatsApp)</label>
            <input className="portal-input" value={staffForm.phone} onChange={e => setStaffForm(f => ({ ...f, phone: e.target.value }))} />
          </div>
          <div>
            <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Role *</label>
            <select className="portal-input" value={staffForm.role} onChange={e => setStaffForm(f => ({ ...f, role: e.target.value }))}>
              <option value="TEACHER">Teacher</option>
              <option value="BURSAR">Bursar</option>
              <option value="SECRETARY">Secretary</option>
            </select>
          </div>
          <div>
            <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Classes (Optional)</label>
            <input className="portal-input" placeholder="e.g. Form 1A, Form 2B" value={staffForm.classes} onChange={e => setStaffForm(f => ({ ...f, classes: e.target.value }))} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Subjects (Optional)</label>
            <input className="portal-input" placeholder="e.g. Mathematics, Physics" value={staffForm.subjects} onChange={e => setStaffForm(f => ({ ...f, subjects: e.target.value }))} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <button type="submit" disabled={saving} className="portal-btn-primary" style={{ padding: '10px 18px', borderRadius: 10 }}>
              {saving ? 'Sending Invite...' : 'Send Staff Invite (48h)'}
            </button>
          </div>
        </form>
      ) : tab === 'parent' ? (
        <form onSubmit={handleInviteParent} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 20, maxWidth: 620, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Select Student *</label>
            <select required className="portal-input" value={parentForm.studentId} onChange={e => setParentForm(f => ({ ...f, studentId: e.target.value }))}>
              <option value="">-- Choose enrolled student --</option>
              {students.map(s => (
                <option key={s.id} value={s.id}>{s.name} ({s.studentId}{s.class?.name ? ` • ${s.class.name}` : ''})</option>
              ))}
            </select>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Parent / Guardian Full Name *</label>
            <input required className="portal-input" value={parentForm.fullName} onChange={e => setParentForm(f => ({ ...f, fullName: e.target.value }))} />
          </div>
          <div>
            <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Parent Email *</label>
            <input required type="email" className="portal-input" value={parentForm.email} onChange={e => setParentForm(f => ({ ...f, email: e.target.value }))} />
          </div>
          <div>
            <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Parent Phone (WhatsApp)</label>
            <input className="portal-input" value={parentForm.phone} onChange={e => setParentForm(f => ({ ...f, phone: e.target.value }))} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <button type="submit" disabled={saving} className="portal-btn-primary" style={{ padding: '10px 18px', borderRadius: 10 }}>
              {saving ? 'Sending Invite...' : 'Send Parent Invite (72h)'}
            </button>
          </div>
        </form>
      ) : (
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, overflow: 'hidden' }}>
          {loading ? (
            <div style={{ padding: 32, textAlign: 'center', color: '#94a3b8' }}>Loading invites...</div>
          ) : invites.length === 0 ? (
            <div style={{ padding: 36, textAlign: 'center', color: '#94a3b8' }}>No invites sent yet.</div>
          ) : (
            <table className="portal-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: 12, textAlign: 'left' }}>Email</th>
                  <th style={{ padding: 12, textAlign: 'left' }}>Role</th>
                  <th style={{ padding: 12, textAlign: 'left' }}>Status</th>
                  <th style={{ padding: 12, textAlign: 'left' }}>Expires</th>
                  <th style={{ padding: 12, textAlign: 'left' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {invites.map(inv => (
                  <tr key={inv.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: 12 }}>
                      <div style={{ fontWeight: 700 }}>{inv.email}</div>
                      {inv.user && <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{inv.user.name} ({inv.user.status})</div>}
                    </td>
                    <td style={{ padding: 12 }}>{inv.role}</td>
                    <td style={{ padding: 12, fontWeight: 700, color: inv.status === 'Accepted' ? '#059669' : inv.status === 'Pending' ? '#2563eb' : '#dc2626' }}>{inv.status}</td>
                    <td style={{ padding: 12, fontSize: '0.78rem', color: '#64748b' }}>{new Date(inv.expiresAt).toLocaleString()}</td>
                    <td style={{ padding: 12 }}>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {inv.status === 'Pending' && (
                          <>
                            <button type="button" onClick={() => handleResend(inv.id)} className="portal-btn-secondary" style={{ padding: '4px 9px', fontSize: '0.75rem' }}>Resend</button>
                            <button type="button" onClick={() => handleCancel(inv.id)} className="portal-btn-secondary" style={{ padding: '4px 9px', fontSize: '0.75rem', color: '#dc2626' }}>Cancel</button>
                          </>
                        )}
                        {inv.status === 'Expired' && (
                          <button type="button" onClick={() => handleResend(inv.id)} className="portal-btn-primary" style={{ padding: '4px 9px', fontSize: '0.75rem' }}>Resend</button>
                        )}
                        {inv.status === 'Accepted' && inv.user && inv.user.status !== 'Deactivated' && (
                          <button type="button" onClick={() => handleDeactivateUser(inv.user!.id)} className="portal-btn-secondary" style={{ padding: '4px 9px', fontSize: '0.75rem', color: '#dc2626' }}>Deactivate</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}

