import React, { useState, useEffect, useCallback } from 'react';
import api from '../../../lib/api';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../context/ToastContext';

interface ApplicationRow {
  id: string;
  applicationNumber: string;
  classAppliedFor: string;
  childFirstName: string;
  childSurname: string;
  previousSchool: string | null;
  examScore: number | null;
  examResult: string | null;
  status: string;
  parentName: string;
  parentPhone: string;
}

interface PaymentRow {
  id: string;
  amount: number;
  type: string;
  method: string;
  transactionCode: string;
  status: string;
  application: { applicationNumber: string; childFirstName: string; childSurname: string };
}

export default function AdmissionsManagerPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const schoolCode = (user?.schoolCode || user?.school?.code || '').toUpperCase();

  const [tab, setTab] = useState<'apps' | 'payments'>('apps');
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState({ total: 0, pendingReview: 0, shortlisted: 0, offered: 0, enrolled: 0, rejected: 0 });
  const [applications, setApplications] = useState<ApplicationRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [appRes, payRes] = await Promise.all([
        api.get('/api/admissions/applications'),
        api.get('/api/admissions/payments')
      ]);
      setSummary(appRes.data?.summary || { total: 0, pendingReview: 0, shortlisted: 0, offered: 0, enrolled: 0, rejected: 0 });
      setApplications(appRes.data?.applications || []);
      setPayments(payRes.data?.payments || []);
    } catch {
      showToast('Failed to load admissions data', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const runAction = async (appId: string, action: string) => {
    const body: Record<string, unknown> = { action };
    if (action === 'Offer Place') {
      const fee = window.prompt('Acceptance Fee Amount (USD):', '100');
      if (fee === null) return;
      body.acceptanceFeeAmount = Number(fee) || 0;
    } else if (action === 'Record Exam') {
      const score = window.prompt('Enter Entrance Exam Score:');
      if (score === null) return;
      body.examScore = Number(score) || 0;
    }
    try {
      await api.patch(`/api/admissions/applications/${appId}/action`, body);
      showToast(`Updated: ${action}`, 'success');
      loadAll();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Action failed', 'error');
    }
  };

  const verifyPayment = async (paymentId: string, decision: 'Approve' | 'Reject') => {
    try {
      const { data } = await api.post(`/api/admissions/payments/${paymentId}/verify`, { decision });
      showToast(decision === 'Approve' && data.student ? `Enrolled! Admission No: ${data.student.studentId}` : `Payment ${decision}d`, 'success');
      loadAll();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Verification failed', 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 900 }}>Admissions &amp; Intake Hub</h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>
            Review public applications, send offers, and verify acceptance payments to auto-enrol students.
          </p>
        </div>
        {schoolCode && (
          <a href={`/school/${schoolCode}/apply`} target="_blank" rel="noreferrer" className="portal-btn-secondary" style={{ padding: '8px 14px', borderRadius: 10, textDecoration: 'none', fontSize: '0.84rem' }}>
            Open Public Apply Form &rarr;
          </a>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
        {[
          { label: 'Total', value: summary.total },
          { label: 'Pending Review', value: summary.pendingReview },
          { label: 'Shortlisted', value: summary.shortlisted },
          { label: 'Offered', value: summary.offered },
          { label: 'Enrolled', value: summary.enrolled },
          { label: 'Rejected', value: summary.rejected }
        ].map(c => (
          <div key={c.label} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 14 }}>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 700 }}>{c.label}</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 900, color: '#0f172a' }}>{c.value}</div>
          </div>
        ))}
      </div>

      <div style={{ display: 'inline-flex', gap: 6, background: '#f1f5f9', padding: 5, borderRadius: 12, alignSelf: 'flex-start' }}>
        <button type="button" onClick={() => setTab('apps')} style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: tab === 'apps' ? '#0f172a' : 'transparent', color: tab === 'apps' ? '#fff' : '#475569', fontWeight: 700, cursor: 'pointer' }}>
          Applications ({applications.length})
        </button>
        <button type="button" onClick={() => setTab('payments')} style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: tab === 'payments' ? '#0f172a' : 'transparent', color: tab === 'payments' ? '#fff' : '#475569', fontWeight: 700, cursor: 'pointer' }}>
          Payments To Verify ({payments.filter(p => p.status === 'Pending').length})
        </button>
      </div>

      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: 36, textAlign: 'center', color: '#94a3b8' }}>Loading...</div>
        ) : tab === 'apps' ? (
          <table className="portal-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: 12, textAlign: 'left' }}>App No.</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Child</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Applying For</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Exam</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Status</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {applications.map(a => (
                <tr key={a.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: 12, fontFamily: 'monospace', fontWeight: 700 }}>{a.applicationNumber}</td>
                  <td style={{ padding: 12 }}>
                    <strong>{a.childFirstName} {a.childSurname}</strong>
                    <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{a.parentName} • {a.parentPhone}</div>
                  </td>
                  <td style={{ padding: 12 }}>{a.classAppliedFor}</td>
                  <td style={{ padding: 12 }}>{a.examScore !== null ? `${a.examScore} (${a.examResult})` : '—'}</td>
                  <td style={{ padding: 12, fontWeight: 700 }}>{a.status}</td>
                  <td style={{ padding: 12 }}>
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                      <button type="button" onClick={() => runAction(a.id, 'Shortlist')} className="portal-btn-secondary" style={{ padding: '3px 8px', fontSize: '0.74rem' }}>Shortlist</button>
                      <button type="button" onClick={() => runAction(a.id, 'Record Exam')} className="portal-btn-secondary" style={{ padding: '3px 8px', fontSize: '0.74rem' }}>Exam</button>
                      <button type="button" onClick={() => runAction(a.id, 'Offer Place')} className="portal-btn-primary" style={{ padding: '3px 8px', fontSize: '0.74rem' }}>Offer Place</button>
                      <button type="button" onClick={() => runAction(a.id, 'Reject')} className="portal-btn-secondary" style={{ padding: '3px 8px', fontSize: '0.74rem', color: '#dc2626' }}>Reject</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="portal-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: 12, textAlign: 'left' }}>Applicant</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Type</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Method &amp; Code</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Amount</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Status</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {payments.map(p => (
                <tr key={p.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: 12, fontWeight: 700 }}>{p.application.childFirstName} {p.application.childSurname} ({p.application.applicationNumber})</td>
                  <td style={{ padding: 12 }}>{p.type}</td>
                  <td style={{ padding: 12 }}>{p.method} • <code>{p.transactionCode}</code></td>
                  <td style={{ padding: 12, fontWeight: 700 }}>${p.amount.toFixed(2)}</td>
                  <td style={{ padding: 12, fontWeight: 700 }}>{p.status}</td>
                  <td style={{ padding: 12 }}>
                    {p.status === 'Pending' && (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" onClick={() => verifyPayment(p.id, 'Approve')} className="portal-btn-primary" style={{ padding: '4px 10px', fontSize: '0.75rem' }}>Approve &amp; Enrol</button>
                        <button type="button" onClick={() => verifyPayment(p.id, 'Reject')} className="portal-btn-secondary" style={{ padding: '4px 10px', fontSize: '0.75rem', color: '#dc2626' }}>Reject</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

