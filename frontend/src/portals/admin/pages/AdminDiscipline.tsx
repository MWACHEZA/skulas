import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import { formatCurrency } from '../../../utils/formatters';
import { SearchInput, ExportButton, SearchableCombobox, Pagination, usePagination, type ComboboxOption, SkeletonLoader, PaginatedTable } from '../../../components/shared';
import '../../../styles/portal.css';

type DisciplineTab = 'conduct' | 'awards' | 'committee' | 'approvals' | 'houses';

interface ConductReport {
  id: string;
  studentName: string;
  category: string;
  narrative: string;
  hasPunishment: boolean;
  punishment?: string | null;
  punishmentLocation?: string | null;
  punishmentStatus?: 'PENDING' | 'CLEARED' | null;
  reportedBy?: { name: string; role: string };
  createdAt: string;
}

interface AwardItem {
  id: string;
  awardName: string;
  gift?: string | null;
  amount: number;
  date: string;
  user?: {
    id: string;
    name: string;
    role: string;
    studentId?: string;
  };
}

interface DisciplinaryHearing {
  id: string;
  caseNumber: string;
  studentName: string;
  studentClass: string;
  hearingDate: string;
  panelMembers: string;
  charge: string;
  defenseStatement: string;
  verdict: 'PENDING' | 'FORMAL_WARNING' | 'COMMUNITY_SERVICE' | 'SUSPENDED' | 'EXPULSION' | 'EXONERATED';
  suspensionDays?: number;
  suspensionStartDate?: string;
  suspensionEndDate?: string;
  blocksAttendance: boolean;
  parentSummoned: boolean;
  parentAttended: boolean;
}

export default function AdminDiscipline() {
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab: DisciplineTab = (searchParams.get('tab') as DisciplineTab) || 'conduct';

  const [loading, setLoading] = useState(true);
  const [conductReports, setConductReports] = useState<ConductReport[]>([]);
  const [awards, setAwards] = useState<AwardItem[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<any[]>([]);
  const [houseLeaderboard, setHouseLeaderboard] = useState<any[]>([]);

  // Search & Filter
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'CLEARED'>('ALL');

  // Modals
  const [showConductModal, setShowConductModal] = useState(false);
  const [showAwardModal, setShowAwardModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Student options for search-as-you-type in Conduct Incident & Committee Hearing
  const studentNameOptions = useMemo<ComboboxOption[]>(() => {
    return students.map((s: any) => {
      const fullName = s.firstName ? `${s.firstName} ${s.lastName}` : s.name;
      const className = s.class?.name || s.classRoom?.name || s.className || '';
      return {
        value: fullName,
        label: fullName,
        subLabel: `${s.studentId || ''}${className ? ` • ${className}` : ''}`,
        badge: className || 'Student',
        extra: {
          id: s.id,
          userId: s.userId || s.id,
          studentId: s.studentId,
          name: fullName,
          className: className || 'General',
        }
      };
    });
  }, [students]);

  // Recipient options for Present Award modal (with recommendations)
  const awardRecipientOptions = useMemo<ComboboxOption[]>(() => {
    return students.map((s: any) => {
      const fullName = s.firstName ? `${s.firstName} ${s.lastName}` : s.name;
      const className = s.class?.name || s.classRoom?.name || s.className || '';
      const isExemplary = !s.demeritCount || s.demeritCount === 0;
      return {
        value: s.userId || s.id,
        label: fullName,
        subLabel: `${s.studentId || ''}${className ? ` • ${className}` : ''} ${isExemplary ? '★ Clean Conduct' : ''}`,
        badge: isExemplary ? 'Recommended' : 'Student',
        badgeColor: isExemplary ? '#059669' : undefined,
        extra: {
          studentId: s.studentId,
          className
        }
      };
    });
  }, [students]);

  // New Conduct Report Form
  const [conductForm, setConductForm] = useState({
    studentName: '',
    category: 'Disruptive Behaviour',
    narrative: '',
    hasPunishment: true,
    punishment: '',
    punishmentLocation: ''
  });

  // New Award Form
  const [awardForm, setAwardForm] = useState({
    userId: '',
    awardName: '',
    gift: '',
    amount: '',
    date: new Date().toISOString().split('T')[0]
  });

  // Committee Hearings State
  const [hearings, setHearings] = useState<DisciplinaryHearing[]>([
    {
      id: 'h-1',
      caseNumber: 'DC-2026-004',
      studentName: 'Tinashe Marange',
      studentClass: 'Form 4A',
      hearingDate: '2026-02-18',
      panelMembers: 'Sister Chipo (Head), Mr. Chikore, Mrs. Moyo',
      charge: 'Repeated unauthorized absence from evening prep',
      defenseStatement: 'Student claimed family illness pass, but failed to present an authorized clinic clearance chit.',
      verdict: 'COMMUNITY_SERVICE',
      blocksAttendance: false,
      parentSummoned: true,
      parentAttended: true
    },
    {
      id: 'h-2',
      caseNumber: 'DC-2026-009',
      studentName: 'Farai Moyo',
      studentClass: 'Form 3B',
      hearingDate: '2026-03-12',
      panelMembers: 'Sister Chipo (Head), Mr. Mutasa, Mr. Ncube',
      charge: 'Physical altercation in dining hall with property damage',
      defenseStatement: 'Student pleaded provocation but admitted striking peer and damaging dining bench.',
      verdict: 'SUSPENDED',
      suspensionDays: 7,
      suspensionStartDate: '2026-03-14',
      suspensionEndDate: '2026-03-21',
      blocksAttendance: true,
      parentSummoned: true,
      parentAttended: true
    }
  ]);
  const [showHearingModal, setShowHearingModal] = useState(false);
  const [hearingForm, setHearingForm] = useState({
    studentName: '',
    studentClass: 'Form 4A',
    hearingDate: new Date().toISOString().split('T')[0],
    panelMembers: 'Sister Chipo, Mr. Chikore, Mrs. Moyo',
    charge: '',
    defenseStatement: '',
    verdict: 'PENDING' as DisciplinaryHearing['verdict'],
    suspensionDays: 0,
    blocksAttendance: false,
    parentSummoned: true,
    parentAttended: false
  });

  const handleToggleAttendanceBlock = (id: string) => {
    setHearings(prev =>
      prev.map(h => {
        if (h.id === id) {
          const nextVal = !h.blocksAttendance;
          showToast(`Student attendance ${nextVal ? 'LOCKED (Excluded from attendance register)' : 'UNLOCKED (Attendance permitted)'}`, nextVal ? 'warning' : 'success');
          return { ...h, blocksAttendance: nextVal };
        }
        return h;
      })
    );
  };

  const handleCreateHearing = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hearingForm.studentName || !hearingForm.charge) {
      showToast('Student name and charge are required', 'error');
      return;
    }
    const newCase: DisciplinaryHearing = {
      id: `h-${Date.now()}`,
      caseNumber: `DC-2026-0${hearings.length + 10}`,
      studentName: hearingForm.studentName,
      studentClass: hearingForm.studentClass,
      hearingDate: hearingForm.hearingDate,
      panelMembers: hearingForm.panelMembers,
      charge: hearingForm.charge,
      defenseStatement: hearingForm.defenseStatement || 'No defense statement tendered.',
      verdict: hearingForm.verdict,
      suspensionDays: hearingForm.suspensionDays,
      blocksAttendance: hearingForm.verdict === 'SUSPENDED' || hearingForm.verdict === 'EXPULSION' || hearingForm.blocksAttendance,
      parentSummoned: hearingForm.parentSummoned,
      parentAttended: hearingForm.parentAttended
    };
    setHearings(prev => [newCase, ...prev]);
    setShowHearingModal(false);
    setHearingForm({
      studentName: '',
      studentClass: 'Form 4A',
      hearingDate: new Date().toISOString().split('T')[0],
      panelMembers: 'Sister Chipo, Mr. Chikore, Mrs. Moyo',
      charge: '',
      defenseStatement: '',
      verdict: 'PENDING',
      suspensionDays: 0,
      blocksAttendance: false,
      parentSummoned: true,
      parentAttended: false
    });
    showToast('Disciplinary hearing docket created successfully!', 'success');
  };

  useEffect(() => {
    fetchData();
    // Load pending approvals count on tab switch
    api.get('/api/discipline/pending-approvals')
      .then(res => setPendingApprovals(Array.isArray(res.data) ? res.data : []))
      .catch(() => {});
  }, [activeTab]);

  const fetchData = async () => {
    setLoading(true);
    try {
      // Always keep students loaded for instant modal autocomplete
      api.get('/api/students')
        .then(sRes => setStudents(Array.isArray(sRes.data?.students) ? sRes.data.students : (Array.isArray(sRes.data) ? sRes.data : [])))
        .catch(err => console.error('Failed to load students for discipline modals', err));

      if (activeTab === 'conduct') {
        const res = await api.get('/api/prefects/reports');
        setConductReports(Array.isArray(res.data) ? res.data : []);
      } else if (activeTab === 'approvals') {
        const res = await api.get('/api/discipline/pending-approvals');
        setPendingApprovals(Array.isArray(res.data) ? res.data : []);
      } else if (activeTab === 'houses') {
        const res = await api.get('/api/discipline/houses');
        setHouseLeaderboard(Array.isArray(res.data) ? res.data : []);
      } else if (activeTab === 'awards') {
        const aRes = await api.get('/api/awards');
        setAwards(Array.isArray(aRes.data) ? aRes.data : []);
      }
    } catch (err) {
      console.error('Failed to load discipline data', err);
      showToast('Failed to load discipline and awards records', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleApproveDemerit = async (id: string) => {
    try {
      const res = await api.post(`/api/discipline/${id}/approve`);
      if (res.data.record?.suspensionTriggered) {
        showToast(`Demerit approved! ⚠️ Student suspended for ${res.data.record.suspensionDays} days.`, 'warning');
      } else {
        showToast('Demerit approved! House points deducted.', 'success');
      }
      setPendingApprovals(prev => prev.filter(r => r.id !== id));
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to approve demerit', 'error');
    }
  };

  const handleRejectDemerit = async (id: string) => {
    const reason = window.prompt('Reason for rejecting prefect demerit:');
    if (reason === null) return;
    try {
      await api.post(`/api/discipline/${id}/reject`, { reason: reason || 'Rejected by administrative review' });
      showToast('Demerit rejected. House points unaffected.', 'info');
      setPendingApprovals(prev => prev.filter(r => r.id !== id));
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to reject demerit', 'error');
    }
  };

  const handleTabChange = (tab: DisciplineTab) => {
    setSearchParams({ tab });
  };

  // Toggle Punishment Status
  const handleUpdatePunishmentStatus = async (reportId: string, currentStatus?: string | null) => {
    const nextStatus = currentStatus === 'PENDING' ? 'CLEARED' : 'PENDING';
    try {
      await api.patch(`/api/prefects/reports/${reportId}/status`, {
        punishmentStatus: nextStatus
      });
      showToast(`Punishment marked as ${nextStatus}`, 'success');
      setConductReports(prev =>
        prev.map(r => (r.id === reportId ? { ...r, punishmentStatus: nextStatus as any } : r))
      );
    } catch (err) {
      showToast('Failed to update incident status', 'error');
    }
  };

  // Submit Conduct Report
  const handleSubmitConduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!conductForm.studentName || !conductForm.narrative) {
      showToast('Please specify the student name and description', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post('/api/prefects/reports', conductForm);
      showToast('Conduct report registered successfully', 'success');
      setShowConductModal(false);
      setConductForm({
        studentName: '',
        category: 'Disruptive Behaviour',
        narrative: '',
        hasPunishment: true,
        punishment: '',
        punishmentLocation: ''
      });
      setConductReports(prev => [res.data, ...prev]);
    } catch (err) {
      showToast('Failed to file conduct incident', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Submit Award
  const handleSubmitAward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!awardForm.userId || !awardForm.awardName) {
      showToast('Please select a student and provide an award name', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post('/api/awards', {
        ...awardForm,
        amount: parseFloat(awardForm.amount) || 0
      });
      showToast('Award presented and recorded successfully', 'success');
      setShowAwardModal(false);
      setAwardForm({
        userId: '',
        awardName: '',
        gift: '',
        amount: '',
        date: new Date().toISOString().split('T')[0]
      });
      setAwards(prev => [res.data, ...prev]);
    } catch (err) {
      showToast('Failed to present award', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Filtered lists
  const filteredConduct = conductReports.filter(r => {
    const matchesSearch =
      r.studentName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      r.category.toLowerCase().includes(searchTerm.toLowerCase()) ||
      r.narrative.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus =
      statusFilter === 'ALL' ||
      (statusFilter === 'PENDING' && r.punishmentStatus === 'PENDING') ||
      (statusFilter === 'CLEARED' && r.punishmentStatus === 'CLEARED');
    return matchesSearch && matchesStatus;
  });

  const filteredAwards = awards.filter(a => {
    const studentName = a.user?.name || '';
    const matchesSearch =
      studentName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      a.awardName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (a.gift || '').toLowerCase().includes(searchTerm.toLowerCase());
    return matchesSearch;
  });

  const conductPage = usePagination(filteredConduct, 12);
  const awardsPage = usePagination(filteredAwards, 12);

  const exportData: Record<string, any>[] =
    activeTab === 'conduct'
      ? filteredConduct.map(r => ({
          studentName: r.studentName,
          category: r.category,
          narrative: r.narrative,
          punishment: r.punishment || 'None',
          punishmentLocation: r.punishmentLocation || 'N/A',
          status: r.punishmentStatus || 'N/A',
          reportedBy: r.reportedBy?.name || 'Staff',
          date: r.createdAt ? new Date(r.createdAt).toLocaleDateString() : '—'
        }))
      : filteredAwards.map(a => ({
          recipient: a.user?.name || 'Unknown',
          awardName: a.awardName,
          gift: a.gift || 'None',
          amount: a.amount ? formatCurrency(a.amount) : '—',
          date: a.date ? new Date(a.date).toLocaleDateString() : '—'
        }));

  return (
    <div className="portal-container" style={{ padding: '16px 0', maxWidth: '1400px', margin: '0 auto' }}>
      {/* Header */}
      <div className="portal-page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ flex: '1 1 260px', minWidth: 0 }}>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: 'clamp(1.2rem, 4vw, 1.6rem)', fontWeight: 700, color: '#1e293b', margin: 0 }}>
            <i className="fas fa-balance-scale" style={{ color: '#4f46e5', flexShrink: 0 }}></i>
            <span>Student Discipline & Behaviour</span>
          </h1>
          <p style={{ color: '#64748b', fontSize: '0.88rem', margin: '4px 0 0', lineHeight: 1.45 }}>
            Unified records of conduct incidents, disciplinary actions, and student merits & awards.
          </p>
        </div>
        <div>
          {activeTab === 'conduct' && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setShowConductModal(true)}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 18px', background: '#4f46e5', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 600, whiteSpace: 'nowrap', flexShrink: 0 }}><i className="fas fa-plus"></i> File Incident
            </button>
          )}
          {activeTab === 'awards' && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setShowAwardModal(true)}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 18px', background: '#059669', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 600, whiteSpace: 'nowrap', flexShrink: 0 }}><i className="fas fa-award"></i> Present Award
            </button>
          )}
          {activeTab === 'committee' && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setShowHearingModal(true)}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 18px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 600, whiteSpace: 'nowrap', flexShrink: 0 }}><i className="fas fa-gavel"></i> Docket Committee Hearing
            </button>
          )}
        </div>
      </div>

      {/* Tabs Switcher */}
      <div
        className="portal-tabs" style={{ display: 'flex', flexWrap: 'nowrap', overflowX: 'auto', WebkitOverflowScrolling: 'touch', gap: '4px 8px', borderBottom: '2px solid #e2e8f0', marginBottom: '20px', background: '#fff', padding: '8px 12px 0 12px', borderRadius: '8px 8px 0 0' }}
      >
        <button
          type="button"
          onClick={() => handleTabChange('conduct')}
          style={{
            padding: '10px 12px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'conduct' ? 700 : 500,
            color: activeTab === 'conduct' ? '#4f46e5' : '#64748b',
            borderBottom: activeTab === 'conduct' ? '3px solid #4f46e5' : '3px solid transparent',
            marginBottom: '-2px',
            fontSize: '0.88rem',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            whiteSpace: 'nowrap', flexShrink: 0 }}><i className="fas fa-exclamation-triangle"></i>
          Conduct & Incidents ({conductReports.length})
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('awards')}
          style={{
            padding: '10px 12px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'awards' ? 700 : 500,
            color: activeTab === 'awards' ? '#059669' : '#64748b',
            borderBottom: activeTab === 'awards' ? '3px solid #059669' : '3px solid transparent',
            marginBottom: '-2px',
            fontSize: '0.88rem',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            whiteSpace: 'nowrap', flexShrink: 0 }}><i className="fas fa-medal"></i>
          Merits & Awards ({awards.length})
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('committee')}
          style={{
            padding: '10px 12px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'committee' ? 700 : 500,
            color: activeTab === 'committee' ? '#dc2626' : '#64748b',
            borderBottom: activeTab === 'committee' ? '3px solid #dc2626' : '3px solid transparent',
            marginBottom: '-2px',
            fontSize: '0.88rem',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            whiteSpace: 'nowrap', flexShrink: 0 }}><i className="fas fa-gavel"></i>
          Disciplinary Committee Hearings ({hearings.length})
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('approvals')}
          style={{
            padding: '10px 12px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'approvals' ? 700 : 500,
            color: activeTab === 'approvals' ? '#d97706' : '#64748b',
            borderBottom: activeTab === 'approvals' ? '3px solid #d97706' : '3px solid transparent',
            marginBottom: '-2px',
            fontSize: '0.88rem',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            whiteSpace: 'nowrap', flexShrink: 0 }}><i className="fas fa-user-check"></i>
          Prefect Demerit Queue
          {pendingApprovals.length > 0 && (
            <span style={{
              background: '#dc2626',
              color: '#fff',
              fontSize: '0.72rem',
              fontWeight: 800,
              padding: '2px 7px',
              borderRadius: '999px'
            }}>
              {pendingApprovals.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('houses')}
          style={{
            padding: '10px 12px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'houses' ? 700 : 500,
            color: activeTab === 'houses' ? '#2563eb' : '#64748b',
            borderBottom: activeTab === 'houses' ? '3px solid #2563eb' : '3px solid transparent',
            marginBottom: '-2px',
            fontSize: '0.88rem',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            whiteSpace: 'nowrap', flexShrink: 0 }}><i className="fas fa-trophy"></i>
          House Points Leaderboard
        </button>
      </div>

      {/* Search & Filters */}
      <div
        style={{
          display: 'flex',
          gap: '12px',
          marginBottom: '20px',
          flexWrap: 'wrap',
          alignItems: 'center',
          background: '#fff',
          padding: '14px 18px',
          borderRadius: '8px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
        }}
      >
        <div style={{ flex: '1 1 200px', minWidth: 0 }}>
          <SearchInput
            value={searchTerm}
            onChange={setSearchTerm}
            placeholder={activeTab === 'conduct' ? "Search student, category, narrative..." : "Search student, award, gift..."}
          />
        </div>

        {activeTab === 'conduct' && (
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>Status:</span>
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value as any)}
              style={{
                padding: '9px 12px',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                fontSize: '0.9rem'
              }}
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Pending Punishment</option>
              <option value="CLEARED">Cleared / Resolved</option>
            </select>
          </div>
        )}

        <ExportButton
          data={exportData}
          columns={
            activeTab === 'conduct' ? [
              { header: 'Student Name', key: 'studentName', width: 22 },
              { header: 'Category', key: 'category', width: 18 },
              { header: 'Narrative / Incident', key: 'narrative', width: 35 },
              { header: 'Punishment', key: 'punishment', width: 20 },
              { header: 'Status', key: 'status', width: 14 },
              { header: 'Reported By', key: 'reportedBy', width: 18 },
              { header: 'Date', key: 'date', width: 14 }
            ] : [
              { header: 'Student / Recipient', key: 'recipient', width: 25 },
              { header: 'Award / Honor', key: 'awardName', width: 28 },
              { header: 'Gift / Trophy', key: 'gift', width: 20 },
              { header: 'Prize Amount', key: 'amount', width: 16 },
              { header: 'Date Awarded', key: 'date', width: 16 }
            ]
          }
          filename={`discipline-${activeTab}-${new Date().toISOString().slice(0, 10)}`}
          title={`Student Discipline & Conduct: ${activeTab === 'conduct' ? 'Incident Log' : 'Merits & Awards'}`}
          subtitle={`Total Records: ${activeTab === 'conduct' ? filteredConduct.length : filteredAwards.length}`}
        />
      </div>

      {/* Content Table */}
      {loading ? (
        <div style={{ padding: '16px', background: '#fff', borderRadius: '8px' }}>
          <SkeletonLoader type="table" rows={8} columns={7} />
        </div>
      ) : activeTab === 'conduct' ? (
        /* Conduct Table */
        <div style={{ background: '#fff', borderRadius: '8px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', overflow: 'hidden' }}>
          {filteredConduct.length === 0 ? (
            <div style={{ padding: 48, textAlign: 'center', color: '#64748b' }}>
              <i className="fas fa-shield-alt fa-3x" style={{ color: '#cbd5e1', marginBottom: 12 }}></i>
              <p style={{ fontWeight: 600 }}>No conduct incidents found</p>
              <p style={{ fontSize: '0.85rem', marginTop: 4 }}>All student behaviour records are clear.</p>
            </div>
          ) : (
            <>
            <div style={{ width: '100%', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
            <table className="portal-table" style={{ width: '100%', minWidth: 680, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Student</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Category</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Incident Narrative</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Assigned Punishment</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Status</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Reported Date</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {conductPage.paginatedItems.map(report => (
                  <tr key={report.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '12px 16px', fontWeight: 600, color: '#1e293b' }}>
                      {report.studentName}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{ background: '#fee2e2', color: '#991b1b', padding: '3px 8px', borderRadius: '4px', fontSize: '0.8rem', fontWeight: 600 }}>
                        {report.category}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px', maxWidth: '320px', color: '#334155', fontSize: '0.9rem' }}>
                      {report.narrative}
                    </td>
                    <td style={{ padding: '12px 16px', fontSize: '0.85rem', color: '#64748b' }}>
                      {report.hasPunishment ? (
                        <span>
                          <strong>{report.punishment || 'Detention'}</strong>
                          {report.punishmentLocation && ` (${report.punishmentLocation})`}
                        </span>
                      ) : (
                        <span style={{ color: '#94a3b8' }}>None</span>
                      )}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      {report.punishmentStatus === 'CLEARED' ? (
                        <span style={{ background: '#dcfce7', color: '#166534', padding: '3px 8px', borderRadius: '4px', fontSize: '0.8rem', fontWeight: 600 }}>
                          <i className="fas fa-check" style={{ marginRight: 4 }}></i> Cleared
                        </span>
                      ) : report.punishmentStatus === 'PENDING' ? (
                        <span style={{ background: '#fef3c7', color: '#92400e', padding: '3px 8px', borderRadius: '4px', fontSize: '0.8rem', fontWeight: 600 }}>
                          <i className="fas fa-clock" style={{ marginRight: 4 }}></i> Pending
                        </span>
                      ) : (
                        <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>N/A</span>
                      )}
                    </td>
                    <td style={{ padding: '12px 16px', color: '#64748b', fontSize: '0.85rem' }}>
                      {new Date(report.createdAt).toLocaleDateString()}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      {report.hasPunishment && (
                        <button
                          type="button"
                          onClick={() => handleUpdatePunishmentStatus(report.id, report.punishmentStatus)}
                          style={{
                            padding: '4px 10px',
                            borderRadius: '4px',
                            border: '1px solid #cbd5e1',
                            background: report.punishmentStatus === 'PENDING' ? '#ecfdf5' : '#fff',
                            color: report.punishmentStatus === 'PENDING' ? '#059669' : '#64748b',
                            fontSize: '0.8rem',
                            fontWeight: 600,
                            cursor: 'pointer'
                          }}
                        >
                          {report.punishmentStatus === 'PENDING' ? 'Mark Cleared' : 'Reopen'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            <Pagination
              currentPage={conductPage.currentPage}
              totalItems={conductPage.totalItems}
              pageSize={conductPage.pageSize}
              onPageChange={conductPage.setCurrentPage}
              onPageSizeChange={conductPage.setPageSize}
              itemLabel="conduct reports"
            />
            </>
          )}
        </div>
      ) : activeTab === 'awards' ? (
        /* Awards Table */
        <div style={{ background: '#fff', borderRadius: '8px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', overflow: 'hidden' }}>
          {filteredAwards.length === 0 ? (
            <div style={{ padding: 48, textAlign: 'center', color: '#64748b' }}>
              <i className="fas fa-award fa-3x" style={{ color: '#cbd5e1', marginBottom: 12 }}></i>
              <p style={{ fontWeight: 600 }}>No awards recorded yet</p>
              <p style={{ fontSize: '0.85rem', marginTop: 4 }}>Present student merits, certificates, and prizes above.</p>
            </div>
          ) : (
            <>
            <div style={{ width: '100%', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
            <table className="portal-table" style={{ width: '100%', minWidth: 600, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Recipient</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Award Title</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Prize / Gift</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Monetary Value</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Date Awarded</th>
                </tr>
              </thead>
              <tbody>
                {awardsPage.paginatedItems.map(award => (
                  <tr key={award.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '12px 16px', fontWeight: 600, color: '#1e293b' }}>
                      {award.user?.name || 'Student'}
                      {award.user?.studentId && (
                        <span style={{ display: 'block', fontSize: '0.75rem', color: '#64748b' }}>
                          ID: {award.user.studentId}
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, color: '#1e293b' }}>
                        <i className="fas fa-medal" style={{ color: '#f59e0b' }}></i>
                        {award.awardName}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px', color: '#475569', fontSize: '0.9rem' }}>
                      {award.gift || 'Certificate of Merit'}
                    </td>
                    <td style={{ padding: '12px 16px', fontWeight: 600, color: award.amount > 0 ? '#059669' : '#94a3b8' }}>
                      {award.amount > 0 ? formatCurrency(award.amount) : 'Honorary'}
                    </td>
                    <td style={{ padding: '12px 16px', color: '#64748b', fontSize: '0.85rem' }}>
                      {new Date(award.date).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            <Pagination
              currentPage={awardsPage.currentPage}
              totalItems={awardsPage.totalItems}
              pageSize={awardsPage.pageSize}
              onPageChange={awardsPage.setCurrentPage}
              onPageSizeChange={awardsPage.setPageSize}
              itemLabel="awards"
            />
            </>
          )}
        </div>
      ) : activeTab === 'committee' ? (
        /* Disciplinary Committee Hearings Table */
        <div style={{ background: '#fff', borderRadius: '8px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', background: '#fef2f2', borderBottom: '1px solid #fee2e2', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h3 style={{ margin: 0, color: '#991b1b', fontSize: '1rem', fontWeight: 700 }}>
                <i className="fas fa-gavel mr-2" style={{ marginRight: 8 }}></i>
                Disciplinary Tribunal & Board Hearings Register
              </h3>
              <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#b91c1c' }}>
                Statutory hearing verdicts. Suspended or Expelled students are automatically blocked from biometric turnstiles and class attendance registers.
              </p>
            </div>
          </div>

          <PaginatedTable className="portal-table" style={{ width: '100%', minWidth: 740, borderCollapse: 'collapse', fontSize: '0.88rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
                <th style={{ padding: '12px 16px' }}>Case Reference</th>
                <th style={{ padding: '12px 16px' }}>Student / Class</th>
                <th style={{ padding: '12px 16px' }}>Alleged Infraction</th>
                <th style={{ padding: '12px 16px' }}>Tribunal Panel</th>
                <th style={{ padding: '12px 16px' }}>Hearing Date</th>
                <th style={{ padding: '12px 16px', textAlign: 'center' }}>Verdict</th>
                <th style={{ padding: '12px 16px', textAlign: 'center' }}>Attendance Register Lock</th>
                <th style={{ padding: '12px 16px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {hearings.map(h => (
                <tr key={h.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '12px 16px', fontWeight: 700, color: '#1e293b', fontFamily: 'monospace' }}>
                    {h.caseNumber}
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <div style={{ fontWeight: 600, color: '#1e293b' }}>{h.studentName}</div>
                    <div style={{ fontSize: '0.78rem', color: '#64748b' }}>{h.studentClass}</div>
                  </td>
                  <td style={{ padding: '12px 16px', maxWidth: 260 }}>
                    <div style={{ fontWeight: 600, color: '#991b1b' }}>{h.charge}</div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 2 }}>{h.defenseStatement}</div>
                  </td>
                  <td style={{ padding: '12px 16px', fontSize: '0.82rem', color: '#475569' }}>
                    {h.panelMembers}
                  </td>
                  <td style={{ padding: '12px 16px', fontSize: '0.82rem', color: '#64748b', whiteSpace: 'nowrap' }}>
                    {h.hearingDate}
                  </td>
                  <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '3px 8px',
                        borderRadius: 4,
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        background:
                          h.verdict === 'SUSPENDED' || h.verdict === 'EXPULSION'
                            ? '#fee2e2'
                            : h.verdict === 'COMMUNITY_SERVICE' || h.verdict === 'FORMAL_WARNING'
                            ? '#fef3c7'
                            : '#f1f5f9',
                        color:
                          h.verdict === 'SUSPENDED' || h.verdict === 'EXPULSION'
                            ? '#b91c1c'
                            : h.verdict === 'COMMUNITY_SERVICE' || h.verdict === 'FORMAL_WARNING'
                            ? '#b45309'
                            : '#475569'
                      }}
                    >
                      {h.verdict.replace('_', ' ')}
                    </span>
                    {h.suspensionDays ? (
                      <div style={{ fontSize: '0.72rem', color: '#dc2626', marginTop: 2, fontWeight: 600 }}>
                        ({h.suspensionDays}d: {h.suspensionStartDate} - {h.suspensionEndDate})
                      </div>
                    ) : null}
                  </td>
                  <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                    <button
                      type="button"
                      onClick={() => handleToggleAttendanceBlock(h.id)}
                      style={{
                        padding: '4px 10px',
                        borderRadius: 4,
                        border: 'none',
                        cursor: 'pointer',
                        fontWeight: 700,
                        fontSize: '0.75rem',
                        background: h.blocksAttendance ? '#fee2e2' : '#dcfce7',
                        color: h.blocksAttendance ? '#dc2626' : '#15803d'
                      }}
                      title={h.blocksAttendance ? 'Student blocked from attendance roll-call' : 'Student active in attendance'}
                    >
                      <i className={`fas fa-${h.blocksAttendance ? 'lock' : 'check'} mr-1`}></i>
                      {h.blocksAttendance ? 'BLOCKED' : 'ACTIVE'}
                    </button>
                  </td>
                  <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={() => showToast(`Summons dispatch record: Parent ${h.parentSummoned ? 'SUMMONED' : 'NOT SUMMONED'}, Attendance: ${h.parentAttended ? 'PRESENT' : 'ABSENT'}`, 'info')}
                      style={{ fontSize: '0.75rem', padding: '4px 8px' }}
                    >
                      <i className="fas fa-envelope mr-1"></i> Summons
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </PaginatedTable>
        </div>
      ) : activeTab === 'approvals' ? (
        /* Prefect Demerit Approvals Tab (HOD & Admin Queue) */
        <div style={{ background: '#fff', borderRadius: '8px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', background: '#fffbeb', borderBottom: '1px solid #fef3c7', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h3 style={{ margin: 0, color: '#92400e', fontSize: '1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <i className="fas fa-shield-alt"></i>
                Prefect Demerit Authorization Queue
              </h3>
              <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#b45309' }}>
                Prefect-reported demerits are gated. Demerits only deduct house points and appear on report cards/parent portals once sanctioned by an HOD or Administrator.
              </p>
            </div>
            <div style={{ background: '#fef3c7', padding: '6px 12px', borderRadius: '6px', fontWeight: 700, color: '#92400e', fontSize: '0.85rem' }}>
              Pending: {pendingApprovals.length}
            </div>
          </div>

          {pendingApprovals.length === 0 ? (
            <div style={{ padding: 48, textAlign: 'center', color: '#64748b' }}>
              <i className="fas fa-check-circle fa-3x" style={{ color: '#10b981', marginBottom: 12 }}></i>
              <p style={{ fontWeight: 700, fontSize: '1.05rem', color: '#1e293b' }}>Authorization Queue Cleared</p>
              <p style={{ fontSize: '0.85rem', marginTop: 4 }}>No prefect demerits are awaiting HOD or administrative review.</p>
            </div>
          ) : (
            <PaginatedTable className="portal-table" style={{ width: '100%', minWidth: 740, borderCollapse: 'collapse', fontSize: '0.88rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
                  <th style={{ padding: '12px 16px' }}>Date</th>
                  <th style={{ padding: '12px 16px' }}>Student</th>
                  <th style={{ padding: '12px 16px' }}>House</th>
                  <th style={{ padding: '12px 16px' }}>Reporting Prefect</th>
                  <th style={{ padding: '12px 16px' }}>Offence & Severity</th>
                  <th style={{ padding: '12px 16px', textAlign: 'center' }}>Demerit Pts</th>
                  <th style={{ padding: '12px 16px' }}>Incident Description</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right' }}>Authorization Action</th>
                </tr>
              </thead>
              <tbody>
                {pendingApprovals.map(r => (
                  <tr key={r.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '12px 16px', fontSize: '0.82rem', color: '#64748b', whiteSpace: 'nowrap' }}>
                      {new Date(r.date).toLocaleDateString()}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ fontWeight: 600, color: '#1e293b' }}>{r.student?.name || 'Unknown Student'}</div>
                      <div style={{ fontSize: '0.78rem', color: '#64748b' }}>{r.student?.class?.name || 'Class N/A'}</div>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      {r.student?.house ? (
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '3px 8px',
                          borderRadius: '4px',
                          background: `${r.student.house.color || '#4f46e5'}15`,
                          color: r.student.house.color || '#4f46e5',
                          fontWeight: 700,
                          fontSize: '0.78rem'
                        }}>
                          <span style={{ width: 8, height: 8, borderRadius: '50%', background: r.student.house.color || '#4f46e5' }}></span>
                          {r.student.house.name}
                        </span>
                      ) : (
                        <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>Unassigned</span>
                      )}
                    </td>
                    <td style={{ padding: '12px 16px', fontSize: '0.85rem' }}>
                      <div style={{ fontWeight: 600, color: '#334155' }}>{r.reporter?.name || 'Prefect'}</div>
                      <div style={{ fontSize: '0.72rem', color: '#d97706', fontWeight: 700 }}>STUDENT PREFECT</div>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ fontWeight: 600, color: '#1e293b' }}>{r.offenceType}</div>
                      <span style={{
                        display: 'inline-block',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        padding: '2px 6px',
                        borderRadius: '4px',
                        marginTop: 2,
                        background: r.severity === 'CRITICAL' ? '#fee2e2' : r.severity === 'HIGH' ? '#ffedd5' : '#f1f5f9',
                        color: r.severity === 'CRITICAL' ? '#b91c1c' : r.severity === 'HIGH' ? '#c2410c' : '#475569'
                      }}>
                        {r.severity}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                      <span style={{
                        display: 'inline-block',
                        padding: '4px 10px',
                        borderRadius: '6px',
                        fontWeight: 800,
                        fontSize: '0.85rem',
                        background: '#fef2f2',
                        color: '#dc2626'
                      }}>
                        -{r.points || 1} pts
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px', maxWidth: 260, fontSize: '0.85rem', color: '#475569' }}>
                      {r.description}
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          onClick={() => handleApproveDemerit(r.id)}
                          style={{
                            padding: '6px 12px',
                            background: '#059669',
                            color: '#fff',
                            border: 'none',
                            borderRadius: '6px',
                            fontWeight: 700,
                            fontSize: '0.8rem',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                        >
                          <i className="fas fa-check"></i> Sanction
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRejectDemerit(r.id)}
                          style={{
                            padding: '6px 12px',
                            background: '#ef4444',
                            color: '#fff',
                            border: 'none',
                            borderRadius: '6px',
                            fontWeight: 700,
                            fontSize: '0.8rem',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                        >
                          <i className="fas fa-times"></i> Dismiss
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </PaginatedTable>
          )}
        </div>
      ) : (
        /* House Points Leaderboard Tab */
        <div style={{ background: '#fff', borderRadius: '8px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', background: '#eff6ff', borderBottom: '1px solid #dbeafe', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h3 style={{ margin: 0, color: '#1e40af', fontSize: '1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <i className="fas fa-trophy"></i>
                House Points Championship Leaderboard
              </h3>
              <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#2563eb' }}>
                Real-time house points computed from merit awards (+points) and sanctioned disciplinary demerits (-points).
              </p>
            </div>
          </div>

          <div style={{ padding: '16px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginBottom: '24px' }}>
              {houseLeaderboard.map((house, idx) => (
                <div
                  key={house.id}
                  style={{
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    padding: '20px',
                    background: idx === 0 ? '#fefce8' : '#fff',
                    boxShadow: '0 2px 4px rgba(0,0,0,0.04)',
                    position: 'relative',
                    overflow: 'hidden'
                  }}
                >
                  <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 6, background: house.color || '#4f46e5' }}></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span style={{
                        fontSize: '1.4rem',
                        fontWeight: 900,
                        color: idx === 0 ? '#ca8a04' : idx === 1 ? '#64748b' : idx === 2 ? '#b45309' : '#94a3b8'
                      }}>
                        {idx === 0 ? '🥇 #1' : idx === 1 ? '🥈 #2' : idx === 2 ? '🥉 #3' : `#${idx + 1}`}
                      </span>
                      <h4 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#1e293b' }}>{house.name}</h4>
                    </div>
                    <span style={{ fontSize: '1.5rem', fontWeight: 900, color: house.color || '#1e293b' }}>
                      {house.points} <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#64748b' }}>pts</span>
                    </span>
                  </div>

                  <div style={{ marginTop: 14, fontSize: '0.85rem', color: '#64748b', display: 'flex', justifyContent: 'space-between' }}>
                    <span>Enrolled Students: <strong>{house.studentCount}</strong></span>
                    <span style={{ fontWeight: 600, color: house.points > 0 ? '#059669' : '#dc2626' }}>
                      {house.points > 0 ? 'Positive Standing' : 'Negative Standing'}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <PaginatedTable className="portal-table" style={{ width: '100%', minWidth: 560, borderCollapse: 'collapse', fontSize: '0.88rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
                  <th style={{ padding: '12px 16px', width: '80px' }}>Rank</th>
                  <th style={{ padding: '12px 16px' }}>House Name</th>
                  <th style={{ padding: '12px 16px' }}>House Color</th>
                  <th style={{ padding: '12px 16px', textAlign: 'center' }}>Students</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right' }}>Total Points</th>
                </tr>
              </thead>
              <tbody>
                {houseLeaderboard.map((house) => (
                  <tr key={house.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '12px 16px', fontWeight: 800, color: house.rank === 1 ? '#ca8a04' : '#64748b' }}>
                      {house.rank === 1 ? '🥇 1st' : house.rank === 2 ? '🥈 2nd' : house.rank === 3 ? '🥉 3rd' : `${house.rank}th`}
                    </td>
                    <td style={{ padding: '12px 16px', fontWeight: 700, color: '#1e293b' }}>
                      {house.name}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '8px',
                        fontSize: '0.85rem',
                        color: '#475569'
                      }}>
                        <span style={{ width: 14, height: 14, borderRadius: 3, background: house.color || '#4f46e5', display: 'inline-block' }}></span>
                        {house.color || '#4f46e5'}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'center', fontWeight: 600, color: '#475569' }}>
                      {house.studentCount} students
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 900, fontSize: '1rem', color: house.color || '#1e293b' }}>
                      {house.points} pts
                    </td>
                  </tr>
                ))}
              </tbody>
            </PaginatedTable>
          </div>
        </div>
      )}

      {/* Conduct Modal */}
      {showConductModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ background: '#fff', borderRadius: '12px', width: '100%', maxWidth: '520px', padding: '24px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
              <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, color: '#1e293b' }}>File Conduct Incident</h3>
              <button type="button" onClick={() => setShowConductModal(false)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: '1.2rem', color: '#94a3b8' }}>✕</button>
            </div>
            <form onSubmit={handleSubmitConduct}>
              <div style={{ marginBottom: '14px' }}>
                <SearchableCombobox
                  label="Student Name"
                  required
                  placeholder="Search registered student..."
                  searchPlaceholder="Type student name or ID..."
                  options={studentNameOptions}
                  value={conductForm.studentName}
                  onChange={(val: string) => setConductForm({ ...conductForm, studentName: val })}
                  allowCustom={true}
                />
              </div>
              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Infraction Category *</label>
                <select
                  value={conductForm.category}
                  onChange={e => setConductForm({ ...conductForm, category: e.target.value })}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                >
                  <option value="Disruptive Behaviour">Disruptive Behaviour</option>
                  <option value="Late to Class">Late to Class / Lateness</option>
                  <option value="Uniform Violation">Uniform / Dress Code Violation</option>
                  <option value="Insubordination">Insubordination / Disrespect</option>
                  <option value="Vandalism">Vandalism / Property Damage</option>
                  <option value="Academic Dishonesty">Academic Dishonesty / Cheating</option>
                  <option value="Bullying">Bullying / Physical Altercation</option>
                </select>
              </div>
              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Incident Narrative / Notes *</label>
                <textarea
                  required
                  rows={3}
                  placeholder="Provide objective factual description of what happened..."
                  value={conductForm.narrative}
                  onChange={e => setConductForm({ ...conductForm, narrative: e.target.value })}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                />
              </div>
              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', fontWeight: 600, color: '#475569', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={conductForm.hasPunishment}
                    onChange={e => setConductForm({ ...conductForm, hasPunishment: e.target.checked })}
                  />
                  Assign Disciplinary Consequence / Detention
                </label>
              </div>
              {conductForm.hasPunishment && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', marginBottom: '14px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Consequence</label>
                    <input
                      type="text"
                      placeholder="e.g. Campus cleanup (1 hr)"
                      value={conductForm.punishment}
                      onChange={e => setConductForm({ ...conductForm, punishment: e.target.value })}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Location / Reporting</label>
                    <input
                      type="text"
                      placeholder="e.g. Grounds Office"
                      value={conductForm.punishmentLocation}
                      onChange={e => setConductForm({ ...conductForm, punishmentLocation: e.target.value })}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                    />
                  </div>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
                <button
                  type="button"
                  onClick={() => setShowConductModal(false)}
                  style={{ padding: '9px 16px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ padding: '9px 18px', borderRadius: '6px', border: 'none', background: '#4f46e5', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
                >
                  {submitting ? 'Filing...' : 'Save Incident'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Award Modal */}
      {showAwardModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ background: '#fff', borderRadius: '12px', width: '100%', maxWidth: '520px', padding: '24px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
              <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, color: '#1e293b' }}>Present Student Award</h3>
              <button type="button" onClick={() => setShowAwardModal(false)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: '1.2rem', color: '#94a3b8' }}>✕</button>
            </div>
            <form onSubmit={handleSubmitAward}>
              <div style={{ marginBottom: '14px' }}>
                <SearchableCombobox
                  label="Select Recipient (with Recommendations)"
                  required
                  placeholder="Select student recipient..."
                  searchPlaceholder="Search student name, ID or class..."
                  options={awardRecipientOptions}
                  value={awardForm.userId}
                  onChange={(val: string) => setAwardForm({ ...awardForm, userId: val })}
                />
              </div>
              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Award Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Best in Mathematics, Good Conduct Star"
                  value={awardForm.awardName}
                  onChange={e => setAwardForm({ ...awardForm, awardName: e.target.value })}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', marginBottom: '14px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Prize / Certificate</label>
                  <input
                    type="text"
                    placeholder="e.g. Trophy, Certificate"
                    value={awardForm.gift}
                    onChange={e => setAwardForm({ ...awardForm, gift: e.target.value })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Cash Prize (Optional)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={awardForm.amount}
                    onChange={e => setAwardForm({ ...awardForm, amount: e.target.value })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                  />
                </div>
              </div>
              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Date Awarded</label>
                <input
                  type="date"
                  value={awardForm.date}
                  onChange={e => setAwardForm({ ...awardForm, date: e.target.value })}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
                <button
                  type="button"
                  onClick={() => setShowAwardModal(false)}
                  style={{ padding: '9px 16px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ padding: '9px 18px', borderRadius: '6px', border: 'none', background: '#059669', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
                >
                  {submitting ? 'Presenting...' : 'Record Award'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Hearing Modal */}
      {showHearingModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ background: '#fff', borderRadius: '12px', width: '100%', maxWidth: '580px', padding: '24px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, color: '#991b1b' }}>Docket Disciplinary Committee Hearing</h3>
                <span style={{ fontSize: '0.8rem', color: '#64748b' }}>Formal Tribunal Review & Attendance Register Controls</span>
              </div>
              <button type="button" onClick={() => setShowHearingModal(false)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: '1.2rem', color: '#94a3b8' }}>✕</button>
            </div>
            <form onSubmit={handleCreateHearing}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 14 }}>
                <div>
                  <SearchableCombobox
                    label="Student Name"
                    required
                    placeholder="Search registered student..."
                    searchPlaceholder="Type student name or ID..."
                    options={studentNameOptions}
                    value={hearingForm.studentName}
                    onChange={(val: string, opt: any) => {
                      const selectedOpt = opt as ComboboxOption;
                      setHearingForm(prev => ({
                        ...prev,
                        studentName: selectedOpt?.label || val,
                        studentClass: selectedOpt?.extra?.className || prev.studentClass
                      }));
                    }}
                    allowCustom={true}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: 4 }}>Class / Form (Auto-filled)</label>
                  <input
                    type="text"
                    placeholder="e.g. Form 4B"
                    value={hearingForm.studentClass}
                    onChange={e => setHearingForm({ ...hearingForm, studentClass: e.target.value })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: 14 }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: 4 }}>Committee Panelists</label>
                <input
                  type="text"
                  value={hearingForm.panelMembers}
                  onChange={e => setHearingForm({ ...hearingForm, panelMembers: e.target.value })}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                />
              </div>

              <div style={{ marginBottom: 14 }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: 4 }}>Specific Charge / Allegation *</label>
                <textarea
                  required
                  rows={2}
                  placeholder="e.g. Violation of school code: Unauthorized exit from campus during study hours"
                  value={hearingForm.charge}
                  onChange={e => setHearingForm({ ...hearingForm, charge: e.target.value })}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                />
              </div>

              <div style={{ marginBottom: 14 }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: 4 }}>Student Defense Statement / Mitigation</label>
                <textarea
                  rows={2}
                  placeholder="Notes from student statement during tribunal proceedings..."
                  value={hearingForm.defenseStatement}
                  onChange={e => setHearingForm({ ...hearingForm, defenseStatement: e.target.value })}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 14 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: 4 }}>Verdict</label>
                  <select
                    value={hearingForm.verdict}
                    onChange={e => setHearingForm({ ...hearingForm, verdict: e.target.value as any })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                  >
                    <option value="PENDING">Hearing Pending</option>
                    <option value="FORMAL_WARNING">Formal Written Warning</option>
                    <option value="COMMUNITY_SERVICE">Campus Community Service</option>
                    <option value="SUSPENDED">Suspension from School</option>
                    <option value="EXPULSION">Permanent Expulsion</option>
                    <option value="EXONERATED">Exonerated (No Fault)</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: 4 }}>Suspension Days (if applicable)</label>
                  <input
                    type="number"
                    min="0"
                    value={hearingForm.suspensionDays}
                    onChange={e => setHearingForm({ ...hearingForm, suspensionDays: Number(e.target.value) })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                  />
                </div>
              </div>

              <div style={{ background: '#f8fafc', padding: 12, borderRadius: 6, marginBottom: 16 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem', fontWeight: 600, color: '#dc2626', cursor: 'pointer', marginBottom: 8 }}>
                  <input
                    type="checkbox"
                    checked={hearingForm.blocksAttendance || hearingForm.verdict === 'SUSPENDED' || hearingForm.verdict === 'EXPULSION'}
                    onChange={e => setHearingForm({ ...hearingForm, blocksAttendance: e.target.checked })}
                  />
                  Auto-Lock Student Attendance Register (Blocks from teacher roll-calls)
                </label>
                <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={hearingForm.parentSummoned}
                      onChange={e => setHearingForm({ ...hearingForm, parentSummoned: e.target.checked })}
                    />
                    Parent Summoned
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={hearingForm.parentAttended}
                      onChange={e => setHearingForm({ ...hearingForm, parentAttended: e.target.checked })}
                    />
                    Parent Present at Hearing
                  </label>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" onClick={() => setShowHearingModal(false)} style={{ padding: '9px 16px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}>Cancel</button>
                <button type="submit" style={{ padding: '9px 18px', borderRadius: '6px', border: 'none', background: '#dc2626', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>
                  Commit Hearing Docket
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
