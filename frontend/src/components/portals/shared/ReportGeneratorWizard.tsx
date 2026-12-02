import React, { useState, useEffect, useMemo, useCallback } from 'react';
import api from '../../../lib/api';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import ReportDocument from './ReportDocument';
import { useTerminology } from '../../../hooks/useTerminology';
import { useToast } from '../../../context/ToastContext';

export interface AcademicReportCategory {
  id: string;
  label: string;
  description: string;
  icon: string;
  requiredFilters: Array<'class' | 'term' | 'year' | 'examType' | 'subject'>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const ACADEMIC_REPORT_CATEGORIES: AcademicReportCategory[] = [
  {
    id: 'TERMLY_REPORTS',
    label: 'Termly Report Cards',
    description: 'Comprehensive student report cards with subject grades, remarks, and GPA summaries',
    icon: 'fa-graduation-cap',
    requiredFilters: ['term', 'year', 'class', 'examType']
  },
  {
    id: 'BROADSHEET',
    label: 'Class Broadsheet / Marksheet',
    description: 'Cross-subject master marksheet, totals, averages, and class position rankings',
    icon: 'fa-table',
    requiredFilters: ['term', 'year', 'class', 'examType']
  },
  {
    id: 'SUBJECT_ANALYSIS',
    label: 'Subject Analysis',
    description: 'Subject-specific pass rates, grade distribution charts, and cohort variance',
    icon: 'fa-chart-pie',
    requiredFilters: ['term', 'year', 'class', 'subject', 'examType']
  },
  {
    id: 'MERIT_FAILURE',
    label: 'Failure / Merit List',
    description: 'Honor roll academic merit lists and academic intervention / failure tracking',
    icon: 'fa-award',
    requiredFilters: ['term', 'year', 'class', 'examType']
  },
  {
    id: 'CA_SUMMARY',
    label: 'Continuous Assessment Summary',
    description: 'Cumulative aggregates of assignments, coursework, tests, and practicals',
    icon: 'fa-tasks',
    requiredFilters: ['term', 'year', 'class']
  }
];

// eslint-disable-next-line react-refresh/only-export-components
export const EXAM_TYPES = [
  'End-of-Term Examination',
  'Mid-Term Assessment',
  'Continuous Assessment (CA)',
  'Mock / Trial Examination',
  'National Exam Preparedness'
] as const;

interface Props {
  role: 'ADMIN' | 'TEACHER';
  allowedTypes?: string[];
  initialReportType?: string;
  initialClassId?: string;
  onReportTypeChange?: (type: string) => void;
}

interface ReportRecord {
  id: string;
  name?: string;
  studentName?: string;
  studentId?: string;
  admissionNumber?: string;
  className?: string;
  class?: { name?: string };
  average?: number;
  overallAverage?: number;
  totalScore?: number;
  rank?: number | string;
  position?: number | string;
  grades?: Array<{ subject?: string; score?: number; grade?: string }>;
  subjects?: Array<{ name?: string; score?: number; grade?: string }>;
  status?: string;
  [key: string]: unknown;
}

const ReportGeneratorWizard: React.FC<Props> = ({
  allowedTypes,
  initialReportType,
  initialClassId,
  onReportTypeChange
}) => {
  const { isTertiary } = useTerminology();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [classes, setClasses] = useState<Array<{ id: string; name: string }>>([]);
  const [subjects, setSubjects] = useState<Array<{ id: string; name: string; code?: string }>>([]);
  const [reportType, setReportType] = useState(initialReportType || 'TERMLY_REPORTS');
  const [filters, setFilters] = useState({
    classId: initialClassId || '',
    term: isTertiary ? 'Semester 1' : 'Term 1',
    year: new Date().getFullYear().toString(),
    examType: 'End-of-Term Examination',
    subjectId: ''
  });

  const [dataList, setDataList] = useState<ReportRecord[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [template, setTemplate] = useState<Record<string, unknown> | null>(null);
  const [progress, setProgress] = useState(0);
  const [searchTerm, setSearchTerm] = useState('');
  const [previewItem, setPreviewItem] = useState<ReportRecord | null>(null);
  const [globalComment, setGlobalComment] = useState('');
  const [publishConfig, setPublishConfig] = useState({ toStudent: true, toParent: true });
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);

  const categories = useMemo(() => {
    const base = allowedTypes
      ? ACADEMIC_REPORT_CATEGORIES.filter(
          c => allowedTypes.includes(c.id) || (c.id === 'TERMLY_REPORTS' && allowedTypes.includes('ACADEMIC'))
        )
      : ACADEMIC_REPORT_CATEGORIES;
    if (!isTertiary) return base;
    return base.map(c =>
      c.id === 'TERMLY_REPORTS'
        ? {
            ...c,
            label: 'Official Academic Transcripts',
            description: 'Official semester and cumulative student transcripts with credits, GPA, and registrar seal'
          }
        : c
    );
  }, [allowedTypes, isTertiary]);

  const activeCategory = useMemo(
    () => categories.find(c => c.id === reportType) || categories[0] || ACADEMIC_REPORT_CATEGORIES[0],
    [categories, reportType]
  );

  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 8 }, (_, i) => (currentYear - 3 + i).toString());
  const termOptions = isTertiary ? ['Semester 1', 'Semester 2'] : ['Term 1', 'Term 2', 'Term 3'];

  useEffect(() => {
    if (initialReportType && initialReportType !== reportType) {
      setReportType(initialReportType);
    }
  }, [initialReportType, reportType]);

  useEffect(() => {
    if (initialClassId !== undefined && initialClassId !== filters.classId) {
      setFilters(prev => ({ ...prev, classId: initialClassId }));
    }
  }, [initialClassId, filters.classId]);

  useEffect(() => {
    const loadLookups = async () => {
      const [clsRes, subRes, tplRes] = await Promise.allSettled([
        api.get('/api/reports/classes'),
        api.get('/api/subjects'),
        api.get('/api/reports/template')
      ]);
      if (clsRes.status === 'fulfilled') {
        const list = Array.isArray(clsRes.value.data) ? clsRes.value.data : [];
        setClasses(list);
        if (list.length === 1 && !initialClassId) {
          setFilters(prev => ({ ...prev, classId: list[0].id }));
        }
      }
      if (subRes.status === 'fulfilled') {
        setSubjects(Array.isArray(subRes.value.data) ? subRes.value.data : []);
      }
      if (tplRes.status === 'fulfilled') {
        setTemplate(tplRes.value.data || null);
      }
    };
    loadLookups();
  }, [initialClassId]);

  const fetchReportData = useCallback(async () => {
    setLoading(true);
    try {
      let endpoint = `/api/reports/preview?type=${encodeURIComponent(reportType)}&term=${encodeURIComponent(filters.term)}&year=${encodeURIComponent(filters.year)}&examType=${encodeURIComponent(filters.examType)}`;
      if (filters.classId) endpoint += `&classId=${encodeURIComponent(filters.classId)}`;
      if (filters.subjectId && reportType === 'SUBJECT_ANALYSIS') {
        endpoint += `&subjectId=${encodeURIComponent(filters.subjectId)}`;
      }
      const res = await api.get(endpoint);
      const rows: ReportRecord[] = Array.isArray(res.data) ? res.data : [];
      setDataList(rows);
      setSelectedIds([]);
      setHasLoadedOnce(true);
    } catch {
      showToast('Could not load report records for the selected filters.', 'error');
    } finally {
      setLoading(false);
    }
  }, [reportType, filters.term, filters.year, filters.examType, filters.classId, filters.subjectId, showToast]);

  // Auto-load results whenever report type or filters change (single-screen live workspace)
  useEffect(() => {
    fetchReportData();
  }, [fetchReportData]);

  const getRowName = (item: ReportRecord) =>
    String(item.name || item.studentName || item.subject || item.title || item.id || 'Record');

  const getRowAverage = (item: ReportRecord): number | null => {
    const raw = item.average ?? item.overallAverage ?? item.averageScore;
    if (typeof raw === 'number' && !Number.isNaN(raw)) return raw;
    if (typeof raw === 'string' && raw.trim() !== '' && !Number.isNaN(Number(raw))) return Number(raw);
    const list = item.grades || item.subjects;
    if (Array.isArray(list) && list.length > 0) {
      const nums = list.map(g => Number(g.score)).filter(n => !Number.isNaN(n));
      if (nums.length > 0) return nums.reduce((a, b) => a + b, 0) / nums.length;
    }
    return null;
  };

  const filteredData = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return dataList;
    return dataList.filter(item => {
      const name = getRowName(item).toLowerCase();
      const sid = String(item.studentId || item.admissionNumber || '').toLowerCase();
      const cls = String(item.className || item.class?.name || '').toLowerCase();
      return name.includes(q) || sid.includes(q) || cls.includes(q);
    });
  }, [dataList, searchTerm]);

  const cohortStats = useMemo(() => {
    const avgs = filteredData.map(getRowAverage).filter((v): v is number => v !== null);
    const mean = avgs.length > 0 ? avgs.reduce((a, b) => a + b, 0) / avgs.length : null;
    const passed = avgs.filter(v => v >= 50).length;
    const passRate = avgs.length > 0 ? Math.round((passed / avgs.length) * 100) : null;
    const supportCount = avgs.filter(v => v < 50).length;
    return { mean, passRate, supportCount };
  }, [filteredData]);

  const handleToggleId = (id: string) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]));
  };

  const handleSelectAll = () => {
    if (selectedIds.length === filteredData.length && filteredData.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredData.map(item => item.id));
    }
  };

  const renderItemToPdf = async (item: ReportRecord, container: HTMLDivElement): Promise<jsPDF> => {
    const wrapper = document.createElement('div');
    container.appendChild(wrapper);
    const root = createRoot(wrapper);
    const schoolType = (template as { school?: { type?: string } } | null)?.school?.type;
    flushSync(() => {
      root.render(
        <ReportDocument
          data={{
            ...item,
            type: reportType,
            term: filters.term,
            year: filters.year,
            globalComment,
            schoolType
          }}
          template={template || { config: { primaryColor: '#2563eb' } }}
        />
      );
    });
    await new Promise(r => setTimeout(r, 90));
    const canvas = await html2canvas(wrapper.firstChild as HTMLElement, {
      scale: 2,
      useCORS: true,
      logging: false
    });
    const imgData = canvas.toDataURL('image/png');
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
    pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
    root.unmount();
    wrapper.remove();
    return pdf;
  };

  const handleDirectDownload = async (item: ReportRecord) => {
    setExporting(true);
    const container = document.createElement('div');
    container.style.position = 'absolute';
    container.style.left = '-9999px';
    container.style.top = '0';
    document.body.appendChild(container);
    try {
      const pdf = await renderItemToPdf(item, container);
      const safeName = getRowName(item).replace(/[^a-zA-Z0-9]+/g, '_');
      pdf.save(`${safeName}_${filters.term.replace(/\s+/g, '_')}_${filters.year}.pdf`);
      showToast(`Downloaded PDF for ${getRowName(item)}`, 'success');
    } catch {
      showToast('Failed to generate PDF document.', 'error');
    } finally {
      if (document.body.contains(container)) document.body.removeChild(container);
      setExporting(false);
    }
  };

  const generatePDFBatch = async (isZip: boolean) => {
    const ids = selectedIds.length > 0 ? selectedIds : filteredData.map(d => d.id);
    if (ids.length === 0) return;
    setExporting(true);
    setProgress(0);
    const zip = isZip ? new JSZip() : null;
    const container = document.createElement('div');
    container.style.position = 'absolute';
    container.style.left = '-9999px';
    container.style.top = '0';
    document.body.appendChild(container);

    try {
      for (let i = 0; i < ids.length; i++) {
        const item = dataList.find(d => d.id === ids[i]);
        if (!item) continue;
        const pdf = await renderItemToPdf(item, container);
        const safeName = getRowName(item).replace(/[^a-zA-Z0-9]+/g, '_');
        if (zip) {
          zip.file(`${safeName}_${filters.year}.pdf`, pdf.output('blob'));
        } else {
          pdf.save(`${safeName}_${filters.year}.pdf`);
        }
        setProgress(Math.round(((i + 1) / ids.length) * 100));
      }
      if (zip) {
        const content = await zip.generateAsync({ type: 'blob' });
        saveAs(content, `${reportType}_${filters.term.replace(/\s+/g, '_')}_${filters.year}.zip`);
      }
      showToast(`Generated ${ids.length} ${isZip ? 'ZIP-bundled ' : ''}PDF report(s)!`, 'success');
    } catch {
      showToast('Error while generating batch PDFs.', 'error');
    } finally {
      if (document.body.contains(container)) document.body.removeChild(container);
      setExporting(false);
      setProgress(0);
    }
  };

  const handleExportCsv = () => {
    const rows = selectedIds.length > 0 ? filteredData.filter(d => selectedIds.includes(d.id)) : filteredData;
    if (rows.length === 0) return;
    const headers = ['Name', 'Student ID', 'Class', 'Subjects', 'Average (%)', 'Rank'];
    const csvLines = [
      headers.join(','),
      ...rows.map(item => {
        const avg = getRowAverage(item);
        const subjCount = (item.grades || item.subjects || []).length;
        return [
          `"${getRowName(item).replace(/"/g, '""')}"`,
          `"${String(item.studentId || item.admissionNumber || '')}"`,
          `"${String(item.className || item.class?.name || '')}"`,
          subjCount,
          avg !== null ? avg.toFixed(1) : '',
          `"${String(item.rank ?? item.position ?? '')}"`
        ].join(',');
      })
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    saveAs(blob, `${reportType}_${filters.term.replace(/\s+/g, '_')}_${filters.year}.csv`);
    showToast(`Exported ${rows.length} record(s) to CSV`, 'success');
  };

  const publishSnapshots = async () => {
    const ids = selectedIds.length > 0 ? selectedIds : filteredData.map(d => d.id);
    if (ids.length === 0) return;
    if (reportType !== 'ACADEMIC' && reportType !== 'TERMLY_REPORTS') {
      showToast('Portal publishing is available for Termly Report Cards / Transcripts.', 'warning');
      return;
    }
    setExporting(true);
    try {
      await api.post('/api/reports/snapshot', {
        studentIds: ids,
        term: filters.term,
        year: filters.year,
        publishStudent: publishConfig.toStudent,
        publishParent: publishConfig.toParent
      });
      showToast(`Published ${ids.length} report card(s) to selected portals!`, 'success');
    } catch {
      showToast('Failed to publish report snapshots.', 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Single-Row Control & Filter Bar */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 16,
          padding: '16px 20px',
          boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: '#eff6ff',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <i className={`fas ${activeCategory.icon}`} />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: '1rem', color: '#0f172a' }}>{activeCategory.label}</div>
              <div style={{ fontSize: '0.78rem', color: '#64748b' }}>{activeCategory.description}</div>
            </div>
          </div>

          {/* Inline Report Type Dropdown for standalone/Teacher usage */}
          {!onReportTypeChange && (
            <select
              className="portal-input"
              value={reportType}
              onChange={e => setReportType(e.target.value)}
              style={{ width: 'auto', minWidth: 220, fontWeight: 700, fontSize: '0.84rem' }}
            >
              {categories.map(c => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          )}
        </div>

        {/* Inline Parameter Controls (No Steps!) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: 10, alignItems: 'end' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', marginBottom: 4 }}>
              Academic Period
            </label>
            <select
              className="portal-input"
              value={filters.term}
              onChange={e => setFilters(p => ({ ...p, term: e.target.value }))}
            >
              {termOptions.map(tm => (
                <option key={tm} value={tm}>{tm}</option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', marginBottom: 4 }}>
              Year
            </label>
            <select
              className="portal-input"
              value={filters.year}
              onChange={e => setFilters(p => ({ ...p, year: e.target.value }))}
            >
              {years.map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', marginBottom: 4 }}>
              Class / Stream
            </label>
            <select
              className="portal-input"
              value={filters.classId}
              onChange={e => setFilters(p => ({ ...p, classId: e.target.value }))}
            >
              <option value="">All Classes</option>
              {classes.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          {activeCategory.requiredFilters.includes('examType') && (
            <div>
              <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', marginBottom: 4 }}>
                Assessment Type
              </label>
              <select
                className="portal-input"
                value={filters.examType}
                onChange={e => setFilters(p => ({ ...p, examType: e.target.value }))}
              >
                {EXAM_TYPES.map(ex => (
                  <option key={ex} value={ex}>{ex}</option>
                ))}
              </select>
            </div>
          )}

          {reportType === 'SUBJECT_ANALYSIS' && (
            <div>
              <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', marginBottom: 4 }}>
                Subject
              </label>
              <select
                className="portal-input"
                value={filters.subjectId}
                onChange={e => setFilters(p => ({ ...p, subjectId: e.target.value }))}
              >
                <option value="">All Subjects</option>
                {subjects.map(s => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={fetchReportData}
            disabled={loading}
            style={{
              height: 40,
              borderRadius: 10,
              border: 'none',
              background: '#0f172a',
              color: '#ffffff',
              fontWeight: 700,
              fontSize: '0.84rem',
              cursor: loading ? 'wait' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: '0 16px'
            }}
          >
            <i className={`fas ${loading ? 'fa-spinner fa-spin' : 'fa-sync-alt'}`} />
            {loading ? 'Loading...' : 'Refresh Results'}
          </button>
        </div>
      </div>

      {/* Live Cohort Metrics Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 14, padding: '14px 16px' }}>
          <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Records Loaded</div>
          <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#0f172a', marginTop: 2 }}>{filteredData.length}</div>
        </div>
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 14, padding: '14px 16px' }}>
          <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Cohort Average</div>
          <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#2563eb', marginTop: 2 }}>
            {cohortStats.mean !== null ? `${cohortStats.mean.toFixed(1)}%` : '—'}
          </div>
        </div>
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 14, padding: '14px 16px' }}>
          <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Pass Rate (≥50%)</div>
          <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#059669', marginTop: 2 }}>
            {cohortStats.passRate !== null ? `${cohortStats.passRate}%` : '—'}
          </div>
        </div>
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 14, padding: '14px 16px' }}>
          <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Needs Support (&lt;50%)</div>
          <div style={{ fontSize: '1.45rem', fontWeight: 900, color: cohortStats.supportCount > 0 ? '#dc2626' : '#0f172a', marginTop: 2 }}>
            {cohortStats.supportCount}
          </div>
        </div>
      </div>

      {/* Results Table + Bulk Export & Publish Bar */}
      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 16, overflow: 'hidden' }}>
        <div
          style={{
            padding: '14px 18px',
            background: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10
          }}
        >
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', flex: '1 1 280px' }}>
            <input
              type="text"
              className="portal-input"
              placeholder="Search student, ID, or class..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              style={{ maxWidth: 260, fontSize: '0.84rem' }}
            />
            <input
              type="text"
              className="portal-input"
              placeholder="Optional Head's remark stamped on PDFs..."
              value={globalComment}
              onChange={e => setGlobalComment(e.target.value)}
              style={{ maxWidth: 280, fontSize: '0.84rem' }}
            />
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="portal-btn-secondary"
              disabled={exporting || filteredData.length === 0}
              onClick={handleExportCsv}
              style={{ padding: '7px 12px', borderRadius: 9, fontSize: '0.8rem', fontWeight: 700 }}
            >
              <i className="fas fa-file-csv" style={{ marginRight: 6, color: '#059669' }} />
              CSV
            </button>
            <button
              type="button"
              className="portal-btn-secondary"
              disabled={exporting || filteredData.length === 0}
              onClick={() => generatePDFBatch(true)}
              style={{ padding: '7px 12px', borderRadius: 9, fontSize: '0.8rem', fontWeight: 700 }}
            >
              <i className="fas fa-file-archive" style={{ marginRight: 6, color: '#7c3aed' }} />
              Bulk ZIP ({selectedIds.length || filteredData.length})
            </button>
            {(reportType === 'TERMLY_REPORTS' || reportType === 'ACADEMIC') && (
              <>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.76rem', fontWeight: 700, color: '#475569' }}>
                  <input
                    type="checkbox"
                    checked={publishConfig.toParent}
                    onChange={e => setPublishConfig(p => ({ ...p, toParent: e.target.checked }))}
                  />
                  Parents
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.76rem', fontWeight: 700, color: '#475569' }}>
                  <input
                    type="checkbox"
                    checked={publishConfig.toStudent}
                    onChange={e => setPublishConfig(p => ({ ...p, toStudent: e.target.checked }))}
                  />
                  Students
                </label>
                <button
                  type="button"
                  disabled={exporting || filteredData.length === 0}
                  onClick={publishSnapshots}
                  style={{
                    padding: '7px 14px',
                    borderRadius: 9,
                    border: 'none',
                    background: '#059669',
                    color: '#ffffff',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  <i className="fas fa-paper-plane" style={{ marginRight: 6 }} />
                  Publish ({selectedIds.length || filteredData.length})
                </button>
              </>
            )}
          </div>
        </div>

        {exporting && progress > 0 && (
          <div style={{ padding: '8px 18px', background: '#eff6ff', borderBottom: '1px solid #bfdbfe', fontSize: '0.8rem', fontWeight: 700, color: '#1d4ed8' }}>
            Generating PDFs... {progress}%
            <div style={{ marginTop: 4, height: 6, borderRadius: 999, background: '#dbeafe', overflow: 'hidden' }}>
              <div style={{ width: `${progress}%`, height: '100%', background: '#2563eb', transition: 'width 0.2s ease' }} />
            </div>
          </div>
        )}

        {loading ? (
          <div style={{ padding: 48, textAlign: 'center', color: '#64748b' }}>
            <i className="fas fa-spinner fa-spin" style={{ marginRight: 8 }} />
            Loading {activeCategory.label}...
          </div>
        ) : filteredData.length === 0 ? (
          <div style={{ padding: 48, textAlign: 'center', color: '#64748b' }}>
            <div style={{ fontSize: '1rem', fontWeight: 800, color: '#334155', marginBottom: 6 }}>
              {hasLoadedOnce ? 'No matching academic records found for these filters' : 'Select filters to load report data'}
            </div>
            <div style={{ fontSize: '0.84rem' }}>
              Make sure marks have been entered for <strong>{filters.term} {filters.year}</strong> or switch Class / Assessment Type above.
            </div>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
                  <th style={{ padding: '11px 16px', width: 36 }}>
                    <input
                      type="checkbox"
                      checked={selectedIds.length === filteredData.length && filteredData.length > 0}
                      onChange={handleSelectAll}
                    />
                  </th>
                  <th style={{ padding: '11px 16px' }}>Student / Record</th>
                  <th style={{ padding: '11px 16px' }}>Class</th>
                  <th style={{ padding: '11px 16px' }}>Subjects</th>
                  <th style={{ padding: '11px 16px' }}>Average</th>
                  <th style={{ padding: '11px 16px' }}>Rank</th>
                  <th style={{ padding: '11px 16px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredData.slice(0, 100).map(item => {
                  const avg = getRowAverage(item);
                  const subjCount = (item.grades || item.subjects || []).length;
                  const checked = selectedIds.includes(item.id);
                  const avgColor = avg === null ? '#64748b' : avg >= 70 ? '#059669' : avg >= 50 ? '#2563eb' : '#dc2626';
                  const avgBg = avg === null ? '#f1f5f9' : avg >= 70 ? '#ecfdf5' : avg >= 50 ? '#eff6ff' : '#fef2f2';
                  return (
                    <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9', background: checked ? '#f8fafc' : '#ffffff' }}>
                      <td style={{ padding: '11px 16px' }}>
                        <input type="checkbox" checked={checked} onChange={() => handleToggleId(item.id)} />
                      </td>
                      <td style={{ padding: '11px 16px' }}>
                        <div style={{ fontWeight: 700, color: '#0f172a' }}>{getRowName(item)}</div>
                        {(item.studentId || item.admissionNumber) && (
                          <div style={{ fontSize: '0.75rem', color: '#64748b', fontFamily: 'monospace' }}>
                            {String(item.studentId || item.admissionNumber)}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '11px 16px', color: '#475569' }}>
                        {String(item.className || item.class?.name || '—')}
                      </td>
                      <td style={{ padding: '11px 16px', color: '#475569' }}>
                        {subjCount > 0 ? `${subjCount} subject${subjCount === 1 ? '' : 's'}` : '—'}
                      </td>
                      <td style={{ padding: '11px 16px' }}>
                        <span style={{ padding: '3px 10px', borderRadius: 999, fontWeight: 800, fontSize: '0.78rem', color: avgColor, background: avgBg }}>
                          {avg !== null ? `${avg.toFixed(1)}%` : 'N/A'}
                        </span>
                      </td>
                      <td style={{ padding: '11px 16px', fontWeight: 700, color: '#334155' }}>
                        {item.rank ?? item.position ?? '—'}
                      </td>
                      <td style={{ padding: '11px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          onClick={() => setPreviewItem(item)}
                          style={{
                            padding: '5px 10px',
                            borderRadius: 8,
                            border: '1px solid #cbd5e1',
                            background: '#ffffff',
                            color: '#1e293b',
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            marginRight: 6
                          }}
                        >
                          <i className="fas fa-eye" style={{ marginRight: 5, color: '#2563eb' }} />
                          Preview
                        </button>
                        <button
                          type="button"
                          disabled={exporting}
                          onClick={() => handleDirectDownload(item)}
                          style={{
                            padding: '5px 10px',
                            borderRadius: 8,
                            border: 'none',
                            background: '#2563eb',
                            color: '#ffffff',
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          <i className="fas fa-download" style={{ marginRight: 5 }} />
                          PDF
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Live Document Preview Popup Modal */}
      {previewItem && (
        <div
          className="portal-modal-overlay"
          style={{ backdropFilter: 'blur(4px)', zIndex: 1200 }}
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="portal-modal"
            style={{ maxWidth: 900, width: '96%', maxHeight: '90vh', borderRadius: 18, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ background: '#0f172a', color: '#fff', padding: '14px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontWeight: 800, fontSize: '1rem' }}>
                Live Preview — {getRowName(previewItem)} ({filters.term} {filters.year})
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => handleDirectDownload(previewItem)}
                  style={{ padding: '6px 14px', borderRadius: 8, border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}
                >
                  <i className="fas fa-download" style={{ marginRight: 6 }} />
                  Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  style={{ background: 'rgba(255,255,255,0.12)', border: 'none', color: '#fff', width: 32, height: 32, borderRadius: 8, fontSize: '1.2rem', cursor: 'pointer' }}
                >
                  &times;
                </button>
              </div>
            </div>
            <div style={{ padding: 20, overflowY: 'auto', background: '#f1f5f9', flex: 1 }}>
              <ReportDocument
                data={{
                  ...previewItem,
                  type: reportType,
                  term: filters.term,
                  year: filters.year,
                  globalComment,
                  schoolType: (template as { school?: { type?: string } } | null)?.school?.type
                }}
                template={template || { config: { primaryColor: '#2563eb' } }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ReportGeneratorWizard;
