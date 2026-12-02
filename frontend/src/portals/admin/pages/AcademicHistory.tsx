import { useState, useEffect, useCallback } from 'react';
import { PaginatedTable } from '../../../components/shared/Pagination';
import { useSearchParams } from 'react-router-dom';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import { useAuth } from '../../../contexts/AuthContext';
import { exportToPdf } from '../../../utils/exportService';
import ReportDocument from '../../../components/portals/shared/ReportDocument';
import SkeletonLoader from '../../../components/shared/SkeletonLoader';

interface AttendanceEntry {
  status?: string;
  present?: boolean;
}

interface StudentGrade {
  subject?: { name?: string; code?: string };
  subjectName?: string;
  term?: string;
  year?: string | number;
  score: number;
  grade?: string;
  comment?: string;
  teacher?: string;
  createdAt: string;
}

interface StudentNested {
  dob?: string;
  gender?: string;
  class?: { name?: string };
  attendance?: AttendanceEntry[];
  principalComment?: string;
  classTeacherComment?: string;
}

interface StudentHistoryData {
  id: string;
  studentId?: string;
  name?: string;
  dob?: string;
  gender?: string;
  class?: { name?: string };
  avgScore?: number | string;
  attendanceRate?: number | string;
  attendance?: AttendanceEntry[];
  principalComment?: string;
  classTeacherComment?: string;
  student?: StudentNested;
  grades?: StudentGrade[];
}

interface ReportTemplateData {
  config?: { primaryColor?: string };
  signatureUrl?: string;
  school?: { name?: string; logoUrl?: string };
}

export default function AdminAcademicHistory() {
  const [searchParams] = useSearchParams();
  const studentId = searchParams.get('id');
  const [loading, setLoading] = useState(true);
  const [student, setStudent] = useState<StudentHistoryData | null>(null);
  const [showTranscript, setShowTranscript] = useState(false);
  const [reportTemplate, setReportTemplate] = useState<ReportTemplateData | null>(null);
  const { showToast } = useToast();
  const { user } = useAuth();

  const fetchTemplate = useCallback(async () => {
    try {
      const res = await api.get('/api/reports/template');
      setReportTemplate(res.data);
    } catch {
      console.error('Failed to load report template');
    }
  }, []);

  const fetchStudentHistory = useCallback(async () => {
    if (!studentId) return;
    try {
      const { data } = await api.get(`/api/students/${studentId}`);
      setStudent(data);
    } catch {
      showToast('Failed to load student history', 'error');
    } finally {
      setLoading(false);
    }
  }, [studentId, showToast]);

  useEffect(() => {
    fetchTemplate();
    if (studentId) {
      fetchStudentHistory();
    } else {
      setLoading(false);
    }
  }, [studentId, fetchTemplate, fetchStudentHistory]);

  if (loading) {
    return (
      <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <SkeletonLoader type="profile" />
        <SkeletonLoader type="table" rows={6} columns={5} />
      </div>
    );
  }

  if (!student) {
    return (
      <div className="portal-card" style={{ textAlign: 'center', padding: 60 }}>
        <i className="fas fa-exclamation-circle" style={{ fontSize: '3rem', color: 'var(--portal-danger)', marginBottom: 20 }}></i>
        <h2>Student Not Found</h2>
        <p>The academic history you're looking for could not be retrieved.</p>
      </div>
    );
  }

  const grades = student.grades || [];

  const handleDownloadPDF = async () => {
    if (!student) return;
    try {
      await exportToPdf({
        filename: `${student.name || 'Student'}_Academic_History`,
        title: 'Official Academic History & Transcript',
        subtitle: `Student: ${student.name} (${student.studentId || ''}) | Class: ${student.class?.name || 'N/A'}`,
        schoolName: user?.schoolName || 'Academic Institution',
        columns: [
          { header: 'Subject', formatter: (_, r) => r.subject?.name || r.subject || '—' },
          { header: 'Term', key: 'term' },
          { header: 'Year', key: 'year' },
          { header: 'Score (%)', key: 'score' },
          { header: 'Grade', key: 'grade' },
          { header: 'Comment', key: 'comment' },
        ],
        data: grades,
      });
      showToast('Academic transcript PDF downloaded', 'success');
    } catch {
      showToast('Failed to generate PDF', 'error');
    }
  };

  // Compute attendance summary from student record
  const computeAttendance = () => {
    const att = student.attendance || student.student?.attendance;
    if (!Array.isArray(att) || att.length === 0) return null;
    const present = att.filter((a: AttendanceEntry) => a.status === 'present' || a.present === true).length;
    const total   = att.length;
    return { present, absent: total - present, total, rate: Math.round((present / total) * 100) };
  };

  const reportData = {
    id: student.id,
    studentId: student.studentId,
    type: 'ACADEMIC',
    name: student.name,
    dob: student.student?.dob || student.dob,
    gender: student.student?.gender || student.gender,
    student: student.student || student,
    class: student.student?.class || student.class,
    term: 'Full Record',
    year: new Date().getFullYear().toString(),
    attendanceSummary: computeAttendance() || undefined,
    principalComment: student.student?.principalComment || student.principalComment,
    classTeacherComment: student.student?.classTeacherComment || student.classTeacherComment,
    grades: grades.map((g: StudentGrade) => ({
      subject: g.subject?.name || g.subjectName,
      grade: g.score >= 75 ? 'A' : g.score >= 60 ? 'B' : g.score >= 50 ? 'C' : g.score >= 40 ? 'D' : 'U',
      score: g.score,
      comment: g.comment,
      teacher: g.teacher
    }))
  };

  const primaryColor = reportTemplate?.config?.primaryColor || user?.schoolBranding?.primaryColor || '#2563eb';
  const logoUrl = reportTemplate?.school?.logoUrl ||
    (user?.schoolBranding?.logo
      ? (user.schoolBranding.logo.startsWith('http') ? user.schoolBranding.logo
        : `${window.location.origin}/api/storage/media/global/${user.schoolBranding.logo}`)
      : undefined);

  const template = {
    config: { primaryColor },
    signatureUrl: reportTemplate?.signatureUrl
      ? `${window.location.origin}${reportTemplate.signatureUrl}`
      : logoUrl,
    school: reportTemplate?.school || {
      name: user?.school?.name || 'School',
      logoUrl
    }
  };

  return (
    <>
      <div className="portal-page-header">
        <h1>Academic History: {student.name}</h1>
        <div style={{ display: 'flex', gap: 12 }}>
          <button className="portal-btn-secondary" onClick={() => window.history.back()}>
            <i className="fas fa-arrow-left" style={{ marginRight: 8 }}></i>Back
          </button>
          <button className="portal-btn-primary" onClick={() => setShowTranscript(true)}>
            <i className="fas fa-file-pdf" style={{ marginRight: 8 }}></i>Full Transcript
          </button>
        </div>
      </div>

      <div className="portal-card" style={{ marginBottom: 24 }}>
        <div className="portal-card-header">
          <h2><i className="fas fa-user-circle" style={{ marginRight: 8, color: 'var(--portal-primary)' }}></i>Student Info</h2>
        </div>
        <div className="portal-card-body">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 20 }}>
                <div>
                    <label style={{ fontSize: '0.75rem', color: '#a0aec0', fontWeight: 700, textTransform: 'uppercase' }}>Student ID</label>
                    <div style={{ fontWeight: 600 }}>{student.studentId}</div>
                </div>
                <div>
                    <label style={{ fontSize: '0.75rem', color: '#a0aec0', fontWeight: 700, textTransform: 'uppercase' }}>Current Class</label>
                    <div style={{ fontWeight: 600 }}>{student.class?.name || 'N/A'}</div>
                </div>
                <div>
                    <label style={{ fontSize: '0.75rem', color: '#a0aec0', fontWeight: 700, textTransform: 'uppercase' }}>Average Performance</label>
                    <div style={{ fontWeight: 600, color: 'var(--portal-success)' }}>{student.avgScore || '—'}%</div>
                </div>
                <div>
                    <label style={{ fontSize: '0.75rem', color: '#a0aec0', fontWeight: 700, textTransform: 'uppercase' }}>Attendance Rate</label>
                    <div style={{ fontWeight: 600 }}>{student.attendanceRate}%</div>
                </div>
            </div>
        </div>
      </div>

      <div className="portal-card">
        <div className="portal-card-header">
          <h2><i className="fas fa-graduation-cap" style={{ marginRight: 8, color: 'var(--portal-primary)' }}></i>Most Recent Performance</h2>
        </div>
        <div className="portal-card-body" style={{ padding: 0 }}>
          <PaginatedTable className="portal-table">
            <thead>
              <tr>
                <th>Subject Code</th>
                <th>Subject Name</th>
                <th>Score</th>
                <th>Grade</th>
                <th>Recorded At</th>
                <th>Comments</th>
              </tr>
            </thead>
            <tbody>
              {grades.length > 0 ? grades.map((g: StudentGrade, i: number) => (
                <tr key={i}>
                  <td style={{ fontWeight: 600, fontFamily: 'monospace' }}>{g.subject?.code}</td>
                  <td>{g.subject?.name}</td>
                  <td style={{ color: g.score >= 50 ? '#2f855a' : 'var(--portal-danger)', fontWeight: 700 }}>{g.score}%</td>
                  <td>
                    <span className={`portal-badge ${g.score >= 75 ? 'success' : g.score >= 50 ? 'info' : 'danger'}`}>
                      {g.score >= 75 ? 'A' : g.score >= 60 ? 'B' : g.score >= 50 ? 'C' : g.score >= 40 ? 'D' : 'U'}
                    </span>
                  </td>
                  <td>{new Date(g.createdAt).toLocaleDateString()}</td>
                  <td style={{ fontSize: '0.85rem', color: '#718096' }}>{g.comment || '—'}</td>
                </tr>
              )) : (
                <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: 40, color: '#a0aec0' }}>No academic records found for this student.</td>
                </tr>
              )}
            </tbody>
          </PaginatedTable>
        </div>
      </div>

      {showTranscript && (
        <div className="portal-modal-overlay">
          <div className="portal-modal-card animate-in zoom-in duration-200" style={{ maxWidth: '960px' }}>
            <div className="portal-modal-header" style={{ padding: '24px 32px', background: '#fff', borderBottom: '1px solid #f1f5f9' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 900 }}>Academic Transcript Preview</h3>
                <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>Archived Performance Metrics</p>
              </div>
              <div style={{ display: 'flex', gap: '12px' }}>
                <button className="portal-btn-primary" onClick={handleDownloadPDF} style={{ padding: '12px 24px', fontWeight: 900 }}>
                  <i className="fas fa-download mr-2"></i> Download PDF
                </button>
                <button className="portal-btn-ghost" onClick={() => setShowTranscript(false)} style={{ padding: '12px 24px', fontWeight: 800 }}>
                  Dismiss
                </button>
              </div>
            </div>
            
            <div className="portal-modal-body" style={{ padding: '40px', background: 'transparent' }}>
              <div id="academic-history-viewer">
                <ReportDocument data={reportData} template={template} />
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
