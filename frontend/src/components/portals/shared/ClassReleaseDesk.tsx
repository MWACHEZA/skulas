import React, { useEffect, useState, useCallback } from 'react';
import { AxiosError } from 'axios';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import { useAcademicConfig } from '../../../hooks/useAcademicConfig';
import SkeletonLoader from '../../shared/SkeletonLoader';

interface ClassOption {
  id: string;
  name: string;
  isClassTeacher?: boolean;
}

const getErrorMessage = (err: unknown, fallback: string) => {
  if (err instanceof AxiosError) {
    return (err.response?.data as { error?: string } | undefined)?.error || fallback;
  }
  return fallback;
};

interface SubjectReleaseRow {
  subjectId: string;
  subjectName: string;
  subjectCode: string | null;
  subjectTeacherName: string;
  gradedCount: number;
  totalStudents: number;
  canToggleAsSubjectTeacher: boolean;
  canToggleAsClassTeacher: boolean;
  subjectTeacherReleased: boolean;
  classTeacherReleased: boolean;
  visibleToParents: boolean;
}

interface ReleaseStatusResponse {
  isTertiary: boolean;
  classId: string;
  className: string;
  classTeacherName: string;
  term: string;
  year: string;
  totalStudents: number;
  reportsReleased: boolean;
  releasedReportsCount: number;
  releasedAt: string | null;
  releasedByName: string | null;
  globalComment: string;
  classMarksVisibleToParents: boolean;
  permissions: {
    isAdmin: boolean;
    isClassTeacher: boolean;
  };
  subjects: SubjectReleaseRow[];
}

interface Props {
  fixedClassId?: string;
  initialTerm?: string;
  initialYear?: number | string;
}

export default function ClassReleaseDesk({ fixedClassId, initialTerm, initialYear }: Props) {
  const { showToast } = useToast();
  const {
    isTertiary,
    registeredTerms,
    activeTerm,
    activeYear,
    classLabel,
    subjectLabel,
    academicPeriodLabel
  } = useAcademicConfig();

  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [selectedClassId, setSelectedClassId] = useState(fixedClassId || '');
  const [term, setTerm] = useState(initialTerm ? String(initialTerm) : activeTerm || (isTertiary ? 'Semester 1' : 'Term 1'));
  const [year, setYear] = useState(String(initialYear || activeYear || new Date().getFullYear()));
  const [statusData, setStatusData] = useState<ReleaseStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [globalComment, setGlobalComment] = useState('');

  useEffect(() => {
    if (fixedClassId) setSelectedClassId(fixedClassId);
  }, [fixedClassId]);

  useEffect(() => {
    if (!initialTerm && activeTerm) setTerm(activeTerm);
  }, [activeTerm, initialTerm]);

  const loadClasses = useCallback(async () => {
    try {
      const res = await api.get<ClassOption[]>('/api/reports/classes');
      const list = Array.isArray(res.data) ? res.data : [];
      setClasses(list);
      if (!fixedClassId && list.length > 0) {
        const preferred = list.find((c) => c.isClassTeacher) || list[0];
        setSelectedClassId((prev) => prev || preferred.id);
      }
    } catch {
      showToast('Failed to fetch classes list', 'error');
    }
  }, [fixedClassId, showToast]);

  const fetchReleaseStatus = useCallback(async () => {
    if (!selectedClassId) return;
    setLoading(true);
    try {
      const res = await api.get<ReleaseStatusResponse>('/api/reports/release-status', {
        params: { classId: selectedClassId, term, year }
      });
      setStatusData(res.data);
      if (res.data?.globalComment) {
        setGlobalComment((prev) => prev || res.data.globalComment);
      }
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to load release controls'), 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedClassId, term, year, showToast]);

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  useEffect(() => {
    if (selectedClassId) {
      fetchReleaseStatus();
    } else {
      setStatusData(null);
    }
  }, [selectedClassId, fetchReleaseStatus]);

  const handleToggleSubjectRelease = async (
    subjectId: string,
    scope: 'SUBJECT_TEACHER' | 'CLASS_TEACHER' | 'TERTIARY_COURSE',
    released: boolean
  ) => {
    const key = `${subjectId}-${scope}`;
    setBusyKey(key);
    try {
      await api.post('/api/reports/release-marks', {
        classId: selectedClassId,
        subjectId,
        term,
        year,
        scope,
        released
      });
      showToast(
        released ? 'Marks made available successfully.' : 'Marks hidden from parent & student view.',
        'success'
      );
      await fetchReleaseStatus();
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to update marks visibility'), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleBulkClassMarksToggle = async (released: boolean) => {
    setBusyKey('CLASS_ALL');
    try {
      await api.post('/api/reports/release-marks', {
        classId: selectedClassId,
        term,
        year,
        scope: 'CLASS_ALL',
        released
      });
      showToast(
        released
          ? 'Class Teacher approval granted for all published subject marks!'
          : 'Parent marks visibility withheld for this class.',
        'success'
      );
      await fetchReleaseStatus();
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to update class marks visibility'), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleReleaseReports = async (released: boolean) => {
    setBusyKey('REPORTS_RELEASE');
    try {
      const res = await api.post<{ message?: string }>('/api/reports/release-class-reports', {
        classId: selectedClassId,
        term,
        year,
        released,
        publishParent: true,
        publishStudent: true,
        globalComment: globalComment.trim() || undefined
      });
      showToast(
        res.data?.message || (released ? 'Official reports released!' : 'Official reports withdrawn.'),
        'success'
      );
      await fetchReleaseStatus();
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to update official report release state'), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const effectiveIsTertiary = statusData ? statusData.isTertiary : isTertiary;
  const visibleCount = statusData?.subjects.filter(s => s.visibleToParents).length || 0;
  const currentYearNum = new Date().getFullYear();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Filter Controls */}
      <div
        className="portal-card"
        style={{
          padding: '18px 22px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 14,
          alignItems: 'flex-end',
          justifyContent: 'space-between'
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-end', flex: 1 }}>
          {!fixedClassId && (
            <div style={{ minWidth: 210, flex: '1 1 210px' }}>
              <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569', display: 'block', marginBottom: 4 }}>
                {classLabel}
              </label>
              <select
                className="portal-input"
                value={selectedClassId}
                onChange={e => setSelectedClassId(e.target.value)}
                style={{ width: '100%' }}
              >
                <option value="">-- Select {classLabel} --</option>
                {classes.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.isClassTeacher ? '(Class Teacher)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div style={{ minWidth: 140 }}>
            <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569', display: 'block', marginBottom: 4 }}>
              {academicPeriodLabel}
            </label>
            <select className="portal-input" value={term} onChange={e => setTerm(e.target.value)}>
              {registeredTerms.map(tOpt => (
                <option key={tOpt} value={tOpt}>
                  {tOpt}
                </option>
              ))}
            </select>
          </div>

          <div style={{ minWidth: 100 }}>
            <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569', display: 'block', marginBottom: 4 }}>
              Year
            </label>
            <select className="portal-input" value={year} onChange={e => setYear(e.target.value)}>
              {[-1, 0, 1].map(offset => {
                const y = String(currentYearNum + offset);
                return (
                  <option key={y} value={y}>
                    {y}
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        <button
          type="button"
          className="portal-btn-secondary"
          onClick={fetchReleaseStatus}
          disabled={loading || !selectedClassId}
          style={{ padding: '9px 16px' }}
        >
          <i className={`fas fa-sync-alt ${loading ? 'fa-spin' : ''}`} style={{ marginRight: 6 }}></i>
          Refresh Status
        </button>
      </div>

      {loading && !statusData ? (
        <div className="portal-card" style={{ padding: 20 }}>
          <SkeletonLoader type="table" rows={5} columns={5} />
        </div>
      ) : !statusData ? (
        <div className="portal-card" style={{ padding: 40, textAlign: 'center', color: '#64748b' }}>
          Select a {classLabel.toLowerCase()} above to manage marks availability and official{' '}
          {effectiveIsTertiary ? 'transcript' : 'term report'} release.
        </div>
      ) : (
        <>
          {/* Step 1: Subject / Course Marks Availability Gate */}
          <div className="portal-card" style={{ overflow: 'hidden' }}>
            <div
              className="portal-card-header"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                  <i className="fas fa-eye" style={{ marginRight: 8, color: '#2563eb' }}></i>
                  {effectiveIsTertiary
                    ? `${subjectLabel} Results Publication (${statusData.className})`
                    : `Subject & Class Teacher Marks Release (${statusData.className})`}
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
                  {effectiveIsTertiary
                    ? 'Make verified course marks visible on Student & Sponsor transcript summaries.'
                    : 'Marks only become visible to parents once BOTH the Subject Teacher and Class Teacher mark them available.'}
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span className={`portal-badge ${visibleCount > 0 ? 'success' : 'warning'}`} style={{ fontWeight: 700 }}>
                  {visibleCount} / {statusData.subjects.length} Visible
                </span>

                {!effectiveIsTertiary && statusData.permissions.isClassTeacher && (
                  <>
                    <button
                      type="button"
                      className="portal-btn-primary"
                      style={{ padding: '7px 14px', fontSize: '0.8rem', fontWeight: 700 }}
                      disabled={busyKey === 'CLASS_ALL'}
                      onClick={() => handleBulkClassMarksToggle(true)}
                    >
                      <i className="fas fa-check-double" style={{ marginRight: 6 }}></i>
                      Class Teacher: Approve Marks for Parents
                    </button>
                    <button
                      type="button"
                      className="portal-btn-ghost"
                      style={{ padding: '7px 12px', fontSize: '0.8rem', border: '1px solid #cbd5e1' }}
                      disabled={busyKey === 'CLASS_ALL'}
                      onClick={() => handleBulkClassMarksToggle(false)}
                    >
                      Hold All
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="portal-card-body" style={{ padding: 0, overflowX: 'auto' }}>
              {statusData.subjects.length === 0 ? (
                <div style={{ padding: 32, textAlign: 'center', color: '#64748b' }}>
                  No subjects or marks found for {statusData.className} in {term} {year}.
                </div>
              ) : (
                <table className="portal-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>{subjectLabel}</th>
                      <th>Instructor</th>
                      <th style={{ textAlign: 'center' }}>Marks Recorded</th>
                      <th style={{ textAlign: 'center' }}>
                        {effectiveIsTertiary ? 'Lecturer / HOD Status' : '1. Subject Teacher'}
                      </th>
                      {!effectiveIsTertiary && <th style={{ textAlign: 'center' }}>2. Class Teacher</th>}
                      <th style={{ textAlign: 'center' }}>Parent Portal Visibility</th>
                    </tr>
                  </thead>
                  <tbody>
                    {statusData.subjects.map(sub => (
                      <tr key={sub.subjectId}>
                        <td style={{ fontWeight: 700, color: '#0f172a' }}>
                          {sub.subjectName}
                          {sub.subjectCode && (
                            <span style={{ marginLeft: 6, fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>
                              ({sub.subjectCode})
                            </span>
                          )}
                        </td>
                        <td style={{ color: '#475569', fontSize: '0.85rem' }}>{sub.subjectTeacherName}</td>
                        <td style={{ textAlign: 'center', fontWeight: 700 }}>
                          {sub.gradedCount} / {sub.totalStudents}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                            <span className={`portal-badge ${sub.subjectTeacherReleased ? 'success' : 'neutral'}`}>
                              {sub.subjectTeacherReleased ? 'Available' : 'Draft'}
                            </span>
                            {sub.canToggleAsSubjectTeacher && (
                              <button
                                type="button"
                                className="portal-btn-ghost"
                                style={{
                                  padding: '4px 10px',
                                  fontSize: '0.75rem',
                                  fontWeight: 700,
                                  border: '1px solid #cbd5e1',
                                  borderRadius: 6
                                }}
                                disabled={busyKey === `${sub.subjectId}-${effectiveIsTertiary ? 'TERTIARY_COURSE' : 'SUBJECT_TEACHER'}`}
                                onClick={() =>
                                  handleToggleSubjectRelease(
                                    sub.subjectId,
                                    effectiveIsTertiary ? 'TERTIARY_COURSE' : 'SUBJECT_TEACHER',
                                    !sub.subjectTeacherReleased
                                  )
                                }
                              >
                                {sub.subjectTeacherReleased ? 'Hide' : 'Make Available'}
                              </button>
                            )}
                          </div>
                        </td>

                        {!effectiveIsTertiary && (
                          <td style={{ textAlign: 'center' }}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                              <span className={`portal-badge ${sub.classTeacherReleased ? 'success' : 'warning'}`}>
                                {sub.classTeacherReleased ? 'Approved' : 'Pending'}
                              </span>
                              {sub.canToggleAsClassTeacher && (
                                <button
                                  type="button"
                                  className="portal-btn-ghost"
                                  style={{
                                    padding: '4px 10px',
                                    fontSize: '0.75rem',
                                    fontWeight: 700,
                                    border: '1px solid #cbd5e1',
                                    borderRadius: 6
                                  }}
                                  disabled={busyKey === `${sub.subjectId}-CLASS_TEACHER`}
                                  onClick={() =>
                                    handleToggleSubjectRelease(
                                      sub.subjectId,
                                      'CLASS_TEACHER',
                                      !sub.classTeacherReleased
                                    )
                                  }
                                >
                                  {sub.classTeacherReleased ? 'Hold' : 'Release to Parents'}
                                </button>
                              )}
                            </div>
                          </td>
                        )}

                        <td style={{ textAlign: 'center' }}>
                          <span
                            className={`portal-badge ${sub.visibleToParents ? 'success' : 'danger'}`}
                            style={{ fontWeight: 800 }}
                          >
                            <i className={`fas ${sub.visibleToParents ? 'fa-eye' : 'fa-eye-slash'}`} style={{ marginRight: 5 }}></i>
                            {sub.visibleToParents ? 'VISIBLE' : 'HIDDEN'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Step 2: Official Term Reports / Official Transcripts Release */}
          <div
            className="portal-card"
            style={{
              padding: 22,
              borderLeft: `5px solid ${statusData.reportsReleased ? '#10b981' : '#f59e0b'}`
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16 }}>
              <div style={{ flex: '1 1 320px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                  <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800, color: '#0f172a' }}>
                    {effectiveIsTertiary
                      ? `Official Academic Transcripts — ${statusData.className} (${term} ${year})`
                      : `Official Term Report Cards — ${statusData.className} (${term} ${year})`}
                  </h3>
                  <span className={`portal-badge ${statusData.reportsReleased ? 'success' : 'warning'}`} style={{ fontWeight: 800 }}>
                    {statusData.reportsReleased
                      ? `Released (${statusData.releasedReportsCount}/${statusData.totalStudents})`
                      : 'Not Yet Released'}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: '0.84rem', color: '#475569', lineHeight: 1.5 }}>
                  {effectiveIsTertiary
                    ? 'Publishing official transcripts compiles verified course results, credits, and GPA for student and sponsor PDF download.'
                    : `Official ${term} Report Cards only appear in Parent & Student portals after the Class Teacher (${statusData.classTeacherName}) releases them here. Only marks made available by Subject Teachers are included.`}
                </p>
                {statusData.releasedAt && statusData.reportsReleased && (
                  <div style={{ marginTop: 6, fontSize: '0.78rem', color: '#059669', fontWeight: 600 }}>
                    Last released by {statusData.releasedByName || 'Staff'} on{' '}
                    {new Date(statusData.releasedAt).toLocaleString()}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                {statusData.permissions.isClassTeacher || effectiveIsTertiary ? (
                  <>
                    <button
                      type="button"
                      className="portal-btn-primary"
                      style={{
                        background: '#059669',
                        borderColor: '#047857',
                        padding: '10px 20px',
                        fontWeight: 800
                      }}
                      disabled={busyKey === 'REPORTS_RELEASE' || statusData.totalStudents === 0}
                      onClick={() => handleReleaseReports(true)}
                    >
                      {busyKey === 'REPORTS_RELEASE' ? (
                        <i className="fas fa-spinner fa-spin" style={{ marginRight: 8 }}></i>
                      ) : (
                        <i className="fas fa-paper-plane" style={{ marginRight: 8 }}></i>
                      )}
                      {statusData.reportsReleased
                        ? effectiveIsTertiary
                          ? 'Update & Re-release Transcripts'
                          : 'Update & Re-release Term Reports'
                        : effectiveIsTertiary
                          ? 'Release Official Transcripts'
                          : 'Release Term Reports to Parents'}
                    </button>

                    {statusData.reportsReleased && (
                      <button
                        type="button"
                        className="portal-btn-secondary"
                        style={{ padding: '10px 16px', fontWeight: 700, color: '#b91c1c', borderColor: '#fecaca' }}
                        disabled={busyKey === 'REPORTS_RELEASE'}
                        onClick={() => handleReleaseReports(false)}
                      >
                        <i className="fas fa-lock" style={{ marginRight: 6 }}></i>
                        Withdraw Reports
                      </button>
                    )}
                  </>
                ) : (
                  <div className="portal-badge neutral" style={{ padding: '8px 14px', fontWeight: 700 }}>
                    Only Class Teacher ({statusData.classTeacherName}) or Admin can release term reports
                  </div>
                )}
              </div>
            </div>

            {(statusData.permissions.isClassTeacher || effectiveIsTertiary) && (
              <div style={{ marginTop: 14 }}>
                <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569', display: 'block', marginBottom: 4 }}>
                  {effectiveIsTertiary ? 'Optional Registrar / Dean Transcript Note' : 'Optional Class Appraisal / General Term Comment'}
                </label>
                <input
                  type="text"
                  className="portal-input"
                  value={globalComment}
                  onChange={e => setGlobalComment(e.target.value)}
                  placeholder={
                    effectiveIsTertiary
                      ? 'e.g. Verified semester academic record issued by Academic Registry.'
                      : 'e.g. Good progress shown this term. Keep working hard.'
                  }
                  style={{ width: '100%', fontSize: '0.85rem' }}
                />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

