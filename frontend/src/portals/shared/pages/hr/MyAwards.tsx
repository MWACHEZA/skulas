import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Pagination } from '../../../../components/shared/Pagination';
import { useAuth } from '../../../../contexts/AuthContext';
import { useToast } from '../../../../context/ToastContext';
import api from '../../../../lib/api';
import { format } from 'date-fns';
import SearchInput from '../../../../components/shared/SearchInput';
import ExportButton from '../../../../components/shared/ExportButton';
import { SkeletonLoader } from '../../../../components/shared';
import { useModuleAccess } from '../../../../hooks/useModuleAccess';
import ViewingAsToggle from '../../../../components/shared/ViewingAsToggle';
import '../../../../styles/portal.css';

interface AwardItem {
  id: string;
  awardName?: string;
  title?: string;
  gift?: string;
  prize?: string;
  amount?: number;
  cashPrize?: number;
  date?: string;
  createdAt?: string;
  awardType?: string;
  category?: string;
  rewardType?: string;
  reason?: string;
  status?: string;
  recipientName?: string;
  user?: {
    id?: string;
    name?: string;
    role?: string;
    email?: string;
    avatar?: string;
  };
  student?: {
    id?: string;
    name?: string;
    studentId?: string;
    class?: { name?: string } | null;
    className?: string;
    avatar?: string;
  };
}

interface RecipientOption {
  id: string;
  name: string;
  role: string;
  identifier?: string;
  type: 'STUDENT' | 'STAFF';
  avatar?: string;
}

const PRESET_AWARD_TITLES = [
  'Academic Dux of the Term',
  'Outstanding Mathematics & Science Commendation',
  'Victor Ludorum — Athletics Championship',
  'Headmaster’s Leadership & Civic Service Award',
  'Faculty Excellence in Curriculum Innovation',
  'Distinguished Staff Service & Diligence Milestone',
  'Creative Arts & Cultural Laureate'
];

const getErrorMessage = (err: unknown, fallback: string): string => {
  if (typeof err === 'object' && err !== null && 'response' in err) {
    const resp = (err as { response?: { data?: { message?: string; error?: string } } }).response;
    return resp?.data?.message || resp?.data?.error || fallback;
  }
  return err instanceof Error ? err.message : fallback;
};

export default function MyAwards() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { level, actingAs } = useModuleAccess('awards');

  const isPrivileged = level === 'full' || level === 'scoped' || ['BURSAR', 'SCHOOL_ADMIN', 'SUPER_ADMIN', 'FINANCE', 'TEACHER'].includes(user?.role || '');

  // Sub-Navigation Tabs: 'all' | 'students' | 'staff' | 'my'
  const [activeTab, setActiveTab] = useState<'all' | 'students' | 'staff' | 'my'>(isPrivileged ? 'all' : 'my');
  const [awards, setAwards] = useState<AwardItem[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [rewardTypeFilter, setRewardTypeFilter] = useState('ALL');
  const [loading, setLoading] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Modal: Nominate / Issue Award
  const [showNominateModal, setShowNominateModal] = useState(false);
  const [submittingNomination, setSubmittingNomination] = useState(false);
  const [recipientQuery, setRecipientQuery] = useState('');
  const [recipientOptions, setRecipientOptions] = useState<RecipientOption[]>([]);
  const [searchingRecipients, setSearchingRecipients] = useState(false);
  const [selectedRecipient, setSelectedRecipient] = useState<RecipientOption | null>(null);

  const [nominationForm, setNominationForm] = useState({
    recipientType: 'STUDENT' as 'STUDENT' | 'STAFF',
    title: '',
    awardType: 'Academic Excellence',
    rewardType: 'CERTIFICATE',
    amount: 0,
    giftDescription: '',
    reason: '',
    fundingSource: 'School Operating Fund'
  });

  // Modal: View Certificate
  const [certificateAward, setCertificateAward] = useState<AwardItem | null>(null);

  const fetchAwards = useCallback(async () => {
    try {
      setLoading(true);
      let endpoint = '/api/awards';
      if (activeTab === 'my') {
        endpoint = '/api/awards/my';
      } else if (activeTab === 'students') {
        endpoint = '/api/awards?type=student';
      } else if (activeTab === 'staff') {
        endpoint = '/api/awards?type=staff';
      }

      const res = await api.get(endpoint);
      const data = Array.isArray(res.data) ? res.data : (res.data?.awards || []);
      setAwards(data);
    } catch (error) {
      console.error('Error fetching awards', error);
      setAwards([]);
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    fetchAwards();
  }, [fetchAwards]);

  // Recipient search when nominate modal is active
  useEffect(() => {
    if (!showNominateModal) return;
    const timer = setTimeout(async () => {
      try {
        setSearchingRecipients(true);
        const { data } = await api.get('/api/awards/recipients', {
          params: { type: nominationForm.recipientType, q: recipientQuery }
        });
        setRecipientOptions(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error('Failed to load recipients', err);
      } finally {
        setSearchingRecipients(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [showNominateModal, nominationForm.recipientType, recipientQuery]);

  // Handle Nominate & Issue
  const handleNominateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRecipient) {
      showToast('Please search and select an eligible honoree/recipient', 'warning');
      return;
    }
    if (!nominationForm.title || !nominationForm.reason) {
      showToast('Please provide an award title and official citation rationale', 'warning');
      return;
    }

    setSubmittingNomination(true);
    try {
      const payload = {
        employeeId: selectedRecipient.id,
        userId: selectedRecipient.id,
        title: nominationForm.title,
        awardType: nominationForm.awardType,
        rewardType: nominationForm.rewardType,
        amount: nominationForm.rewardType.includes('Cash') || nominationForm.rewardType === 'FEES_CREDIT' || nominationForm.rewardType === 'CASH_PRIZE' ? nominationForm.amount : 0,
        gift: nominationForm.giftDescription || nominationForm.rewardType,
        reason: nominationForm.reason,
        fundingSource: nominationForm.fundingSource
      };

      await api.post('/api/awards', payload);
      showToast(`Honour citation conferred successfully upon ${selectedRecipient.name}!`, 'success');
      setShowNominateModal(false);
      setSelectedRecipient(null);
      setRecipientQuery('');
      setNominationForm({
        recipientType: 'STUDENT',
        title: '',
        awardType: 'Academic Excellence',
        rewardType: 'CERTIFICATE',
        amount: 0,
        giftDescription: '',
        reason: '',
        fundingSource: 'School Operating Fund'
      });
      fetchAwards();
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to confer award'), 'error');
    } finally {
      setSubmittingNomination(false);
    }
  };

  // Delete / Reverse award
  const handleDeleteAward = async (id: string, title?: string) => {
    if (!window.confirm(`Are you sure you want to revoke and delete the award "${title || 'this award'}"?`)) return;
    try {
      await api.delete(`/api/awards/${id}`);
      showToast('Award citation removed from registry', 'info');
      fetchAwards();
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to delete award'), 'error');
    }
  };

  // Filtered List
  const filteredAwards = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return awards.filter(award => {
      const title = (award.awardName || award.title || '').toLowerCase();
      const gift = (award.gift || award.prize || '').toLowerCase();
      const recipient = (award.recipientName || award.user?.name || award.student?.name || '').toLowerCase();
      const reason = (award.reason || '').toLowerCase();
      const category = (award.awardType || award.category || '').toLowerCase();

      const matchesSearch = !q || title.includes(q) || gift.includes(q) || recipient.includes(q) || reason.includes(q);
      const matchesCategory = categoryFilter === 'ALL' || category.includes(categoryFilter.toLowerCase());

      const rType = (award.rewardType || '').toUpperCase();
      let matchesReward = true;
      if (rewardTypeFilter === 'CASH') {
        matchesReward = (award.amount || award.cashPrize || 0) > 0 || rType.includes('CASH') || rType.includes('FEES');
      } else if (rewardTypeFilter === 'CERTIFICATE') {
        matchesReward = rType.includes('CERTIFICATE') || (!award.amount && !award.gift);
      } else if (rewardTypeFilter === 'GIFT') {
        matchesReward = rType.includes('GIFT') || rType.includes('PLAQUE');
      }

      return matchesSearch && matchesCategory && matchesReward;
    });
  }, [awards, searchTerm, categoryFilter, rewardTypeFilter]);

  const paginatedAwards = useMemo(() => {
    return filteredAwards.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  }, [filteredAwards, currentPage, itemsPerPage]);

  // Summary Metrics
  const stats = useMemo(() => {
    const totalCount = awards.length;
    const totalCash = awards.reduce((sum, a) => sum + (Number(a.amount) || Number(a.cashPrize) || 0), 0);
    const studentCount = awards.filter(a => !!a.student || (a.awardType || '').toLowerCase().includes('student')).length;
    const staffCount = awards.filter(a => !a.student && !(a.awardType || '').toLowerCase().includes('student')).length;
    return { totalCount, totalCash, studentCount, staffCount };
  }, [awards]);

  const exportColumns = useMemo(() => [
    { header: 'Award Title', key: 'title', formatter: (_: unknown, r: AwardItem) => r.awardName || r.title || 'Honour' },
    { header: 'Recipient', key: 'recipient', formatter: (_: unknown, r: AwardItem) => r.recipientName || r.user?.name || r.student?.name || 'Honoree' },
    { header: 'Category', key: 'category', formatter: (_: unknown, r: AwardItem) => r.awardType || r.category || 'General Merit' },
    { header: 'Reward / Gift', key: 'gift', formatter: (_: unknown, r: AwardItem) => r.gift || r.rewardType || 'Certificate' },
    { header: 'Funded Amount ($)', key: 'amount', formatter: (_: unknown, r: AwardItem) => `$${(Number(r.amount) || 0).toFixed(2)}` },
    { header: 'Date Awarded', key: 'date', formatter: (val: string) => val ? format(new Date(val), 'yyyy-MM-dd') : '—' }
  ], []);

  return (
    <div className="awards-page-container" style={{ padding: '24px 28px', maxWidth: 1440, margin: '0 auto', fontFamily: 'Inter, system-ui, sans-serif' }}>
      
      {/* 1. Header Banner */}
      <div style={{
        background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
        borderRadius: 16,
        padding: '28px 32px',
        color: '#fff',
        marginBottom: 24,
        boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.25)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 20
      }}>
        <div style={{ maxWidth: 720 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <span style={{
              background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
              color: '#fff',
              fontSize: '0.74rem',
              fontWeight: 800,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              padding: '3px 10px',
              borderRadius: 20,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6
            }}>
              <i className="fas fa-crown"></i> Institutional Honours Register
            </span>
            {actingAs && <ViewingAsToggle actingAs={actingAs} />}
          </div>
          <h1 style={{ fontSize: '1.85rem', fontWeight: 800, margin: '0 0 6px 0', letterSpacing: '-0.02em', color: '#f8fafc' }}>
            Awards, Citations & Bursary Laurels
          </h1>
          <p style={{ margin: 0, fontSize: '0.92rem', color: '#94a3b8', lineHeight: 1.5 }}>
            Unified institutional registry for student academic distinctions, athletic merit shields, faculty commendations, and bursary stipends.
          </p>
        </div>

        {isPrivileged && (
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <button
              onClick={() => {
                setSelectedRecipient(null);
                setRecipientQuery('');
                setShowNominateModal(true);
              }}
              style={{
                background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                color: '#fff',
                border: 'none',
                borderRadius: 10,
                padding: '11px 22px',
                fontSize: '0.92rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 9,
                boxShadow: '0 4px 14px rgba(37, 99, 235, 0.35)',
                transition: 'all 0.2s ease'
              }}
              onMouseEnter={e => (e.currentTarget.style.transform = 'translateY(-1px)')}
              onMouseLeave={e => (e.currentTarget.style.transform = 'translateY(0)')}
            >
              <i className="fas fa-trophy" style={{ color: '#fbbf24' }}></i>
              Nominate & Issue Award
            </button>
          </div>
        )}
      </div>

      {/* 2. Modernized Metric KPI Cards */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
        gap: 16,
        marginBottom: 24
      }}>
        {/* Card 1: Total Honours */}
        <div style={{
          background: '#fff',
          borderRadius: 14,
          padding: '20px 22px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
          display: 'flex',
          alignItems: 'center',
          gap: 16
        }}>
          <div style={{
            width: 50,
            height: 50,
            borderRadius: 12,
            background: '#fef3c7',
            color: '#d97706',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.4rem'
          }}>
            <i className="fas fa-trophy"></i>
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Total Conferred Honours
            </div>
            <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#0f172a', lineHeight: 1.2, marginTop: 2 }}>
              {stats.totalCount}
            </div>
            <div style={{ fontSize: '0.78rem', color: '#b45309', fontWeight: 600, marginTop: 2 }}>
              Active institutional citations
            </div>
          </div>
        </div>

        {/* Card 2: Funded Cash Stipends */}
        <div style={{
          background: '#fff',
          borderRadius: 14,
          padding: '20px 22px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
          display: 'flex',
          alignItems: 'center',
          gap: 16
        }}>
          <div style={{
            width: 50,
            height: 50,
            borderRadius: 12,
            background: '#dcfce7',
            color: '#16a34a',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.4rem'
          }}>
            <i className="fas fa-hand-holding-usd"></i>
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Funded Stipends & Bursaries
            </div>
            <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#059669', lineHeight: 1.2, marginTop: 2 }}>
              ${stats.totalCash.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.78rem', color: '#16a34a', fontWeight: 600, marginTop: 2 }}>
              GL 5066 Disbursed & Credited
            </div>
          </div>
        </div>

        {/* Card 3: Student Merits */}
        <div style={{
          background: '#fff',
          borderRadius: 14,
          padding: '20px 22px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
          display: 'flex',
          alignItems: 'center',
          gap: 16
        }}>
          <div style={{
            width: 50,
            height: 50,
            borderRadius: 12,
            background: '#e0e7ff',
            color: '#4338ca',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.4rem'
          }}>
            <i className="fas fa-graduation-cap"></i>
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Student Merits & Shields
            </div>
            <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#3730a3', lineHeight: 1.2, marginTop: 2 }}>
              {stats.studentCount}
            </div>
            <div style={{ fontSize: '0.78rem', color: '#4338ca', fontWeight: 600, marginTop: 2 }}>
              Academic & Athletic distinctions
            </div>
          </div>
        </div>

        {/* Card 4: Staff Citations */}
        <div style={{
          background: '#fff',
          borderRadius: 14,
          padding: '20px 22px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
          display: 'flex',
          alignItems: 'center',
          gap: 16
        }}>
          <div style={{
            width: 50,
            height: 50,
            borderRadius: 12,
            background: '#f3e8ff',
            color: '#7e22ce',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.4rem'
          }}>
            <i className="fas fa-medal"></i>
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Staff & Faculty Commendations
            </div>
            <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#6b21a8', lineHeight: 1.2, marginTop: 2 }}>
              {stats.staffCount}
            </div>
            <div style={{ fontSize: '0.78rem', color: '#7e22ce', fontWeight: 600, marginTop: 2 }}>
              Faculty milestone achievements
            </div>
          </div>
        </div>
      </div>

      {/* 3. Sub-Navigation Tabs & Filtering Engine */}
      <div style={{
        background: '#fff',
        borderRadius: 14,
        border: '1px solid #e2e8f0',
        padding: '16px 20px',
        marginBottom: 20,
        boxShadow: '0 2px 8px rgba(0,0,0,0.02)'
      }}>
        {/* Upper Filter Row: View Tabs + Export */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 14,
          paddingBottom: 16,
          borderBottom: '1px solid #f1f5f9'
        }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {isPrivileged && (
              <>
                <button
                  onClick={() => { setActiveTab('all'); setCurrentPage(1); }}
                  style={{
                    padding: '8px 16px',
                    borderRadius: 8,
                    fontSize: '0.86rem',
                    fontWeight: 700,
                    border: 'none',
                    cursor: 'pointer',
                    background: activeTab === 'all' ? '#1e293b' : '#f1f5f9',
                    color: activeTab === 'all' ? '#fff' : '#475569',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    transition: 'all 0.15s ease'
                  }}
                >
                  <i className="fas fa-layer-group"></i>
                  All Institutional Honours
                  <span style={{
                    background: activeTab === 'all' ? 'rgba(255,255,255,0.2)' : '#e2e8f0',
                    padding: '2px 7px',
                    borderRadius: 10,
                    fontSize: '0.75rem'
                  }}>
                    {stats.totalCount}
                  </span>
                </button>

                <button
                  onClick={() => { setActiveTab('students'); setCurrentPage(1); }}
                  style={{
                    padding: '8px 16px',
                    borderRadius: 8,
                    fontSize: '0.86rem',
                    fontWeight: 700,
                    border: 'none',
                    cursor: 'pointer',
                    background: activeTab === 'students' ? '#1e293b' : '#f1f5f9',
                    color: activeTab === 'students' ? '#fff' : '#475569',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    transition: 'all 0.15s ease'
                  }}
                >
                  <i className="fas fa-user-graduate"></i>
                  Student Merits
                  <span style={{
                    background: activeTab === 'students' ? 'rgba(255,255,255,0.2)' : '#e2e8f0',
                    padding: '2px 7px',
                    borderRadius: 10,
                    fontSize: '0.75rem'
                  }}>
                    {stats.studentCount}
                  </span>
                </button>

                <button
                  onClick={() => { setActiveTab('staff'); setCurrentPage(1); }}
                  style={{
                    padding: '8px 16px',
                    borderRadius: 8,
                    fontSize: '0.86rem',
                    fontWeight: 700,
                    border: 'none',
                    cursor: 'pointer',
                    background: activeTab === 'staff' ? '#1e293b' : '#f1f5f9',
                    color: activeTab === 'staff' ? '#fff' : '#475569',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    transition: 'all 0.15s ease'
                  }}
                >
                  <i className="fas fa-chalkboard-teacher"></i>
                  Staff & Faculty
                  <span style={{
                    background: activeTab === 'staff' ? 'rgba(255,255,255,0.2)' : '#e2e8f0',
                    padding: '2px 7px',
                    borderRadius: 10,
                    fontSize: '0.75rem'
                  }}>
                    {stats.staffCount}
                  </span>
                </button>
              </>
            )}

            <button
              onClick={() => { setActiveTab('my'); setCurrentPage(1); }}
              style={{
                padding: '8px 16px',
                borderRadius: 8,
                fontSize: '0.86rem',
                fontWeight: 700,
                border: 'none',
                cursor: 'pointer',
                background: activeTab === 'my' ? '#2563eb' : '#f1f5f9',
                color: activeTab === 'my' ? '#fff' : '#475569',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                transition: 'all 0.15s ease'
              }}
            >
              <i className="fas fa-medal"></i>
              My Personal Awards
            </button>
          </div>

          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <ExportButton
              data={filteredAwards}
              columns={exportColumns}
              filename="Institutional_Honours_Register"
              title="Institutional Awards & Honours Register"
            />
          </div>
        </div>

        {/* Lower Filter Row: Search & Filters */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          paddingTop: 14
        }}>
          <div style={{ flex: '1 1 320px', maxWidth: 440 }}>
            <SearchInput
              value={searchTerm}
              onChange={setSearchTerm}
              placeholder="Search by title, honoree name, or citation rationale..."
            />
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <select
              value={categoryFilter}
              onChange={e => { setCategoryFilter(e.target.value); setCurrentPage(1); }}
              style={{
                padding: '8px 12px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                fontSize: '0.84rem',
                color: '#334155',
                fontWeight: 600,
                background: '#fff',
                cursor: 'pointer'
              }}
            >
              <option value="ALL">All Honour Categories</option>
              <option value="Academic">Academic Excellence</option>
              <option value="Athletics">Athletics & Sports</option>
              <option value="Staff">Staff Diligence & Innovation</option>
              <option value="Leadership">Leadership & Service</option>
              <option value="Merit">General Merit</option>
            </select>

            <select
              value={rewardTypeFilter}
              onChange={e => { setRewardTypeFilter(e.target.value); setCurrentPage(1); }}
              style={{
                padding: '8px 12px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                fontSize: '0.84rem',
                color: '#334155',
                fontWeight: 600,
                background: '#fff',
                cursor: 'pointer'
              }}
            >
              <option value="ALL">All Reward Types</option>
              <option value="CASH">Cash Stipend / Bursary</option>
              <option value="CERTIFICATE">Official Certificate Only</option>
              <option value="GIFT">Plaque / Physical Shield</option>
            </select>
          </div>
        </div>
      </div>

      {/* 4. Main Honours Data Table */}
      <div style={{
        background: '#fff',
        borderRadius: 14,
        border: '1px solid #e2e8f0',
        overflow: 'hidden',
        boxShadow: '0 2px 8px rgba(0,0,0,0.02)'
      }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                <th style={{ padding: '14px 18px', fontSize: '0.78rem', fontWeight: 800, color: '#475569', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                  Award & Citation
                </th>
                <th style={{ padding: '14px 18px', fontSize: '0.78rem', fontWeight: 800, color: '#475569', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                  Honoree / Recipient
                </th>
                <th style={{ padding: '14px 18px', fontSize: '0.78rem', fontWeight: 800, color: '#475569', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                  Conferred Reward
                </th>
                <th style={{ padding: '14px 18px', fontSize: '0.78rem', fontWeight: 800, color: '#475569', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                  Disbursed Stipend
                </th>
                <th style={{ padding: '14px 18px', fontSize: '0.78rem', fontWeight: 800, color: '#475569', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                  Conferred Date
                </th>
                <th style={{ padding: '14px 18px', fontSize: '0.78rem', fontWeight: 800, color: '#475569', letterSpacing: '0.04em', textTransform: 'uppercase', textAlign: 'right' }}>
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} style={{ padding: 30 }}>
                    <SkeletonLoader type="table" rows={5} columns={6} />
                  </td>
                </tr>
              ) : paginatedAwards.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: '50px 20px', textAlign: 'center' }}>
                    <div style={{ maxWidth: 400, margin: '0 auto' }}>
                      <div style={{
                        width: 64,
                        height: 64,
                        borderRadius: '50%',
                        background: '#fef3c7',
                        color: '#d97706',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '1.8rem',
                        margin: '0 auto 16px'
                      }}>
                        <i className="fas fa-medal"></i>
                      </div>
                      <h3 style={{ margin: '0 0 6px', fontSize: '1.1rem', fontWeight: 700, color: '#1e293b' }}>
                        No Institutional Honours Found
                      </h3>
                      <p style={{ margin: 0, fontSize: '0.88rem', color: '#64748b', lineHeight: 1.5 }}>
                        {searchTerm || categoryFilter !== 'ALL' || rewardTypeFilter !== 'ALL'
                          ? 'No awards match the current search or filters. Try adjusting your search query.'
                          : 'No citations or bursary awards have been registered yet in this category.'}
                      </p>
                      {isPrivileged && (
                        <button
                          onClick={() => setShowNominateModal(true)}
                          style={{
                            marginTop: 18,
                            padding: '9px 18px',
                            background: '#2563eb',
                            color: '#fff',
                            border: 'none',
                            borderRadius: 8,
                            fontSize: '0.86rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          <i className="fas fa-plus mr-2" style={{ marginRight: 6 }}></i> Concur First Award
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedAwards.map((award, idx) => {
                  const recipientName = award.recipientName || award.user?.name || award.student?.name || 'Institutional Honoree';
                  const isStudent = !!award.student || (award.awardType || '').toLowerCase().includes('student');
                  const roleOrClass = award.student?.class?.name
                    ? `Class: ${award.student.class.name}`
                    : (award.user?.role || (isStudent ? 'Student' : 'Staff Member'));
                  
                  const amount = Number(award.amount) || Number(award.cashPrize) || 0;
                  const categoryName = award.awardType || award.category || 'General Merit';

                  return (
                    <tr
                      key={award.id || idx}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        transition: 'background 0.15s ease'
                      }}
                      onMouseEnter={e => (e.currentTarget.style.background = '#f8fafc')}
                      onMouseLeave={e => (e.currentTarget.style.background = '#fff')}
                    >
                      {/* Column 1: Award & Citation */}
                      <td style={{ padding: '14px 18px', verticalAlign: 'middle' }}>
                        <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.94rem' }}>
                          {award.awardName || award.title || 'Honour Citation'}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                          <span style={{
                            background: '#eff6ff',
                            color: '#1d4ed8',
                            border: '1px solid #bfdbfe',
                            padding: '2px 8px',
                            borderRadius: 4,
                            fontSize: '0.72rem',
                            fontWeight: 700
                          }}>
                            {categoryName}
                          </span>
                          {award.reason && (
                            <span style={{
                              color: '#64748b',
                              fontSize: '0.78rem',
                              maxWidth: 320,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis'
                            }} title={award.reason}>
                              {award.reason}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Column 2: Recipient / Honoree */}
                      <td style={{ padding: '14px 18px', verticalAlign: 'middle' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div style={{
                            width: 36,
                            height: 36,
                            borderRadius: '50%',
                            background: isStudent ? '#dbeafe' : '#fef3c7',
                            color: isStudent ? '#1e40af' : '#b45309',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 800,
                            fontSize: '0.85rem'
                          }}>
                            {recipientName.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div style={{ fontWeight: 700, color: '#1e293b', fontSize: '0.9rem' }}>
                              {recipientName}
                            </div>
                            <div style={{ fontSize: '0.76rem', color: '#64748b', fontWeight: 600 }}>
                              {roleOrClass}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Column 3: Reward Type */}
                      <td style={{ padding: '14px 18px', verticalAlign: 'middle' }}>
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          background: amount > 0 ? '#ecfdf5' : '#f8fafc',
                          color: amount > 0 ? '#047857' : '#334155',
                          border: `1px solid ${amount > 0 ? '#a7f3d0' : '#e2e8f0'}`,
                          padding: '3px 10px',
                          borderRadius: 6,
                          fontSize: '0.8rem',
                          fontWeight: 700
                        }}>
                          <i className={amount > 0 ? 'fas fa-money-bill-wave' : 'fas fa-certificate'} style={{ color: amount > 0 ? '#10b981' : '#3b82f6' }}></i>
                          {award.gift || (amount > 0 ? 'Cash Stipend' : 'Certificate of Commendation')}
                        </span>
                      </td>

                      {/* Column 4: Disbursed Stipend */}
                      <td style={{ padding: '14px 18px', verticalAlign: 'middle' }}>
                        {amount > 0 ? (
                          <div>
                            <span style={{ fontSize: '0.95rem', fontWeight: 800, color: '#059669' }}>
                              ${amount.toFixed(2)}
                            </span>
                            <span style={{ display: 'block', fontSize: '0.7rem', color: '#059669', fontWeight: 600 }}>
                              GL 5066 Disbursed
                            </span>
                          </div>
                        ) : (
                          <span style={{ color: '#94a3b8', fontSize: '0.85rem' }}>—</span>
                        )}
                      </td>

                      {/* Column 5: Conferred Date */}
                      <td style={{ padding: '14px 18px', verticalAlign: 'middle', fontSize: '0.84rem', color: '#475569', fontWeight: 600 }}>
                        {award.date || award.createdAt
                          ? format(new Date(award.date || award.createdAt!), 'dd MMM yyyy')
                          : '—'}
                      </td>

                      {/* Column 6: Actions */}
                      <td style={{ padding: '14px 18px', verticalAlign: 'middle', textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', alignItems: 'center' }}>
                          <button
                            onClick={() => setCertificateAward(award)}
                            title="Preview and print official parchment certificate"
                            style={{
                              background: '#f0fdf4',
                              color: '#15803d',
                              border: '1px solid #bbf7d0',
                              borderRadius: 6,
                              padding: '6px 12px',
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6
                            }}
                          >
                            <i className="fas fa-certificate"></i> Certificate
                          </button>

                          {isPrivileged && (
                            <button
                              onClick={() => handleDeleteAward(award.id, award.awardName || award.title)}
                              title="Delete or revoke award citation"
                              style={{
                                background: '#fef2f2',
                                color: '#b91c1c',
                                border: '1px solid #fecaca',
                                borderRadius: 6,
                                padding: '6px 9px',
                                fontSize: '0.78rem',
                                cursor: 'pointer'
                              }}
                            >
                              <i className="fas fa-trash-alt"></i>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        {filteredAwards.length > 0 && (
          <div style={{ padding: '14px 20px', borderTop: '1px solid #f1f5f9' }}>
            <Pagination
              currentPage={currentPage}
              totalItems={filteredAwards.length}
              pageSize={itemsPerPage}
              onPageChange={setCurrentPage}
              onPageSizeChange={size => { setItemsPerPage(size); setCurrentPage(1); }}
              itemLabel="citations"
            />
          </div>
        )}
      </div>

      {/* 5. Modal: Printable Certificate of Honour */}
      {certificateAward && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.75)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1100,
          padding: 16
        }}>
          <div style={{
            background: '#fff',
            borderRadius: 16,
            maxWidth: 780,
            width: '100%',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
            overflow: 'hidden'
          }}>
            {/* Modal Actions Bar */}
            <div style={{
              background: '#0f172a',
              color: '#fff',
              padding: '12px 20px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }} className="no-print">
              <span style={{ fontSize: '0.85rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                <i className="fas fa-stamp" style={{ color: '#fbbf24' }}></i> Official Institutional Certificate Preview
              </span>
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  onClick={() => window.print()}
                  style={{
                    background: '#2563eb',
                    color: '#fff',
                    border: 'none',
                    padding: '6px 14px',
                    borderRadius: 6,
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6
                  }}
                >
                  <i className="fas fa-print"></i> Print Parchment
                </button>
                <button
                  onClick={() => setCertificateAward(null)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#94a3b8',
                    fontSize: '1.2rem',
                    cursor: 'pointer'
                  }}
                >
                  &times;
                </button>
              </div>
            </div>

            {/* Certificate Parchment Body */}
            <div style={{
              padding: 40,
              background: '#fffdf5',
              border: '12px solid #b45309',
              outline: '4px dashed #d97706',
              outlineOffset: -8,
              textAlign: 'center',
              position: 'relative'
            }}>
              <div style={{
                position: 'absolute',
                top: 24,
                left: 24,
                color: '#d97706',
                opacity: 0.25,
                fontSize: '2.5rem'
              }}>
                <i className="fas fa-award"></i>
              </div>
              <div style={{
                position: 'absolute',
                top: 24,
                right: 24,
                color: '#d97706',
                opacity: 0.25,
                fontSize: '2.5rem'
              }}>
                <i className="fas fa-award"></i>
              </div>

              <div style={{
                fontSize: '1rem',
                fontWeight: 800,
                letterSpacing: '0.18em',
                textTransform: 'uppercase',
                color: '#92400e',
                marginBottom: 4
              }}>
                Lobengula Primary School
              </div>
              <div style={{ fontSize: '0.8rem', color: '#78350f', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 20 }}>
                Republic of Zimbabwe — Ministry of Primary & Secondary Education
              </div>

              <h2 style={{
                fontFamily: 'Georgia, serif',
                fontSize: '2.2rem',
                fontWeight: 700,
                color: '#78350f',
                margin: '0 0 12px 0',
                letterSpacing: '-0.02em'
              }}>
                Certificate of Commendation & Merit
              </h2>

              <p style={{ fontStyle: 'italic', color: '#57534e', fontSize: '0.95rem', margin: '0 0 16px 0' }}>
                This is officially conferred upon
              </p>

              <div style={{
                fontFamily: 'Georgia, serif',
                fontSize: '1.9rem',
                fontWeight: 800,
                color: '#1c1917',
                borderBottom: '2px solid #b45309',
                display: 'inline-block',
                padding: '0 30px 6px',
                marginBottom: 16
              }}>
                {certificateAward.recipientName || certificateAward.user?.name || certificateAward.student?.name || 'Honoree'}
              </div>

              <p style={{ color: '#44403c', fontSize: '0.92rem', margin: '0 auto 16px', maxWidth: 560, lineHeight: 1.6 }}>
                In distinguished recognition of exemplary achievement and contribution:
              </p>

              <div style={{
                fontSize: '1.25rem',
                fontWeight: 800,
                color: '#92400e',
                marginBottom: 14
              }}>
                {certificateAward.awardName || certificateAward.title || 'Honour Citation'}
              </div>

              {certificateAward.reason && (
                <div style={{
                  background: '#fef3c7',
                  border: '1px solid #fde68a',
                  padding: '12px 20px',
                  borderRadius: 8,
                  fontSize: '0.88rem',
                  color: '#78350f',
                  maxWidth: 580,
                  margin: '0 auto 24px',
                  fontStyle: 'italic'
                }}>
                  "{certificateAward.reason}"
                </div>
              )}

              {/* Signatures & Seal Footer */}
              <div style={{
                display: 'flex',
                justifyContent: 'space-around',
                alignItems: 'flex-end',
                marginTop: 32,
                paddingTop: 20,
                borderTop: '1px solid #e7e5e4'
              }}>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ width: 140, borderBottom: '1px solid #78350f', margin: '0 auto 6px' }}></div>
                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#44403c', textTransform: 'uppercase' }}>Head of Institution</div>
                  <div style={{ fontSize: '0.72rem', color: '#78350f' }}>Executive Principal</div>
                </div>

                <div style={{ textAlign: 'center' }}>
                  <div style={{
                    width: 60,
                    height: 60,
                    borderRadius: '50%',
                    border: '3px double #b45309',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#b45309',
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    margin: '0 auto 6px'
                  }}>
                    OFFICIAL<br />SEAL
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#78350f' }}>
                    {format(new Date(certificateAward.date || certificateAward.createdAt || new Date()), 'dd MMM yyyy')}
                  </div>
                </div>

                <div style={{ textAlign: 'center' }}>
                  <div style={{ width: 140, borderBottom: '1px solid #78350f', margin: '0 auto 6px' }}></div>
                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#44403c', textTransform: 'uppercase' }}>Bursar / Registrar</div>
                  <div style={{ fontSize: '0.72rem', color: '#78350f' }}>Accounts & Allocations</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 6. Modal: Nominate & Issue Award */}
      {showNominateModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.7)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1050,
          padding: 16
        }}>
          <div style={{
            background: '#fff',
            borderRadius: 16,
            maxWidth: 620,
            width: '100%',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
            overflow: 'hidden'
          }}>
            <div style={{
              padding: '18px 24px',
              background: '#0f172a',
              color: '#fff',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#f8fafc' }}>
                  Nominate & Confer Institutional Award
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: '#94a3b8' }}>
                  Record an official honour citation with optional financial stipend allocation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNominateModal(false)}
                style={{ border: 'none', background: 'transparent', fontSize: '1.3rem', color: '#94a3b8', cursor: 'pointer' }}
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleNominateSubmit} style={{ padding: 24, maxHeight: '80vh', overflowY: 'auto' }}>
              
              {/* Recipient Category Selector */}
              <div style={{ marginBottom: 18 }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', marginBottom: 8 }}>
                  1. Honoree Category *
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => {
                      setNominationForm({ ...nominationForm, recipientType: 'STUDENT' });
                      setSelectedRecipient(null);
                      setRecipientQuery('');
                    }}
                    style={{
                      padding: '10px 14px',
                      borderRadius: 8,
                      border: nominationForm.recipientType === 'STUDENT' ? '2px solid #2563eb' : '1px solid #cbd5e1',
                      background: nominationForm.recipientType === 'STUDENT' ? '#eff6ff' : '#f8fafc',
                      color: nominationForm.recipientType === 'STUDENT' ? '#1d4ed8' : '#475569',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8
                    }}
                  >
                    <i className="fas fa-user-graduate"></i> Student Honoree
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setNominationForm({ ...nominationForm, recipientType: 'STAFF' });
                      setSelectedRecipient(null);
                      setRecipientQuery('');
                    }}
                    style={{
                      padding: '10px 14px',
                      borderRadius: 8,
                      border: nominationForm.recipientType === 'STAFF' ? '2px solid #2563eb' : '1px solid #cbd5e1',
                      background: nominationForm.recipientType === 'STAFF' ? '#eff6ff' : '#f8fafc',
                      color: nominationForm.recipientType === 'STAFF' ? '#1d4ed8' : '#475569',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8
                    }}
                  >
                    <i className="fas fa-chalkboard-teacher"></i> Staff / Faculty Member
                  </button>
                </div>
              </div>

              {/* Typeahead Search for Recipient */}
              <div style={{ marginBottom: 18 }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', marginBottom: 6 }}>
                  2. Search & Select Recipient *
                </label>
                {selectedRecipient ? (
                  <div style={{
                    padding: '10px 14px',
                    borderRadius: 8,
                    background: '#f0fdf4',
                    border: '1px solid #bbf7d0',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{
                        width: 34,
                        height: 34,
                        borderRadius: '50%',
                        background: '#16a34a',
                        color: '#fff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 800,
                        fontSize: '0.85rem'
                      }}>
                        {selectedRecipient.name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div style={{ fontWeight: 800, color: '#166534', fontSize: '0.92rem' }}>
                          {selectedRecipient.name}
                        </div>
                        <div style={{ fontSize: '0.76rem', color: '#15803d' }}>
                          {selectedRecipient.role} {selectedRecipient.identifier ? `• ${selectedRecipient.identifier}` : ''}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedRecipient(null)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#dc2626',
                        fontWeight: 700,
                        cursor: 'pointer',
                        fontSize: '0.82rem'
                      }}
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <div>
                    <input
                      type="text"
                      className="portal-input"
                      placeholder={`Type name, ${nominationForm.recipientType === 'STUDENT' ? 'student ID or class' : 'role or email'}...`}
                      value={recipientQuery}
                      onChange={e => setRecipientQuery(e.target.value)}
                      style={{ width: '100%', padding: '9px 12px' }}
                    />
                    {searchingRecipients && (
                      <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 4 }}>
                        <i className="fas fa-spinner fa-spin mr-1"></i> Searching recipients...
                      </div>
                    )}
                    {recipientOptions.length > 0 && (
                      <div style={{
                        maxHeight: 180,
                        overflowY: 'auto',
                        border: '1px solid #e2e8f0',
                        borderRadius: 8,
                        marginTop: 6,
                        background: '#fff',
                        boxShadow: '0 4px 12px rgba(0,0,0,0.06)'
                      }}>
                        {recipientOptions.map(r => (
                          <div
                            key={r.id}
                            onClick={() => { setSelectedRecipient(r); setRecipientQuery(''); }}
                            style={{
                              padding: '8px 12px',
                              cursor: 'pointer',
                              borderBottom: '1px solid #f1f5f9',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center'
                            }}
                            onMouseEnter={e => (e.currentTarget.style.background = '#f8fafc')}
                            onMouseLeave={e => (e.currentTarget.style.background = '#fff')}
                          >
                            <span style={{ fontWeight: 700, color: '#1e293b', fontSize: '0.88rem' }}>{r.name}</span>
                            <span style={{ fontSize: '0.76rem', color: '#64748b' }}>{r.role}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Award Title & Preset Suggestions */}
              <div style={{ marginBottom: 18 }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', marginBottom: 6 }}>
                  3. Award Title *
                </label>
                <input
                  type="text"
                  className="portal-input"
                  style={{ width: '100%', padding: '9px 12px' }}
                  placeholder="e.g. Academic Dux of the Term, Victor Ludorum..."
                  value={nominationForm.title}
                  onChange={e => setNominationForm({ ...nominationForm, title: e.target.value })}
                  required
                />
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                  {PRESET_AWARD_TITLES.map((preset, pIdx) => (
                    <button
                      type="button"
                      key={pIdx}
                      onClick={() => setNominationForm({ ...nominationForm, title: preset })}
                      style={{
                        background: '#f1f5f9',
                        border: '1px solid #cbd5e1',
                        borderRadius: 6,
                        padding: '3px 8px',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        color: '#334155',
                        cursor: 'pointer'
                      }}
                    >
                      + {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* Category & Reward Structure */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 18 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', marginBottom: 6 }}>
                    Category
                  </label>
                  <select
                    className="portal-select"
                    style={{ width: '100%', padding: '9px 12px' }}
                    value={nominationForm.awardType}
                    onChange={e => setNominationForm({ ...nominationForm, awardType: e.target.value })}
                  >
                    <option value="Academic Excellence">Academic Excellence</option>
                    <option value="Athletics & Sportsmanship">Athletics & Sportsmanship</option>
                    <option value="Staff Diligence & Innovation">Staff Diligence & Innovation</option>
                    <option value="Leadership & Civic Duty">Leadership & Civic Duty</option>
                    <option value="Arts, Culture & Music">Arts, Culture & Music</option>
                    <option value="General Merit">General Merit</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', marginBottom: 6 }}>
                    Reward Structure
                  </label>
                  <select
                    className="portal-select"
                    style={{ width: '100%', padding: '9px 12px' }}
                    value={nominationForm.rewardType}
                    onChange={e => setNominationForm({ ...nominationForm, rewardType: e.target.value })}
                  >
                    <option value="CERTIFICATE">Official Certificate Only</option>
                    <option value="Cash Bonus">Cash Bonus & Certificate</option>
                    <option value="FEES_CREDIT">Student Fees Bursary Credit</option>
                    <option value="Gift">Shield / Plaque / Physical Gift</option>
                  </select>
                </div>
              </div>

              {/* Cash Amount & Accounting Integration info */}
              {(nominationForm.rewardType === 'Cash Bonus' || nominationForm.rewardType === 'FEES_CREDIT') && (
                <div style={{
                  background: '#f0fdf4',
                  border: '1px solid #bbf7d0',
                  borderRadius: 10,
                  padding: 14,
                  marginBottom: 18
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <label style={{ fontSize: '0.82rem', fontWeight: 800, color: '#166534', textTransform: 'uppercase' }}>
                      Funded Stipend Amount ($ USD) *
                    </label>
                    <span style={{ fontSize: '0.74rem', color: '#15803d', fontWeight: 700 }}>
                      DR 5066 (Awards Expense) / CR 1020 or 1100
                    </span>
                  </div>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    className="portal-input"
                    style={{ width: '100%', padding: '8px 12px' }}
                    value={nominationForm.amount}
                    onChange={e => setNominationForm({ ...nominationForm, amount: parseFloat(e.target.value) || 0 })}
                    required
                  />
                </div>
              )}

              {/* Citation Rationale */}
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', marginBottom: 6 }}>
                  4. Citation Rationale / Justification *
                </label>
                <textarea
                  className="portal-input"
                  style={{ width: '100%', minHeight: 80, padding: '9px 12px', resize: 'vertical' }}
                  placeholder="Official institutional rationale outlining grounds for citation (e.g. Top cohort GPA, 1st place in National Science Fair)..."
                  value={nominationForm.reason}
                  onChange={e => setNominationForm({ ...nominationForm, reason: e.target.value })}
                  required
                />
              </div>

              {/* Form Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setShowNominateModal(false)}
                  style={{
                    padding: '10px 18px',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    background: '#fff',
                    color: '#475569',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                  disabled={submittingNomination}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingNomination}
                  style={{
                    padding: '10px 22px',
                    borderRadius: 8,
                    border: 'none',
                    background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                    color: '#fff',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    boxShadow: '0 4px 12px rgba(37, 99, 235, 0.25)'
                  }}
                >
                  {submittingNomination ? (
                    <>
                      <i className="fas fa-spinner fa-spin"></i> Conferring Award...
                    </>
                  ) : (
                    <>
                      <i className="fas fa-stamp"></i> Confer & Record Award
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Responsive print styling */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          .no-print {
            display: none !important;
          }
          .awards-page-container,
          .awards-page-container * {
            visibility: visible;
          }
        }
      `}</style>
    </div>
  );
}
