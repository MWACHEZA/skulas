import React, { useState, useEffect, useCallback } from 'react';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';

interface PeriodDraft {
  id?: string;
  name: string;
  periodType: string;
  periodNumber: number;
  startDate: string;
  endDate: string;
  status?: string;
  isCurrent?: boolean;
}

interface CalendarTemplate {
  id: string;
  name: string;
  description: string;
  schoolTypes: string[];
  defaultBillingModel: string;
  defaultPromotionModel: string;
  yearName: string;
  yearStart: string;
  yearEnd: string;
  periods: PeriodDraft[];
}

interface YearRecord {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: string;
  isCurrent: boolean;
  periods: PeriodDraft[];
}

const SCHOOL_TYPES = [
  'ECD',
  'Primary',
  'Secondary',
  'Combined',
  'Tertiary College',
  'Tertiary University',
  'Short Courses'
];

const ONBOARDING_STEPS = [
  '1. School Profile',
  '2. Academic Calendar & Billing',
  '3. First Class / Program',
  '4. First Teacher',
  '5. First Student',
  '6. Done'
];

function calcDays(start: string, end: string): number {
  if (!start || !end) return 0;
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  if (isNaN(s) || isNaN(e) || e < s) return 0;
  return Math.round((e - s) / (24 * 60 * 60 * 1000)) + 1;
}

function toInputDate(val?: string | null): string {
  if (!val) return '';
  return String(val).slice(0, 10);
}

export default function AcademicCalendarPage() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [templates, setTemplates] = useState<CalendarTemplate[]>([]);
  const [years, setYears] = useState<YearRecord[]>([]);
  const [calendarCompleted, setCalendarCompleted] = useState(false);
  const [hasStudents, setHasStudents] = useState(false);
  const [mode, setMode] = useState<'setup' | 'manage'>('setup');

  // Setup / Next-Year Form
  const [schoolType, setSchoolType] = useState('Secondary');
  const [selectedTemplateId, setSelectedTemplateId] = useState('zim_govt_3_terms');
  const [yearName, setYearName] = useState('2026');
  const [yearStart, setYearStart] = useState('2026-01-13');
  const [yearEnd, setYearEnd] = useState('2026-12-05');
  const [copyForNextYear, setCopyForNextYear] = useState(true);
  const [periods, setPeriods] = useState<PeriodDraft[]>([
    { name: 'Term 1', periodType: 'Term', periodNumber: 1, startDate: '2026-01-13', endDate: '2026-04-09' },
    { name: 'Term 2', periodType: 'Term', periodNumber: 2, startDate: '2026-05-12', endDate: '2026-08-07' },
    { name: 'Term 3', periodType: 'Term', periodNumber: 3, startDate: '2026-09-08', endDate: '2026-12-05' }
  ]);
  const [billingModel, setBillingModel] = useState('Per Term/Semester');
  const [monthlyInstallments, setMonthlyInstallments] = useState(10);
  const [chargeRepeatModulesOnly, setChargeRepeatModulesOnly] = useState(false);
  const [promotionModel, setPromotionModel] = useState('Per Year');

  // Next Year Modal
  const [showNextYearModal, setShowNextYearModal] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [tplRes, curRes] = await Promise.all([
        api.get('/api/academic-calendar/templates'),
        api.get('/api/academic-calendar/current')
      ]);
      setTemplates(tplRes.data?.templates || []);
      const cur = curRes.data;
      setYears(cur?.years || []);
      setCalendarCompleted(Boolean(cur?.calendarCompleted));
      setHasStudents(Boolean(cur?.hasStudents));
      if (cur?.school?.schoolType) setSchoolType(cur.school.schoolType);
      if (cur?.setting?.billingModel) setBillingModel(cur.setting.billingModel);
      if (cur?.setting?.promotionModel) setPromotionModel(cur.setting.promotionModel);
      if (cur?.setting?.monthlyInstallments) setMonthlyInstallments(cur.setting.monthlyInstallments);
      if (cur?.calendarCompleted) setMode('manage');
    } catch {
      showToast('Failed to load academic calendar', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const applyTemplate = (tpl: CalendarTemplate) => {
    setSelectedTemplateId(tpl.id);
    setYearName(tpl.yearName);
    setYearStart(tpl.yearStart);
    setYearEnd(tpl.yearEnd);
    setPeriods(tpl.periods.map(p => ({ ...p })));
    if (!hasStudents) {
      setBillingModel(tpl.defaultBillingModel);
      setPromotionModel(tpl.defaultPromotionModel);
    }
  };

  const handleSchoolTypeSelect = (st: string) => {
    setSchoolType(st);
    const matching = templates.filter(t => t.schoolTypes.includes(st));
    if (matching.length > 0) {
      applyTemplate(matching[0]);
    }
    if (!hasStudents) {
      if (st.includes('Tertiary')) setPromotionModel('Per Period');
      else if (st === 'Short Courses') setPromotionModel('Per Module');
      else setPromotionModel('Per Year');
    }
  };

  const handleSaveCalendar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await api.post('/api/academic-calendar/setup', {
        schoolType,
        calendarTemplate: selectedTemplateId,
        yearName,
        startDate: yearStart,
        endDate: yearEnd,
        copyForNextYear,
        periods,
        billingModel,
        promotionModel,
        monthlyInstallments,
        chargeRepeatModulesOnly
      });
      showToast('Academic Calendar saved! Period 1 is now Active.', 'success');
      await loadData();
      setMode('manage');
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Validation failed — check period dates.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateNextYear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await api.post('/api/academic-calendar/years/next', {
        name: yearName,
        startDate: yearStart,
        endDate: yearEnd,
        periods
      });
      showToast(`Academic Year ${yearName} created!`, 'success');
      setShowNextYearModal(false);
      loadData();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to create next academic year', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdatePeriod = async (p: PeriodDraft) => {
    if (!p.id) return;
    try {
      await api.put(`/api/academic-calendar/periods/${p.id}`, {
        name: p.name,
        startDate: toInputDate(p.startDate),
        endDate: toInputDate(p.endDate)
      });
      showToast(`Updated ${p.name}`, 'success');
      loadData();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to update period', 'error');
    }
  };

  const openNextYearWizard = () => {
    const cur = years.find(y => y.isCurrent) || years[0];
    if (cur) {
      const nextNum = /^\d{4}$/.test(cur.name) ? String(Number(cur.name) + 1) : `${cur.name} Next`;
      const shiftYear = (iso: string) => {
        const d = new Date(iso);
        d.setFullYear(d.getFullYear() + 1);
        return d.toISOString().slice(0, 10);
      };
      setYearName(nextNum);
      setYearStart(shiftYear(cur.startDate));
      setYearEnd(shiftYear(cur.endDate));
      setPeriods(cur.periods.map((p, idx) => ({
        name: p.name,
        periodType: p.periodType,
        periodNumber: idx + 1,
        startDate: shiftYear(p.startDate),
        endDate: shiftYear(p.endDate)
      })));
    }
    setShowNextYearModal(true);
  };

  const visibleTemplates = templates.filter(t => t.schoolTypes.includes(schoolType));

  if (loading) return <div style={{ padding: 40, textAlign: 'center', color: '#64748b' }}>Loading Academic Calendar...</div>;

  return (
    <div style={{ maxWidth: 1080, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Onboarding Progress Bar when setting up */}
      {!calendarCompleted && (
        <div style={{ background: '#0f172a', color: '#fff', borderRadius: 16, padding: '16px 20px' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10 }}>
            School Onboarding — Step 2 of 6 (Required Before Adding Classes, Fees or Students)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
            {ONBOARDING_STEPS.map((label, idx) => (
              <div key={label} style={{ padding: '7px 10px', borderRadius: 8, fontSize: '0.76rem', fontWeight: 700, background: idx === 1 ? '#2563eb' : idx === 0 ? '#059669' : 'rgba(255,255,255,0.08)', color: '#fff' }}>
                {label}
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 900, color: '#0f172a' }}>Flexible Academic Calendar</h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: '#64748b' }}>
            Define your school&apos;s academic year, terms/semesters, billing model, and promotion model.
          </p>
        </div>
        {calendarCompleted && (
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={openNextYearWizard} className="portal-btn-primary" style={{ padding: '9px 16px', borderRadius: 10 }}>
              + Create Next Academic Year
            </button>
            <button type="button" onClick={() => setMode(mode === 'manage' ? 'setup' : 'manage')} className="portal-btn-secondary" style={{ padding: '9px 14px', borderRadius: 10 }}>
              {mode === 'manage' ? 'Re-run Calendar Setup' : 'Back to Calendar View'}
            </button>
          </div>
        )}
      </div>

      {hasStudents && (
        <div style={{ background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', padding: '10px 14px', borderRadius: 10, fontSize: '0.83rem', fontWeight: 600 }}>
          <i className="fas fa-lock" style={{ marginRight: 8 }}></i>
          Your school already has enrolled students — <strong>Billing Model ({billingModel})</strong> and <strong>Promotion Model ({promotionModel})</strong> are locked and require Super Admin approval to change.
        </div>
      )}

      {mode === 'manage' && years.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {years.map(yr => (
            <div key={yr.id} style={{ background: '#fff', border: yr.isCurrent ? '2px solid #2563eb' : '1px solid #e2e8f0', borderRadius: 16, padding: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}>
                    Academic Year {yr.name}
                    {yr.isCurrent && <span style={{ marginLeft: 10, fontSize: '0.72rem', background: '#2563eb', color: '#fff', padding: '2px 8px', borderRadius: 999 }}>CURRENT</span>}
                  </h3>
                  <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: 2 }}>
                    {toInputDate(yr.startDate)} to {toInputDate(yr.endDate)} &bull; Status: <strong>{yr.status}</strong>
                  </div>
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table className="portal-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                      <th style={{ padding: 10, textAlign: 'left' }}>Period Name</th>
                      <th style={{ padding: 10, textAlign: 'left' }}>Type</th>
                      <th style={{ padding: 10, textAlign: 'left' }}>Start Date</th>
                      <th style={{ padding: 10, textAlign: 'left' }}>End Date</th>
                      <th style={{ padding: 10, textAlign: 'left' }}>Days</th>
                      <th style={{ padding: 10, textAlign: 'left' }}>Status</th>
                      <th style={{ padding: 10, textAlign: 'left' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {yr.periods.map(p => {
                      const isClosed = p.status === 'Closed' || yr.status === 'Closed';
                      return (
                        <tr key={p.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: 10, fontWeight: 700 }}>{p.name}</td>
                          <td style={{ padding: 10 }}>{p.periodType}</td>
                          <td style={{ padding: 10 }}>
                            <input
                              type="date"
                              disabled={isClosed}
                              className="portal-input"
                              defaultValue={toInputDate(p.startDate)}
                              onChange={e => { p.startDate = e.target.value; }}
                              style={{ padding: '4px 8px', fontSize: '0.8rem' }}
                            />
                          </td>
                          <td style={{ padding: 10 }}>
                            <input
                              type="date"
                              disabled={isClosed}
                              className="portal-input"
                              defaultValue={toInputDate(p.endDate)}
                              onChange={e => { p.endDate = e.target.value; }}
                              style={{ padding: '4px 8px', fontSize: '0.8rem' }}
                            />
                          </td>
                          <td style={{ padding: 10 }}>{calcDays(toInputDate(p.startDate), toInputDate(p.endDate))}d</td>
                          <td style={{ padding: 10, fontWeight: 700, color: p.status === 'Active' ? '#059669' : isClosed ? '#64748b' : '#2563eb' }}>{p.status}</td>
                          <td style={{ padding: 10 }}>
                            {isClosed ? (
                              <span style={{ fontSize: '0.76rem', color: '#94a3b8' }}>Locked</span>
                            ) : (
                              <button type="button" onClick={() => handleUpdatePeriod(p)} className="portal-btn-secondary" style={{ padding: '4px 10px', fontSize: '0.76rem' }}>
                                Save Dates
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <form onSubmit={handleSaveCalendar} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* 1. School Type */}
          <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 16, padding: 20 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '1rem', fontWeight: 800 }}>1. School Type</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
              {SCHOOL_TYPES.map(st => (
                <button
                  key={st}
                  type="button"
                  onClick={() => handleSchoolTypeSelect(st)}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: schoolType === st ? '2px solid #2563eb' : '1px solid #e2e8f0',
                    background: schoolType === st ? '#eff6ff' : '#fff',
                    color: schoolType === st ? '#1d4ed8' : '#334155',
                    fontWeight: 700,
                    fontSize: '0.82rem',
                    cursor: 'pointer'
                  }}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Choose Template */}
          <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 16, padding: 20 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '1rem', fontWeight: 800 }}>2. Choose Calendar Template</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              {(visibleTemplates.length > 0 ? visibleTemplates : templates).map(tpl => (
                <div
                  key={tpl.id}
                  onClick={() => applyTemplate(tpl)}
                  style={{
                    cursor: 'pointer',
                    padding: 14,
                    borderRadius: 12,
                    border: selectedTemplateId === tpl.id ? '2px solid #2563eb' : '1px solid #e2e8f0',
                    background: selectedTemplateId === tpl.id ? '#eff6ff' : '#fff'
                  }}
                >
                  <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#0f172a' }}>{tpl.name}</div>
                  <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 4 }}>{tpl.description}</div>
                </div>
              ))}
            </div>
          </div>

          {/* 3 & 4. Academic Year + Periods Table */}
          <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 16, padding: 20 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '1rem', fontWeight: 800 }}>3. Academic Year &amp; 4. Periods</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 14 }}>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Year Name *</label>
                <input required className="portal-input" value={yearName} onChange={e => setYearName(e.target.value)} placeholder="2026 or 2026/2027" />
              </div>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Year Start Date *</label>
                <input required type="date" className="portal-input" value={yearStart} onChange={e => setYearStart(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Year End Date *</label>
                <input required type="date" className="portal-input" value={yearEnd} onChange={e => setYearEnd(e.target.value)} />
              </div>
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '0.84rem', fontWeight: 600, marginBottom: 16 }}>
              <input type="checkbox" checked={copyForNextYear} onChange={e => setCopyForNextYear(e.target.checked)} />
              Copy this calendar structure for next year
            </label>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {periods.map((p, idx) => (
                <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr 1fr 60px auto', gap: 8, alignItems: 'center' }}>
                  <input required className="portal-input" value={p.name} onChange={e => setPeriods(prev => prev.map((x, i) => i === idx ? { ...x, name: e.target.value } : x))} placeholder="Period name" />
                  <select className="portal-input" value={p.periodType} onChange={e => setPeriods(prev => prev.map((x, i) => i === idx ? { ...x, periodType: e.target.value } : x))}>
                    <option value="Term">Term</option>
                    <option value="Semester">Semester</option>
                    <option value="Trimester">Trimester</option>
                    <option value="Winter School">Winter School</option>
                    <option value="Course">Course</option>
                  </select>
                  <input required type="date" className="portal-input" value={p.startDate} onChange={e => setPeriods(prev => prev.map((x, i) => i === idx ? { ...x, startDate: e.target.value } : x))} />
                  <input required type="date" className="portal-input" value={p.endDate} onChange={e => setPeriods(prev => prev.map((x, i) => i === idx ? { ...x, endDate: e.target.value } : x))} />
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#475569' }}>{calcDays(p.startDate, p.endDate)}d</span>
                  <button
                    type="button"
                    disabled={periods.length <= 1}
                    onClick={() => setPeriods(prev => prev.filter((_, i) => i !== idx))}
                    className="portal-btn-secondary"
                    style={{ padding: '6px 10px', color: '#dc2626' }}
                    title="Remove period"
                  >
                    <i className="fas fa-trash"></i>
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPeriods(prev => [...prev, { name: `Period ${prev.length + 1}`, periodType: 'Term', periodNumber: prev.length + 1, startDate: '', endDate: '' }])}
              className="portal-btn-secondary"
              style={{ marginTop: 10, padding: '7px 14px', fontSize: '0.82rem' }}
            >
              + Add Period
            </button>
          </div>

          {/* 5 & 6. Billing Model & Promotion Model */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 16, padding: 20 }}>
              <h3 style={{ margin: '0 0 10px', fontSize: '1rem', fontWeight: 800 }}>5. Billing Model</h3>
              {['Per Term/Semester', 'Per Month', 'Per Year', 'Per Module/Course', 'Mixed'].map(bm => (
                <label key={bm} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', fontSize: '0.86rem', cursor: hasStudents ? 'not-allowed' : 'pointer' }}>
                  <input type="radio" disabled={hasStudents} name="billingModel" checked={billingModel === bm} onChange={() => setBillingModel(bm)} />
                  <span>{bm}{bm === 'Per Term/Semester' ? ' (Recommended)' : ''}</span>
                </label>
              ))}
              {billingModel === 'Per Month' && (
                <div style={{ marginTop: 10, background: '#f8fafc', padding: 10, borderRadius: 10, fontSize: '0.8rem' }}>
                  <label style={{ fontWeight: 700 }}>Months per year: </label>
                  <select disabled={hasStudents} value={monthlyInstallments} onChange={e => setMonthlyInstallments(Number(e.target.value))}>
                    <option value={9}>9 months</option>
                    <option value={10}>10 months</option>
                    <option value={12}>12 months</option>
                  </select>
                  <div style={{ color: '#64748b', marginTop: 4 }}>Example: Term fee $200 = 3 monthly invoices of $66.67</div>
                </div>
              )}
              {billingModel === 'Per Module/Course' && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: '0.8rem' }}>
                  <input type="checkbox" disabled={hasStudents} checked={chargeRepeatModulesOnly} onChange={e => setChargeRepeatModulesOnly(e.target.checked)} />
                  Charge repeat modules only
                </label>
              )}
            </div>

            <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 16, padding: 20 }}>
              <h3 style={{ margin: '0 0 10px', fontSize: '1rem', fontWeight: 800 }}>6. Promotion Model</h3>
              {[
                { id: 'Per Year', desc: 'Primary / Secondary default (e.g. Form 1 → Form 2)' },
                { id: 'Per Period', desc: 'Tertiary semester / trimester progression' },
                { id: 'Per Module', desc: 'Tertiary module-based progression (repeat failed modules only)' }
              ].map(pm => (
                <label key={pm.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '7px 0', fontSize: '0.86rem', cursor: hasStudents ? 'not-allowed' : 'pointer' }}>
                  <input type="radio" disabled={hasStudents} name="promotionModel" checked={promotionModel === pm.id} onChange={() => setPromotionModel(pm.id)} style={{ marginTop: 3 }} />
                  <div>
                    <strong>{pm.id}</strong>
                    <div style={{ fontSize: '0.76rem', color: '#64748b' }}>{pm.desc}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="submit" disabled={saving} className="portal-btn-primary" style={{ padding: '12px 24px', borderRadius: 12, fontWeight: 800 }}>
              {saving ? 'Saving Calendar...' : 'Save Calendar & Continue →'}
            </button>
          </div>
        </form>
      )}

      {/* Create Next Academic Year Modal */}
      {showNextYearModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 16 }}>
          <div style={{ background: '#fff', borderRadius: 16, maxWidth: 680, width: '100%', padding: 24, maxHeight: '90vh', overflowY: 'auto' }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '1.1rem', fontWeight: 800 }}>Create Next Academic Year</h3>
            <form onSubmit={handleCreateNextYear} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                <input required className="portal-input" value={yearName} onChange={e => setYearName(e.target.value)} placeholder="2027" />
                <input required type="date" className="portal-input" value={yearStart} onChange={e => setYearStart(e.target.value)} />
                <input required type="date" className="portal-input" value={yearEnd} onChange={e => setYearEnd(e.target.value)} />
              </div>
              {periods.map((p, idx) => (
                <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: 8 }}>
                  <input required className="portal-input" value={p.name} onChange={e => setPeriods(prev => prev.map((x, i) => i === idx ? { ...x, name: e.target.value } : x))} />
                  <input required type="date" className="portal-input" value={p.startDate} onChange={e => setPeriods(prev => prev.map((x, i) => i === idx ? { ...x, startDate: e.target.value } : x))} />
                  <input required type="date" className="portal-input" value={p.endDate} onChange={e => setPeriods(prev => prev.map((x, i) => i === idx ? { ...x, endDate: e.target.value } : x))} />
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                <button type="button" onClick={() => setShowNextYearModal(false)} className="portal-btn-secondary" style={{ padding: '8px 14px', borderRadius: 8 }}>Cancel</button>
                <button type="submit" disabled={saving} className="portal-btn-primary" style={{ padding: '8px 16px', borderRadius: 8 }}>
                  {saving ? 'Creating...' : 'Create Year'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

