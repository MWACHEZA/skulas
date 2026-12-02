import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';

interface PlanOption {
  id: string;
  name: string;
  priceMonthly: number;
  maxStudents: number;
  maxTeachers: number;
}

function slugify(val: string): string {
  return val.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
}

const CATEGORIES = [
  { id: 'primary', label: 'Primary School', icon: 'fa-child' },
  { id: 'secondary', label: 'Secondary / High School', icon: 'fa-school' },
  { id: 'combined', label: 'Combined (ECD – Form 6)', icon: 'fa-layer-group' },
  { id: 'college', label: 'College / Polytechnic', icon: 'fa-university' }
];

export default function AcadexProvisioning() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [plans, setPlans] = useState<PlanOption[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [subdomainAvailable, setSubdomainAvailable] = useState<boolean | null>(null);
  const [checkingSub, setCheckingSub] = useState(false);

  const [form, setForm] = useState({
    name: '',
    subdomain: '',
    schoolType: 'secondary',
    boardingMode: 'day',
    city: 'Harare',
    planId: '',
    status: 'Trial',
    trialDays: 14,
    adminName: '',
    adminEmail: '',
    adminPhone: '+263'
  });

  const [provisioned, setProvisioned] = useState<{
    schoolName: string;
    schoolCode: string;
    subdomain: string;
    inviteUrl: string;
  } | null>(null);

  useEffect(() => {
    api.get('/api/saas-billing/admin/overview')
      .then(res => {
        const activePlans = (res.data?.plans || []).filter((p: PlanOption & { isActive?: boolean }) => p.isActive !== false);
        setPlans(activePlans);
        const pro = activePlans.find((p: PlanOption) => p.name.toLowerCase().includes('pro')) || activePlans[0];
        if (pro) setForm(prev => ({ ...prev, planId: prev.planId || pro.id }));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const sub = slugify(form.subdomain);
    if (!sub || sub.length < 3) {
      setSubdomainAvailable(null);
      return;
    }
    const timer = setTimeout(async () => {
      setCheckingSub(true);
      try {
        const { data } = await api.get(`/api/trial-requests/check-subdomain?subdomain=${encodeURIComponent(sub)}`);
        setSubdomainAvailable(Boolean(data?.available));
      } catch {
        setSubdomainAvailable(null);
      } finally {
        setCheckingSub(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [form.subdomain]);

  const selectedPlan = plans.find(p => p.id === form.planId) || plans[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || subdomainAvailable === false) return;
    setSubmitting(true);
    try {
      const { data } = await api.post('/api/super-admin/schools', {
        ...form,
        subdomain: slugify(form.subdomain || form.name)
      });
      showToast('School provisioned & 24-hour invite generated!', 'success');
      setProvisioned({
        schoolName: data.school?.name || form.name,
        schoolCode: data.school?.code || '',
        subdomain: data.school?.subdomain || slugify(form.subdomain || form.name),
        inviteUrl: data.inviteUrl || ''
      });
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to provision school', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (provisioned) {
    const whatsappText = `Your ACADEX School Portal for ${provisioned.schoolName} is ready! Portal: https://${provisioned.subdomain}.acadex.co.zw | School Code: ${provisioned.schoolCode} | Activate your Admin account (24h link): ${provisioned.inviteUrl}`;
    return (
      <div style={{ maxWidth: 680, margin: '20px auto', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 20, padding: 32, boxShadow: '0 12px 32px rgba(15,23,42,0.06)' }}>
        <div style={{ width: 56, height: 56, borderRadius: 16, background: '#dcfce7', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.5rem', marginBottom: 16 }}>
          <i className="fas fa-check-circle"></i>
        </div>
        <h2 style={{ margin: '0 0 6px', fontSize: '1.4rem', fontWeight: 900, color: '#0f172a' }}>School Provisioned Successfully</h2>
        <p style={{ margin: '0 0 20px', color: '#64748b', fontSize: '0.9rem' }}>
          <strong>{provisioned.schoolName}</strong> is live with an invited School Admin account and active subscription record.
        </p>

        <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.88rem', marginBottom: 20 }}>
          <div><strong>School Code:</strong> <code>{provisioned.schoolCode}</code></div>
          <div><strong>Portal Subdomain:</strong> <code>https://{provisioned.subdomain}.acadex.co.zw</code></div>
          <div>
            <strong>24-Hour Admin Invite Link:</strong>
            <div style={{ marginTop: 4, padding: 10, background: '#fff', border: '1px solid #cbd5e1', borderRadius: 8, wordBreak: 'break-all', fontFamily: 'monospace', fontSize: '0.8rem' }}>
              {provisioned.inviteUrl}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => { navigator.clipboard.writeText(provisioned.inviteUrl); showToast('Invite link copied!', 'success'); }}
            className="portal-btn-primary"
            style={{ padding: '10px 18px', borderRadius: 10 }}
          >
            Copy Invite Link
          </button>
          <a
            href={`https://wa.me/${form.adminPhone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(whatsappText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="portal-btn-secondary"
            style={{ padding: '10px 18px', borderRadius: 10, textDecoration: 'none' }}
          >
            Send via WhatsApp
          </a>
          <button type="button" onClick={() => navigate('/acadex/schools')} className="portal-btn-secondary" style={{ padding: '10px 18px', borderRadius: 10 }}>
            View in School Registry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 900, color: '#0f172a' }}>Provision New School</h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: '#64748b' }}>
            Atomically creates the school tenant, subscription, invited School Admin, 24-hour activation token, and audit log.
          </p>
        </div>
        <button type="button" onClick={() => navigate('/acadex/schools')} className="portal-btn-secondary" style={{ padding: '8px 14px', borderRadius: 10 }}>
          &larr; Back to Schools
        </button>
      </div>

      <form onSubmit={handleSubmit} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(280px, 1fr)', gap: 20, alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Section 1: School Identity */}
          <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 16, padding: 22 }}>
            <h3 style={{ margin: '0 0 14px', fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>1. School Identity &amp; Subdomain</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>School Name *</label>
                <input
                  required
                  className="portal-input"
                  placeholder="e.g. St Patrick's High School"
                  value={form.name}
                  onChange={e => {
                    const nextName = e.target.value;
                    setForm(f => ({ ...f, name: nextName, subdomain: f.subdomain ? f.subdomain : slugify(nextName) }));
                  }}
                />
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>Dedicated Subdomain *</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    required
                    className="portal-input"
                    placeholder="stpatricks"
                    value={form.subdomain}
                    onChange={e => setForm(f => ({ ...f, subdomain: slugify(e.target.value) }))}
                  />
                  <span style={{ fontSize: '0.86rem', fontWeight: 700, color: '#64748b', whiteSpace: 'nowrap' }}>.acadex.co.zw</span>
                </div>
                <div style={{ fontSize: '0.76rem', marginTop: 4, fontWeight: 600, color: subdomainAvailable === false ? '#dc2626' : '#059669' }}>
                  {checkingSub ? 'Checking availability...' : subdomainAvailable === true ? '✓ Subdomain is available' : subdomainAvailable === false ? '✗ Subdomain is already taken' : ''}
                </div>
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 6 }}>Institution Category</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                  {CATEGORIES.map(c => {
                    const active = form.schoolType === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setForm(f => ({ ...f, schoolType: c.id }))}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          border: active ? '2px solid #2563eb' : '1px solid #e2e8f0',
                          background: active ? '#eff6ff' : '#fff',
                          color: active ? '#1d4ed8' : '#334155',
                          fontWeight: 700,
                          fontSize: '0.8rem',
                          textAlign: 'left',
                          cursor: 'pointer'
                        }}
                      >
                        <i className={`fas ${c.icon}`} style={{ marginRight: 6 }}></i>{c.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>City / Town *</label>
                <input required className="portal-input" value={form.city} onChange={e => setForm(f => ({ ...f, city: e.target.value }))} placeholder="Harare / Bulawayo" />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>Day / Boarding Mode *</label>
                <select className="portal-input" value={form.boardingMode} onChange={e => setForm(f => ({ ...f, boardingMode: e.target.value }))}>
                  <option value="day">Day School (Transport ON, Boarding/Dining OFF)</option>
                  <option value="boarding">Boarding School (Boarding/Dining ON, Transport OFF)</option>
                  <option value="day_and_boarding">Day &amp; Boarding (All Boarding &amp; Transport ON)</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>Launch Mode</label>
                <select className="portal-input" value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))}>
                  <option value="Trial">14-Day Free Trial (Max 50 students)</option>
                  <option value="Active">Active Paid Subscription (30 days)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Section 2: Subscription Tier */}
          <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 16, padding: 22 }}>
            <h3 style={{ margin: '0 0 14px', fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>2. Subscription Tier (Live Plans)</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
              {plans.map(p => {
                const active = p.id === form.planId;
                return (
                  <div
                    key={p.id}
                    onClick={() => setForm(f => ({ ...f, planId: p.id }))}
                    style={{
                      cursor: 'pointer',
                      border: active ? '2px solid #2563eb' : '1px solid #e2e8f0',
                      background: active ? '#eff6ff' : '#fff',
                      borderRadius: 12,
                      padding: 14
                    }}
                  >
                    <div style={{ fontWeight: 800, fontSize: '0.94rem', color: '#0f172a' }}>{p.name}</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#2563eb', margin: '4px 0' }}>${p.priceMonthly}/mo</div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{p.maxStudents} students &bull; {p.maxTeachers} teachers</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section 3: Primary School Admin */}
          <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 16, padding: 22 }}>
            <h3 style={{ margin: '0 0 4px', fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>3. Primary School Administrator</h3>
            <p style={{ margin: '0 0 14px', fontSize: '0.8rem', color: '#64748b' }}>
              No password is typed here — the admin receives a secure 24-hour invite link to set their own password.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>Admin Full Name *</label>
                <input required className="portal-input" placeholder="e.g. Mr T. Moyo" value={form.adminName} onChange={e => setForm(f => ({ ...f, adminName: e.target.value }))} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>Admin WhatsApp Phone *</label>
                <input required className="portal-input" placeholder="+263771234567" value={form.adminPhone} onChange={e => setForm(f => ({ ...f, adminPhone: e.target.value }))} />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>Admin Official Email *</label>
                <input required type="email" className="portal-input" placeholder="admin@school.ac.zw" value={form.adminEmail} onChange={e => setForm(f => ({ ...f, adminEmail: e.target.value }))} />
              </div>
            </div>
          </div>
        </div>

        {/* Right Sticky Summary */}
        <div style={{ background: '#0f172a', color: '#fff', borderRadius: 16, padding: 22, position: 'sticky', top: 20 }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#38bdf8' }}>Atomic Provisioning Summary</div>
          <h3 style={{ margin: '6px 0 14px', fontSize: '1.15rem', fontWeight: 800 }}>{form.name || 'New School'}</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.84rem', color: '#cbd5e1', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 12 }}>
            <div><strong>Portal:</strong> {form.subdomain ? `${form.subdomain}.acadex.co.zw` : '—'}</div>
            <div><strong>City:</strong> {form.city || '—'}</div>
            <div><strong>Plan:</strong> {selectedPlan ? `${selectedPlan.name} ($${selectedPlan.priceMonthly}/mo)` : '—'}</div>
            <div><strong>Status:</strong> {form.status}</div>
            <div><strong>Admin:</strong> {form.adminEmail || '—'}</div>
          </div>
          <ul style={{ margin: '14px 0 18px', paddingLeft: 18, fontSize: '0.78rem', color: '#94a3b8', lineHeight: 1.7 }}>
            <li>Creates isolated multi-tenant School</li>
            <li>Creates SaaS Subscription record</li>
            <li>Creates Invited School Admin (1-time 24h link)</li>
            <li>Writes AuditLog entry</li>
          </ul>
          <button
            type="submit"
            disabled={submitting || subdomainAvailable === false}
            style={{ width: '100%', padding: '12px 16px', borderRadius: 12, border: 'none', background: '#2563eb', color: '#fff', fontWeight: 800, fontSize: '0.92rem', cursor: submitting ? 'not-allowed' : 'pointer' }}
          >
            {submitting ? 'Provisioning School...' : 'Provision School & Generate Invite'}
          </button>
        </div>
      </form>
    </div>
  );
}
