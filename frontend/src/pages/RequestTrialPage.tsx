import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../lib/api';

const ZIM_PROVINCES = [
  'Harare',
  'Bulawayo',
  'Manicaland',
  'Mashonaland Central',
  'Mashonaland East',
  'Mashonaland West',
  'Masvingo',
  'Matabeleland North',
  'Matabeleland South',
  'Midlands'
];

export default function RequestTrialPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    schoolName: '',
    city: '',
    province: 'Harare',
    contactName: '',
    contactPhone: '+263',
    contactEmail: '',
    numberOfStudents: '250',
    schoolType: 'Secondary',
    boardingMode: 'Day School',
    message: ''
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      await api.post('/api/trial-requests', {
        ...form,
        schoolType: `${form.schoolType} (${form.boardingMode})`,
        numberOfStudents: Number(form.numberOfStudents) || 100,
        source: 'website'
      });
      setSubmitted(true);
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      setError(apiErr.response?.data?.error || 'Could not submit request. Please check your details.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', padding: '40px 16px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: 640, background: '#ffffff', borderRadius: 20, padding: '32px 28px', boxShadow: '0 20px 50px rgba(0,0,0,0.28)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20, gap: 12 }}>
          <div>
            <span style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#2563eb' }}>
              ACADEX Zimbabwe
            </span>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.5rem', fontWeight: 900, color: '#0f172a' }}>Request a 14-Day Free Trial</h1>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Link to="/admin/login" style={{ fontSize: '0.84rem', fontWeight: 700, color: '#2563eb', textDecoration: 'none', whiteSpace: 'nowrap' }}>
              Already approved? Login
            </Link>
            <button
              type="button"
              onClick={() => navigate('/')}
              aria-label="Close"
              title="Close and return to home"
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                border: '1px solid #e2e8f0',
                background: '#f8fafc',
                color: '#475569',
                fontSize: '1.15rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              &times;
            </button>
          </div>
        </div>

        {submitted ? (
          <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 14, padding: 24, textAlign: 'center' }}>
            <div style={{ fontSize: '2rem', color: '#059669', marginBottom: 10 }}>
              <i className="fas fa-check-circle"></i>
            </div>
            <h2 style={{ margin: '0 0 8px', color: '#065f46', fontSize: '1.2rem' }}>Trial Request Submitted!</h2>
            <p style={{ margin: '0 0 18px', color: '#047857', fontSize: '0.9rem' }}>
              Our ACADEX onboarding team will verify <strong>{form.schoolName}</strong> and send your private portal invite link via Email &amp; WhatsApp.
            </p>
            <Link to="/" style={{ display: 'inline-block', padding: '10px 20px', background: '#0f172a', color: '#fff', borderRadius: 10, textDecoration: 'none', fontWeight: 700, fontSize: '0.86rem' }}>
              Back to Home
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <p style={{ margin: '0 0 4px', fontSize: '0.86rem', color: '#64748b' }}>
              Fill in your school details below. No self sign-up — our team verifies every school in Zimbabwe and provisions your dedicated portal.
            </p>

            {error && (
              <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', padding: '10px 14px', borderRadius: 10, fontSize: '0.85rem', fontWeight: 600 }}>
                {error}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 4 }}>School Name *</label>
                <input
                  required
                  value={form.schoolName}
                  onChange={e => setForm(f => ({ ...f, schoolName: e.target.value }))}
                  placeholder="e.g. St Patrick's High School"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 4 }}>City / Town *</label>
                <input
                  required
                  value={form.city}
                  onChange={e => setForm(f => ({ ...f, city: e.target.value }))}
                  placeholder="e.g. Harare, Bulawayo, Gweru"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 4 }}>Province</label>
                <select
                  value={form.province}
                  onChange={e => setForm(f => ({ ...f, province: e.target.value }))}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                >
                  {ZIM_PROVINCES.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 4 }}>Contact Full Name *</label>
                <input
                  required
                  value={form.contactName}
                  onChange={e => setForm(f => ({ ...f, contactName: e.target.value }))}
                  placeholder="e.g. Mr T. Moyo (Headmaster)"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 4 }}>Contact Phone (WhatsApp) *</label>
                <input
                  required
                  value={form.contactPhone}
                  onChange={e => setForm(f => ({ ...f, contactPhone: e.target.value }))}
                  placeholder="+263771234567"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 4 }}>Official Email *</label>
                <input
                  required
                  type="email"
                  value={form.contactEmail}
                  onChange={e => setForm(f => ({ ...f, contactEmail: e.target.value }))}
                  placeholder="admin@stpatricks.ac.zw"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 4 }}>Approx. Students</label>
                <input
                  type="number"
                  min={1}
                  value={form.numberOfStudents}
                  onChange={e => setForm(f => ({ ...f, numberOfStudents: e.target.value }))}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 4 }}>School Level / Type</label>
                <select
                  value={form.schoolType}
                  onChange={e => setForm(f => ({ ...f, schoolType: e.target.value }))}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                >
                  <option value="Primary">Primary School</option>
                  <option value="Secondary">Secondary / High School</option>
                  <option value="Combined">Combined (ECD – Form 6)</option>
                  <option value="College">College / Polytechnic</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 4 }}>Day / Boarding Mode *</label>
                <select
                  value={form.boardingMode}
                  onChange={e => setForm(f => ({ ...f, boardingMode: e.target.value }))}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                >
                  <option value="Day School">Day School</option>
                  <option value="Boarding School">Boarding School</option>
                  <option value="Day & Boarding">Day &amp; Boarding School</option>
                </select>
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 4 }}>Message (Optional)</label>
                <textarea
                  rows={3}
                  value={form.message}
                  onChange={e => setForm(f => ({ ...f, message: e.target.value }))}
                  placeholder="Tell us what modules you need (Fees, Boarding, Transport, Exams)..."
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              style={{ marginTop: 6, padding: '12px 20px', borderRadius: 12, border: 'none', background: '#2563eb', color: '#ffffff', fontWeight: 800, fontSize: '0.95rem', cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.7 : 1 }}
            >
              {submitting ? 'Submitting Request...' : 'Request 14-Day Free Trial'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

