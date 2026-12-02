import { useState, useEffect, useMemo } from 'react';
import ReportGeneratorWizard, { ACADEMIC_REPORT_CATEGORIES } from '../../../components/portals/shared/ReportGeneratorWizard';
import AdminDocumentTemplates from './DocumentTemplates';
import { useTerminology } from '../../../hooks/useTerminology';
import api from '../../../lib/api';

interface ClassSummary {
  id: string;
  name: string;
  level?: string;
  _count?: { students?: number };
}

interface StudentLight {
  id: string;
  gender?: string | null;
  classId?: string | null;
  class?: { id?: string; name?: string } | null;
}

const REPORT_ACCENTS: Record<string, { color: string; bg: string; badge: string }> = {
  TERMLY_REPORTS: { color: '#2563eb', bg: '#eff6ff', badge: 'PDF Cards + Publish' },
  BROADSHEET: { color: '#7c3aed', bg: '#f5f3ff', badge: 'Master Marksheet' },
  SUBJECT_ANALYSIS: { color: '#0891b2', bg: '#ecfeff', badge: 'Pass Rates & Variance' },
  MERIT_FAILURE: { color: '#d97706', bg: '#fffbeb', badge: 'Honor Roll & Support' },
  CA_SUMMARY: { color: '#059669', bg: '#ecfdf5', badge: 'Coursework & Tests' }
};

export default function AdminReports() {
  const { t, isTertiary } = useTerminology();
  const [activeTab, setActiveTab] = useState<'studio' | 'designer' | 'insights'>('studio');
  const [selectedReportType, setSelectedReportType] = useState<string>('TERMLY_REPORTS');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [loadingMeta, setLoadingMeta] = useState(true);

  const [dashStats, setDashStats] = useState<{
    totalStudents?: number;
    totalTeachers?: number;
    pendingApplications?: number;
  } | null>(null);
  const [classes, setClasses] = useState<ClassSummary[]>([]);
  const [subjectCount, setSubjectCount] = useState<number>(0);
  const [students, setStudents] = useState<StudentLight[]>([]);

  useEffect(() => {
    let active = true;
    const loadMeta = async () => {
      setLoadingMeta(true);
      try {
        const [dashRes, classesRes, subjectsRes, studentsRes] = await Promise.allSettled([
          api.get('/api/dashboard/admin'),
          api.get('/api/classes'),
          api.get('/api/subjects'),
          api.get('/api/students?limit=500')
        ]);
        if (!active) return;

        if (dashRes.status === 'fulfilled') {
          setDashStats(dashRes.value.data?.stats || null);
        }
        if (classesRes.status === 'fulfilled') {
          const raw = classesRes.value.data;
          setClasses(Array.isArray(raw) ? raw : (raw?.classes || []));
        }
        if (subjectsRes.status === 'fulfilled') {
          const raw = subjectsRes.value.data;
          const list = Array.isArray(raw) ? raw : (raw?.subjects || []);
          setSubjectCount(list.length);
        }
        if (studentsRes.status === 'fulfilled') {
          const raw = studentsRes.value.data;
          setStudents(Array.isArray(raw) ? raw : (raw?.students || []));
        }
      } finally {
        if (active) setLoadingMeta(false);
      }
    };
    loadMeta();
    return () => { active = false; };
  }, []);

  // Compute real gender & class distribution from live student records
  const liveInsights = useMemo(() => {
    const total = students.length;
    let male = 0;
    let female = 0;
    let other = 0;
    const byClass = new Map<string, { name: string; count: number }>();

    for (const s of students) {
      const g = String(s.gender || '').trim().toLowerCase();
      if (g === 'male' || g === 'm') male++;
      else if (g === 'female' || g === 'f') female++;
      else other++;

      const clsName = s.class?.name || 'Unassigned';
      const key = s.classId || clsName;
      const existing = byClass.get(key);
      if (existing) existing.count++;
      else byClass.set(key, { name: clsName, count: 1 });
    }

    const classBreakdown = Array.from(byClass.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
    const maxClassCount = Math.max(1, ...classBreakdown.map(c => c.count));

    return {
      total,
      male,
      female,
      other,
      malePct: total > 0 ? Math.round((male / total) * 100) : 0,
      femalePct: total > 0 ? Math.round((female / total) * 100) : 0,
      otherPct: total > 0 ? Math.max(0, 100 - Math.round((male / total) * 100) - Math.round((female / total) * 100)) : 0,
      classBreakdown,
      maxClassCount
    };
  }, [students]);

  const categories = useMemo(() => {
    if (!isTertiary) return ACADEMIC_REPORT_CATEGORIES;
    return ACADEMIC_REPORT_CATEGORIES.map(c =>
      c.id === 'TERMLY_REPORTS'
        ? { ...c, label: 'Academic Transcripts', description: 'Official semester transcripts with module grades, GPA, and remarks' }
        : c
    );
  }, [isTertiary]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Executive Command Banner */}
      <div
        style={{
          background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 65%, #0c4a6e 100%)',
          borderRadius: 18,
          padding: '22px 26px',
          color: '#ffffff',
          boxShadow: '0 12px 28px -8px rgba(15, 23, 42, 0.35)'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '3px 10px',
                borderRadius: 999,
                fontSize: '0.7rem',
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.07em',
                background: 'rgba(56, 189, 248, 0.18)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                color: '#7dd3fc',
                marginBottom: 8
              }}
            >
              <i className="fas fa-award" /> Academic Reporting Command Center
            </span>
            <h2 style={{ margin: '0 0 4px', fontSize: '1.45rem', fontWeight: 800, color: '#f8fafc', letterSpacing: '-0.02em' }}>
              {isTertiary ? 'Transcripts, Broadsheets & Academic Analytics' : 'Report Cards, Broadsheets & Academic Insights'}
            </h2>
            <p style={{ margin: 0, fontSize: '0.86rem', color: '#cbd5e1' }}>
              Pick a report type, filter by class or term, preview live PDFs, and publish directly to Parent &amp; Student Portals.
            </p>
          </div>

          {/* Live Compact KPI Pills */}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {[
              { label: t('students'), value: dashStats?.totalStudents ?? students.length, icon: 'fa-user-graduate', accent: '#38bdf8' },
              { label: 'Classes', value: classes.length, icon: 'fa-chalkboard', accent: '#a78bfa' },
              { label: 'Subjects', value: subjectCount, icon: 'fa-book-open', accent: '#34d399' },
              { label: 'Educators', value: dashStats?.totalTeachers ?? '—', icon: 'fa-chalkboard-teacher', accent: '#fbbf24' }
            ].map(kpi => (
              <div
                key={kpi.label}
                style={{
                  background: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  borderRadius: 12,
                  padding: '8px 14px',
                  minWidth: 96
                }}
              >
                <div style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: 700, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <i className={`fas ${kpi.icon}`} style={{ color: kpi.accent }} /> {kpi.label}
                </div>
                <div style={{ fontSize: '1.2rem', fontWeight: 900, color: '#ffffff', marginTop: 2 }}>
                  {loadingMeta && kpi.value === 0 ? '…' : kpi.value}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Sub-Mode Switcher */}
        <div style={{ display: 'flex', gap: 8, marginTop: 18, flexWrap: 'wrap' }}>
          {[
            { id: 'studio', label: 'Report Studio', icon: 'fas fa-magic' },
            { id: 'designer', label: 'Card Template Designer', icon: 'fas fa-palette' },
            { id: 'insights', label: 'Live Academic Insights', icon: 'fas fa-chart-bar' }
          ].map(tab => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as 'studio' | 'designer' | 'insights')}
                style={{
                  padding: '8px 16px',
                  borderRadius: 10,
                  border: active ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.16)',
                  background: active ? '#0284c7' : 'rgba(255,255,255,0.06)',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  transition: 'all 0.15s ease'
                }}
              >
                <i className={tab.icon} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* MODE 1: UNIFIED REPORT STUDIO */}
      {activeTab === 'studio' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Full-Width 5-Card Report Type Selector */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
            {categories.map(cat => {
              const accent = REPORT_ACCENTS[cat.id] || { color: '#2563eb', bg: '#eff6ff', badge: 'Academic Report' };
              const isSelected = selectedReportType === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedReportType(cat.id)}
                  style={{
                    textAlign: 'left',
                    padding: '16px 18px',
                    borderRadius: 14,
                    cursor: 'pointer',
                    background: isSelected ? accent.bg : '#ffffff',
                    border: isSelected ? `2px solid ${accent.color}` : '1px solid #e2e8f0',
                    boxShadow: isSelected ? `0 8px 20px -6px ${accent.color}33` : '0 1px 3px rgba(15,23,42,0.04)',
                    transition: 'all 0.15s ease',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 10
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                    <div
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 10,
                        background: isSelected ? accent.color : `${accent.color}18`,
                        color: isSelected ? '#ffffff' : accent.color,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '1rem'
                      }}
                    >
                      <i className={`fas ${cat.icon}`} />
                    </div>
                    <span
                      style={{
                        fontSize: '0.68rem',
                        fontWeight: 800,
                        color: accent.color,
                        background: isSelected ? '#ffffff' : `${accent.color}14`,
                        padding: '3px 8px',
                        borderRadius: 999
                      }}
                    >
                      {accent.badge}
                    </span>
                  </div>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#0f172a', marginBottom: 4 }}>
                      {cat.label}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: '#64748b', lineHeight: 1.45 }}>
                      {cat.description}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Quick Class Filter Chips */}
          {classes.length > 0 && (
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 14,
                padding: '12px 16px',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap'
              }}
            >
              <span style={{ fontSize: '0.76rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', marginRight: 4 }}>
                <i className="fas fa-filter" style={{ marginRight: 6, color: '#2563eb' }} />
                Quick Class Jump:
              </span>
              <button
                type="button"
                onClick={() => setSelectedClassId('')}
                style={{
                  padding: '5px 12px',
                  borderRadius: 999,
                  border: selectedClassId === '' ? '1px solid #2563eb' : '1px solid #cbd5e1',
                  background: selectedClassId === '' ? '#2563eb' : '#f8fafc',
                  color: selectedClassId === '' ? '#ffffff' : '#334155',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                All Classes
              </button>
              {classes.slice(0, 14).map(cls => {
                const active = selectedClassId === cls.id;
                return (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => setSelectedClassId(cls.id)}
                    style={{
                      padding: '5px 12px',
                      borderRadius: 999,
                      border: active ? '1px solid #2563eb' : '1px solid #e2e8f0',
                      background: active ? '#eff6ff' : '#ffffff',
                      color: active ? '#1d4ed8' : '#475569',
                      fontSize: '0.78rem',
                      fontWeight: active ? 800 : 600,
                      cursor: 'pointer'
                    }}
                  >
                    {cls.name}
                  </button>
                );
              })}
            </div>
          )}

          {/* Single Unified Report Generator Wizard */}
          <ReportGeneratorWizard
            role="ADMIN"
            initialReportType={selectedReportType}
            initialClassId={selectedClassId}
            onReportTypeChange={setSelectedReportType}
          />
        </div>
      )}

      {/* MODE 2: CARD TEMPLATE DESIGNER */}
      {activeTab === 'designer' && <AdminDocumentTemplates />}

      {/* MODE 3: LIVE ACADEMIC INSIGHTS (100% REAL DATABASE METRICS) */}
      {activeTab === 'insights' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 20 }}>
          {/* Real Student Gender Breakdown */}
          <div className="portal-card" style={{ padding: 24, borderRadius: 16 }}>
            <h3 style={{ margin: '0 0 6px', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
              <i className="fas fa-venus-mars" style={{ color: '#2563eb' }} />
              Cohort Gender Distribution (Live)
            </h3>
            <p style={{ margin: '0 0 20px', fontSize: '0.8rem', color: '#64748b' }}>
              Calculated directly from {liveInsights.total} enrolled student records.
            </p>
            {[
              { label: 'Male', count: liveInsights.male, pct: liveInsights.malePct, color: '#2563eb' },
              { label: 'Female', count: liveInsights.female, pct: liveInsights.femalePct, color: '#ec4899' },
              ...(liveInsights.other > 0
                ? [{ label: 'Unspecified / Other', count: liveInsights.other, pct: liveInsights.otherPct, color: '#64748b' }]
                : [])
            ].map(g => (
              <div key={g.label} style={{ marginBottom: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: '0.86rem' }}>
                  <span style={{ fontWeight: 700, color: '#334155' }}>{g.label} ({g.count})</span>
                  <span style={{ fontWeight: 900, color: '#0f172a' }}>{g.pct}%</span>
                </div>
                <div style={{ background: '#f1f5f9', borderRadius: 999, height: 10, overflow: 'hidden' }}>
                  <div style={{ width: `${g.pct}%`, height: '100%', borderRadius: 999, background: g.color, transition: 'width 0.3s ease' }} />
                </div>
              </div>
            ))}
          </div>

          {/* Real Class Enrollment Distribution */}
          <div className="portal-card" style={{ padding: 24, borderRadius: 16 }}>
            <h3 style={{ margin: '0 0 6px', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
              <i className="fas fa-layer-group" style={{ color: '#059669' }} />
              Class Enrollment Breakdown (Live)
            </h3>
            <p style={{ margin: '0 0 20px', fontSize: '0.8rem', color: '#64748b' }}>
              Top classes by active student headcount.
            </p>
            {liveInsights.classBreakdown.length === 0 ? (
              <div style={{ color: '#64748b', fontSize: '0.86rem' }}>No enrolled students found yet.</div>
            ) : (
              liveInsights.classBreakdown.map(cls => (
                <div key={cls.name} style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                  <span style={{ width: 96, fontWeight: 700, fontSize: '0.82rem', color: '#334155', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {cls.name}
                  </span>
                  <div style={{ flex: 1, background: '#f1f5f9', borderRadius: 999, height: 10, overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${Math.round((cls.count / liveInsights.maxClassCount) * 100)}%`,
                        height: '100%',
                        borderRadius: 999,
                        background: 'linear-gradient(90deg, #059669, #10b981)'
                      }}
                    />
                  </div>
                  <span style={{ width: 38, textAlign: 'right', fontWeight: 900, fontSize: '0.84rem', color: '#0f172a' }}>
                    {cls.count}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
