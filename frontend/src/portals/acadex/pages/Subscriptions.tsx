import React, { useState, useEffect, useCallback } from 'react';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';

export interface Tier {
  id: number;
  name: string;
  price: string;
  billingLabel: string;
  tagline: string;
  color: string;
  features: string[];
  schools?: number;
}

// eslint-disable-next-line react-refresh/only-export-components
export const DEFAULT_PLANS: Tier[] = [
  {
    id: 1,
    name: 'Basic',
    price: '$49',
    billingLabel: '/mo',
    tagline: 'Core academics, attendance, and student fees for up to 300 students.',
    color: '#059669',
    features: ['Student Management (up to 300)', 'Admin & Teacher Portals', 'Fees & Invoicing', 'Attendance & Grades', 'Parent & Student Portals', '2 GB Storage'],
    schools: 0
  },
  {
    id: 2,
    name: 'Pro',
    price: '$99',
    billingLabel: '/mo',
    tagline: 'Complete institutional suite for growing schools up to 1,000 students.',
    color: '#2563eb',
    features: ['Everything in Basic', 'Up to 1,000 Students & 80 Teachers', 'Exams & Report Cards', 'Transport & Fleet Module', 'Boarding & Hostel Management', 'Clinic & Health Records', 'SMS & WhatsApp Notifications'],
    schools: 0
  },
  {
    id: 3,
    name: 'Premium',
    price: '$199',
    billingLabel: '/mo',
    tagline: 'Full multi-campus ERP for large schools & colleges up to 5,000 students.',
    color: '#7c3aed',
    features: ['Everything in Pro', 'Up to 5,000 Students & 300 Teachers', 'Tuckshop POS & Uniforms Store', 'School Farm & Asset Register', '50 GB Cloud Storage', 'Priority Support & Custom Domain'],
    schools: 0
  }
];

interface LivePlan {
  id: string;
  name: string;
  priceMonthly: number;
  currency: string;
  maxStudents: number;
  maxTeachers: number;
  maxStorageMb: number;
  isActive: boolean;
  modulesJson?: Record<string, boolean> | null;
  _count?: { schools: number };
}

const MODULE_KEYS = ['fees', 'exams', 'transport', 'boarding', 'clinic', 'tuckshop', 'uniforms', 'farm'];

export default function AcadexPlans() {
  const { showToast } = useToast();
  const [plans, setPlans] = useState<LivePlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    priceMonthly: 49,
    maxStudents: 300,
    maxTeachers: 25,
    maxStorageMb: 2048,
    isActive: true,
    modulesJson: { fees: true, exams: true, transport: false, boarding: false, clinic: false, tuckshop: false, uniforms: false, farm: false } as Record<string, boolean>
  });

  const fetchPlans = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/api/saas-billing/admin/overview');
      setPlans(data.plans || []);
    } catch {
      showToast('Failed to load subscription plans', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchPlans();
  }, [fetchPlans]);

  const openCreate = () => {
    setEditingId(null);
    setForm({
      name: '',
      priceMonthly: 99,
      maxStudents: 500,
      maxTeachers: 50,
      maxStorageMb: 5120,
      isActive: true,
      modulesJson: { fees: true, exams: true, transport: true, boarding: false, clinic: false, tuckshop: false, uniforms: false, farm: false }
    });
    setModalOpen(true);
  };

  const openEdit = (p: LivePlan) => {
    setEditingId(p.id);
    const modObj: Record<string, boolean> = {};
    for (const k of MODULE_KEYS) {
      modObj[k] = Boolean(p.modulesJson?.[k]);
    }
    setForm({
      name: p.name,
      priceMonthly: p.priceMonthly,
      maxStudents: p.maxStudents,
      maxTeachers: p.maxTeachers,
      maxStorageMb: p.maxStorageMb,
      isActive: p.isActive,
      modulesJson: modObj
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      if (editingId) {
        await api.put(`/api/saas-billing/admin/plans/${editingId}`, form);
        showToast('Plan updated in database!', 'success');
      } else {
        await api.post('/api/saas-billing/admin/plans', form);
        showToast('New subscription plan created!', 'success');
      }
      setModalOpen(false);
      fetchPlans();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to save plan', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 900, color: '#0f172a' }}>Global Subscription Tiers</h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: '#64748b' }}>
            Live PostgreSQL pricing tiers, teacher/student limits, and module entitlements synced across Trial Approvals and Billing Upgrade.
          </p>
        </div>
        <button type="button" onClick={openCreate} className="portal-btn-primary" style={{ padding: '9px 16px', borderRadius: 10 }}>
          + Create Plan
        </button>
      </div>

      {loading ? (
        <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8' }}>Loading live subscription plans...</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
          {plans.map(plan => {
            const enabledModules = MODULE_KEYS.filter(k => Boolean(plan.modulesJson?.[k]));
            return (
              <div
                key={plan.id}
                style={{
                  background: '#fff',
                  border: '1px solid #e2e8f0',
                  borderTop: `4px solid ${plan.isActive ? '#2563eb' : '#94a3b8'}`,
                  borderRadius: 16,
                  padding: 22,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 16
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#2563eb' }}>
                      {plan.name}
                    </span>
                    <span style={{ fontSize: '0.72rem', fontWeight: 800, padding: '2px 8px', borderRadius: 999, background: plan.isActive ? '#dcfce7' : '#f1f5f9', color: plan.isActive ? '#166534' : '#64748b' }}>
                      {plan.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </div>

                  <div style={{ fontSize: '2rem', fontWeight: 900, color: '#0f172a', margin: '10px 0 4px' }}>
                    ${plan.priceMonthly}
                    <span style={{ fontSize: '0.9rem', fontWeight: 600, color: '#64748b' }}> / mo</span>
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#64748b', marginBottom: 14 }}>
                    Powering <strong>{plan._count?.schools ?? 0}</strong> school{(plan._count?.schools ?? 0) === 1 ? '' : 's'}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, background: '#f8fafc', padding: 10, borderRadius: 10, fontSize: '0.78rem', marginBottom: 14 }}>
                    <div><div style={{ color: '#64748b' }}>Students</div><strong>{plan.maxStudents}</strong></div>
                    <div><div style={{ color: '#64748b' }}>Teachers</div><strong>{plan.maxTeachers}</strong></div>
                    <div><div style={{ color: '#64748b' }}>Storage</div><strong>{Math.round(plan.maxStorageMb / 1024)} GB</strong></div>
                  </div>

                  <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#475569', marginBottom: 6 }}>INCLUDED MODULES</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {enabledModules.length > 0 ? enabledModules.map(m => (
                      <span key={m} style={{ fontSize: '0.74rem', fontWeight: 700, background: '#eff6ff', color: '#1d4ed8', padding: '3px 9px', borderRadius: 6, textTransform: 'capitalize' }}>
                        {m}
                      </span>
                    )) : (
                      <span style={{ fontSize: '0.76rem', color: '#94a3b8' }}>Core Academics only</span>
                    )}
                  </div>
                </div>

                <button type="button" onClick={() => openEdit(plan)} className="portal-btn-secondary" style={{ width: '100%', padding: '9px 14px', borderRadius: 10, fontWeight: 700 }}>
                  <i className="fas fa-pen" style={{ marginRight: 6 }}></i> Edit Plan
                </button>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 16 }}>
          <div style={{ background: '#fff', borderRadius: 16, maxWidth: 520, width: '100%', padding: 24, maxHeight: '90vh', overflowY: 'auto' }}>
            <h3 style={{ margin: '0 0 14px', fontSize: '1.1rem', fontWeight: 800 }}>{editingId ? 'Edit Subscription Plan' : 'Create Subscription Plan'}</h3>
            <form onSubmit={handleSave} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Plan Name *</label>
                <input required className="portal-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
              </div>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Monthly Price (USD) *</label>
                <input required type="number" min={0} step="0.01" className="portal-input" value={form.priceMonthly} onChange={e => setForm(f => ({ ...f, priceMonthly: Number(e.target.value) }))} />
              </div>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Max Students</label>
                <input required type="number" min={1} className="portal-input" value={form.maxStudents} onChange={e => setForm(f => ({ ...f, maxStudents: Number(e.target.value) }))} />
              </div>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Max Teachers</label>
                <input required type="number" min={1} className="portal-input" value={form.maxTeachers} onChange={e => setForm(f => ({ ...f, maxTeachers: Number(e.target.value) }))} />
              </div>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Max Storage (MB)</label>
                <input required type="number" min={256} className="portal-input" value={form.maxStorageMb} onChange={e => setForm(f => ({ ...f, maxStorageMb: Number(e.target.value) }))} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', paddingTop: 18 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem', fontWeight: 700 }}>
                  <input type="checkbox" checked={form.isActive} onChange={e => setForm(f => ({ ...f, isActive: e.target.checked }))} />
                  Active Plan
                </label>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 6 }}>Included Modules</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
                  {MODULE_KEYS.map(k => (
                    <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', textTransform: 'capitalize', background: '#f8fafc', padding: '6px 8px', borderRadius: 8 }}>
                      <input
                        type="checkbox"
                        checked={Boolean(form.modulesJson[k])}
                        onChange={e => setForm(f => ({ ...f, modulesJson: { ...f.modulesJson, [k]: e.target.checked } }))}
                      />
                      {k}
                    </label>
                  ))}
                </div>
              </div>
              <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 10 }}>
                <button type="button" onClick={() => setModalOpen(false)} className="portal-btn-secondary" style={{ padding: '8px 14px', borderRadius: 8 }}>Cancel</button>
                <button type="submit" disabled={saving} className="portal-btn-primary" style={{ padding: '8px 16px', borderRadius: 8 }}>
                  {saving ? 'Saving...' : 'Save Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
