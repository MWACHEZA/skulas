import React, { useState, useEffect, useCallback } from 'react';
import api, { getFriendlyApiError } from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import { Pagination } from '../../../components/shared/Pagination';
import { ConfirmDialog } from '../../../components/ui';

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
  classId?: string | null;
  class?: {
    id: string;
    name: string;
    level?: string | null;
    formLevel?: number | null;
    programId?: string | null;
    academicYearId?: string | null;
  } | null;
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

export default function StudentLifecyclePage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'transfer' | 'promote' | 'graduate'>('transfer');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [years, setYears] = useState<YearItem[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [students, setStudents] = useState<StudentItem[]>([]);

  // Transfer form
  const [transferForm, setTransferForm] = useState({ studentId: '', toClassId: '', reason: 'Class Balancing', keepFeesBalance: true });
  const [studentSearch, setStudentSearch] = useState('');
  const [studentDropdownOpen, setStudentDropdownOpen] = useState(false);

  // Bulk Promotion form
  const [fromYearId, setFromYearId] = useState('');
  const [toYearId, setToYearId] = useState('');
  const [creatingNextYear, setCreatingNextYear] = useState(false);
  const [promoClassFilter, setPromoClassFilter] = useState('');
  const [promoSearch, setPromoSearch] = useState('');
  const [promoPage, setPromoPage] = useState(1);
  const [promoPageSize, setPromoPageSize] = useState(15);
  const [decisions, setDecisions] = useState<Record<string, { action: string; toClassId: string }>>({});

  // Graduation form
  const [gradClassId, setGradClassId] = useState('');
  const [gradYear, setGradYear] = useState(String(new Date().getFullYear()));

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [clsRes, stuRes] = await Promise.all([
        api.get('/api/enrolments/classes'),
        api.get('/api/enrolments/students')
      ]);
      const yrs: YearItem[] = clsRes.data?.years || [];
      setYears(yrs);
      setClasses(clsRes.data?.classes || []);
      setStudents(stuRes.data?.students || []);
      const cur = yrs.find(y => y.isCurrent) || yrs[0];
      if (cur && !fromYearId) setFromYearId(cur.id);
      const nextYr = yrs.find(y => y.id !== (fromYearId || cur?.id));
      if (nextYr && !toYearId) setToYearId(nextYr.id);
    } catch {
      showToast('Failed to load lifecycle data', 'error');
    } finally {
      setLoading(false);
    }
  }, [fromYearId, toYearId, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeStudents = students.filter(s => {
    const statusLower = (s.currentStatus || '').toLowerCase();
    if (statusLower === 'alumni' || statusLower === 'graduated' || statusLower === 'inactive') return false;
    return s.enrolments.some(e => e.status === 'Active') || !!s.classId || !!s.class;
  });
  const selectedTransferStudent = activeStudents.find(s => s.id === transferForm.studentId);
  const selectedTransferEnr = selectedTransferStudent?.enrolments.find(e => e.status === 'Active');
  const selectedCurrentClassId = selectedTransferEnr?.classId || selectedTransferStudent?.classId || selectedTransferStudent?.class?.id || null;

  const eligibleTransferClasses = classes.filter(c => {
    if (!selectedTransferStudent) return false;
    if (selectedCurrentClassId && c.id === selectedCurrentClassId) return false;
    if (selectedTransferEnr && c.academicYearId && c.academicYearId !== selectedTransferEnr.academicYearId) return false;
    if (selectedTransferEnr && c.programId && c.programId !== selectedTransferEnr.programId) return false;
    return true;
  });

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

  const toYearClasses = classes.filter(c => c.academicYearId === toYearId || !c.academicYearId);
  const nextYearOptions = years.filter(y => y.id !== fromYearId);
  const fromYearObj = years.find(y => y.id === fromYearId);
  const parsedFromYear = parseInt(fromYearObj?.name || '', 10);
  const suggestedNextYearNum = Number.isFinite(parsedFromYear) ? parsedFromYear + 1 : new Date().getFullYear() + 1;

  const filteredTransferStudents = activeStudents.filter(s => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return true;
    const enr = s.enrolments.find(e => e.status === 'Active');
    const clsName = (enr?.schoolClass?.name || s.class?.name || '').toLowerCase();
    return s.name.toLowerCase().includes(q) || s.studentId.toLowerCase().includes(q) || clsName.includes(q);
  });

  const promoCandidates = activeStudents.filter(s => {
    const activeEnr = s.enrolments.find(e => e.status === 'Active');
    const inSourceYear = activeEnr && fromYearId ? activeEnr.academicYearId === fromYearId : (!!s.classId || !!s.class);
    if (!inSourceYear) return false;
    const curClassId = activeEnr?.classId || s.classId || s.class?.id || '';
    if (promoClassFilter && curClassId !== promoClassFilter) return false;
    if (promoSearch.trim()) {
      const q = promoSearch.trim().toLowerCase();
      if (!s.name.toLowerCase().includes(q) && !s.studentId.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const handleQuickCreateNextYear = async () => {
    if (creatingNextYear) return;
    setCreatingNextYear(true);
    try {
      const yrName = String(suggestedNextYearNum);
      const { data } = await api.post('/api/academic-calendar/years/next', {
        name: yrName,
        startDate: `${yrName}-01-10`,
        endDate: `${yrName}-12-05`,
        periods: [
          { name: 'Term 1', startDate: `${yrName}-01-10`, endDate: `${yrName}-04-10`, periodNumber: 1 },
          { name: 'Term 2', startDate: `${yrName}-05-05`, endDate: `${yrName}-08-07`, periodNumber: 2 },
          { name: 'Term 3', startDate: `${yrName}-09-07`, endDate: `${yrName}-12-05`, periodNumber: 3 }
        ]
      });
      const createdId = data?.academicYear?.id || data?.year?.id || data?.id || '';
      showToast(`Academic Year ${yrName} created!`, 'success');
      if (createdId) setToYearId(createdId);
      await loadData();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || `Failed to create ${suggestedNextYearNum} academic year`, 'error');
    } finally {
      setCreatingNextYear(false);
    }
  };

  const [lifecycleConfirm, setLifecycleConfirm] = useState<
    | { type: 'promote'; payloadDecisions: Array<{ studentId: string; action: string; toClassId: string }> }
    | { type: 'graduate'; className: string }
    | null
  >(null);

  const handleBulkPromote = () => {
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
    setLifecycleConfirm({ type: 'promote', payloadDecisions });
  };

  const handleGraduateClass = (e: React.FormEvent) => {
    e.preventDefault();
    if (!gradClassId || busy) return;
    const cls = classes.find(c => c.id === gradClassId);
    setLifecycleConfirm({ type: 'graduate', className: cls?.name || 'selected class' });
  };

  const executeLifecycleConfirm = async (reason?: string) => {
    if (!lifecycleConfirm || busy) return;
    setBusy(true);
    try {
      if (lifecycleConfirm.type === 'promote') {
        const { data } = await api.post('/api/student-lifecycle/promote-bulk', {
          fromYearId,
          toYearId,
          decisions: lifecycleConfirm.payloadDecisions,
          closeOldYear: true,
          reason
        });
        showToast(`Promotion complete. Promoted: ${data.summary.promoted}, Repeated: ${data.summary.repeated}`, 'success');
      } else {
        const { data } = await api.post('/api/student-lifecycle/graduate', {
          classId: gradClassId,
          graduationYear: gradYear,
          reason
        });
        showToast(`Graduated ${data.graduatedCount} student(s) to Alumni.`, 'success');
        setGradClassId('');
      }
      setLifecycleConfirm(null);
      loadData();
    } catch (err: unknown) {
      showToast(
        getFriendlyApiError(
          err,
          lifecycleConfirm.type === 'promote' ? 'Bulk promotion blocked.' : 'Graduation failed.'
        ),
        'error'
      );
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
          { id: 'graduate', label: 'Graduate to Alumni' }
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
          <div style={{ position: 'relative' }}>
            <label style={{ fontSize: '0.8rem', fontWeight: 700, display: 'block', marginBottom: 4 }}>Select Student *</label>
            {selectedTransferStudent ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '9px 12px', borderRadius: 8, border: '1.5px solid #2563eb', background: '#eff6ff' }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a' }}>{selectedTransferStudent.name}</div>
                  <div style={{ fontSize: '0.74rem', color: '#475569' }}>
                    {selectedTransferStudent.studentId} &bull; Current Class: <strong>{selectedTransferEnr?.schoolClass?.name || selectedTransferStudent.class?.name || 'Unassigned'}</strong>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTransferForm(f => ({ ...f, studentId: '', toClassId: '' }));
                    setStudentSearch('');
                    setStudentDropdownOpen(true);
                  }}
                  style={{ border: 'none', background: '#dbeafe', color: '#1e40af', borderRadius: 6, padding: '4px 9px', fontSize: '0.75rem', fontWeight: 800, cursor: 'pointer' }}
                >
                  Change
                </button>
              </div>
            ) : (
              <>
                <input
                  type="text"
                  className="portal-input"
                  placeholder="Type student name, admission no., or class to search..."
                  value={studentSearch}
                  onFocus={() => setStudentDropdownOpen(true)}
                  onBlur={() => setTimeout(() => setStudentDropdownOpen(false), 180)}
                  onChange={e => {
                    setStudentSearch(e.target.value);
                    setStudentDropdownOpen(true);
                  }}
                />
                {studentDropdownOpen && (
                  <div style={{
                    position: 'absolute',
                    top: '100%',
                    left: 0,
                    right: 0,
                    zIndex: 30,
                    marginTop: 4,
                    background: '#fff',
                    border: '1px solid #cbd5e1',
                    borderRadius: 10,
                    boxShadow: '0 12px 30px rgba(15, 23, 42, 0.14)',
                    maxHeight: 240,
                    overflowY: 'auto'
                  }}>
                    {filteredTransferStudents.length === 0 ? (
                      <div style={{ padding: '12px 14px', fontSize: '0.82rem', color: '#64748b' }}>
                        No matching students found.
                      </div>
                    ) : (
                      filteredTransferStudents.slice(0, 25).map(s => {
                        const enr = s.enrolments.find(e => e.status === 'Active');
                        const clsName = enr?.schoolClass?.name || s.class?.name || 'Unassigned';
                        return (
                          <div
                            key={s.id}
                            onMouseDown={() => {
                              setTransferForm(f => ({ ...f, studentId: s.id, toClassId: '' }));
                              setStudentSearch('');
                              setStudentDropdownOpen(false);
                            }}
                            style={{
                              padding: '9px 14px',
                              cursor: 'pointer',
                              borderBottom: '1px solid #f1f5f9',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: 8
                            }}
                          >
                            <div>
                              <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#0f172a' }}>{s.name}</div>
                              <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{s.studentId}</div>
                            </div>
                            <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: '#f1f5f9', color: '#334155' }}>
                              {clsName}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </>
            )}
          </div>
          <div>
            <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Destination Class (Same Year &amp; Program) *</label>
            <select required className="portal-input" value={transferForm.toClassId} onChange={e => setTransferForm(f => ({ ...f, toClassId: e.target.value }))}>
              <option value="">-- Choose class --</option>
              {eligibleTransferClasses.map(c => <option key={c.id} value={c.id}>{c.name}{c.programId ? ` (${c.programId})` : ''}</option>)}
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
          <button type="submit" disabled={busy || !transferForm.studentId || !transferForm.toClassId} className="portal-btn-primary" style={{ padding: '10px 18px', borderRadius: 10 }}>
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
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <select className="portal-input" value={toYearId} onChange={e => setToYearId(e.target.value)}>
                  <option value="">-- Select Next Year --</option>
                  {nextYearOptions.map(y => <option key={y.id} value={y.id}>{y.name} ({y.status})</option>)}
                </select>
                {nextYearOptions.length === 0 && (
                  <button
                    type="button"
                    disabled={creatingNextYear}
                    onClick={handleQuickCreateNextYear}
                    style={{
                      padding: '9px 14px',
                      borderRadius: 8,
                      border: '1px solid #2563eb',
                      background: '#eff6ff',
                      color: '#1d4ed8',
                      fontWeight: 800,
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {creatingNextYear ? 'Creating...' : `+ Create ${suggestedNextYearNum} Year`}
                  </button>
                )}
              </div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700 }}>Filter Class</label>
              <select className="portal-input" value={promoClassFilter} onChange={e => { setPromoClassFilter(e.target.value); setPromoPage(1); }}>
                <option value="">All Classes</option>
                {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700 }}>Search Student</label>
              <input
                type="text"
                className="portal-input"
                placeholder="Name or ID..."
                value={promoSearch}
                onChange={e => { setPromoSearch(e.target.value); setPromoPage(1); }}
                style={{ width: 170 }}
              />
            </div>
            <button type="button" disabled={busy || !toYearId} onClick={handleBulkPromote} className="portal-btn-primary" style={{ padding: '9px 16px', borderRadius: 10 }}>
              {busy ? 'Promoting...' : `Run Bulk Promotion (${promoCandidates.length})`}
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
              {promoCandidates
                .slice((promoPage - 1) * promoPageSize, promoPage * promoPageSize)
                .map(s => {
                  const cur = s.enrolments.find(e => e.status === 'Active' && (!fromYearId || e.academicYearId === fromYearId));
                  const d = decisions[s.id] || { action: 'Promote', toClassId: toYearClasses[0]?.id || '' };
                  return (
                    <tr key={s.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: 10, fontWeight: 700 }}>{s.name} ({s.studentId})</td>
                      <td style={{ padding: 10 }}>{cur?.schoolClass?.name || s.class?.name || '—'}</td>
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

          <Pagination
            currentPage={promoPage}
            totalItems={promoCandidates.length}
            pageSize={promoPageSize}
            onPageChange={setPromoPage}
            onPageSizeChange={size => { setPromoPageSize(size); setPromoPage(1); }}
            pageSizeOptions={[10, 15, 25, 50, 100]}
            itemLabel="students"
          />
        </div>
      ) : (
        <form onSubmit={handleGraduateClass} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 20, maxWidth: 520, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800 }}>Bulk Graduate Class to Alumni</h3>
          <div>
            <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Select Graduating Class (e.g. Form 6) *</label>
            <select required className="portal-input" value={gradClassId} onChange={e => setGradClassId(e.target.value)}>
              <option value="">-- Choose class --</option>
              {classes.map(c => <option key={c.id} value={c.id}>{c.name}{c.academicYear?.name ? ` (${c.academicYear.name})` : ''}</option>)}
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
      )}

      <ConfirmDialog
        isOpen={Boolean(lifecycleConfirm)}
        onClose={() => setLifecycleConfirm(null)}
        onConfirm={executeLifecycleConfirm}
        title={
          lifecycleConfirm?.type === 'promote'
            ? 'Run atomic academic year promotion'
            : 'Graduate class to Alumni'
        }
        recordName={
          lifecycleConfirm?.type === 'promote'
            ? `${lifecycleConfirm.payloadDecisions.length} active student(s)`
            : lifecycleConfirm
              ? `${lifecycleConfirm.className} (${gradYear})`
              : ''
        }
        consequence={
          lifecycleConfirm?.type === 'promote'
            ? 'Promotes or repeats all listed students into the target year and permanently locks prior academic year results.'
            : 'Deactivates all student logins in this class, transitions records to Alumni, and queues Alumni portal invitations.'
        }
        confirmLabel={
          lifecycleConfirm?.type === 'promote' ? 'Run promotion' : 'Graduate class'
        }
        variant="danger"
        requireReason
        reasonLabel="Audit reason / approval reference"
        reasonPlaceholder="e.g. Approved at End-of-Year Academic Board meeting..."
        loading={busy}
      />
    </div>
  );
}

