import React, { useState, useEffect, useCallback } from 'react';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';

interface YearItem {
  id: string;
  name: string;
  status: string;
  isCurrent: boolean;
}

interface ClassItem {
  id: string;
  name: string;
  formLevel: number | null;
  programId: string | null;
  academicYearId: string | null;
  academicYear?: { id: string; name: string } | null;
}

interface StudentItem {
  id: string;
  studentId: string;
  name: string;
  currentStatus: string;
  enrolments: Array<{
    id: string;
    status: string;
    programId: string;
    academicYearId: string;
    classId: string;
    schoolClass?: { id: string; name: string; formLevel: number | null };
    academicYear?: { id: string; name: string };
  }>;
}

interface AlumniItem {
  id: string;
  graduationYear: string;
  finalClass: string | null;
  finalProgram: string | null;
  contactEmail: string | null;
  currentStatus: string;
  student: { id: string; studentId: string; name: string; dob: string | null };
}

export default function StudentLifecyclePage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'transfer' | 'promote' | 'graduate' | 'alumni'>('transfer');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [years, setYears] = useState<YearItem[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [alumni, setAlumni] = useState<AlumniItem[]>([]);

  // Transfer form
  const [transferForm, setTransferForm] = useState({ studentId: '', toClassId: '', reason: 'Class Balancing', keepFeesBalance: true });

  // Bulk Promotion form
  const [fromYearId, setFromYearId] = useState('');
  const [toYearId, setToYearId] = useState('');
  const [decisions, setDecisions] = useState<Record<string, { action: string; toClassId: string }>>({});

  // Graduation form
  const [gradClassId, setGradClassId] = useState('');
  const [gradYear, setGradYear] = useState(String(new Date().getFullYear()));

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [clsRes, stuRes, alumRes] = await Promise.all([
        api.get('/api/enrolments/classes'),
        api.get('/api/enrolments/students'),
        api.get('/api/student-lifecycle/alumni').catch(() => ({ data: { alumni: [] } }))
      ]);
      const yrs: YearItem[] = clsRes.data?.years || [];
      setYears(yrs);
      setClasses(clsRes.data?.classes || []);
      setStudents(stuRes.data?.students || []);
      setAlumni(alumRes.data?.alumni || []);
      const cur = yrs.find(y => y.isCurrent) || yrs[0];
      if (cur && !fromYearId) setFromYearId(cur.id);
    } catch {
      showToast('Failed to load lifecycle data', 'error');
    } finally {
      setLoading(false);
    }
  }, [fromYearId, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeStudents = students.filter(s => s.enrolments.some(e => e.status === 'Active'));
  const selectedTransferStudent = activeStudents.find(s => s.id === transferForm.studentId);
  const selectedTransferEnr = selectedTransferStudent?.enrolments.find(e => e.status === 'Active');

  const eligibleTransferClasses = classes.filter(c =>
    selectedTransferEnr &&
    c.id !== selectedTransferEnr.classId &&
    (!c.academicYearId || c.academicYearId === selectedTransferEnr.academicYearId) &&
    (!c.programId || c.programId === selectedTransferEnr.programId)
  );

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api.post('/api/student-lifecycle/transfer', transferForm);
      showToast('Student transferred! Old enrolment archived and new enrolment created.', 'success');
      setTransferForm({ studentId: '', toClassId: '', reason: 'Class Balancing', keepFeesBalance: true });
      loadData();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Transfer failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const toYearClasses = classes.filter(c => c.academicYearId === toYearId);
  const promoCandidates = students.filter(s => s.enrolments.some(e => e.status === 'Active' && e.academicYearId === fromYearId));

  const handleBulkPromote = async () => {
    if (!fromYearId || !toYearId || busy) return;
    const payloadDecisions = promoCandidates.map(s => ({
      studentId: s.id,
      action: decisions[s.id]?.action || 'Promote',
      toClassId: decisions[s.id]?.toClassId || toYearClasses[0]?.id || ''
    }));
    if (payloadDecisions.length === 0) {
      showToast('No active students found in source academic year.', 'warning');
      return;
    }
    if (!window.confirm(`Run atomic promotion for ${payloadDecisions.length} student(s)? Old year results will be locked.`)) return;
    setBusy(true);
    try {
      const { data } = await api.post('/api/student-lifecycle/promote-bulk', {
        fromYearId,
        toYearId,
        decisions: payloadDecisions,
        closeOldYear: true
      });
      showToast(`Promotion complete! Promoted: ${data.summary.promoted}, Repeated: ${data.summary.repeated}`, 'success');
      loadData();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Bulk promotion blocked', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleGraduateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gradClassId || busy) return;
    if (!window.confirm('Graduate all active students in this class to Alumni? Their Student logins will be deactivated and Alumni invites sent.')) return;
    setBusy(true);
    try {
      const { data } = await api.post('/api/student-lifecycle/graduate', { classId: gradClassId, graduationYear: gradYear });
      showToast(`Graduated ${data.graduatedCount} student(s) to Alumni!`, 'success');
      setGradClassId('');
      loadData();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Graduation failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div>
        <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 900, color: '#0f172a' }}>Transfers, Promotions &amp; Alumni</h2>
        <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>
          Move enrolments without ever duplicating students or changing admission numbers.
        </p>
      </div>

      <div style={{ display: 'inline-flex', gap: 6, background: '#f1f5f9', padding: 5, borderRadius: 12, alignSelf: 'flex-start', flexWrap: 'wrap' }}>
        {([
          { id: 'transfer', label: 'Class Transfer' },
          { id: 'promote', label: 'Bulk End-of-Year Promotion' },
          { id: 'graduate', label: 'Graduate to Alumni' },
          { id: 'alumni', label: `Alumni Directory (${alumni.length})` }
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

      {loading ? (
        <div style={{ padding: 36, textAlign: 'center', color: '#94a3b8' }}>Loading...</div>
      ) : tab === 'transfer' ? (
        <form onSubmit={handleTransfer} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 20, maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800 }}>Transfer Student (Same Year &amp; Program)</h3>
          <div>
            <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Select Student *</label>
            <select required className="portal-input" value={transferForm.studentId} onChange={e => setTransferForm(f => ({ ...f, studentId: e.target.value, toClassId: '' }))}>
              <option value="">-- Choose student --</option>
              {activeStudents.map(s => {
                const enr = s.enrolments.find(e => e.status === 'Active');
                return <option key={s.id} value={s.id}>{s.name} ({s.studentId}) — {enr?.schoolClass?.name}</option>;
              })}
            </select>
          </div>
          <div>
            <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Destination Class (Same Year &amp; Program) *</label>
            <select required className="portal-input" value={transferForm.toClassId} onChange={e => setTransferForm(f => ({ ...f, toClassId: e.target.value }))}>
              <option value="">-- Choose class --</option>
              {eligibleTransferClasses.map(c => <option key={c.id} value={c.id}>{c.name} ({c.programId})</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Reason</label>
            <select className="portal-input" value={transferForm.reason} onChange={e => setTransferForm(f => ({ ...f, reason: e.target.value }))}>
              <option value="Class Balancing">Class Balancing</option>
              <option value="Discipline">Discipline</option>
              <option value="Parent Request">Parent Request</option>
              <option value="Performance">Performance</option>
            </select>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem' }}>
            <input type="checkbox" checked={transferForm.keepFeesBalance} onChange={e => setTransferForm(f => ({ ...f, keepFeesBalance: e.target.checked }))} />
            Keep fees balance with student
          </label>
          <button type="submit" disabled={busy} className="portal-btn-primary" style={{ padding: '10px 18px', borderRadius: 10 }}>
            {busy ? 'Transferring...' : 'Confirm Transfer'}
          </button>
        </form>
      ) : tab === 'promote' ? (
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700 }}>From Year</label>
              <select className="portal-input" value={fromYearId} onChange={e => setFromYearId(e.target.value)}>
                {years.map(y => <option key={y.id} value={y.id}>{y.name} ({y.status})</option>)}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700 }}>To Next Year</label>
              <select className="portal-input" value={toYearId} onChange={e => setToYearId(e.target.value)}>
                <option value="">-- Select Next Year --</option>
                {years.filter(y => y.id !== fromYearId).map(y => <option key={y.id} value={y.id}>{y.name} ({y.status})</option>)}
              </select>
            </div>
            <button type="button" disabled={busy || !toYearId} onClick={handleBulkPromote} className="portal-btn-primary" style={{ padding: '9px 16px', borderRadius: 10 }}>
              {busy ? 'Promoting...' : 'Run Atomic Bulk Promotion'}
            </button>
          </div>

          {toYearId && toYearClasses.length === 0 && (
            <div style={{ background: '#fef2f2', color: '#991b1b', padding: 12, borderRadius: 10, fontSize: '0.84rem', fontWeight: 700 }}>
              Next year has 0 classes — create next year&apos;s classes in Classes &amp; Enrolments first.
            </div>
          )}

          <table className="portal-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: 10, textAlign: 'left' }}>Student</th>
                <th style={{ padding: 10, textAlign: 'left' }}>Current Class</th>
                <th style={{ padding: 10, textAlign: 'left' }}>Action</th>
                <th style={{ padding: 10, textAlign: 'left' }}>To Class</th>
              </tr>
            </thead>
            <tbody>
              {promoCandidates.map(s => {
                const cur = s.enrolments.find(e => e.status === 'Active' && e.academicYearId === fromYearId);
                const d = decisions[s.id] || { action: 'Promote', toClassId: toYearClasses[0]?.id || '' };
                return (
                  <tr key={s.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: 10, fontWeight: 700 }}>{s.name} ({s.studentId})</td>
                    <td style={{ padding: 10 }}>{cur?.schoolClass?.name || '—'}</td>
                    <td style={{ padding: 10 }}>
                      <select className="portal-input" value={d.action} onChange={e => setDecisions(prev => ({ ...prev, [s.id]: { ...d, action: e.target.value } }))}>
                        <option value="Promote">Promote</option>
                        <option value="Repeat">Repeat</option>
                        <option value="Do Not Promote">Do Not Promote</option>
                        <option value="Graduate">Graduate</option>
                      </select>
                    </td>
                    <td style={{ padding: 10 }}>
                      <select disabled={d.action === 'Do Not Promote' || d.action === 'Graduate'} className="portal-input" value={d.toClassId} onChange={e => setDecisions(prev => ({ ...prev, [s.id]: { ...d, toClassId: e.target.value } }))}>
                        {toYearClasses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : tab === 'graduate' ? (
        <form onSubmit={handleGraduateClass} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 20, maxWidth: 520, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800 }}>Bulk Graduate Class to Alumni</h3>
          <div>
            <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Select Graduating Class (e.g. Form 6) *</label>
            <select required className="portal-input" value={gradClassId} onChange={e => setGradClassId(e.target.value)}>
              <option value="">-- Choose class --</option>
              {classes.map(c => <option key={c.id} value={c.id}>{c.name} ({c.academicYear?.name || ''})</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Graduation Year *</label>
            <input required className="portal-input" value={gradYear} onChange={e => setGradYear(e.target.value)} />
          </div>
          <button type="submit" disabled={busy} className="portal-btn-primary" style={{ padding: '10px 18px', borderRadius: 10 }}>
            {busy ? 'Graduating...' : 'Graduate Class & Invite Alumni'}
          </button>
        </form>
      ) : (
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, overflow: 'hidden' }}>
          <table className="portal-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: 12, textAlign: 'left' }}>Admission No.</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Alumni Name</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Class Of</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Final Class</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Contact Email</th>
              </tr>
            </thead>
            <tbody>
              {alumni.map(a => (
                <tr key={a.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: 12, fontFamily: 'monospace', fontWeight: 700 }}>{a.student.studentId}</td>
                  <td style={{ padding: 12, fontWeight: 700 }}>{a.student.name}</td>
                  <td style={{ padding: 12 }}>{a.graduationYear}</td>
                  <td style={{ padding: 12 }}>{a.finalClass || '—'}</td>
                  <td style={{ padding: 12 }}>{a.contactEmail || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

