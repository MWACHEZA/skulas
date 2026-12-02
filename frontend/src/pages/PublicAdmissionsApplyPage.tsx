import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import api from '../lib/api';

export default function PublicAdmissionsApplyPage() {
  const { schoolCode = '' } = useParams<{ schoolCode: string }>();
  const [mode, setMode] = useState<'apply' | 'track'>('apply');
  const [loading, setLoading] = useState(true);
  const [isOpen, setIsOpen] = useState(false);
  const [closedMsg, setClosedMsg] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [yearId, setYearId] = useState('');
  const [appFee, setAppFee] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdAppNo, setCreatedAppNo] = useState('');

  const [form, setForm] = useState({
    classAppliedFor: 'Form 1',
    programId: 'ZIMSEC',
    boardingType: 'Day',
    childFirstName: '',
    childSurname: '',
    childDob: '',
    childGender: 'Female',
    previousSchool: '',
    previousGrade: '',
    parentName: '',
    parentPhone: '+263',
    parentEmail: '',
    parentIdNumber: '',
    applicationFeeMethod: 'EcoCash',
    applicationFeeTxCode: '',
    whatsappOptIn: true,
    smsFallbackOptIn: true,
    confirmed: false
  });

  // Track state
  const [trackAppNo, setTrackAppNo] = useState('');
  const [trackPhone, setTrackPhone] = useState('+263');
  const [tracked, setTracked] = useState<{ application: { applicationNumber: string; childFirstName: string; childSurname: string; status: string; acceptanceFeeAmount: number }; friendlyMessage: string } | null>(null);
  const [acceptTxCode, setAcceptTxCode] = useState('');

  useEffect(() => {
    if (!schoolCode) return;
    api.get(`/api/admissions/public/${encodeURIComponent(schoolCode)}/config`)
      .then(res => {
        setSchoolName(res.data?.school?.name || schoolCode);
        setIsOpen(Boolean(res.data?.isOpen));
        setClosedMsg(res.data?.message || '');
        setYearId(res.data?.academicYear?.id || '');
        setAppFee(Number(res.data?.setting?.applicationFee) || 0);
      })
      .catch(() => setClosedMsg('School admissions portal not found.'))
      .finally(() => setLoading(false));
  }, [schoolCode]);

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.confirmed || submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const { data } = await api.post(`/api/admissions/public/${encodeURIComponent(schoolCode)}/apply`, {
        ...form,
        academicYearId: yearId
      });
      setCreatedAppNo(data.applicationNumber);
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      setError(apiErr.response?.data?.error || 'Could not submit application.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const { data } = await api.post('/api/admissions/public/track', {
        applicationNumber: trackAppNo,
        parentPhone: trackPhone
      });
      setTracked(data);
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      setTracked(null);
      setError(apiErr.response?.data?.error || 'Application not found.');
    }
  };

  const handleAcceptOffer = async () => {
    if (!tracked) return;
    try {
      await api.post('/api/admissions/public/respond-offer', {
        applicationNumber: tracked.application.applicationNumber,
        parentPhone: trackPhone,
        decision: 'Accept',
        method: 'EcoCash',
        transactionCode: acceptTxCode
      });
      const { data } = await api.post('/api/admissions/public/track', {
        applicationNumber: tracked.application.applicationNumber,
        parentPhone: trackPhone
      });
      setTracked(data);
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      setError(apiErr.response?.data?.error || 'Failed to accept offer');
    }
  };

  return (
    <div style={{ minHeight: '100vh', background: '#0f172a', padding: '36px 16px', display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
      <div style={{ maxWidth: 680, width: '100%', background: '#fff', borderRadius: 20, padding: 28 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#2563eb', textTransform: 'uppercase' }}>{schoolName || 'School Admissions'}</div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.4rem', fontWeight: 900 }}>Online Admissions Portal</h1>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" onClick={() => setMode('apply')} className={mode === 'apply' ? 'portal-btn-primary' : 'portal-btn-secondary'} style={{ padding: '7px 14px', borderRadius: 8 }}>Apply Now</button>
            <button type="button" onClick={() => setMode('track')} className={mode === 'track' ? 'portal-btn-primary' : 'portal-btn-secondary'} style={{ padding: '7px 14px', borderRadius: 8 }}>Track Status</button>
          </div>
        </div>

        {error && <div style={{ background: '#fef2f2', color: '#b91c1c', padding: 12, borderRadius: 10, marginBottom: 14, fontSize: '0.85rem', fontWeight: 600 }}>{error}</div>}

        {mode === 'track' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <form onSubmit={handleTrack} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 10 }}>
              <input required className="portal-input" placeholder="Application Number (e.g. STK-APP-...)" value={trackAppNo} onChange={e => setTrackAppNo(e.target.value)} />
              <input required className="portal-input" placeholder="Parent Phone (+263...)" value={trackPhone} onChange={e => setTrackPhone(e.target.value)} />
              <button type="submit" className="portal-btn-primary" style={{ padding: '8px 16px', borderRadius: 8 }}>Track</button>
            </form>
            {tracked && (
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 18 }}>
                <div style={{ fontWeight: 800, fontSize: '1rem' }}>{tracked.application.childFirstName} {tracked.application.childSurname} ({tracked.application.applicationNumber})</div>
                <div style={{ margin: '6px 0', fontWeight: 800, color: '#2563eb' }}>Status: {tracked.application.status}</div>
                <p style={{ margin: 0, fontSize: '0.88rem', color: '#475569' }}>{tracked.friendlyMessage}</p>
                {tracked.application.status === 'Offered Place' && (
                  <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid #e2e8f0', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <input className="portal-input" placeholder={`Acceptance Fee Tx Code ($${tracked.application.acceptanceFeeAmount})`} value={acceptTxCode} onChange={e => setAcceptTxCode(e.target.value)} style={{ flex: 1 }} />
                    <button type="button" onClick={handleAcceptOffer} className="portal-btn-primary" style={{ padding: '8px 16px', borderRadius: 8 }}>Accept Offer &amp; Submit Proof</button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : loading ? (
          <div style={{ padding: 30, textAlign: 'center', color: '#64748b' }}>Loading admissions form...</div>
        ) : !isOpen ? (
          <div style={{ background: '#fffbeb', color: '#92400e', padding: 20, borderRadius: 12, textAlign: 'center', fontWeight: 700 }}>{closedMsg || 'Applications are currently closed.'}</div>
        ) : createdAppNo ? (
          <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 14, padding: 24, textAlign: 'center' }}>
            <h2 style={{ margin: '0 0 8px', color: '#065f46' }}>Application Submitted!</h2>
            <p style={{ color: '#047857' }}>Your tracking number is <strong>{createdAppNo}</strong>. Save this number to track your application without logging in.</p>
          </div>
        ) : (
          <form onSubmit={handleApply} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Class / Form Applied For *</label>
              <input required className="portal-input" value={form.classAppliedFor} onChange={e => setForm(f => ({ ...f, classAppliedFor: e.target.value }))} />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Day / Boarding</label>
              <select className="portal-input" value={form.boardingType} onChange={e => setForm(f => ({ ...f, boardingType: e.target.value }))}>
                <option value="Day">Day Scholar</option>
                <option value="Boarding">Boarder</option>
              </select>
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Child First Name *</label>
              <input required className="portal-input" value={form.childFirstName} onChange={e => setForm(f => ({ ...f, childFirstName: e.target.value }))} />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Child Surname *</label>
              <input required className="portal-input" value={form.childSurname} onChange={e => setForm(f => ({ ...f, childSurname: e.target.value }))} />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Child Date of Birth</label>
              <input type="date" className="portal-input" value={form.childDob} onChange={e => setForm(f => ({ ...f, childDob: e.target.value }))} />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Previous School</label>
              <input className="portal-input" value={form.previousSchool} onChange={e => setForm(f => ({ ...f, previousSchool: e.target.value }))} />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Parent / Guardian Name *</label>
              <input required className="portal-input" value={form.parentName} onChange={e => setForm(f => ({ ...f, parentName: e.target.value }))} />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Parent Phone (WhatsApp) *</label>
              <input required className="portal-input" value={form.parentPhone} onChange={e => setForm(f => ({ ...f, parentPhone: e.target.value }))} />
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Parent Email *</label>
              <input required type="email" className="portal-input" value={form.parentEmail} onChange={e => setForm(f => ({ ...f, parentEmail: e.target.value }))} />
            </div>
            {appFee > 0 && (
              <div style={{ gridColumn: '1 / -1', background: '#fffbeb', padding: 12, borderRadius: 10 }}>
                <div style={{ fontWeight: 700, fontSize: '0.82rem', marginBottom: 6 }}>Application Fee: ${appFee.toFixed(2)} (EcoCash / Bank)</div>
                <input className="portal-input" placeholder="Transaction Code" value={form.applicationFeeTxCode} onChange={e => setForm(f => ({ ...f, applicationFeeTxCode: e.target.value }))} />
              </div>
            )}
            <div style={{ gridColumn: '1 / -1', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f172a' }}>Communication Preferences &amp; Consent (Data Protection)</div>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: '0.8rem', color: '#334155', cursor: 'pointer' }}>
                <input type="checkbox" checked={form.whatsappOptIn} onChange={e => setForm(f => ({ ...f, whatsappOptIn: e.target.checked }))} />
                <span>I consent to receive official school notices, fee reminders, receipts, attendance alerts, and results via <strong>WhatsApp &amp; Email</strong> (reply STOP anytime to opt out).</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: '0.8rem', color: '#334155', cursor: 'pointer' }}>
                <input type="checkbox" checked={form.smsFallbackOptIn} onChange={e => setForm(f => ({ ...f, smsFallbackOptIn: e.target.checked }))} />
                <span>Allow <strong>SMS fallback</strong> for emergencies, exam notices, or when WhatsApp is unavailable.</span>
              </label>
            </div>
            <label style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem' }}>
              <input type="checkbox" required checked={form.confirmed} onChange={e => setForm(f => ({ ...f, confirmed: e.target.checked }))} />
              I confirm all details are correct
            </label>
            <button type="submit" disabled={submitting} className="portal-btn-primary" style={{ gridColumn: '1 / -1', padding: '11px 18px', borderRadius: 10, fontWeight: 800 }}>
              {submitting ? 'Submitting...' : 'Submit Application'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

