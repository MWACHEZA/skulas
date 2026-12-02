import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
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

interface AcademicYearItem {
  id: string;
  name: string;
  status: string;
  startDate: string;
  endDate: string;
}

interface AdmissionSettingItem {
  id: string;
  academicYearId: string;
  isOpen: boolean;
  openDate: string | null;
  closeDate: string | null;
  applicationFee: number;
  requiresExam: boolean;
  passMark: number;
  examDate: string | null;
  examVenue: string | null;
}

export default function AdmissionsManagerPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const schoolCode = (user?.schoolCode || user?.school?.code || '').toUpperCase();

  const [tab, setTab] = useState<'apps' | 'payments'>('apps');
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);

  const [summary, setSummary] = useState({ total: 0, pendingReview: 0, shortlisted: 0, offered: 0, enrolled: 0, rejected: 0 });
  const [applications, setApplications] = useState<ApplicationRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);

  const [years, setYears] = useState<AcademicYearItem[]>([]);
  const [settingsList, setSettingsList] = useState<AdmissionSettingItem[]>([]);
  const [selectedYearId, setSelectedYearId] = useState('');
  const [settingsForm, setSettingsForm] = useState({
    isOpen: false,
    openDate: '',
    closeDate: '',
    applicationFee: 0,
    requiresExam: false,
    passMark: 50,
    examDate: '',
    examVenue: ''
  });

  const syncFormForYear = useCallback((yearId: string, allSettings: AdmissionSettingItem[]) => {
    const found = allSettings.find(s => s.academicYearId === yearId);
    if (found) {
      setSettingsForm({
        isOpen: Boolean(found.isOpen),
        openDate: found.openDate ? found.openDate.slice(0, 10) : '',
        closeDate: found.closeDate ? found.closeDate.slice(0, 10) : '',
        applicationFee: Number(found.applicationFee || 0),
        requiresExam: Boolean(found.requiresExam),
        passMark: Number(found.passMark ?? 50),
        examDate: found.examDate ? found.examDate.slice(0, 10) : '',
        examVenue: found.examVenue || ''
      });
    } else {
      setSettingsForm({
        isOpen: false,
        openDate: '',
        closeDate: '',
        applicationFee: 0,
        requiresExam: false,
        passMark: 50,
        examDate: '',
        examVenue: ''
      });
    }
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [appRes, payRes, setRes] = await Promise.all([
        api.get('/api/admissions/applications'),
        api.get('/api/admissions/payments'),
        api.get('/api/admissions/settings')
      ]);
      setSummary(appRes.data?.summary || { total: 0, pendingReview: 0, shortlisted: 0, offered: 0, enrolled: 0, rejected: 0 });
      setApplications(appRes.data?.applications || []);
      setPayments(payRes.data?.payments || []);

      const fetchedYears: AcademicYearItem[] = setRes.data?.years || [];
      const fetchedSettings: AdmissionSettingItem[] = setRes.data?.settings || [];
      setYears(fetchedYears);
      setSettingsList(fetchedSettings);

      const defaultYear =
        selectedYearId && fetchedYears.some(y => y.id === selectedYearId)
          ? selectedYearId
          : fetchedYears[0]?.id || '';
      setSelectedYearId(defaultYear);
      if (defaultYear) {
        syncFormForYear(defaultYear, fetchedSettings);
      }
    } catch {
      showToast('Failed to load admissions data', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast, selectedYearId, syncFormForYear]);

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleYearChange = (yearId: string) => {
    setSelectedYearId(yearId);
    syncFormForYear(yearId, settingsList);
  };

  const handleSaveSettings = async (e?: React.FormEvent, overrideIsOpen?: boolean) => {
    if (e) e.preventDefault();
    if (!selectedYearId) {
      showToast('Please set up an Academic Year first under Academic Setup → Academic Calendar.', 'error');
      return;
    }
    setSavingSettings(true);
    try {
      const payload = {
        academicYearId: selectedYearId,
        isOpen: overrideIsOpen !== undefined ? overrideIsOpen : settingsForm.isOpen,
        openDate: settingsForm.openDate || null,
        closeDate: settingsForm.closeDate || null,
        applicationFee: Number(settingsForm.applicationFee) || 0,
        requiresExam: settingsForm.requiresExam,
        passMark: Number(settingsForm.passMark) || 50,
        examDate: settingsForm.examDate || null,
        examVenue: settingsForm.examVenue.trim() || null
      };
      await api.put('/api/admissions/settings', payload);
      showToast(
        payload.isOpen ? 'Online applications are now OPEN!' : 'Online applications are now CLOSED.',
        'success'
      );
      setShowSettingsModal(false);
      await loadAll();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to save intake settings', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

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

  const activeSetting = settingsList.find(s => s.academicYearId === selectedYearId);
  const currentYearObj = years.find(y => y.id === selectedYearId);
  const isCurrentlyOpen = Boolean(activeSetting?.isOpen);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 900 }}>Admissions &amp; Intake Hub</h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>
            Open or close online applications, review submissions, send offers, and verify acceptance payments to auto-enrol students.
          </p>
        </div>
        {schoolCode && (
          <a href={`/school/${schoolCode}/apply`} target="_blank" rel="noopener noreferrer" className="portal-btn-secondary" style={{ padding: '8px 14px', borderRadius: 10, textDecoration: 'none', fontSize: '0.84rem' }}>
            Open Public Apply Form &rarr;
          </a>
        )}
      </div>

      {/* Live Intake Status Banner */}
      {!loading && (
        <div
          style={{
            background: isCurrentlyOpen ? '#f0fdf4' : '#fffbeb',
            border: `1px solid ${isCurrentlyOpen ? '#bbf7d0' : '#fde68a'}`,
            borderRadius: 12,
            padding: '14px 18px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12
          }}
        >
          <div>
            <div style={{ fontWeight: 800, fontSize: '0.92rem', color: isCurrentlyOpen ? '#166534' : '#92400e' }}>
              {years.length === 0
                ? 'No Academic Year Configured Yet'
                : isCurrentlyOpen
                ? `Online Applications for ${currentYearObj?.name || ''} are OPEN`
                : `Online Applications for ${currentYearObj?.name || ''} are CLOSED`}
            </div>
            <div style={{ fontSize: '0.8rem', color: isCurrentlyOpen ? '#15803d' : '#a16207', marginTop: 2 }}>
              {years.length === 0
                ? 'Create an Academic Year first so parents can apply online.'
                : isCurrentlyOpen
                ? `Parents can apply publicly at /school/${schoolCode || '<CODE>'}/apply without logging in.`
                : 'Visitors to your public Apply page will see "Applications are closed" until you open them.'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {years.length === 0 ? (
              <Link to="/admin/academics/setup?tab=academic-year" className="portal-btn-primary" style={{ padding: '8px 14px', borderRadius: 10, textDecoration: 'none', fontSize: '0.82rem' }}>
                Set Up Academic Calendar &rarr;
              </Link>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleSaveSettings(undefined, !isCurrentlyOpen)}
                  disabled={savingSettings}
                  className={isCurrentlyOpen ? 'portal-btn-secondary' : 'portal-btn-primary'}
                  style={{ padding: '8px 14px', borderRadius: 10, fontSize: '0.82rem' }}
                >
                  {savingSettings ? 'Updating...' : isCurrentlyOpen ? 'Close Applications' : 'Open Applications Now'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(true)}
                  className="portal-btn-secondary"
                  style={{ padding: '8px 14px', borderRadius: 10, fontSize: '0.82rem' }}
                >
                  Configure Settings
                </button>
              </>
            )}
          </div>
        </div>
      )}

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

      <div style={{ display: 'inline-flex', gap: 6, background: '#f1f5f9', padding: 5, borderRadius: 12, alignSelf: 'flex-start', flexWrap: 'wrap' }}>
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
          applications.length === 0 ? (
            <div style={{ padding: 36, textAlign: 'center', color: '#64748b' }}>No applications received yet.</div>
          ) : (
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
                      <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{a.parentName} &bull; {a.parentPhone}</div>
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
          )
        ) : (
          payments.length === 0 ? (
            <div style={{ padding: 36, textAlign: 'center', color: '#64748b' }}>No admission payments submitted yet.</div>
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
                    <td style={{ padding: 12 }}>{p.method} &bull; <code>{p.transactionCode}</code></td>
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
          )
        )}
      </div>

      {/* Intake Settings Popup Modal */}
      {showSettingsModal && (
        <div
          className="portal-modal-overlay"
          style={{ backdropFilter: 'blur(4px)' }}
          onClick={() => setShowSettingsModal(false)}
        >
          <div
            className="portal-modal"
            style={{ maxWidth: 660, width: '95%', borderRadius: 18, overflow: 'hidden', border: '1px solid #e2e8f0' }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ background: 'linear-gradient(135deg, #0f172a, #1e293b)', color: '#fff', padding: '18px 22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#38bdf8' }}>
                  Admissions Configuration
                </div>
                <h3 style={{ margin: '3px 0 0', fontSize: '1.15rem', fontWeight: 800 }}>Intake Settings</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                aria-label="Close modal"
                style={{ background: 'rgba(255,255,255,0.12)', border: 'none', color: '#fff', width: 32, height: 32, borderRadius: 8, fontSize: '1.2rem', cursor: 'pointer' }}
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSaveSettings}>
              <div style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16, maxHeight: '70vh', overflowY: 'auto' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>Academic Year *</label>
                    <select className="portal-input" value={selectedYearId} onChange={e => handleYearChange(e.target.value)} required>
                      {years.map(y => (
                        <option key={y.id} value={y.id}>{y.name} ({y.status})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>Application Fee (USD)</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      className="portal-input"
                      value={settingsForm.applicationFee}
                      onChange={e => setSettingsForm({ ...settingsForm, applicationFee: Number(e.target.value) })}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>Open Date (Optional)</label>
                    <input
                      type="date"
                      className="portal-input"
                      value={settingsForm.openDate}
                      onChange={e => setSettingsForm({ ...settingsForm, openDate: e.target.value })}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>Close Date (Optional)</label>
                    <input
                      type="date"
                      className="portal-input"
                      value={settingsForm.closeDate}
                      onChange={e => setSettingsForm({ ...settingsForm, closeDate: e.target.value })}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', padding: 14, background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.86rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={settingsForm.isOpen}
                      onChange={e => setSettingsForm({ ...settingsForm, isOpen: e.target.checked })}
                    />
                    <span>Applications Open (accepting online submissions)</span>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.86rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={settingsForm.requiresExam}
                      onChange={e => setSettingsForm({ ...settingsForm, requiresExam: e.target.checked })}
                    />
                    <span>Requires Entrance Exam</span>
                  </label>
                </div>

                {settingsForm.requiresExam && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>Pass Mark (%)</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        className="portal-input"
                        value={settingsForm.passMark}
                        onChange={e => setSettingsForm({ ...settingsForm, passMark: Number(e.target.value) })}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>Exam Date</label>
                      <input
                        type="date"
                        className="portal-input"
                        value={settingsForm.examDate}
                        onChange={e => setSettingsForm({ ...settingsForm, examDate: e.target.value })}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>Exam Venue</label>
                      <input
                        type="text"
                        className="portal-input"
                        placeholder="e.g. Main Assembly Hall"
                        value={settingsForm.examVenue}
                        onChange={e => setSettingsForm({ ...settingsForm, examVenue: e.target.value })}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div style={{ padding: '14px 22px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" className="portal-btn-secondary" onClick={() => setShowSettingsModal(false)} style={{ padding: '9px 16px', borderRadius: 10 }}>
                  Cancel
                </button>
                <button type="submit" className="portal-btn-primary" disabled={savingSettings || !selectedYearId} style={{ padding: '9px 18px', borderRadius: 10 }}>
                  {savingSettings ? 'Saving...' : 'Save Intake Settings'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
