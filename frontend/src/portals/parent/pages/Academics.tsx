import React, { useState, useEffect } from 'react';
import { PaginatedTable } from '../../../components/shared/Pagination';
import { useSearchParams } from 'react-router-dom';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { saveAs } from 'file-saver';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { useTerminology } from '../../../hooks/useTerminology';
import api from '../../../lib/api';
import TabbedPage, { type TabItem } from '../../../components/portals/shared/TabbedPage';
import ReportDocument from '../../../components/portals/shared/ReportDocument';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

interface AssessmentItem {
  id: string;
  title: string;
  category: string;
  date: string;
  score: number | null;
  maxScore: number;
  status: string;
}

interface MissingWorkItem {
  id: string;
  title: string;
  dueDate: string;
  category: string;
}

interface SubjectDetail {
  id: string;
  subjectId: string;
  subjectName: string;
  subjectCode?: string | null;
  credits?: number;
  gradePoint?: number;
  score: number;
  maxScore: number;
  grade: string;
  classAverage: number | null;
  teacherComment: string | null;
  teacherName: string | null;
  recentAssessments: AssessmentItem[];
  missingWorkCount: number;
  missingWork: MissingWorkItem[];
}

interface ProgressionItem {
  label: string;
  term: string;
  year: number;
  score: number;
}

interface HistoryTerm {
  term: string;
  average: number;
  gpa?: number | null;
  credits?: number;
  grade: string;
  subjectsCount: number;
}

interface HistoryYear {
  year: number;
  className: string;
  average: number;
  gpa?: number | null;
  credits?: number;
  position: string;
  finalGrade: string;
  status: 'In Progress' | 'Completed';
  terms: HistoryTerm[];
}

interface AcademicsSummary {
  isTertiary?: boolean;
  institutionType?: string;
  student: {
    id: string;
    name: string;
    studentId: string;
    className: string;
    classId?: string;
    schoolName: string;
    standing?: string;
    part?: number;
  };
  activeTerm: string;
  activeYear: number;
  overview: {
    term: string;
    year: number;
    className: string;
    currentAverage: number | null;
    previousAverage: number | null;
    trend: number | null;
    classPosition: number | null;
    totalClassStudents: number;
    overallGrade: string;
    classification?: string;
    conductStatus: string;
    bestSubject: {
      name: string;
      score: number;
      grade: string;
    } | null;
    needsHelpSubject: {
      name: string;
      score: number;
      grade: string;
      threshold: number;
    } | null;
    progression: ProgressionItem[];
    targetAverage: number;
    latestReportId: string | null;
    marksReleased?: boolean;
    marksPendingCount?: number;
    awaitingSubjectTeacherCount?: number;
    awaitingClassTeacherCount?: number;
    reportsReleased?: boolean;
    gpa?: number | null;
    cumulativeGpa?: number | null;
    totalCredits?: number;
    studentStanding?: string;
  };
  subjectBreakdown: SubjectDetail[];
  reportCards: {
    id: string;
    term: string;
    year: string;
    publishedAt: string;
    availableDate: string;
    downloadUrl: string;
    documentType?: string;
  }[];
  cumulativeTranscriptDownloadUrl?: string | null;
  principalComment: {
    term: string;
    year: number;
    comment: string | null;
    classTeacherComment: string | null;
  } | null;
  history: HistoryYear[];
}

interface ReportTemplateState {
  config: {
    primaryColor: string;
    secondaryColor?: string;
    showAttendance?: boolean;
    showRanking?: boolean;
  };
  signatureUrl?: string;
  school?: {
    name: string;
    address?: string;
    type?: string;
    phone?: string;
    email?: string;
    website?: string;
    motto?: string;
    logoUrl?: string | null;
  };
}

interface RawAcademicReport {
  id: string;
  studentId: string;
  term: string;
  year: string;
  data?: {
    id?: string;
    name?: string;
    studentId?: string;
    class?: { name: string };
    grades?: Array<{
      subject: string;
      grade: string;
      score: number;
      credits?: number;
      comment?: string;
      classAverage?: number;
    }>;
    principalComment?: string;
    classTeacherComment?: string;
    student?: {
      id?: string;
      name?: string;
      studentId?: string;
      class?: { name: string };
      grades?: Array<{
        subject: string;
        grade: string;
        score: number;
        credits?: number;
        comment?: string;
        classAverage?: number;
      }>;
    };
  };
}

type ReportPreviewPayload = Parameters<typeof ReportDocument>[0]['data'];

export default function ParentAcademics() {
  const { user, activeEntity } = useAuth();
  const { showToast } = useToast();
  const termHooks = useTerminology();
  const [searchParams] = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<AcademicsSummary | null>(null);
  const [template, setTemplate] = useState<ReportTemplateState | null>(null);
  const [reportsRaw, setReportsRaw] = useState<RawAcademicReport[]>([]);

  // Expandable state for subject breakdown table
  const [expandedSubjects, setExpandedSubjects] = useState<Record<string, boolean>>({});

  // Expandable state for history table
  const [expandedHistoryYears, setExpandedHistoryYears] = useState<Record<number, boolean>>({});

  // In-page preview modal for report card
  const [previewReport, setPreviewReport] = useState<ReportPreviewPayload | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  // Tab param mapping (handles legacy alias 'current-term' -> 'overview')
  const rawTab = searchParams.get('tab') || 'overview';
  const initialTab = rawTab === 'current-term' ? 'overview' : rawTab;

  const createFallbackSummary = () => {
    const entityRec = activeEntity as unknown as Record<string, string | undefined> | null;
    const userRec = user as unknown as Record<string, string | undefined> | null;
    const studentName = activeEntity?.name || 'Active Student';
    const studentCode = entityRec?.studentCode || entityRec?.studentId || 'STUDENT';
    const schoolName = entityRec?.schoolName || userRec?.schoolName || 'Institution';
    const className = entityRec?.className || 'Assigned Class';
    const currentYear = new Date().getFullYear();
    const isTertiary = termHooks.isTertiary;

    setData({
      isTertiary,
      institutionType: userRec?.schoolType || 'secondary',
      student: {
        id: activeEntity?.id || 'stu',
        name: studentName,
        studentId: studentCode,
        className: className,
        schoolName: schoolName
      },
      activeTerm: isTertiary ? 'Semester 1' : 'Term 1',
      activeYear: currentYear,
      overview: {
        term: isTertiary ? 'Semester 1' : 'Term 1',
        year: currentYear,
        className: className,
        currentAverage: null,
        previousAverage: null,
        trend: null,
        classPosition: null,
        totalClassStudents: 1,
        overallGrade: 'Pending',
        classification: 'Pending',
        conductStatus: 'Pending',
        bestSubject: null,
        needsHelpSubject: null,
        progression: [],
        targetAverage: 80,
        latestReportId: null,
        marksReleased: false,
        marksPendingCount: 0,
        reportsReleased: false,
        gpa: null,
        totalCredits: 0,
        studentStanding: 'Good Standing'
      },
      subjectBreakdown: [],
      reportCards: [],
      principalComment: null,
      history: []
    });
  };

  const fetchAcademics = async () => {
    setLoading(true);
    try {
      const studentId = activeEntity?.id || user?.linkedEntities?.[0]?.id;
      const url = studentId ? `/api/reports/parent-summary?studentId=${studentId}` : '/api/reports/parent-summary';
      const res = await api.get<AcademicsSummary>(url);
      setData(res.data);

      // Also fetch raw report documents for the viewer fallback
      try {
        const rawRes = await api.get<RawAcademicReport[]>('/api/reports/my');
        let filtered = Array.isArray(rawRes.data) ? rawRes.data : [];
        if (studentId) {
          filtered = filtered.filter((r) => r.studentId === studentId || r.data?.student?.id === studentId);
        }
        setReportsRaw(filtered);
      } catch {
        // Non-critical if raw reports fails
      }
    } catch (err: unknown) {
      console.error('Failed to fetch parent academics summary:', err);
      // Fallback mock structure if backend has empty student records
      createFallbackSummary();
    } finally {
      setLoading(false);
    }
  };

  const fetchTemplate = async () => {
    try {
      const res = await api.get<ReportTemplateState>('/api/reports/template');
      setTemplate(res.data);
    } catch (err: unknown) {
      console.error('Failed to load report template:', err);
    }
  };

  useEffect(() => {
    fetchAcademics();
    fetchTemplate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeEntity?.id]);

  const toggleSubject = (id: string) => {
    setExpandedSubjects(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleHistoryYear = (year: number) => {
    setExpandedHistoryYears(prev => ({ ...prev, [year]: !prev[year] }));
  };

  const buildDirectPdfFallback = (
    filename: string,
    childName: string,
    isTertiary: boolean,
    termLabel: string,
    yearLabel: string | number,
    isProvisional: boolean
  ) => {
    const doc = new jsPDF('p', 'mm', 'a4');
    const pageW = doc.internal.pageSize.getWidth();
    const primaryHex = template?.config?.primaryColor || '#1e3a8a';

    // Banner
    doc.setFillColor(primaryHex);
    doc.rect(0, 0, pageW, 28, 'F');
    doc.setTextColor('#ffffff');
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text((data?.student.schoolName || template?.school?.name || 'Academic Institution').toUpperCase(), 14, 13);
    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'normal');
    doc.text(template?.school?.address || 'Academic Registry & Official Records', 14, 21);

    // Document heading
    doc.setTextColor('#0f172a');
    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    const title = isProvisional
      ? isTertiary
        ? 'PROVISIONAL ACADEMIC PROGRESS TRANSCRIPT'
        : 'PROVISIONAL ASSESSMENT PROGRESS SUMMARY'
      : isTertiary
        ? 'OFFICIAL ACADEMIC TRANSCRIPT'
        : 'OFFICIAL TERM REPORT CARD';
    doc.text(title, pageW / 2, 40, { align: 'center' });

    // Info block
    doc.setFillColor('#f8fafc');
    doc.roundedRect(14, 46, pageW - 28, 24, 2, 2, 'F');
    doc.setFontSize(9);
    doc.setTextColor('#475569');
    doc.text(`Student: ${childName}`, 18, 54);
    doc.text(`Student ID: ${data?.student.studentId || 'N/A'}`, 110, 54);
    doc.text(`${isTertiary ? 'Programme' : 'Class'}: ${data?.student.className || 'Assigned'}`, 18, 61);
    doc.text(`Period: ${termLabel} ${yearLabel}`, 110, 61);
    if (isTertiary) {
      doc.text(
        `GPA: ${data?.overview.gpa !== null && data?.overview.gpa !== undefined ? `${data.overview.gpa.toFixed(2)} / 4.00` : 'Pending'}`,
        18,
        67
      );
      doc.text(`Credits: ${data?.overview.totalCredits ?? 0}`, 110, 67);
    } else {
      doc.text(
        `Term Average: ${data?.overview.currentAverage !== null && data?.overview.currentAverage !== undefined ? `${data.overview.currentAverage}%` : 'Pending'}`,
        18,
        67
      );
      doc.text(`Grade: ${data?.overview.overallGrade || 'Pending'}`, 110, 67);
    }

    // Table header
    let y = 78;
    doc.setFillColor(primaryHex);
    doc.rect(14, y, pageW - 28, 8, 'F');
    doc.setTextColor('#ffffff');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(isTertiary ? 'Course / Module' : 'Subject', 17, y + 5.5);
    if (isTertiary) doc.text('Credits', 100, y + 5.5);
    doc.text('Mark', 124, y + 5.5);
    doc.text('Grade', 146, y + 5.5);
    doc.text('Remarks', 166, y + 5.5);
    y += 10;

    const rows = data?.subjectBreakdown || [];
    doc.setFont('helvetica', 'normal');
    doc.setTextColor('#0f172a');
    if (rows.length === 0) {
      doc.text('No released marks recorded for this period yet.', 17, y + 6);
      y += 12;
    } else {
      rows.forEach((s, idx) => {
        if (y > 265) {
          doc.addPage();
          y = 20;
        }
        if (idx % 2 === 1) {
          doc.setFillColor('#f8fafc');
          doc.rect(14, y - 4, pageW - 28, 7, 'F');
        }
        doc.setTextColor('#0f172a');
        doc.text(String(s.subjectName || '').slice(0, 40), 17, y + 1);
        if (isTertiary) doc.text(String(s.credits ?? 3), 103, y + 1);
        doc.text(`${s.score}%`, 124, y + 1);
        doc.text(String(s.grade || ''), 146, y + 1);
        doc.text(String(s.teacherComment || 'Satisfactory').slice(0, 22), 166, y + 1);
        y += 8;
      });
    }

    y += 8;
    if (data?.principalComment?.classTeacherComment && !isTertiary) {
      doc.setFont('helvetica', 'bold');
      doc.text("Class Teacher's Remarks:", 14, y);
      doc.setFont('helvetica', 'italic');
      doc.text(`"${data.principalComment.classTeacherComment}"`, 14, y + 5, { maxWidth: pageW - 28 });
      y += 14;
    }
    if (data?.principalComment?.comment) {
      doc.setFont('helvetica', 'bold');
      doc.text(isTertiary ? "Registrar's Certification:" : "Principal's Remarks:", 14, y);
      doc.setFont('helvetica', 'italic');
      doc.text(`"${data.principalComment.comment}"`, 14, y + 5, { maxWidth: pageW - 28 });
    }

    doc.save(filename);
  };

  const handleDownloadPdf = async (reportId?: string, termTitle?: string, isProvisional = false) => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);

    const childName = data?.student.name || activeEntity?.name || 'Student';
    const isTertiary = Boolean(data?.isTertiary || termHooks.isTertiary);
    const termLabel = termTitle || `${data?.activeTerm || (isTertiary ? 'Semester_1' : 'Term_1')}_${data?.activeYear || ''}`;
    const docTag = isTertiary ? 'Transcript' : 'Report';
    const pdfFilename = `${childName.replace(/\s+/g, '_')}_${docTag}_${termLabel.replace(/\s+/g, '_')}.pdf`;

    showToast(`Preparing ${isTertiary ? 'official transcript' : 'term report'} PDF for ${childName}...`, 'info');

    // 1. Authenticated server PDF download if a real report/transcript ID exists
    if (reportId && !reportId.startsWith('rep-term')) {
      try {
        const res = await api.get(`/api/reports/download/${reportId}`, { responseType: 'blob' });
        if (res.data && res.data.size > 0) {
          saveAs(new Blob([res.data], { type: 'application/pdf' }), pdfFilename);
          showToast('Official PDF downloaded successfully.', 'success');
          setDownloadingPdf(false);
          return;
        }
      } catch (e) {
        console.warn('Direct server PDF download fell back to client PDF generator', e);
      }
    }

    // 2. Client-side offscreen ReportDocument -> html2canvas -> jsPDF
    const tempContainer = document.createElement('div');
    tempContainer.style.position = 'fixed';
    tempContainer.style.left = '-9999px';
    tempContainer.style.top = '0';
    tempContainer.style.width = '820px';
    document.body.appendChild(tempContainer);

    try {
      const renderDocData = previewReport || {
        type: 'ACADEMIC',
        customTitle: isProvisional
          ? isTertiary
            ? 'PROVISIONAL ACADEMIC SUMMARY'
            : 'PROVISIONAL TERM PROGRESS SUMMARY'
          : undefined,
        term: data?.activeTerm || (isTertiary ? 'Semester 1' : 'Term 1'),
        year: String(data?.activeYear || new Date().getFullYear()),
        name: childName,
        studentId: data?.student.studentId || '',
        class: { name: data?.student.className || '' },
        classPosition: data?.overview.classPosition || undefined,
        totalStudentsInClass: data?.overview.totalClassStudents || undefined,
        schoolType: data?.institutionType || template?.school?.type || (isTertiary ? 'tertiary' : 'primary'),
        grades: (data?.subjectBreakdown || []).map(s => ({
          subject: s.subjectName,
          credits: s.credits,
          score: s.score,
          grade: s.grade,
          comment: s.teacherComment || undefined,
          classAverage: s.classAverage ?? undefined,
          teacher: s.teacherName ? { name: s.teacherName } : undefined
        })),
        principalComment: data?.principalComment?.comment || undefined,
        classTeacherComment: data?.principalComment?.classTeacherComment || undefined
      };

      const wrapper = document.createElement('div');
      tempContainer.appendChild(wrapper);
      const root = createRoot(wrapper);
      flushSync(() => {
        root.render(
          <ReportDocument
            data={renderDocData}
            template={
              template || {
                config: { primaryColor: '#1e3a8a', showAttendance: true },
                school: {
                  name: data?.student.schoolName || 'Academic Institution',
                  type: data?.institutionType || (isTertiary ? 'tertiary' : 'primary')
                }
              }
            }
          />
        );
      });

      await new Promise(resolve => setTimeout(resolve, 180));

      const targetEl = (wrapper.firstElementChild as HTMLElement) || wrapper;
      const canvas = await html2canvas(targetEl, { scale: 2, useCORS: true, logging: false });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const imgHeight = (canvas.height * pdfWidth) / canvas.width;

      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, imgHeight);
      if (imgHeight > pageHeight) {
        let heightLeft = imgHeight - pageHeight;
        let position = -pageHeight;
        while (heightLeft > 0) {
          pdf.addPage();
          pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, imgHeight);
          heightLeft -= pageHeight;
          position -= pageHeight;
        }
      }

      pdf.save(pdfFilename);
      root.unmount();
      showToast('PDF downloaded successfully.', 'success');
    } catch (err) {
      console.warn('Offscreen html2canvas PDF render fell back to vector jsPDF:', err);
      buildDirectPdfFallback(
        pdfFilename,
        childName,
        isTertiary,
        data?.activeTerm || (isTertiary ? 'Semester 1' : 'Term 1'),
        data?.activeYear || new Date().getFullYear(),
        isProvisional
      );
      showToast('PDF downloaded successfully.', 'success');
    } finally {
      if (document.body.contains(tempContainer)) {
        document.body.removeChild(tempContainer);
      }
      setDownloadingPdf(false);
    }
  };

  const openPreviewModal = (report: AcademicsSummary['reportCards'][number]) => {
    // Match with raw report data if present, or construct from summary
    const foundRaw = reportsRaw.find(r => r.id === report.id);
    if (foundRaw) {
      const snap = foundRaw.data || {};
      const snapStudent = snap.student || {};
      setPreviewReport({
        id: foundRaw.id,
        term: foundRaw.term,
        year: foundRaw.year,
        name: snap.name || snapStudent.name || data?.student.name,
        studentId: snap.studentId || snapStudent.studentId || data?.student.studentId,
        class: snap.class || snapStudent.class || { name: data?.student.className || '' },
        grades: snap.grades || snapStudent.grades || (data?.subjectBreakdown || []).map(s => ({
          subject: s.subjectName,
          credits: s.credits,
          score: s.score,
          grade: s.grade,
          comment: s.teacherComment || undefined,
          classAverage: s.classAverage ?? undefined
        })),
        principalComment: snap.principalComment || data?.principalComment?.comment || undefined,
        classTeacherComment: snap.classTeacherComment || data?.principalComment?.classTeacherComment || undefined
      });
    } else {
      setPreviewReport({
        term: report.term,
        year: report.year,
        name: data?.student.name,
        studentId: data?.student.studentId,
        class: { name: data?.student.className || '' },
        grades: (data?.subjectBreakdown || []).map(s => ({
          subject: s.subjectName,
          credits: s.credits,
          score: s.score,
          grade: s.grade,
          comment: s.teacherComment || undefined,
          classAverage: s.classAverage ?? undefined
        })),
        principalComment: data?.principalComment?.comment || undefined,
        classTeacherComment: data?.principalComment?.classTeacherComment || undefined
      });
    }
  };

  if (loading && !data) {
    return (
      <div style={{ padding: '48px 24px', textAlign: 'center', background: '#f8fafc', borderRadius: 12 }}>
        <i className="fas fa-circle-notch fa-spin fa-2x text-primary" style={{ marginBottom: 12 }}></i>
        <h3 style={{ margin: '0 0 6px', color: '#1e293b' }}>Loading Academic Performance...</h3>
        <p style={{ margin: 0, color: '#64748b', fontSize: '0.875rem' }}>Retrieving authenticated marks, reports, and academic history.</p>
      </div>
    );
  }

  const overview = data?.overview;
  const subjects = data?.subjectBreakdown || [];
  const reports = data?.reportCards || [];
  const history = data?.history || [];
  const principalComment = data?.principalComment;
  const isTertiary = Boolean(data?.isTertiary || termHooks.isTertiary);
  const marksReleased = Boolean(overview?.marksReleased);
  const reportsReleased = Boolean(overview?.reportsReleased || reports.length > 0);
  const hasAverage = marksReleased && overview?.currentAverage !== null && overview?.currentAverage !== undefined;

  const formatOrdinal = (n: number) => {
    const s = ['th', 'st', 'nd', 'rd'];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  };

  // ─────────────────────────────────────────────────────────────
  // TAB 1: OVERVIEW (Default Tab)
  // ─────────────────────────────────────────────────────────────
  const overviewTab = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Screenshot-Friendly Top Summary Card */}
      <div
        id="academics-screenshot-summary"
        style={{
          background: '#ffffff',
          borderRadius: 16,
          border: '1px solid #e2e8f0',
          boxShadow: '0 4px 12px -2px rgba(15, 23, 42, 0.08)',
          padding: 24,
          position: 'relative',
          overflow: 'hidden'
        }}
      >
        {/* Subtle accent bar at the top */}
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 5, background: 'linear-gradient(90deg, #2563eb, #3b82f6, #10b981)' }} />

        {/* Card Header: Term/Semester, Year, Grade/Class, Student */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16, marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: '50%',
                background: '#eff6ff',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.25rem',
                boxShadow: '0 2px 4px rgba(37,99,235,0.1)'
              }}
            >
              <i className={`fas ${isTertiary ? 'fa-scroll' : 'fa-user-graduate'}`}></i>
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h2 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 800, color: '#0f172a' }}>
                  {data?.student.name || 'Student Records'}
                </h2>
                <span style={{ fontSize: '0.75rem', fontWeight: 700, padding: '2px 8px', borderRadius: 6, background: '#f1f5f9', color: '#475569' }}>
                  {data?.student.studentId}
                </span>
              </div>
              <div style={{ fontSize: '0.875rem', color: '#64748b', fontWeight: 600, marginTop: 2 }}>
                {overview?.term} - {overview?.year} &nbsp;|&nbsp; {overview?.className}
              </div>
            </div>
          </div>

          {/* Report / Transcript PDF Download Action (Respects Class Teacher / Registrar Release) */}
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            {reportsReleased ? (
              <button
                className="portal-btn-primary"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '9px 18px',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  borderRadius: 8,
                  boxShadow: '0 2px 4px rgba(37,99,235,0.2)'
                }}
                onClick={() =>
                  handleDownloadPdf(
                    overview?.latestReportId || (isTertiary && data?.student.id ? `cumulative-transcript-${data.student.id}` : undefined),
                    `${overview?.term}_${overview?.year}`,
                    false
                  )
                }
                disabled={downloadingPdf}
              >
                <i className="fas fa-file-pdf"></i>
                {downloadingPdf
                  ? 'Generating PDF...'
                  : isTertiary
                    ? 'Download Official Transcript PDF'
                    : 'Download Term Report PDF'}
              </button>
            ) : (
              <>
                {marksReleased && (
                  <button
                    className="portal-btn-secondary"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 16px',
                      fontSize: '0.83rem',
                      fontWeight: 700,
                      borderRadius: 8
                    }}
                    onClick={() => handleDownloadPdf(undefined, `${overview?.term}_${overview?.year}`, true)}
                    disabled={downloadingPdf}
                  >
                    <i className="fas fa-file-pdf"></i>
                    {downloadingPdf ? 'Generating PDF...' : 'Download Provisional Summary PDF'}
                  </button>
                )}
                <span
                  className="portal-badge warning"
                  style={{ padding: '7px 14px', fontSize: '0.8rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  title={
                    isTertiary
                      ? 'Official academic transcript will appear once released by the institution'
                      : 'Official term report card will become available once released by the Class Teacher'
                  }
                >
                  <i className="fas fa-clock"></i>
                  {isTertiary ? 'Official Transcript Pending Release' : 'Report Awaiting Class Teacher Release'}
                </span>
              </>
            )}
          </div>
        </div>

        {/* 4 Core Vital Metrics Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: 16,
            marginBottom: 20
          }}
        >
          {/* 1. Average Mark / GPA + Trend */}
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 12,
              padding: '16px 18px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between'
            }}
          >
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              {isTertiary ? 'Semester GPA' : 'Term Average'}
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, margin: '8px 0 4px' }}>
              <span style={{ fontSize: hasAverage ? '2rem' : '1.55rem', fontWeight: 900, color: hasAverage ? '#0f172a' : '#64748b', letterSpacing: '-0.02em' }}>
                {!hasAverage
                  ? 'Pending'
                  : isTertiary
                    ? `${(overview?.gpa ?? 0).toFixed(2)}`
                    : `${overview?.currentAverage}%`}
              </span>
              {hasAverage && isTertiary && (
                <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#475569' }}>
                  / 4.00 ({overview?.currentAverage}%)
                </span>
              )}
              {hasAverage && !isTertiary && overview?.trend !== null && overview?.trend !== undefined && (
                <span
                  style={{
                    fontSize: '0.8rem',
                    fontWeight: 800,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    color: overview.trend > 0 ? '#10b981' : overview.trend < 0 ? '#ef4444' : '#64748b'
                  }}
                >
                  <i className={`fas ${overview.trend > 0 ? 'fa-arrow-up' : overview.trend < 0 ? 'fa-arrow-down' : 'fa-minus'}`}></i>
                  {overview.trend > 0 ? `+${overview.trend}%` : `${overview.trend}%`}
                </span>
              )}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
              {!hasAverage
                ? (isTertiary ? 'Awaiting course marks publication' : 'Awaiting Subject & Class Teacher release')
                : isTertiary
                  ? `Cumulative GPA: ${(overview?.cumulativeGpa ?? overview?.gpa ?? 0).toFixed(2)} / 4.00`
                  : overview?.previousAverage !== null
                    ? `vs ${overview?.previousAverage}% last term`
                    : 'Current term performance'}
            </div>
          </div>

          {/* 2. Class Standing (K-12) or Credits Earned (Tertiary) */}
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 12,
              padding: '16px 18px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between'
            }}
          >
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              {isTertiary ? 'Credits Earned' : 'Class Standing'}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '8px 0 4px' }}>
              <i className={`fas ${isTertiary ? 'fa-graduation-cap' : 'fa-trophy'}`} style={{ color: '#f59e0b', fontSize: '1.25rem' }}></i>
              <span style={{ fontSize: hasAverage ? '1.75rem' : '1.45rem', fontWeight: 900, color: hasAverage ? '#0f172a' : '#64748b' }}>
                {!hasAverage
                  ? 'Pending'
                  : isTertiary
                    ? `${overview?.totalCredits ?? 0}`
                    : overview?.classPosition
                      ? formatOrdinal(overview.classPosition)
                      : 'Ranked'}
              </span>
              {!isTertiary && overview?.totalClassStudents && overview.totalClassStudents > 1 && (
                <span style={{ fontSize: '0.9rem', color: '#64748b', fontWeight: 600 }}>
                  of {overview.totalClassStudents}
                </span>
              )}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
              {isTertiary ? `Program: ${overview?.className}` : `Enrolled students in ${overview?.className}`}
            </div>
          </div>

          {/* 3. Overall Grade (K-12) or Classification (Tertiary) */}
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 12,
              padding: '16px 18px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between'
            }}
          >
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              {isTertiary ? 'Degree / Honours Class' : 'Overall Grade'}
            </div>
            <div style={{ margin: '8px 0 4px' }}>
              <span
                style={{
                  display: 'inline-block',
                  fontSize: hasAverage ? (isTertiary ? '1.25rem' : '1.5rem') : '1.45rem',
                  fontWeight: 900,
                  color: !hasAverage
                    ? '#64748b'
                    : overview?.overallGrade?.startsWith('A') || overview?.overallGrade === '1st'
                      ? '#10b981'
                      : overview?.overallGrade?.startsWith('B') || overview?.overallGrade === '2.1'
                        ? '#2563eb'
                        : '#d97706'
                }}
              >
                {!hasAverage
                  ? 'Pending'
                  : isTertiary
                    ? (overview?.classification || overview?.overallGrade)
                    : `Grade ${overview?.overallGrade}`}
              </span>
            </div>
            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
              {hasAverage ? 'Based on released marks' : 'Not yet released to parents'}
            </div>
          </div>

          {/* 4. Conduct / Academic Standing */}
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 12,
              padding: '16px 18px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between'
            }}
          >
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              {isTertiary ? 'Academic Standing' : 'Conduct Status'}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '8px 0 4px' }}>
              <i className={`fas ${isTertiary || hasAverage ? 'fa-check-circle' : 'fa-hourglass-half'}`} style={{ color: isTertiary || hasAverage ? '#10b981' : '#94a3b8', fontSize: '1.25rem' }}></i>
              <span style={{ fontSize: '1.35rem', fontWeight: 900, color: '#0f172a' }}>
                {isTertiary ? (overview?.studentStanding || 'Good Standing') : (overview?.conductStatus || 'Pending')}
              </span>
            </div>
            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
              {isTertiary ? 'Registrar registry status' : 'Staff & mentor assessment'}
            </div>
          </div>
        </div>

        {/* Highlights Row: Best Subject / Course & Release Gate Explanations */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            padding: '14px 18px',
            background: '#f8fafc',
            borderRadius: 10,
            border: '1px solid #e2e8f0'
          }}
        >
          {overview?.bestSubject ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: '0.9rem' }}>
              <span style={{ color: '#f59e0b', fontSize: '1.1rem' }}>⭐</span>
              <strong style={{ color: '#334155' }}>{isTertiary ? 'Top Course:' : 'Best Subject:'}</strong>
              <span style={{ color: '#0f172a', fontWeight: 700 }}>
                {overview.bestSubject.name} ({overview.bestSubject.score}%)
              </span>
              <span className="portal-badge success" style={{ padding: '2px 8px', fontSize: '0.75rem' }}>
                {overview.bestSubject.grade}
              </span>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: '0.85rem', color: '#475569' }}>
              <i className="fas fa-info-circle" style={{ color: '#0284c7' }}></i>
              <span>
                {isTertiary
                  ? 'Course grades and transcript results will populate here once released by lecturers and the Academic Registry.'
                  : (overview?.awaitingClassTeacherCount || 0) > 0 && (overview?.awaitingSubjectTeacherCount || 0) === 0
                    ? `Marks for ${overview?.awaitingClassTeacherCount} subject(s) have been submitted by Subject Teachers and are awaiting Class Teacher release for parent visibility.`
                    : 'Subject marks appear once made available by both the Subject Teacher and Class Teacher. Official Term Report Cards appear once released by the Class Teacher.'}
              </span>
            </div>
          )}

          {/* CONDITIONAL "Needs Help" Subject: Shown ONLY if server computed a subject below attention threshold */}
          {overview?.needsHelpSubject && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                fontSize: '0.9rem',
                color: '#b91c1c',
                paddingTop: 8,
                borderTop: '1px dashed #e2e8f0'
              }}
            >
              <i className="fas fa-exclamation-triangle" style={{ color: '#dc2626' }}></i>
              <strong>Needs Attention:</strong>
              <span style={{ fontWeight: 700 }}>
                {overview.needsHelpSubject.name} ({overview.needsHelpSubject.score}%)
              </span>
              <span className="portal-badge danger" style={{ padding: '2px 8px', fontSize: '0.75rem' }}>
                Below {overview.needsHelpSubject.threshold}% Target
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Sparkline / Term Progression Single-Line Progression Bar */}
      <div
        className="portal-card"
        style={{
          background: '#ffffff',
          borderRadius: 14,
          padding: 24,
          border: '1px solid #e2e8f0'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#1e293b' }}>
            <i className="fas fa-chart-line mr-2 text-primary"></i>
            Term-over-Term Progression
          </h3>
          <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>
            Target: {overview?.targetAverage || 80}%
          </span>
        </div>

        {/* Visual Single-Line Stepper / Progression Track */}
        <div
          style={{
            position: 'relative',
            padding: '20px 10px 10px',
            overflowX: 'auto'
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              minWidth: 420,
              position: 'relative'
            }}
          >
            {/* Background connecting line */}
            <div
              style={{
                position: 'absolute',
                top: 14,
                left: 20,
                right: 20,
                height: 3,
                background: '#e2e8f0',
                zIndex: 1
              }}
            />

            {/* Sparkline points */}
            {overview?.progression && overview.progression.length > 0 ? (
              overview.progression.map((item, idx) => {
                const isCurrent = idx === overview.progression.length - 1;
                return (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      position: 'relative',
                      zIndex: 2,
                      minWidth: 90
                    }}
                  >
                    {/* Node Dot */}
                    <div
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: '50%',
                        background: isCurrent ? '#2563eb' : '#ffffff',
                        border: `3px solid ${isCurrent ? '#3b82f6' : '#94a3b8'}`,
                        color: isCurrent ? '#ffffff' : '#334155',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.75rem',
                        fontWeight: 900,
                        boxShadow: isCurrent ? '0 0 0 4px rgba(37, 99, 235, 0.15)' : 'none',
                        transition: 'all 0.2s ease'
                      }}
                    >
                      {item.score}%
                    </div>
                    {/* Label below dot */}
                    <div style={{ marginTop: 8, textAlign: 'center' }}>
                      <div style={{ fontSize: '0.8rem', fontWeight: 800, color: isCurrent ? '#2563eb' : '#334155' }}>
                        {item.term}
                      </div>
                      <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                        {item.year}
                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              <div style={{ padding: 12, color: '#64748b', fontSize: '0.85rem' }}>No term history recorded yet.</div>
            )}

            {/* Optional Target Step */}
            {overview?.targetAverage && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  position: 'relative',
                  zIndex: 2,
                  minWidth: 90
                }}
              >
                <div
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: '50%',
                    background: '#ecfdf5',
                    border: '3px dashed #10b981',
                    color: '#059669',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.75rem',
                    fontWeight: 900
                  }}
                >
                  {overview.targetAverage}%
                </div>
                <div style={{ marginTop: 8, textAlign: 'center' }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#059669' }}>
                    Target
                  </div>
                  <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                    Goal
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  // ─────────────────────────────────────────────────────────────
  // TAB 2: SUBJECT / COURSE BREAKDOWN
  // ─────────────────────────────────────────────────────────────
  const subjectBreakdownTab = (
    <div>
      <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h3 style={{ margin: '0 0 4px', fontSize: '1.1rem', fontWeight: 800, color: '#1e293b' }}>
            {isTertiary ? `Course Results (${overview?.term} ${overview?.year})` : `Current Term Subjects (${overview?.term} ${overview?.year})`}
          </h3>
          <p style={{ margin: 0, color: '#64748b', fontSize: '0.85rem' }}>
            Click any row to reveal recent assessments, missing assignments, and instructor notes.
          </p>
        </div>
      </div>

      <div className="portal-card" style={{ padding: 0, overflow: 'hidden' }}>
        <PaginatedTable className="portal-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={{ width: '32px' }}></th>
              <th>{isTertiary ? 'Course / Module' : 'Subject'}</th>
              {isTertiary && <th style={{ textAlign: 'center' }}>Credits</th>}
              <th>Mark</th>
              <th>{isTertiary ? 'Classification' : 'Grade'}</th>
              <th>{isTertiary ? 'Grade Points' : 'Class Avg'}</th>
              <th className="hide-mobile">{isTertiary ? 'Lecturer' : 'Teacher'}</th>
              <th className="hide-mobile">Remarks</th>
            </tr>
          </thead>
          <tbody>
            {subjects.length === 0 ? (
              <tr>
                <td colSpan={isTertiary ? 8 : 7} style={{ textAlign: 'center', padding: 36, color: '#64748b' }}>
                  {isTertiary
                    ? 'No course grades have been published for this semester yet.'
                    : 'No marks have been made available to parents yet for this term. Marks appear once both the Subject Teacher and Class Teacher release them.'}
                </td>
              </tr>
            ) : (
              subjects.map(sub => {
                const isExpanded = !!expandedSubjects[sub.id];
                return (
                  <React.Fragment key={sub.id}>
                    <tr
                      onClick={() => toggleSubject(sub.id)}
                      style={{
                        cursor: 'pointer',
                        background: isExpanded ? '#f8fafc' : 'inherit',
                        transition: 'background 0.15s ease'
                      }}
                    >
                      <td style={{ textAlign: 'center', color: '#94a3b8' }}>
                        <i className={`fas fa-chevron-${isExpanded ? 'down' : 'right'}`} style={{ fontSize: '0.8rem' }}></i>
                      </td>
                      <td style={{ fontWeight: 800, color: '#0f172a' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span>
                            {sub.subjectCode ? `${sub.subjectCode} — ` : ''}{sub.subjectName}
                          </span>
                          {sub.missingWorkCount > 0 && (
                            <span
                              className="portal-badge danger"
                              style={{ padding: '2px 6px', fontSize: '0.7rem' }}
                              title={`${sub.missingWorkCount} missing or overdue work`}
                            >
                              {sub.missingWorkCount} Overdue
                            </span>
                          )}
                        </div>
                      </td>
                      {isTertiary && (
                        <td style={{ textAlign: 'center', fontWeight: 700, color: '#334155' }}>
                          {sub.credits ?? 3}
                        </td>
                      )}
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span style={{ fontWeight: 900, minWidth: 38, color: '#0f172a' }}>
                            {sub.score}%
                          </span>
                          <div style={{ background: '#f1f5f9', borderRadius: 6, height: 6, width: 64, overflow: 'hidden' }}>
                            <div
                              style={{
                                width: `${Math.min(sub.score, 100)}%`,
                                height: '100%',
                                background: sub.score >= 80 ? '#10b981' : sub.score >= 60 ? '#2563eb' : '#f59e0b'
                              }}
                            />
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={`portal-badge ${sub.score >= 75 ? 'success' : sub.score >= 60 ? 'info' : 'warning'}`}>
                          {isTertiary ? sub.grade : `Grade ${sub.grade}`}
                        </span>
                      </td>
                      <td style={{ color: '#475569', fontWeight: 600 }}>
                        {isTertiary
                          ? (sub.gradePoint !== undefined ? sub.gradePoint.toFixed(1) : '—')
                          : (sub.classAverage !== null ? `${sub.classAverage}%` : '—')}
                      </td>
                      <td className="hide-mobile" style={{ color: '#475569', fontSize: '0.85rem' }}>
                        {sub.teacherName || 'Assigned Staff'}
                      </td>
                      <td className="hide-mobile" style={{ color: '#64748b', fontSize: '0.85rem', maxWidth: 260 }}>
                        <span style={{ fontStyle: 'italic', display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                          "{sub.teacherComment || 'Satisfactory work and participation.'}"
                        </span>
                      </td>
                    </tr>

                    {/* Expandable Details Drawer */}
                    {isExpanded && (
                      <tr style={{ background: '#f8fafc' }}>
                        <td colSpan={isTertiary ? 8 : 7} style={{ padding: '16px 24px', borderTop: 'none' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                            {/* Missing / Outstanding Work Warning if any */}
                            {sub.missingWorkCount > 0 && (
                              <div
                                style={{
                                  background: '#fef2f2',
                                  border: '1px solid #fee2e2',
                                  borderRadius: 8,
                                  padding: '10px 14px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 10,
                                  color: '#b91c1c',
                                  fontSize: '0.85rem'
                                }}
                              >
                                <i className="fas fa-exclamation-circle" style={{ fontSize: '1rem' }}></i>
                                <div>
                                  <strong>Outstanding Assignment Action Needed:</strong>
                                  <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                                    {sub.missingWork.map(mw => (
                                      <li key={mw.id}>
                                        {mw.title} ({mw.category}) — Due {mw.dueDate}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              </div>
                            )}

                            {/* Recent Assessments List */}
                            <div>
                              <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', marginBottom: 8 }}>
                                <i className="fas fa-tasks mr-2 text-primary"></i>
                                Recent Assessment Items (Tests & Homework)
                              </div>
                              {sub.recentAssessments.length === 0 ? (
                                <div style={{ fontSize: '0.85rem', color: '#94a3b8', fontStyle: 'italic' }}>
                                  No individual test or homework items recorded yet for this term.
                                </div>
                              ) : (
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
                                  {sub.recentAssessments.map(item => (
                                    <div
                                      key={item.id}
                                      style={{
                                        background: '#ffffff',
                                        border: '1px solid #e2e8f0',
                                        borderRadius: 8,
                                        padding: '10px 12px'
                                      }}
                                    >
                                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
                                        <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#1e293b' }}>
                                          {item.title}
                                        </span>
                                        <span className="portal-badge info" style={{ fontSize: '0.65rem', padding: '1px 5px' }}>
                                          {item.category}
                                        </span>
                                      </div>
                                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', color: '#64748b' }}>
                                        <span>{item.date || 'Recent'}</span>
                                        <span style={{ fontWeight: 800, color: '#0f172a' }}>
                                          {item.score !== null ? `${item.score} / ${item.maxScore}` : 'Pending'}
                                        </span>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            {/* Teacher Comments Quote */}
                            <div
                              style={{
                                background: '#ffffff',
                                border: '1px solid #e2e8f0',
                                borderLeft: '3px solid #2563eb',
                                borderRadius: 8,
                                padding: '10px 14px'
                              }}
                            >
                              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: 4 }}>
                                Teacher Feedback & Remarks ({sub.teacherName || 'Subject Teacher'})
                              </div>
                              <p style={{ margin: 0, fontSize: '0.875rem', color: '#1e293b', fontStyle: 'italic' }}>
                                "{sub.teacherComment || 'Demonstrating consistent effort and understanding across the syllabus topics.'}"
                              </p>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </PaginatedTable>
      </div>
    </div>
  );

  // ─────────────────────────────────────────────────────────────
  // TAB 3: REPORT CARDS (K-12) OR OFFICIAL TRANSCRIPTS (TERTIARY)
  // ─────────────────────────────────────────────────────────────
  const reportCardsTab = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Principal's / Registrar's Comment Highlight Quote Block (most recent released term) */}
      {principalComment && (
        <div
          style={{
            background: 'linear-gradient(135deg, #eff6ff 0%, #f0fdf4 100%)',
            border: '1px solid #bfdbfe',
            borderLeft: '5px solid #2563eb',
            borderRadius: 12,
            padding: 20,
            boxShadow: '0 2px 8px -2px rgba(37, 99, 235, 0.08)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <i className="fas fa-quote-left" style={{ color: '#2563eb', fontSize: '1.1rem' }}></i>
            <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#1e3a8a', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              {isTertiary ? `Registrar / Dean's Remarks` : `Headmaster & Principal's Remarks`} — {principalComment.term} {principalComment.year}
            </span>
          </div>
          <p style={{ margin: '0 0 10px', fontSize: '1rem', color: '#1e293b', fontStyle: 'italic', lineHeight: 1.6 }}>
            "{principalComment.comment || 'A focused, hardworking student demonstrating commendable academic progress.'}"
          </p>
          {!isTertiary && principalComment.classTeacherComment && (
            <div style={{ borderTop: '1px dashed #cbd5e1', paddingTop: 10, marginTop: 8, fontSize: '0.875rem', color: '#475569' }}>
              <strong>Class Teacher's Observation:</strong> "{principalComment.classTeacherComment}"
            </div>
          )}
        </div>
      )}

      {/* Cumulative Academic Transcript Card (Tertiary Only) */}
      {isTertiary && data?.cumulativeTranscriptDownloadUrl && (
        <div
          className="portal-card"
          style={{
            padding: '20px 24px',
            borderRadius: 12,
            border: '1px solid #bfdbfe',
            background: 'linear-gradient(135deg, #eff6ff 0%, #ffffff 100%)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 16
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ width: 46, height: 46, borderRadius: 10, background: '#1e3a8a', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
              <i className="fas fa-scroll"></i>
            </div>
            <div>
              <h4 style={{ margin: '0 0 4px', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                Cumulative Official Academic Transcript
              </h4>
              <div style={{ fontSize: '0.82rem', color: '#475569' }}>
                Complete multi-semester course ledger, credits earned ({overview?.totalCredits ?? 0}), and cumulative GPA ({(overview?.cumulativeGpa ?? overview?.gpa ?? 0).toFixed(2)}).
              </div>
            </div>
          </div>
          <button
            className="portal-btn-primary"
            style={{ padding: '9px 18px', fontSize: '0.85rem', fontWeight: 700 }}
            onClick={() => handleDownloadPdf(`cumulative-transcript-${data.student.id}`, 'Cumulative_Transcript')}
            disabled={downloadingPdf}
          >
            <i className="fas fa-download mr-2"></i>
            {downloadingPdf ? 'Generating...' : 'Download Cumulative Transcript PDF'}
          </button>
        </div>
      )}

      {/* Generated Reports / Transcripts List (Sorted newest first) */}
      <div>
        <div style={{ marginBottom: 16 }}>
          <h3 style={{ margin: '0 0 4px', fontSize: '1.1rem', fontWeight: 800, color: '#1e293b' }}>
            {isTertiary ? 'Released Semester Transcripts' : 'Official Released Term Report Cards'}
          </h3>
          <p style={{ margin: 0, color: '#64748b', fontSize: '0.85rem' }}>
            {isTertiary
              ? 'Preview or download official semester academic transcripts authorized by the Registrar.'
              : 'Preview or download official end-of-term report cards once released by the Class Teacher.'}
          </p>
        </div>

        {reports.length === 0 ? (
          <div className="portal-card" style={{ textAlign: 'center', padding: 48, background: '#f8fafc' }}>
            <i className={`fas ${isTertiary ? 'fa-scroll' : 'fa-file-invoice'}`} style={{ fontSize: '2.5rem', color: '#cbd5e1', marginBottom: 12 }}></i>
            <h4 style={{ margin: '0 0 6px', color: '#334155' }}>
              {isTertiary ? 'No Official Transcripts Released Yet' : 'No Official Term Reports Released Yet'}
            </h4>
            <p style={{ margin: 0, color: '#64748b', fontSize: '0.85rem' }}>
              {isTertiary
                ? 'Official transcripts will appear here as soon as they are verified and published by the institution.'
                : 'Term report cards will appear here once the Class Teacher releases the reports for the term.'}
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {reports.map(rep => (
              <div
                key={rep.id}
                className="portal-card"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 16,
                  padding: '18px 24px',
                  borderRadius: 12,
                  border: '1px solid #e2e8f0',
                  background: '#ffffff'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 10,
                      background: '#eff6ff',
                      color: '#2563eb',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '1.2rem'
                    }}
                  >
                    <i className={`fas ${isTertiary ? 'fa-scroll' : 'fa-file-alt'}`}></i>
                  </div>
                  <div>
                    <h4 style={{ margin: '0 0 4px', fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>
                      {rep.term} {rep.year} {isTertiary ? 'Official Transcript' : 'Official Term Report'}
                    </h4>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: '0.8rem', color: '#64748b' }}>
                      <span>Released: {rep.availableDate}</span>
                      <span>•</span>
                      <span className="portal-badge success" style={{ padding: '1px 6px', fontSize: '0.7rem' }}>
                        {isTertiary ? 'Verified & Issued' : 'Released by Class Teacher'}
                      </span>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    className="portal-btn-secondary"
                    style={{ padding: '8px 16px', fontSize: '0.85rem', fontWeight: 700 }}
                    onClick={() => openPreviewModal(rep)}
                  >
                    <i className="fas fa-eye mr-1"></i> View
                  </button>
                  <button
                    className="portal-btn-primary"
                    style={{ padding: '8px 16px', fontSize: '0.85rem', fontWeight: 700 }}
                    onClick={() => handleDownloadPdf(rep.id, `${rep.term}_${rep.year}`)}
                    disabled={downloadingPdf}
                  >
                    <i className="fas fa-download mr-1"></i> Download PDF
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Hidden container for jsPDF / html2canvas preview render */}
      <div style={{ position: 'fixed', left: -9999, top: 0, width: 800 }} aria-hidden="true">
        <div id="report-card-print-target">
          {previewReport && (
            <ReportDocument
              data={{
                ...previewReport,
                schoolType: data?.institutionType || template?.school?.type || (isTertiary ? 'tertiary' : 'primary')
              }}
              template={template || { config: { primaryColor: '#1e3a8a' } }}
            />
          )}
        </div>
      </div>

      {/* In-Page Report / Transcript Viewer Modal */}
      {previewReport && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: 20
          }}
          onClick={() => setPreviewReport(null)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: 16,
              maxWidth: 860,
              width: '100%',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
              overflow: 'hidden'
            }}
            onClick={e => e.stopPropagation()}
          >
            <div
              style={{
                padding: '16px 24px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}>
                  {previewReport.term} {previewReport.year} {isTertiary ? 'Academic Transcript Preview' : 'Term Report Card Preview'}
                </h3>
                <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
                  Student: {previewReport.name || data?.student.name}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <button
                  className="portal-btn-primary"
                  style={{ padding: '6px 14px', fontSize: '0.8rem' }}
                  onClick={() => handleDownloadPdf(previewReport.id, `${previewReport.term}_${previewReport.year}`)}
                >
                  <i className="fas fa-download mr-1"></i> Download PDF
                </button>
                <button
                  className="portal-btn-ghost"
                  style={{ padding: '6px 10px', fontSize: '1.1rem' }}
                  onClick={() => setPreviewReport(null)}
                >
                  <i className="fas fa-times"></i>
                </button>
              </div>
            </div>
            <div style={{ padding: 24, overflowY: 'auto', background: '#f8fafc' }}>
              <div style={{ background: '#ffffff', padding: 24, borderRadius: 8, border: '1px solid #e2e8f0' }}>
                <ReportDocument
                  data={{
                    ...previewReport,
                    schoolType: data?.institutionType || template?.school?.type || (isTertiary ? 'tertiary' : 'primary')
                  }}
                  template={template || { config: { primaryColor: '#1e3a8a' } }}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  // ─────────────────────────────────────────────────────────────
  // TAB 4: HISTORY (Year-on-Year Summary)
  // ─────────────────────────────────────────────────────────────
  const historyTab = (
    <div>
      <div style={{ marginBottom: 16 }}>
        <h3 style={{ margin: '0 0 4px', fontSize: '1.1rem', fontWeight: 800, color: '#1e293b' }}>
          {isTertiary ? 'Cumulative Academic Transcript Ledger' : 'Year-on-Year Academic Ledger'}
        </h3>
        <p style={{ margin: 0, color: '#64748b', fontSize: '0.85rem' }}>
          {isTertiary
            ? 'Cumulative academic performance by year. Click any year to expand semester GPA and course credits.'
            : 'Cumulative annual performance history. Click any year to reveal its Term 1, Term 2, and Term 3 breakdown inline.'}
        </p>
      </div>

      <div className="portal-card" style={{ padding: 0, overflow: 'hidden' }}>
        <PaginatedTable className="portal-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={{ width: '32px' }}></th>
              <th>Year</th>
              <th>{isTertiary ? 'Programme / Intake' : 'Class'}</th>
              <th>{isTertiary ? 'GPA / Average' : 'Average Score'}</th>
              <th>{isTertiary ? 'Credits & GPA' : 'Standing / Position'}</th>
              <th>{isTertiary ? 'Classification' : 'Final Grade'}</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {history.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: 32, color: '#64748b' }}>
                  No historical academic years recorded yet.
                </td>
              </tr>
            ) : (
              history.map(item => {
                const isExpanded = !!expandedHistoryYears[item.year];
                return (
                  <React.Fragment key={item.year}>
                    <tr
                      onClick={() => toggleHistoryYear(item.year)}
                      style={{
                        cursor: 'pointer',
                        background: isExpanded ? '#f8fafc' : 'inherit',
                        transition: 'background 0.15s ease'
                      }}
                    >
                      <td style={{ textAlign: 'center', color: '#94a3b8' }}>
                        <i className={`fas fa-chevron-${isExpanded ? 'down' : 'right'}`} style={{ fontSize: '0.8rem' }}></i>
                      </td>
                      <td style={{ fontWeight: 800, color: '#0f172a' }}>
                        {item.year}
                      </td>
                      <td style={{ color: '#334155', fontWeight: 600 }}>
                        {item.className}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span style={{ fontWeight: 900, minWidth: 38, color: '#0f172a' }}>
                            {item.average}%
                          </span>
                          <div style={{ background: '#f1f5f9', borderRadius: 6, height: 6, width: 64, overflow: 'hidden' }}>
                            <div
                              style={{
                                width: `${Math.min(item.average, 100)}%`,
                                height: '100%',
                                background: item.average >= 80 ? '#10b981' : item.average >= 60 ? '#2563eb' : '#f59e0b'
                              }}
                            />
                          </div>
                        </div>
                      </td>
                      <td style={{ color: '#475569', fontWeight: 700 }}>
                        {item.position}
                      </td>
                      <td>
                        <span className={`portal-badge ${item.average >= 80 ? 'success' : item.average >= 60 ? 'info' : 'warning'}`}>
                          Grade {item.finalGrade}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`portal-badge ${item.status === 'In Progress' ? 'warning' : 'success'}`}
                          style={{ fontSize: '0.75rem', padding: '3px 8px' }}
                        >
                          {item.status}
                        </span>
                      </td>
                    </tr>

                    {/* Inline Term 1 / 2 / 3 Breakdown */}
                    {isExpanded && (
                      <tr style={{ background: '#f8fafc' }}>
                        <td colSpan={7} style={{ padding: '16px 24px', borderTop: 'none' }}>
                          <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', marginBottom: 10 }}>
                            <i className="fas fa-layer-group mr-2 text-primary"></i>
                            {item.year} Academic Terms Breakdown
                          </div>
                          {item.terms.length === 0 ? (
                            <div style={{ fontSize: '0.85rem', color: '#94a3b8', fontStyle: 'italic' }}>
                              No detailed term scores recorded for this year.
                            </div>
                          ) : (
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
                              {item.terms.map((t, idx) => (
                                <div
                                  key={idx}
                                  style={{
                                    background: '#ffffff',
                                    border: '1px solid #e2e8f0',
                                    borderRadius: 10,
                                    padding: '12px 14px'
                                  }}
                                >
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                                    <span style={{ fontWeight: 800, color: '#1e293b', fontSize: '0.9rem' }}>
                                      {t.term}
                                    </span>
                                    <span className="portal-badge info" style={{ fontSize: '0.7rem' }}>
                                      {isTertiary ? t.grade : `Grade ${t.grade}`}
                                    </span>
                                  </div>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                                    <span style={{ fontSize: '1.25rem', fontWeight: 900, color: '#0f172a' }}>
                                      {isTertiary && t.gpa !== null && t.gpa !== undefined ? `${t.gpa.toFixed(2)} GPA` : `${t.average}%`}
                                    </span>
                                    <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                                      {t.subjectsCount} {isTertiary ? 'courses' : 'subjects'}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </PaginatedTable>
      </div>
    </div>
  );

  const tabs: TabItem[] = [
    {
      id: 'overview',
      label: 'Overview',
      icon: 'fas fa-tachometer-alt',
      content: overviewTab
    },
    {
      id: 'subject-breakdown',
      label: isTertiary ? 'Course Breakdown' : 'Subject Breakdown',
      icon: 'fas fa-list-check',
      content: subjectBreakdownTab
    },
    {
      id: 'report-cards',
      label: isTertiary ? 'Official Transcripts' : 'Report Cards',
      icon: isTertiary ? 'fas fa-scroll' : 'fas fa-file-invoice',
      badge: reports.length > 0 ? reports.length : undefined,
      content: reportCardsTab
    },
    {
      id: 'history',
      label: isTertiary ? 'Transcript History' : 'History',
      icon: 'fas fa-history',
      content: historyTab
    }
  ];

  return (
    <TabbedPage
      title={isTertiary ? 'Academic Transcripts & Results' : 'Academic Performance'}
      subtitle={
        isTertiary
          ? `Review published course results, GPA progression, and official transcripts for ${data?.student.name || activeEntity?.name || 'your student'}.`
          : `Review released marks, assessment breakdown, official term report cards, and historical records for ${data?.student.name || activeEntity?.name || 'your child'}.`
      }
      tabs={tabs}
      defaultTab={initialTab}
      paramName="tab"
    />
  );
}
