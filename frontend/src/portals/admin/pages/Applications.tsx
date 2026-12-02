import { useState, useEffect, useMemo, useCallback } from 'react';
import { Pagination } from '../../../components/shared/Pagination';
import api, { BASE_URL } from '../../../lib/api';
import { useAuth } from '../../../contexts/AuthContext';
import { useTerminology } from '../../../hooks/useTerminology';
import { useToast } from '../../../context/ToastContext';
import { SearchInput, ExportButton, SkeletonLoader } from '../../../components/shared';

interface ApplicationDoc {
  id: string;
  name: string;
  url: string;
  status: string;
}

interface ApplicationItem {
  id: string;
  applicationNumber?: string;
  applicantName: string;
  email?: string;
  phone?: string;
  appType?: string;
  entryCategory?: string;
  status: string;
  createdAt: string;
  assignedClassId?: string;
  dob?: string;
  gender?: string;
  address?: string;
  programLevel?: string;
  studyMode?: string;
  researchTitle?: string;
  notes?: string;
  interviewDate?: string;
  interviewTime?: string;
  interviewVenue?: string;
  prevSchool?: string;
  lastGradeAchieved?: string;
  school?: { type?: string };
  academicData?: {
    oLevels?: Array<{ subject: string; grade: string }>;
    aLevels?: Array<{ subject: string; grade: string }>;
  };
  academicHistory?:
    | { maths?: string; english?: string; general?: string; language?: string }
    | Array<{ subject: string; grade: string }>
    | string;
  eligibility?: {
    eligible: boolean;
    reasons: string[];
    flags: string[];
  };
  documents?: ApplicationDoc[];
}

interface ClassOption {
  id: string;
  name: string;
}

const getErrorMessage = (err: unknown, fallback: string): string => {
  if (typeof err === 'object' && err !== null && 'response' in err) {
    const resp = (err as { response?: { data?: { error?: string; message?: string } } }).response;
    return resp?.data?.error || resp?.data?.message || fallback;
  }
  return err instanceof Error ? err.message : fallback;
};

export default function AdminApplications() {
  const [activeTab, setActiveTab] = useState('all');
  const [applications, setApplications] = useState<ApplicationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedApp, setSelectedApp] = useState<ApplicationItem | null>(null);
  const [updating, setUpdating] = useState(false);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [searchQuery, setSearchQuery] = useState('');

  // Interview Fields
  const [showInterviewForm, setShowInterviewForm] = useState(false);
  const [intDate, setIntDate] = useState('');
  const [intTime, setIntTime] = useState('');
  const [intVenue, setIntVenue] = useState('');

  // Rejection rationale (Policy alignment)
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  const { user } = useAuth();
  const { t, isUniversity } = useTerminology();
  const { showToast, toastConfirm } = useToast();

  const isAuthorizedToApprove =
    user?.role === 'SCHOOL_ADMIN' ||
    user?.secondaryRoles?.includes('Senior Teacher') ||
    user?.secondaryRoles?.includes('Class Teacher');

  const fetchClasses = useCallback(async () => {
    try {
      const { data } = await api.get('/api/reports/classes');
      setClasses(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to fetch classes:', err);
    }
  }, []);

  const fetchApplications = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/api/applications', {
        params: { status: activeTab }
      });
      setApplications(Array.isArray(data.applications) ? data.applications : []);
    } catch (err) {
      console.error('Failed to fetch applications:', err);
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    fetchApplications();
    fetchClasses();
  }, [fetchApplications, fetchClasses]);

  const handleUpdateStatus = async (id: string, newStatus: string, extraData: Record<string, unknown> = {}) => {
    if (newStatus === 'accepted') {
      if (!selectedClassId) {
        showToast('Policy Requirement: Please assign a class before approving and enrolling.', 'warning');
        return;
      }
      const docs = selectedApp?.documents || [];
      const rejectedDocs = docs.filter(d => d.status === 'rejected');
      if (rejectedDocs.length > 0) {
        showToast('Policy Block: Cannot enroll applicant while required documents are marked Rejected.', 'error');
        return;
      }
      const unverifiedDocs = docs.filter(d => d.status === 'pending');
      if (unverifiedDocs.length > 0) {
        const proceed = await toastConfirm(
          `Policy Warning: ${unverifiedDocs.length} uploaded document(s) are still unverified. Proceed with provisional enrollment anyway?`
        );
        if (!proceed) return;
      }
    }

    if (newStatus === 'interview' && (!intDate || !intVenue)) {
      showToast('Please provide interview date and venue.', 'warning');
      return;
    }

    if (newStatus === 'rejected' && !rejectReason.trim()) {
      showToast('Policy Requirement: Please record a brief rejection rationale for the audit log.', 'warning');
      return;
    }

    const confirmMsg =
      newStatus === 'accepted'
        ? 'approve this application and enroll the student'
        : `mark this application as ${newStatus}`;
    if (!(await toastConfirm(`Are you sure you want to ${confirmMsg}?`))) return;

    setUpdating(true);
    try {
      await api.patch(`/api/applications/${id}`, {
        status: newStatus,
        classId: newStatus === 'accepted' ? selectedClassId : undefined,
        ...(newStatus === 'rejected' && rejectReason.trim()
          ? { notes: `Rejection Rationale: ${rejectReason.trim()}${selectedApp?.notes ? `\n\n${selectedApp.notes}` : ''}` }
          : {}),
        ...extraData
      });
      showToast(`Application successfully updated to ${newStatus.toUpperCase()}`, 'success');
      fetchApplications();
      setSelectedApp(null);
      setSelectedClassId('');
      setShowInterviewForm(false);
      setShowRejectForm(false);
      setRejectReason('');
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to update status'), 'error');
    } finally {
      setUpdating(false);
    }
  };

  const handleVerifyDoc = async (docId: string, status: string) => {
    if (!selectedApp) return;
    try {
      await api.patch(`/api/applications/documents/${docId}`, { status });
      const { data } = await api.get(`/api/applications/${selectedApp.id}`);
      setSelectedApp(data);
      showToast(`Document marked as ${status}`, 'success');
    } catch {
      showToast('Failed to update document status', 'error');
    }
  };

  const stats = useMemo(() => {
    const total = applications.length;
    const pendingReview = applications.filter(a => ['pending', 'review'].includes((a.status || '').toLowerCase())).length;
    const interviews = applications.filter(a => (a.status || '').toLowerCase() === 'interview').length;
    const accepted = applications.filter(a => (a.status || '').toLowerCase() === 'accepted').length;
    return { total, pendingReview, interviews, accepted };
  }, [applications]);

  const filteredApps = useMemo(() => {
    const term = searchQuery.toLowerCase().trim();
    if (!term) return applications;
    return applications.filter(a =>
      (a.applicantName || '').toLowerCase().includes(term) ||
      (a.applicationNumber || '').toLowerCase().includes(term) ||
      (a.email || '').toLowerCase().includes(term) ||
      (a.phone || '').toLowerCase().includes(term) ||
      (a.appType || '').toLowerCase().includes(term) ||
      (a.entryCategory || '').toLowerCase().includes(term) ||
      (a.status || '').toLowerCase().includes(term)
    );
  }, [applications, searchQuery]);

  const paginatedItems = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredApps.slice(start, start + itemsPerPage);
  }, [filteredApps, currentPage, itemsPerPage]);

  const exportColumns = [
    { header: 'App ID', key: 'appId', width: 18 },
    { header: 'Applicant Name', key: 'name', width: 25 },
    { header: 'Type / Category', key: 'type', width: 20 },
    { header: 'Submission Date', key: 'submitted', width: 18 },
    { header: 'Status', key: 'status', width: 15 }
  ];

  const exportData = filteredApps.map(a => ({
    appId: a.applicationNumber || a.id?.substring(0, 8) || 'N/A',
    name: a.applicantName || 'N/A',
    type: isUniversity ? a.entryCategory || 'N/A' : a.appType || 'N/A',
    submitted: a.createdAt ? new Date(a.createdAt).toLocaleDateString() : 'N/A',
    status: (a.status || 'PENDING').toUpperCase()
  }));

  const getStatusStyle = (status: string) => {
    switch ((status || '').toLowerCase()) {
      case 'pending': return { bg: '#fef3c7', color: '#b45309', border: '#fde68a' };
      case 'review': return { bg: '#e0f2fe', color: '#0369a1', border: '#bae6fd' };
      case 'interview': return { bg: '#f3e8ff', color: '#7e22ce', border: '#e9d5ff' };
      case 'accepted': return { bg: '#dcfce7', color: '#15803d', border: '#bbf7d0' };
      case 'rejected': return { bg: '#fee2e2', color: '#b91c1c', border: '#fecaca' };
      default: return { bg: '#f1f5f9', color: '#475569', border: '#e2e8f0' };
    }
  };

  const renderAcademicHistory = () => {
    if (!selectedApp) return null;

    if (isUniversity && selectedApp.academicData) {
      const d = selectedApp.academicData;
      return (
        <div style={{ marginBottom: 22 }}>
          <div style={{ fontSize: '0.76rem', fontWeight: 800, textTransform: 'uppercase', color: '#475569', marginBottom: 10 }}>
            University Academic Profile
          </div>
          <div style={{ background: '#f8fafc', padding: 16, borderRadius: 12, border: '1px solid #e2e8f0' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
              <div>
                <p style={{ fontSize: '0.78rem', fontWeight: 700, color: '#2563eb', margin: '0 0 8px' }}>O-Level Record</p>
                {Array.isArray(d.oLevels) && d.oLevels.map((o, i) => (
                  <div key={i} style={{ fontSize: '0.82rem', display: 'flex', justifyContent: 'space-between', padding: '3px 0', borderBottom: '1px solid #f1f5f9' }}>
                    <span>{o.subject}</span>
                    <span style={{ fontWeight: 700 }}>{o.grade}</span>
                  </div>
                ))}
              </div>
              {selectedApp.entryCategory === 'Normal' && (
                <div>
                  <p style={{ fontSize: '0.78rem', fontWeight: 700, color: '#2563eb', margin: '0 0 8px' }}>A-Level Record</p>
                  {Array.isArray(d.aLevels) && d.aLevels.map((a, i) => (
                    <div key={i} style={{ fontSize: '0.82rem', display: 'flex', justifyContent: 'space-between', padding: '3px 0', borderBottom: '1px solid #f1f5f9' }}>
                      <span>{a.subject}</span>
                      <span style={{ fontWeight: 700 }}>{a.grade}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {selectedApp.eligibility && (
            <div style={{
              marginTop: 14,
              padding: 14,
              borderRadius: 10,
              background: selectedApp.eligibility.eligible ? '#f0fdf4' : '#fef2f2',
              border: `1px solid ${selectedApp.eligibility.eligible ? '#bbf7d0' : '#fecaca'}`
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <i
                  className={`fas fa-${selectedApp.eligibility.eligible ? 'check-circle' : 'exclamation-triangle'}`}
                  style={{ color: selectedApp.eligibility.eligible ? '#16a34a' : '#dc2626' }}
                />
                <span style={{ fontWeight: 800, fontSize: '0.85rem', color: selectedApp.eligibility.eligible ? '#166534' : '#991b1b' }}>
                  Policy Requirement Verification
                </span>
              </div>
              {selectedApp.eligibility.reasons.length > 0 ? (
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: '0.82rem', color: '#b91c1c' }}>
                  {selectedApp.eligibility.reasons.map((r, idx) => <li key={idx}>{r}</li>)}
                </ul>
              ) : (
                <p style={{ margin: 0, fontSize: '0.82rem', color: '#15803d', fontWeight: 600 }}>
                  Candidate meets minimum institutional entry requirements.
                </p>
              )}
              {selectedApp.eligibility.flags.length > 0 && (
                <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid rgba(0,0,0,0.06)' }}>
                  {selectedApp.eligibility.flags.map((f, idx) => (
                    <p key={idx} style={{ fontSize: '0.74rem', color: '#64748b', margin: 0 }}>&#8505; {f}</p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      );
    }

    if (!selectedApp.academicHistory) return null;

    if (selectedApp.appType === 'Form 1' && !Array.isArray(selectedApp.academicHistory) && typeof selectedApp.academicHistory === 'object') {
      const h = selectedApp.academicHistory;
      return (
        <div style={{ marginBottom: 22 }}>
          <div style={{ fontSize: '0.76rem', fontWeight: 800, textTransform: 'uppercase', color: '#475569', marginBottom: 8 }}>
            Entrance Results (Units)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
            {[
              { label: 'Maths', val: h.maths },
              { label: 'English', val: h.english },
              { label: 'General', val: h.general },
              { label: 'Language', val: h.language }
            ].map(s => (
              <div key={s.label} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', padding: '10px 8px', borderRadius: 10, textAlign: 'center' }}>
                <div style={{ fontSize: '0.68rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>{s.label}</div>
                <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#0f172a', marginTop: 2 }}>{s.val || '—'}</div>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (typeof selectedApp.academicHistory === 'string') {
      return (
        <div style={{ marginBottom: 22 }}>
          <div style={{ fontSize: '0.76rem', fontWeight: 800, textTransform: 'uppercase', color: '#475569', marginBottom: 6 }}>
            Prior Qualifications
          </div>
          <p style={{ fontSize: '0.88rem', color: '#1e293b', background: '#f8fafc', border: '1px solid #e2e8f0', padding: 12, borderRadius: 10, margin: 0, whiteSpace: 'pre-wrap' }}>
            {selectedApp.academicHistory}
          </p>
        </div>
      );
    }

    return (
      <div style={{ marginBottom: 22 }}>
        <div style={{ fontSize: '0.76rem', fontWeight: 800, textTransform: 'uppercase', color: '#475569', marginBottom: 8 }}>
          Academic Performance
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {Array.isArray(selectedApp.academicHistory) && selectedApp.academicHistory.map((h, i) => (
            <div key={i} style={{ background: '#f1f5f9', border: '1px solid #e2e8f0', padding: '6px 12px', borderRadius: 8, fontSize: '0.82rem' }}>
              <strong>{h.subject}:</strong> {h.grade}
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div style={{ padding: '20px 24px', maxWidth: 1440, margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
      {/* Executive Header Banner */}
      <div style={{
        background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
        borderRadius: 16,
        padding: '26px 30px',
        color: '#fff',
        marginBottom: 24,
        boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.25)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 20
      }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8, flexWrap: 'wrap' }}>
            <span style={{
              background: 'rgba(59, 130, 246, 0.22)',
              color: '#93c5fd',
              border: '1px solid rgba(147, 197, 253, 0.35)',
              fontSize: '0.72rem',
              fontWeight: 800,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              padding: '3px 10px',
              borderRadius: 20,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6
            }}>
              <i className="fas fa-user-shield" /> Admissions &amp; Enrollment Governance
            </span>
            <span style={{
              background: isAuthorizedToApprove ? 'rgba(16, 185, 129, 0.2)' : 'rgba(245, 158, 11, 0.2)',
              color: isAuthorizedToApprove ? '#34d399' : '#fbbf24',
              fontSize: '0.72rem',
              fontWeight: 700,
              padding: '3px 10px',
              borderRadius: 20
            }}>
              {isAuthorizedToApprove ? 'Authorized Admissions Approver' : 'Read-Only Governance View'}
            </span>
          </div>
          <h1 style={{ fontSize: '1.8rem', fontWeight: 800, margin: '0 0 6px 0', color: '#f8fafc', letterSpacing: '-0.02em' }}>
            Admissions &amp; Applications Pipeline
          </h1>
          <p style={{ margin: 0, fontSize: '0.92rem', color: '#94a3b8' }}>
            Review {t('student')} applications, verify supporting compliance records, schedule interviews, and authorize class placements.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchApplications()}
          style={{
            background: 'rgba(255,255,255,0.1)',
            color: '#f8fafc',
            border: '1px solid rgba(255,255,255,0.18)',
            borderRadius: 10,
            padding: '10px 18px',
            fontSize: '0.86rem',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8
          }}
        >
          <i className={`fas fa-sync-alt ${loading ? 'fa-spin' : ''}`} />
          Refresh Pipeline
        </button>
      </div>

      {/* 4 Pipeline KPI Cards */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
        gap: 16,
        marginBottom: 24
      }}>
        <div style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: '#dbeafe', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
            <i className="fas fa-folder-open" />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>In Current View</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#0f172a', lineHeight: 1.2 }}>{stats.total}</div>
            <div style={{ fontSize: '0.74rem', color: '#2563eb', fontWeight: 600 }}>Active applications</div>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: '#fef3c7', color: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
            <i className="fas fa-hourglass-half" />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Pending &amp; Review</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#b45309', lineHeight: 1.2 }}>{stats.pendingReview}</div>
            <div style={{ fontSize: '0.74rem', color: '#d97706', fontWeight: 600 }}>Awaiting verification</div>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: '#f3e8ff', color: '#7e22ce', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
            <i className="fas fa-calendar-check" />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Interviews</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#6b21a8', lineHeight: 1.2 }}>{stats.interviews}</div>
            <div style={{ fontSize: '0.74rem', color: '#7e22ce', fontWeight: 600 }}>Scheduled assessments</div>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: '#dcfce7', color: '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
            <i className="fas fa-user-check" />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Accepted &amp; Enrolled</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#15803d', lineHeight: 1.2 }}>{stats.accepted}</div>
            <div style={{ fontSize: '0.74rem', color: '#16a34a', fontWeight: 600 }}>Assigned to classes</div>
          </div>
        </div>
      </div>

      {/* Pipeline Filter & Search Toolbar */}
      <div style={{
        background: '#fff',
        borderRadius: 14,
        border: '1px solid #e2e8f0',
        padding: '16px 20px',
        marginBottom: 20,
        boxShadow: '0 2px 8px rgba(0,0,0,0.02)'
      }}>
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          paddingBottom: 14,
          borderBottom: '1px solid #f1f5f9'
        }}>
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto', flexWrap: 'wrap' }}>
            {[
              { id: 'all', label: 'All Applications', icon: 'fas fa-layer-group' },
              { id: 'pending', label: 'Pending', icon: 'fas fa-clock' },
              { id: 'review', label: 'Under Review', icon: 'fas fa-search' },
              { id: 'interview', label: 'Interview', icon: 'fas fa-calendar-alt' },
              { id: 'accepted', label: 'Accepted', icon: 'fas fa-check-circle' },
              { id: 'rejected', label: 'Rejected', icon: 'fas fa-times-circle' }
            ].map(tab => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  {...(tab.id === 'pending' ? { 'data-tour': 'clerk-admissions-btn' } : {})}
                  onClick={() => { setActiveTab(tab.id); setCurrentPage(1); }}
                  style={{
                    padding: '8px 15px',
                    background: active ? '#1e293b' : '#f1f5f9',
                    color: active ? '#fff' : '#475569',
                    border: 'none',
                    borderRadius: 8,
                    cursor: 'pointer',
                    fontWeight: 700,
                    fontSize: '0.84rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 7,
                    whiteSpace: 'nowrap',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <i className={tab.icon} />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <ExportButton
            data={exportData}
            columns={exportColumns}
            filename="applications-register"
            title="Student Admissions & Applications Register"
            subtitle={`Generated on ${new Date().toLocaleDateString()}`}
          />
        </div>

        <div style={{ paddingTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ flex: '1 1 320px', maxWidth: 460 }}>
            <SearchInput
              value={searchQuery}
              onChange={(val) => { setSearchQuery(val); setCurrentPage(1); }}
              placeholder="Search applications by name, App ID, type, email, phone..."
            />
          </div>
          <div style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 600 }}>
            <i className="fas fa-shield-alt" style={{ color: '#2563eb', marginRight: 6 }} />
            Policy: Document verification &amp; class placement required before enrollment
          </div>
        </div>
      </div>

      {/* Applications Table */}
      <div style={{
        background: '#fff',
        borderRadius: 14,
        border: '1px solid #e2e8f0',
        overflow: 'hidden',
        boxShadow: '0 2px 8px rgba(0,0,0,0.02)'
      }}>
        {loading ? (
          <div style={{ padding: 24 }}><SkeletonLoader type="table" rows={6} columns={6} /></div>
        ) : (
          <>
            <div style={{ width: '100%', overflowX: 'auto' }}>
              <table style={{ width: '100%', minWidth: 680, borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                    <th style={{ padding: '14px 18px', fontSize: '0.75rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>App ID</th>
                    <th style={{ padding: '14px 18px', fontSize: '0.75rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>{t('applicant')}</th>
                    <th style={{ padding: '14px 18px', fontSize: '0.75rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Entry / Level</th>
                    <th style={{ padding: '14px 18px', fontSize: '0.75rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Submitted</th>
                    <th style={{ padding: '14px 18px', fontSize: '0.75rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Status &amp; Policy</th>
                    <th style={{ padding: '14px 18px', fontSize: '0.75rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedItems.length > 0 ? paginatedItems.map(a => {
                    const badge = getStatusStyle(a.status);
                    return (
                      <tr key={a.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '14px 18px', whiteSpace: 'nowrap' }}>
                          <span style={{
                            fontFamily: 'monospace',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            background: '#f8fafc',
                            color: '#1e293b',
                            border: '1px solid #e2e8f0',
                            padding: '3px 8px',
                            borderRadius: 6
                          }}>
                            {a.applicationNumber || a.id.substring(0, 8)}
                          </span>
                        </td>
                        <td style={{ padding: '14px 18px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <div style={{
                              width: 34,
                              height: 34,
                              borderRadius: '50%',
                              background: '#e0e7ff',
                              color: '#3730a3',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 800,
                              fontSize: '0.84rem',
                              flexShrink: 0
                            }}>
                              {(a.applicantName || 'A').charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.9rem' }}>{a.applicantName}</div>
                              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                                {a.email || a.phone || 'No contact listed'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td style={{ padding: '14px 18px' }}>
                          <span style={{
                            background: '#f1f5f9',
                            color: '#334155',
                            padding: '3px 9px',
                            borderRadius: 6,
                            fontSize: '0.78rem',
                            fontWeight: 700
                          }}>
                            {isUniversity ? a.entryCategory || 'N/A' : a.appType || 'Standard'}
                          </span>
                        </td>
                        <td style={{ padding: '14px 18px', fontSize: '0.84rem', color: '#475569', fontWeight: 600 }}>
                          {new Date(a.createdAt).toLocaleDateString()}
                        </td>
                        <td style={{ padding: '14px 18px' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                            <span style={{
                              background: badge.bg,
                              color: badge.color,
                              border: `1px solid ${badge.border}`,
                              padding: '3px 10px',
                              borderRadius: 999,
                              fontSize: '0.72rem',
                              fontWeight: 800,
                              textTransform: 'uppercase'
                            }}>
                              {a.status}
                            </span>
                            {isUniversity && a.eligibility && (
                              <span style={{
                                fontSize: '0.68rem',
                                color: a.eligibility.eligible ? '#15803d' : '#b91c1c',
                                fontWeight: 700
                              }}>
                                {a.eligibility.eligible ? '✓ Criteria Met' : '⚠ Below Requirements'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td style={{ padding: '14px 18px', textAlign: 'right' }}>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const { data } = await api.get(`/api/applications/${a.id}`);
                                setSelectedApp(data);
                                setSelectedClassId(data.assignedClassId || '');
                                setShowInterviewForm(false);
                                setShowRejectForm(false);
                              } catch {
                                showToast('Failed to load application details', 'error');
                              }
                            }}
                            style={{
                              background: '#eff6ff',
                              color: '#1d4ed8',
                              border: '1px solid #bfdbfe',
                              borderRadius: 8,
                              padding: '6px 14px',
                              fontSize: '0.8rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6
                            }}
                          >
                            <i className="fas fa-eye" /> Review
                          </button>
                        </td>
                      </tr>
                    );
                  }) : (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '48px 20px' }}>
                        <div style={{
                          width: 52,
                          height: 52,
                          borderRadius: '50%',
                          background: '#f1f5f9',
                          color: '#94a3b8',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '1.4rem',
                          margin: '0 auto 12px'
                        }}>
                          <i className="fas fa-inbox" />
                        </div>
                        <div style={{ fontWeight: 700, color: '#334155', fontSize: '0.95rem' }}>No Applications Found</div>
                        <div style={{ color: '#64748b', fontSize: '0.82rem', marginTop: 4 }}>
                          No applications match your current pipeline stage or search criteria.
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {filteredApps.length > 0 && (
              <div style={{ padding: '14px 20px', borderTop: '1px solid #f1f5f9' }}>
                <Pagination
                  currentPage={currentPage}
                  totalItems={filteredApps.length}
                  pageSize={itemsPerPage}
                  onPageChange={setCurrentPage}
                  onPageSizeChange={(size) => { setItemsPerPage(size); setCurrentPage(1); }}
                  itemLabel="applications"
                />
              </div>
            )}
          </>
        )}
      </div>

      {/* Application Review Modal */}
      {selectedApp && (
        <div className="portal-modal-overlay">
          <div className="portal-modal" style={{ maxWidth: 740, borderRadius: 16, overflow: 'hidden' }}>
            <div className="portal-modal-header" style={{ background: '#0f172a', color: '#fff', padding: '18px 24px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#f8fafc' }}>
                  Application Review &amp; Policy Check
                </h2>
                <span style={{
                  ...getStatusStyle(selectedApp.status),
                  padding: '3px 10px',
                  borderRadius: 999,
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  textTransform: 'uppercase'
                }}>
                  {selectedApp.status}
                </span>
              </div>
              <button
                className="portal-modal-close"
                style={{ color: '#94a3b8' }}
                onClick={() => { setSelectedApp(null); setShowInterviewForm(false); setShowRejectForm(false); }}
              >
                &times;
              </button>
            </div>

            <div className="portal-modal-body" style={{ padding: 24, maxHeight: '80vh', overflowY: 'auto' }}>
              {/* Top Applicant Summary */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 16, marginBottom: 20 }}>
                <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                  {(() => {
                    const photoDoc = selectedApp.documents?.find(d => d.name === 'Applicant Photo');
                    if (photoDoc) {
                      return (
                        <div style={{ width: 62, height: 62, borderRadius: '50%', overflow: 'hidden', background: '#e2e8f0', flexShrink: 0 }}>
                          <img src={`${BASE_URL}/api/storage/media/${photoDoc.url}`} alt="Applicant" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        </div>
                      );
                    }
                    return (
                      <div style={{ width: 62, height: 62, borderRadius: '50%', background: '#e0e7ff', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#3730a3', fontSize: '1.4rem', fontWeight: 800 }}>
                        {(selectedApp.applicantName || 'A').charAt(0).toUpperCase()}
                      </div>
                    );
                  })()}
                  <div>
                    <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', color: '#64748b', fontWeight: 700 }}>Applicant &amp; Contacts</div>
                    <p style={{ fontWeight: 800, margin: '2px 0', color: '#0f172a', fontSize: '1rem' }}>{selectedApp.applicantName}</p>
                    <p style={{ margin: '2px 0', fontSize: '0.82rem', color: '#475569' }}>
                      {selectedApp.email}<br />{selectedApp.phone}
                    </p>
                  </div>
                </div>

                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: '12px 14px' }}>
                  <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', color: '#64748b', fontWeight: 700, marginBottom: 4 }}>Tracking Info</div>
                  <div style={{ fontSize: '0.84rem', marginBottom: 3 }}><strong>App ID:</strong> {selectedApp.applicationNumber || selectedApp.id}</div>
                  <div style={{ fontSize: '0.84rem' }}><strong>{isUniversity ? 'Entry Category' : 'Level / Type'}:</strong> {isUniversity ? selectedApp.entryCategory : selectedApp.appType}</div>
                </div>
              </div>

              {/* Personal & Additional Info */}
              <div style={{ background: '#f8fafc', padding: 16, borderRadius: 12, border: '1px solid #e2e8f0', marginBottom: 20 }}>
                <h4 style={{ fontSize: '0.84rem', color: '#334155', fontWeight: 800, margin: '0 0 10px 0' }}>
                  <i className="fas fa-info-circle" style={{ marginRight: 6, color: '#2563eb' }} />
                  Personal &amp; Additional Details
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: '0.84rem', color: '#1e293b' }}>
                  {selectedApp.dob && <div><strong>Date of Birth:</strong> {new Date(selectedApp.dob).toLocaleDateString()}</div>}
                  {selectedApp.gender && <div><strong>Gender:</strong> {selectedApp.gender}</div>}
                  {selectedApp.address && <div><strong>Address:</strong> {selectedApp.address}</div>}
                  {selectedApp.programLevel && <div><strong>Program Level:</strong> {selectedApp.programLevel}</div>}
                  {selectedApp.studyMode && <div><strong>Study Mode:</strong> {selectedApp.studyMode}</div>}
                  {selectedApp.researchTitle && <div style={{ gridColumn: 'span 2' }}><strong>Research Title:</strong> {selectedApp.researchTitle}</div>}
                  {selectedApp.notes && (
                    <div style={{ gridColumn: 'span 2', marginTop: 4 }}>
                      <strong>Notes / Rationale:</strong>
                      <p style={{ margin: '4px 0 0 0', color: '#475569', whiteSpace: 'pre-wrap' }}>{selectedApp.notes}</p>
                    </div>
                  )}
                </div>
              </div>

              {selectedApp.status === 'interview' && (selectedApp.interviewDate || intDate) && (
                <div style={{ background: '#f5f3ff', border: '1px solid #ddd6fe', padding: 15, borderRadius: 10, marginBottom: 20 }}>
                  <h4 style={{ fontSize: '0.85rem', color: '#6d28d9', margin: '0 0 8px' }}>
                    <i className="fas fa-calendar-alt" style={{ marginRight: 6 }} /> Scheduled Interview
                  </h4>
                  <p style={{ margin: 0, fontSize: '0.88rem', color: '#4c1d95' }}>
                    <strong>Date:</strong> {selectedApp.interviewDate ? new Date(selectedApp.interviewDate).toLocaleDateString() : intDate}<br />
                    <strong>Time:</strong> {selectedApp.interviewTime || intTime || 'N/A'}<br />
                    <strong>Venue:</strong> {selectedApp.interviewVenue || intVenue}
                  </p>
                </div>
              )}

              {/* Transfer Triple-Party Consent Notice */}
              {selectedApp.appType === 'Transfer' && (
                <div style={{ background: '#fffbeb', border: '1px solid #fde68a', padding: 16, borderRadius: 10, marginBottom: 20 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <h4 style={{ fontSize: '0.85rem', color: '#92400e', fontWeight: 800, margin: 0 }}>
                      <i className="fas fa-exchange-alt" style={{ marginRight: 6 }} /> Transfer Governance (Triple-Party Consent)
                    </h4>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const schoolCode = prompt("Enter previous school's Acadex Code (if known):", '');
                          if (!schoolCode) return;
                          await api.post('/api/transfers/request', {
                            studentEmail: selectedApp.email,
                            originSchoolCode: schoolCode,
                            targetSchoolCode: user?.schoolCode
                          });
                          showToast('Transfer request initiated. Waiting for student and origin school consent.', 'success');
                        } catch (err: unknown) {
                          showToast(getErrorMessage(err, 'Failed to initiate transfer'), 'error');
                        }
                      }}
                      style={{
                        background: '#fef3c7',
                        color: '#92400e',
                        border: '1px solid #fcd34d',
                        borderRadius: 6,
                        padding: '4px 10px',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      <i className="fas fa-search" /> Request Acadex Records
                    </button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: '0.84rem' }}>
                    <div><strong>Previous School:</strong> {selectedApp.prevSchool || 'N/A'}</div>
                    <div><strong>Last Grade:</strong> {selectedApp.lastGradeAchieved || 'N/A'}</div>
                  </div>
                  <p style={{ fontSize: '0.74rem', color: '#78350f', margin: '8px 0 0', fontStyle: 'italic' }}>
                    Policy: Official academic &amp; financial transfer records require Origin School + Guardian + Target School consent.
                  </p>
                </div>
              )}

              {renderAcademicHistory()}

              {/* Categorized Documentation Verification */}
              {selectedApp.documents && selectedApp.documents.length > 0 && (() => {
                const isMedical = selectedApp.appType?.toLowerCase().includes('nursing') || selectedApp.school?.type?.toLowerCase().includes('nursing');
                const categories = [
                  { title: 'Identity & Personal Records', types: ['Birth Certificate', 'National ID', 'Passport', 'Guardian ID', 'Applicant Photo'], hidden: false },
                  { title: isMedical ? 'Academic & Registration History' : 'Academic Records', types: ['Academic Certificate', 'O-Level Results', 'A-Level Results', 'Transcripts', 'School Leaving Cert'], hidden: false },
                  { title: 'Professional & Clinical Records', types: ['Medical Fitness Cert', 'Nursing Council Indexing', 'Police Clearance', 'Immunization Record'], hidden: !isMedical }
                ];
                const mappedTypes = categories.flatMap(c => c.types);
                const uncategorizedDocs = selectedApp.documents.filter(d => !mappedTypes.includes(d.name));
                if (uncategorizedDocs.length > 0) {
                  categories.push({ title: 'Other Supporting Files', types: uncategorizedDocs.map(d => d.name), hidden: false });
                }

                return (
                  <div style={{ marginBottom: 22 }}>
                    <div style={{ fontSize: '0.76rem', fontWeight: 800, textTransform: 'uppercase', color: '#475569', marginBottom: 12 }}>
                      Documentation Verification
                    </div>
                    {categories.filter(c => !c.hidden).map((cat, catIdx) => {
                      const catDocs = selectedApp.documents!.filter(d => cat.types.includes(d.name));
                      if (catDocs.length === 0) return null;
                      return (
                        <div key={catIdx} style={{ marginBottom: 14 }}>
                          <h5 style={{ fontSize: '0.8rem', color: '#334155', margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: 6 }}>
                            <i className="fas fa-folder-open" style={{ color: '#2563eb' }} /> {cat.title}
                          </h5>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            {catDocs.map(doc => (
                              <div key={doc.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#f8fafc', padding: '10px 14px', borderRadius: 10, border: '1px solid #e2e8f0' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                  <i className={`fas ${doc.url.endsWith('pdf') ? 'fa-file-pdf' : 'fa-file-image'}`} style={{ color: doc.url.endsWith('pdf') ? '#dc2626' : '#2563eb', fontSize: '1.05rem' }} />
                                  <div>
                                    <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0f172a' }}>{doc.name}</div>
                                    <span style={{
                                      fontSize: '0.66rem',
                                      fontWeight: 800,
                                      textTransform: 'uppercase',
                                      padding: '1px 6px',
                                      borderRadius: 4,
                                      background: doc.status === 'verified' ? '#dcfce7' : doc.status === 'rejected' ? '#fee2e2' : '#e0f2fe',
                                      color: doc.status === 'verified' ? '#15803d' : doc.status === 'rejected' ? '#b91c1c' : '#0369a1'
                                    }}>
                                      {doc.status}
                                    </span>
                                  </div>
                                </div>
                                <div style={{ display: 'flex', gap: 6 }}>
                                  <a
                                    href={`${BASE_URL}/api/storage/media/${doc.url}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    style={{ background: '#fff', border: '1px solid #cbd5e1', color: '#334155', borderRadius: 6, padding: '4px 10px', fontSize: '0.74rem', fontWeight: 700, textDecoration: 'none' }}
                                  >
                                    View
                                  </a>
                                  {isAuthorizedToApprove && doc.status === 'pending' && (
                                    <>
                                      <button type="button" onClick={() => handleVerifyDoc(doc.id, 'verified')} style={{ background: '#16a34a', color: '#fff', border: 'none', borderRadius: 6, padding: '4px 10px', cursor: 'pointer', fontSize: '0.74rem', fontWeight: 700 }}>
                                        Verify
                                      </button>
                                      <button type="button" onClick={() => handleVerifyDoc(doc.id, 'rejected')} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: 6, padding: '4px 10px', cursor: 'pointer', fontSize: '0.74rem', fontWeight: 700 }}>
                                        Reject
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}

              {/* Admissions Policy Compliance Summary & Decision Controls */}
              {isAuthorizedToApprove && (
                <div style={{ marginTop: 22, paddingTop: 18, borderTop: '1px solid #e2e8f0' }}>
                  {/* Policy Checklist Banner */}
                  {(() => {
                    const docs = selectedApp.documents || [];
                    const verifiedCount = docs.filter(d => d.status === 'verified').length;
                    const rejectedCount = docs.filter(d => d.status === 'rejected').length;
                    const allDocsVerified = docs.length === 0 || (verifiedCount === docs.length && rejectedCount === 0);
                    return (
                      <div style={{
                        background: rejectedCount > 0 ? '#fef2f2' : allDocsVerified && selectedClassId ? '#f0fdf4' : '#f8fafc',
                        border: `1px solid ${rejectedCount > 0 ? '#fecaca' : allDocsVerified && selectedClassId ? '#bbf7d0' : '#e2e8f0'}`,
                        borderRadius: 10,
                        padding: '12px 14px',
                        marginBottom: 16,
                        fontSize: '0.8rem'
                      }}>
                        <div style={{ fontWeight: 800, color: '#0f172a', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                          <i className="fas fa-clipboard-check" style={{ color: '#2563eb' }} /> Admissions Policy Readiness Checklist
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
                          <span style={{ color: rejectedCount > 0 ? '#b91c1c' : allDocsVerified ? '#15803d' : '#b45309', fontWeight: 700 }}>
                            {rejectedCount > 0 ? '✗ Rejected Document(s)' : allDocsVerified ? `✓ Documents Verified (${verifiedCount}/${docs.length})` : `⚠ Pending Verification (${verifiedCount}/${docs.length})`}
                          </span>
                          <span style={{ color: selectedClassId ? '#15803d' : '#64748b', fontWeight: 700 }}>
                            {selectedClassId ? '✓ Class Placement Selected' : '○ Class Placement Required'}
                          </span>
                        </div>
                      </div>
                    );
                  })()}

                  {showInterviewForm ? (
                    <div style={{ background: '#f8fafc', padding: 18, borderRadius: 12, border: '1px solid #e2e8f0' }}>
                      <h4 style={{ margin: '0 0 12px', fontSize: '0.95rem', fontWeight: 800 }}>Schedule Entrance Interview</h4>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        <div className="form-group">
                          <label>Date *</label>
                          <input type="date" value={intDate} onChange={e => setIntDate(e.target.value)} />
                        </div>
                        <div className="form-group">
                          <label>Time</label>
                          <input type="time" value={intTime} onChange={e => setIntTime(e.target.value)} />
                        </div>
                        <div className="form-group" style={{ gridColumn: 'span 2' }}>
                          <label>Venue / Link *</label>
                          <input type="text" placeholder="e.g. Principal's Office or Zoom Link" value={intVenue} onChange={e => setIntVenue(e.target.value)} />
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
                        <button
                          type="button"
                          disabled={updating}
                          style={{ flex: 1, padding: '10px', borderRadius: 8, border: 'none', background: '#6d28d9', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                          onClick={() => handleUpdateStatus(selectedApp.id, 'interview', { interviewDate: intDate, interviewTime: intTime, interviewVenue: intVenue })}
                        >
                          Confirm Interview Schedule
                        </button>
                        <button
                          type="button"
                          style={{ flex: 1, padding: '10px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: 700, cursor: 'pointer' }}
                          onClick={() => setShowInterviewForm(false)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : showRejectForm ? (
                    <div style={{ background: '#fef2f2', padding: 18, borderRadius: 12, border: '1px solid #fecaca' }}>
                      <h4 style={{ margin: '0 0 8px', fontSize: '0.95rem', fontWeight: 800, color: '#991b1b' }}>
                        Documented Rejection Rationale (Policy Requirement)
                      </h4>
                      <textarea
                        rows={3}
                        placeholder="State official grounds for declining this application..."
                        value={rejectReason}
                        onChange={e => setRejectReason(e.target.value)}
                        style={{ width: '100%', padding: 10, borderRadius: 8, border: '1px solid #fca5a5', boxSizing: 'border-box', marginBottom: 12 }}
                      />
                      <div style={{ display: 'flex', gap: 10 }}>
                        <button
                          type="button"
                          disabled={updating}
                          style={{ flex: 1, padding: '10px', borderRadius: 8, border: 'none', background: '#dc2626', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                          onClick={() => handleUpdateStatus(selectedApp.id, 'rejected')}
                        >
                          Confirm Rejection
                        </button>
                        <button
                          type="button"
                          style={{ flex: 1, padding: '10px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: 700, cursor: 'pointer' }}
                          onClick={() => setShowRejectForm(false)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      {['pending', 'review'].includes(selectedApp.status) && (
                        <button
                          type="button"
                          disabled={updating}
                          style={{ background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', padding: '10px', borderRadius: 8, fontWeight: 700, cursor: 'pointer' }}
                          onClick={() => handleUpdateStatus(selectedApp.id, 'review')}
                        >
                          <i className="fas fa-search" style={{ marginRight: 6 }} /> Move to Review
                        </button>
                      )}

                      {['pending', 'review'].includes(selectedApp.status) && (
                        <button
                          type="button"
                          disabled={updating}
                          style={{ background: '#f5f3ff', color: '#6d28d9', border: '1px solid #ddd6fe', padding: '10px', borderRadius: 8, fontWeight: 700, cursor: 'pointer' }}
                          onClick={() => setShowInterviewForm(true)}
                        >
                          <i className="fas fa-calendar-alt" style={{ marginRight: 6 }} /> Schedule Interview
                        </button>
                      )}

                      {selectedApp.status !== 'accepted' && (
                        <div style={{ gridColumn: 'span 2', marginTop: 8 }}>
                          <label style={{ fontSize: '0.74rem', fontWeight: 800, color: '#334155', display: 'block', marginBottom: 6, textTransform: 'uppercase' }}>
                            Assign Class &amp; Enroll Student *
                          </label>
                          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                            <select
                              style={{ flex: 1, padding: 10, borderRadius: 8, border: '1px solid #cbd5e1', fontWeight: 600 }}
                              value={selectedClassId}
                              onChange={e => setSelectedClassId(e.target.value)}
                            >
                              <option value="">-- Choose Target Class --</option>
                              {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                            </select>
                            <button
                              type="button"
                              disabled={updating}
                              style={{
                                flex: 1,
                                padding: '10px 18px',
                                borderRadius: 8,
                                border: 'none',
                                background: 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)',
                                color: '#fff',
                                fontWeight: 800,
                                cursor: 'pointer'
                              }}
                              onClick={() => handleUpdateStatus(selectedApp.id, 'accepted')}
                            >
                              <i className="fas fa-user-check" style={{ marginRight: 6 }} /> Approve &amp; Enroll
                            </button>
                          </div>
                        </div>
                      )}

                      {selectedApp.status !== 'rejected' && (
                        <button
                          type="button"
                          disabled={updating}
                          style={{
                            gridColumn: 'span 2',
                            marginTop: 6,
                            padding: '10px',
                            borderRadius: 8,
                            background: '#fff',
                            color: '#dc2626',
                            border: '1px solid #fecaca',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                          onClick={() => setShowRejectForm(true)}
                        >
                          Decline / Reject Application
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
