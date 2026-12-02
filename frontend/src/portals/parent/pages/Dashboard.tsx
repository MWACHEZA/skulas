import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../../../contexts/AuthContext';
import api, { BASE_URL } from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import { PaynowCheckoutModal } from '../../../components/shared';

// ── TYPES ──

export interface TripModalData {
  consentId?: string;
  tripId?: string;
  tripTitle?: string;
  date?: string;
  destination?: string;
  transport?: string;
  cost?: number;
  currency?: string;
  costCovered?: string;
  blankFormUrl?: string | null;
  purpose?: string;
}

export interface ActionItemPayload extends TripModalData {
  amount?: number;
  currency?: string;
  studentName?: string;
  studentId?: string;
  planId?: string;
}

interface DashboardSummary {
  child: {
    id: string;
    studentId: string;
    name: string;
    className: string;
    houseName: string | null;
    avatar: string | null;
    schoolName?: string;
    schoolCode?: string;
    isPendingVerification?: boolean;
  };
  fees: {
    balanceDue: number;
    currency: string;
    currencySymbol: string;
    dueDate: string | null;
    daysOverdue: number;
    statusColor: 'RED' | 'AMBER' | 'GREEN';
    overdueText: string | null;
    isOverdue: boolean;
    canPayNow: boolean;
  };
  academics: {
    termName: string;
    currentAverage: number;
    previousAverage: number;
    trendArrow: 'up' | 'down' | 'flat';
    latestAssessment: string;
    latestScore: number;
  };
  attendance: {
    presentPercent: number;
    absentDays: number;
    lateDays: number;
    todayStatus: string;
    statusColor: 'RED' | 'AMBER' | 'GREEN';
  };
  welfare: {
    clinicVisitsThisWeek: number;
    clinicStatusText: string;
    booksDueCount: number;
    libraryStatusText: string;
    conductStatus: string;
    statusColor: 'RED' | 'AMBER' | 'GREEN';
  };
  actionItems: Array<{
    id: string;
    type: 'APPROVAL' | 'PAYMENT_PLAN' | 'FEE_PAYMENT' | 'UNIFORM' | 'LIBRARY';
    icon: string;
    label: string;
    description?: string;
    dueDate?: string;
    isOverdue?: boolean;
    actionUrl: string;
    actionModal?: 'TRIP_APPROVAL' | 'PAY_NOW' | null;
    payload?: ActionItemPayload;
  }>;
  totalActionItemsCount: number;
  timeline: Array<{
    day: string;
    date: string;
    event: string;
    type: 'EVENT' | 'EXAM' | 'FEE_DEADLINE' | 'SPORTS';
  }>;
  messages: Array<{
    id: string;
    senderName: string;
    senderRole: string;
    preview: string;
    timestamp: string;
    type: 'MESSAGE' | 'NOTICE';
    actionType: 'REPLY' | 'VIEW';
    actionUrl: string;
  }>;
  thresholds: {
    feeDueSoonDays: number;
    attendanceWarningPercent: number;
  };
  generatedAt: string;
}

interface CachedDashboard {
  data: DashboardSummary;
  savedAt: number;
}

export default function ParentDashboard() {
  const { user, activeEntity, setActiveEntity } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  // Child selection state
  const linkedChildren = useMemo(() => {
    return user?.linkedEntities || [];
  }, [user?.linkedEntities]);

  const [activeChildId, setActiveChildId] = useState<string>(() => {
    if (activeEntity?.id && linkedChildren.some(c => c.id === activeEntity.id)) {
      return activeEntity.id;
    }
    const saved = localStorage.getItem('acadex_active_child_id');
    if (saved && linkedChildren.some(c => c.id === saved)) {
      return saved;
    }
    return activeEntity?.id || (linkedChildren[0]?.id ?? '');
  });

  const [avatarLoadError, setAvatarLoadError] = useState(false);

  // Keep activeChildId synced when activeEntity changes externally (e.g. sidebar EntitySwitcher or linking a student)
  useEffect(() => {
    if (activeEntity?.id && activeEntity.id !== activeChildId) {
      hasShownErrorRef.current = false;
      setAvatarLoadError(false);
      setActiveChildId(activeEntity.id);
    }
  }, [activeEntity?.id, activeChildId]);

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [lastUpdatedText, setLastUpdatedText] = useState<string | null>(null);
  const isFetchingRef = React.useRef(false);
  const hasShownErrorRef = React.useRef(false);

  // Modals
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payAmount, setPayAmount] = useState<string>('');

  const [tripModalOpen, setTripModalOpen] = useState(false);
  const [tripData, setTripData] = useState<TripModalData | null>(null);
  const [tripApproved, setTripApproved] = useState(false);

  const summaryRef = useRef(summary);
  summaryRef.current = summary;

  // Load from cache first for zero-latency instant render
  const loadFromCache = useCallback((childId: string): boolean => {
    try {
      const cachedStr = localStorage.getItem(`acadex_parent_dash_${childId}`);
      if (cachedStr) {
        const cached: CachedDashboard = JSON.parse(cachedStr);
        setSummary(cached.data);
        const minutesAgo = Math.floor((Date.now() - cached.savedAt) / 60000);
        setLastUpdatedText(
          minutesAgo <= 0 ? 'Updated just now' : `Updated ${minutesAgo}m ago`
        );
        return true;
      }
    } catch (e) {
      console.error('Error reading dashboard cache:', e);
    }
    return false;
  }, []);

  // Fetch summary data from backend
  const fetchDashboardData = useCallback(async (childId: string, background: boolean = false) => {
    if (!childId || isFetchingRef.current) return;
    isFetchingRef.current = true;

    if (!background) {
      setLoading(true);
    } else {
      setIsRefreshing(true);
    }

    try {
      const res = await api.get(`/api/dashboard/parent?studentId=${childId}`);
      if (res.data?.summary) {
        const freshData: DashboardSummary = res.data.summary;
        setSummary(freshData);

        // Save snapshot to local cache
        const now = Date.now();
        localStorage.setItem(`acadex_parent_dash_${childId}`, JSON.stringify({
          data: freshData,
          savedAt: now
        }));
        setLastUpdatedText('Updated just now');
      }
    } catch (err) {
      console.error('Failed to fetch parent dashboard summary:', err);
      if (!hasShownErrorRef.current && !summaryRef.current) {
        hasShownErrorRef.current = true;
        const msg = axios.isAxiosError(err) ? err.response?.data?.error : undefined;
        showToast(msg || 'Unable to load live student data. Check your internet connection.', 'error');
      }
    } finally {
      isFetchingRef.current = false;
      setLoading(false);
      setIsRefreshing(false);
    }
  }, [showToast]);

  // Sync active entity if different
  useEffect(() => {
    if (!activeChildId) return;
    const matchedEntity = linkedChildren.find(c => c.id === activeChildId);
    if (matchedEntity && activeEntity?.id !== matchedEntity.id) {
      setActiveEntity(matchedEntity);
    }
  }, [activeChildId, linkedChildren, activeEntity?.id, setActiveEntity]);

  // Initial load or child change: hydrate cache and trigger fresh fetch
  useEffect(() => {
    if (!activeChildId) return;

    // Persist active child id
    localStorage.setItem('acadex_active_child_id', activeChildId);

    // Immediate cached hydration
    const hasCache = loadFromCache(activeChildId);

    // Trigger fresh fetch (background if cache exists)
    fetchDashboardData(activeChildId, hasCache);
  }, [activeChildId, loadFromCache, fetchDashboardData]);

  // Handle Child Switcher
  const handleChildSwitch = (newChildId: string) => {
    if (newChildId === activeChildId) return;
    hasShownErrorRef.current = false;
    setActiveChildId(newChildId);
    const matched = linkedChildren.find(c => c.id === newChildId);
    if (matched) {
      setActiveEntity(matched);
    }
  };

  // Quick Pay Modal Trigger
  const handleOpenPay = (payload?: ActionItemPayload) => {
    const bal = payload?.amount ?? summary?.fees.balanceDue ?? 0;
    setPayAmount(bal > 0 ? bal.toFixed(2) : '100.00');
    setPayModalOpen(true);
  };


  const [tripSignature, setTripSignature] = useState('');
  const [tripSignedFormUrl, setTripSignedFormUrl] = useState('');
  const [uploadingTripForm, setUploadingTripForm] = useState(false);

  // Quick Trip Approval Modal Trigger
  const handleOpenTripModal = (payload?: TripModalData) => {
    if (!payload) {
      navigate('/parent/approvals');
      return;
    }
    setTripData(payload);
    setTripSignature(user?.name || '');
    setTripSignedFormUrl('');
    setTripApproved(false);
    setTripModalOpen(true);
  };

  const handleUploadDashboardTripForm = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploadingTripForm(true);
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.post('/api/trips/upload-document', fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      if (res.data?.success && res.data.fileUrl) {
        setTripSignedFormUrl(res.data.fileUrl);
        showToast('Signed consent form uploaded!', 'success');
      }
    } catch {
      showToast('Failed to upload consent form', 'error');
    } finally {
      setUploadingTripForm(false);
    }
  };

  const handleAuthorizeTrip = async () => {
    if (!tripData?.consentId) {
      navigate('/parent/approvals');
      return;
    }
    if (!tripSignature.trim() && !tripSignedFormUrl.trim()) {
      showToast('Please enter your full name or upload a signed consent form.', 'warning');
      return;
    }
    try {
      setTripApproved(true);
      const res = await api.post(`/api/parent/approvals/trips/${tripData.consentId}/respond`, {
        action: 'approve',
        signatureName: tripSignature.trim() || user?.name || 'Parent',
        agreedRiskAssessment: true,
        agreedToPay: true,
        signedFormUrl: tripSignedFormUrl.trim() || undefined
      });
      if (res.data?.success) {
        setTripModalOpen(false);
        showToast(res.data.message || 'Excursion consent signed and submitted to administration.', 'success');
        if (summary) {
          setSummary({
            ...summary,
            actionItems: summary.actionItems.filter(item => item.id !== `action-consent-${tripData.consentId}`),
            totalActionItemsCount: Math.max(0, summary.totalActionItemsCount - 1)
          });
        }
      }
    } catch (err: unknown) {
      setTripApproved(false);
      const msg = axios.isAxiosError(err) ? err.response?.data?.error : 'Failed to submit consent';
      showToast(msg || 'Failed to submit consent', 'error');
    }
  };

  // Active child metadata
  const currentChildName = summary?.child.name || activeEntity?.name || 'Student';
  const currentClassName = summary?.child.className || 'Form 3';
  const currentHouseName = summary?.child.houseName || 'Takawira House';
  const currentAvatar = summary?.child.avatar;

  // Traffic light color helpers
  const getTrafficColor = (status: 'RED' | 'AMBER' | 'GREEN') => {
    switch (status) {
      case 'RED': return '#ef4444';
      case 'AMBER': return '#f59e0b';
      case 'GREEN': return '#10b981';
      default: return '#10b981';
    }
  };

  const getTrafficBg = (status: 'RED' | 'AMBER' | 'GREEN') => {
    switch (status) {
      case 'RED': return 'rgba(239, 68, 68, 0.06)';
      case 'AMBER': return 'rgba(245, 158, 11, 0.06)';
      case 'GREEN': return 'rgba(16, 185, 129, 0.06)';
      default: return '#ffffff';
    }
  };

  return (
    <div style={{ width: '100%', paddingBottom: 40, boxSizing: 'border-box' }}>
      {/* ── CHILD SWITCHER (Top Glance Header Card) ── */}
      <div 
        data-tour="parent-students-card"
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 14,
          padding: '16px 20px',
          marginBottom: 20,
          boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 14
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
          {/* Avatar / Photo */}
          <div style={{
            width: 48,
            height: 48,
            borderRadius: '50%',
            overflow: 'hidden',
            background: 'var(--school-primary, #2563eb)',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 800,
            fontSize: '1.1rem',
            border: '2px solid #eff6ff',
            boxShadow: '0 2px 5px rgba(37, 99, 235, 0.15)',
            flexShrink: 0
          }}>
            {currentAvatar && !avatarLoadError ? (
              <img
                src={currentAvatar.startsWith('http') ? currentAvatar : `${BASE_URL}/api/storage/media/${summary?.child.schoolCode || user?.schoolCode || 'global'}/images/${currentAvatar}`}
                alt={currentChildName}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                onError={() => setAvatarLoadError(true)}
              />
            ) : (
              currentChildName.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase()
            )}
          </div>

          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#0f172a' }}>
                {currentChildName}
              </h2>
              {summary?.child.studentId && (
                <span style={{
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  background: '#f1f5f9',
                  color: '#475569',
                  padding: '2px 8px',
                  borderRadius: 6
                }}>
                  {summary.child.studentId}
                </span>
              )}
              {isRefreshing && (
                <i className="fas fa-sync fa-spin" style={{ fontSize: '0.75rem', color: '#94a3b8' }} title="Syncing live data..."></i>
              )}
            </div>
            <div style={{ fontSize: '0.82rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: 6, marginTop: 3, flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 600, color: '#475569' }}>{currentClassName.trim()}</span>
              <span>•</span>
              <span>{currentHouseName}</span>
            </div>
          </div>
        </div>

        {/* Switcher, Link Another Student & Refresh indicator */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {linkedChildren.length > 1 && (
            <div style={{ position: 'relative' }}>
              <select
                value={activeChildId}
                onChange={(e) => handleChildSwitch(e.target.value)}
                style={{
                  padding: '8px 30px 8px 12px',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  background: '#f8fafc',
                  fontSize: '0.84rem',
                  fontWeight: 700,
                  color: '#1e293b',
                  cursor: 'pointer',
                  appearance: 'none',
                  WebkitAppearance: 'none'
                }}
              >
                {linkedChildren.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.status === 'PENDING' ? '(Pending)' : ''}
                  </option>
                ))}
              </select>
              <i className="fas fa-chevron-down" style={{
                position: 'absolute',
                right: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                fontSize: '0.7rem',
                color: '#64748b',
                pointerEvents: 'none'
              }}></i>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              sessionStorage.removeItem('acadex_dismiss_force_link');
              window.dispatchEvent(new CustomEvent('acadex:open-link-modal'));
            }}
            style={{
              background: '#eff6ff',
              color: '#2563eb',
              border: '1px solid #bfdbfe',
              borderRadius: 8,
              padding: '7px 12px',
              fontSize: '0.8rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              whiteSpace: 'nowrap'
            }}
            title="Link another student in the same school"
          >
            <i className="fas fa-user-plus" style={{ fontSize: '0.75rem' }}></i>
            <span>Link Another Student</span>
          </button>

          {lastUpdatedText && (
            <span style={{ fontSize: '0.75rem', color: '#94a3b8', display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
              <i className="fas fa-bolt" style={{ color: '#f59e0b' }}></i> {lastUpdatedText}
            </span>
          )}
        </div>
      </div>

      {/* Verification Pending Banner */}
      {(activeEntity?.status === 'PENDING' || summary?.child?.isPendingVerification) && (
        <div style={{
          background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)',
          border: '1px solid #fcd34d',
          borderRadius: 14,
          padding: '14px 18px',
          marginBottom: 20,
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          boxShadow: '0 2px 6px rgba(245, 158, 11, 0.08)'
        }}>
          <div style={{
            width: 38,
            height: 38,
            borderRadius: '50%',
            background: '#ffffff',
            border: '2px solid #f59e0b',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#d97706',
            fontSize: '1rem',
            flexShrink: 0
          }}>
            <i className="fas fa-user-clock"></i>
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: '0.9rem', fontWeight: 800, color: '#92400e', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>Parent Link Verification in Progress</span>
              <span style={{ fontSize: '0.68rem', fontWeight: 800, background: '#f59e0b', color: '#ffffff', padding: '2px 8px', borderRadius: 12, textTransform: 'uppercase' }}>
                Preview Mode
              </span>
            </div>
            <div style={{ fontSize: '0.8rem', color: '#b45309', marginTop: 2 }}>
              Your linkage to <strong>{summary?.child.name || activeEntity?.name || 'this student'}</strong> is awaiting school administration sign-off. Live academic, fee, and attendance insights are displayed below.
            </div>
          </div>
        </div>
      )}

      {/* ── SECTION 1: 4 STATUS CARDS (Traffic-Light Color Coded Grid) ── */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
        gap: 16,
        marginBottom: 24
      }}>
        {/* 1. Fees Card */}
        {loading && !summary ? (
          <div className="portal-stat-card" style={{ padding: 18, height: 132, animation: 'pulse 1.5s infinite' }}>
            <div style={{ height: 14, width: '60%', background: '#e2e8f0', borderRadius: 4, marginBottom: 10 }}></div>
            <div style={{ height: 20, width: '80%', background: '#cbd5e1', borderRadius: 4, marginBottom: 8 }}></div>
            <div style={{ height: 14, width: '40%', background: '#e2e8f0', borderRadius: 4 }}></div>
          </div>
        ) : (
          <div
            onClick={() => navigate('/parent/fees')}
            style={{
              background: getTrafficBg(summary?.fees.statusColor || 'GREEN'),
              borderRadius: 12,
              padding: '16px 18px',
              border: '1px solid #e2e8f0',
              borderLeft: `4px solid ${getTrafficColor(summary?.fees.statusColor || 'GREEN')}`,
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              minHeight: 132,
              boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
              transition: 'transform 0.15s ease, box-shadow 0.15s ease'
            }}
          >
            <div>
              <div style={{ fontSize: '0.96rem', fontWeight: 800, color: '#0f172a', lineHeight: 1.3 }}>
                Balance Due: {summary?.fees.currencySymbol}{(summary?.fees.balanceDue ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2 })} {summary?.fees.currency}
              </div>
              <div style={{ fontSize: '0.8rem', fontWeight: 700, marginTop: 6, color: getTrafficColor(summary?.fees.statusColor || 'GREEN') }}>
                {summary?.fees.overdueText || 'Current / Settled'}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 12, paddingTop: 10, borderTop: '1px solid rgba(148, 163, 184, 0.18)', flexWrap: 'nowrap' }}>
              {summary && summary.fees.balanceDue > 0 ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenPay(summary.fees);
                  }}
                  style={{
                    background: getTrafficColor(summary.fees.statusColor),
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: 6,
                    padding: '5px 12px',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    whiteSpace: 'nowrap'
                  }}
                >
                  <span>Pay Now</span>
                  <i className="fas fa-arrow-right" style={{ fontSize: '0.65rem' }}></i>
                </button>
              ) : (
                <span style={{ fontSize: '0.75rem', color: '#10b981', fontWeight: 700, whiteSpace: 'nowrap' }}>
                  <i className="fas fa-check-circle" style={{ marginRight: 4 }}></i>Settled
                </span>
              )}
              <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, whiteSpace: 'nowrap' }}>
                Tap for fees <i className="fas fa-chevron-right" style={{ fontSize: '0.62rem' }}></i>
              </span>
            </div>
          </div>
        )}

        {/* 2. Academics Card */}
        {loading && !summary ? (
          <div className="portal-stat-card" style={{ padding: 18, height: 132, animation: 'pulse 1.5s infinite' }}>
            <div style={{ height: 14, width: '60%', background: '#e2e8f0', borderRadius: 4, marginBottom: 10 }}></div>
            <div style={{ height: 20, width: '80%', background: '#cbd5e1', borderRadius: 4, marginBottom: 8 }}></div>
            <div style={{ height: 14, width: '40%', background: '#e2e8f0', borderRadius: 4 }}></div>
          </div>
        ) : (
          <div
            onClick={() => navigate('/parent/academics?tab=overview')}
            style={{
              background: '#ffffff',
              borderRadius: 12,
              padding: '16px 18px',
              border: '1px solid #e2e8f0',
              borderLeft: '4px solid #3b82f6',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              minHeight: 132,
              boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
              transition: 'transform 0.15s ease'
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.95rem', fontWeight: 800, color: '#0f172a' }}>
                  {summary?.academics.termName || 'Current Term'} Avg: {summary?.academics.currentAverage !== undefined && summary?.academics.currentAverage !== null ? `${summary.academics.currentAverage}%` : 'Pending'}
                </span>
                {summary?.academics.previousAverage !== undefined && summary?.academics.previousAverage !== null && (
                  <span style={{ fontSize: '0.75rem', fontWeight: 700, color: summary?.academics.trendArrow === 'up' ? '#10b981' : summary?.academics.trendArrow === 'down' ? '#ef4444' : '#64748b', whiteSpace: 'nowrap' }}>
                    {summary?.academics.trendArrow === 'up' ? '↑' : summary?.academics.trendArrow === 'down' ? '↓' : '→'} from {summary?.academics.previousAverage}%
                  </span>
                )}
              </div>
              <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: 6, fontWeight: 600, lineHeight: 1.35 }}>
                Latest: {summary?.academics.latestAssessment || 'Classroom Assessment'}{summary?.academics.latestScore !== undefined && summary?.academics.latestScore !== null ? ` (${summary.academics.latestScore}%)` : ''}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 12, paddingTop: 10, borderTop: '1px solid rgba(148, 163, 184, 0.18)', flexWrap: 'nowrap' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--school-primary, #3b82f6)', fontWeight: 700, whiteSpace: 'nowrap' }}>
                View Report <i className="fas fa-external-link-alt" style={{ fontSize: '0.65rem', marginLeft: 4 }}></i>
              </span>
              <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, whiteSpace: 'nowrap' }}>
                Tap for grades <i className="fas fa-chevron-right" style={{ fontSize: '0.62rem' }}></i>
              </span>
            </div>
          </div>
        )}

        {/* 3. Attendance Card */}
        {loading && !summary ? (
          <div className="portal-stat-card" style={{ padding: 18, height: 132, animation: 'pulse 1.5s infinite' }}>
            <div style={{ height: 14, width: '60%', background: '#e2e8f0', borderRadius: 4, marginBottom: 10 }}></div>
            <div style={{ height: 20, width: '80%', background: '#cbd5e1', borderRadius: 4, marginBottom: 8 }}></div>
            <div style={{ height: 14, width: '40%', background: '#e2e8f0', borderRadius: 4 }}></div>
          </div>
        ) : (
          <div
            onClick={() => navigate('/parent/attendance')}
            style={{
              background: getTrafficBg(summary?.attendance.statusColor || 'GREEN'),
              borderRadius: 12,
              padding: '16px 18px',
              border: '1px solid #e2e8f0',
              borderLeft: `4px solid ${getTrafficColor(summary?.attendance.statusColor || 'GREEN')}`,
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              minHeight: 132,
              boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
              transition: 'transform 0.15s ease'
            }}
          >
            <div>
              <div style={{ fontSize: '0.95rem', fontWeight: 800, color: '#0f172a', lineHeight: 1.3 }}>
                {summary?.attendance.presentPercent !== undefined ? `${summary.attendance.presentPercent}% Present this term` : '100% Present this term'}
              </div>
              <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: 6, fontWeight: 600 }}>
                Absent: {summary?.attendance.absentDays ?? 0} days • Late: {summary?.attendance.lateDays ?? 0}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 12, paddingTop: 10, borderTop: '1px solid rgba(148, 163, 184, 0.18)', flexWrap: 'nowrap' }}>
              <span style={{
                fontSize: '0.74rem',
                fontWeight: 700,
                color: getTrafficColor(summary?.attendance.statusColor || 'GREEN'),
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis'
              }}>
                <i className="fas fa-check-circle" style={{ marginRight: 4, fontSize: '0.7rem' }}></i>
                {summary?.attendance.todayStatus || 'Present'}
              </span>
              <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, whiteSpace: 'nowrap', flexShrink: 0 }}>
                Tap for logs <i className="fas fa-chevron-right" style={{ fontSize: '0.62rem' }}></i>
              </span>
            </div>
          </div>
        )}

        {/* 4. Welfare Card (Clinic + Library + Conduct) */}
        {loading && !summary ? (
          <div className="portal-stat-card" style={{ padding: 18, height: 132, animation: 'pulse 1.5s infinite' }}>
            <div style={{ height: 14, width: '60%', background: '#e2e8f0', borderRadius: 4, marginBottom: 10 }}></div>
            <div style={{ height: 20, width: '80%', background: '#cbd5e1', borderRadius: 4, marginBottom: 8 }}></div>
            <div style={{ height: 14, width: '40%', background: '#e2e8f0', borderRadius: 4 }}></div>
          </div>
        ) : (
          <div
            onClick={() => navigate('/parent/clinic?tab=wellbeing')}
            style={{
              background: '#ffffff',
              borderRadius: 12,
              padding: '16px 18px',
              border: '1px solid #e2e8f0',
              borderLeft: '4px solid #10b981',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              minHeight: 132,
              boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
              transition: 'transform 0.15s ease'
            }}
          >
            <div>
              <div style={{ fontSize: '0.92rem', fontWeight: 800, color: '#0f172a', lineHeight: 1.3 }}>
                {summary?.welfare.clinicStatusText || 'No clinic visits this week ✓'}
              </div>
              <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: 6, fontWeight: 600 }}>
                Library: {summary?.welfare.libraryStatusText || 'All loans up to date'}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 12, paddingTop: 10, borderTop: '1px solid rgba(148, 163, 184, 0.18)', flexWrap: 'nowrap' }}>
              <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#10b981', whiteSpace: 'nowrap' }}>
                <i className="fas fa-award" style={{ marginRight: 4 }}></i>
                {summary?.welfare.conductStatus || 'Good Standing'}
              </span>
              <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, whiteSpace: 'nowrap' }}>
                Wellbeing <i className="fas fa-chevron-right" style={{ fontSize: '0.62rem' }}></i>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* ── SECTION 2: "NEEDS YOUR ATTENTION" (Priority Above-the-fold) ── */}
      <div style={{
        background: '#ffffff',
        borderRadius: 12,
        border: '1px solid #e2e8f0',
        padding: '18px 20px',
        marginBottom: 24,
        boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{
              width: 24,
              height: 24,
              borderRadius: '50%',
              background: '#fef3c7',
              color: '#d97706',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '0.8rem'
            }}>
              <i className="fas fa-bell"></i>
            </span>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>
              Needs Your Attention
            </h3>
          </div>

          {summary && summary.totalActionItemsCount > 5 && (
            <Link
              to="/parent/approvals"
              style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--school-primary, #3b82f6)', textDecoration: 'none' }}
            >
              +{summary.totalActionItemsCount - 5} more actions <i className="fas fa-arrow-right" style={{ fontSize: '0.7rem' }}></i>
            </Link>
          )}
        </div>

        {/* Action Items List */}
        {!summary || summary.actionItems.length === 0 ? (
          <div style={{
            background: 'rgba(16, 185, 129, 0.08)',
            border: '1px solid #a7f3d0',
            borderRadius: 8,
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            color: '#065f46',
            fontSize: '0.9rem',
            fontWeight: 700
          }}>
            <i className="fas fa-check-circle" style={{ fontSize: '1.1rem', color: '#10b981' }}></i>
            <span>All clear! No actions needed ✓</span>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {summary.actionItems.map((item) => (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  borderRadius: 8,
                  background: item.isOverdue ? '#fff5f5' : '#f8fafc',
                  border: `1px solid ${item.isOverdue ? '#fecaca' : '#e2e8f0'}`,
                  gap: 12
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{
                    width: 34,
                    height: 34,
                    borderRadius: 8,
                    background: item.isOverdue ? '#fee2e2' : '#eff6ff',
                    color: item.isOverdue ? '#ef4444' : 'var(--school-primary, #3b82f6)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.9rem',
                    flexShrink: 0
                  }}>
                    <i className={item.icon}></i>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#0f172a' }}>
                      {item.label}
                    </div>
                    {item.description && (
                      <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 2 }}>
                        {item.description}
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                  {item.dueDate && (
                    <span style={{
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      color: item.isOverdue ? '#ef4444' : '#64748b'
                    }}>
                      {item.dueDate}
                    </span>
                  )}

                  {/* Inline Action Trigger */}
                  {item.actionModal === 'TRIP_APPROVAL' ? (
                    <button
                      type="button"
                      onClick={() => handleOpenTripModal(item.payload)}
                      style={{
                        background: 'var(--school-primary, #3b82f6)',
                        color: '#ffffff',
                        border: 'none',
                        borderRadius: 6,
                        padding: '6px 14px',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      <i className="fas fa-signature" style={{ marginRight: 4 }}></i> Sign Consent
                    </button>
                  ) : item.actionModal === 'PAY_NOW' ? (
                    <button
                      type="button"
                      onClick={() => handleOpenPay(item.payload)}
                      style={{
                        background: '#ef4444',
                        color: '#ffffff',
                        border: 'none',
                        borderRadius: 6,
                        padding: '6px 14px',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      Pay Now
                    </button>
                  ) : (
                    <Link
                      to={item.actionUrl}
                      style={{
                        background: '#ffffff',
                        color: '#334155',
                        border: '1px solid #cbd5e1',
                        borderRadius: 6,
                        padding: '6px 12px',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        textDecoration: 'none'
                      }}
                    >
                      Review
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── SECTION 3 & 4 (Lazy/Secondary Below-The-Fold Grid) ── */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
        gap: 20
      }}>
        {/* SECTION 3: This Week Timeline (Simple Vertical List, NOT a calendar grid) */}
        <div style={{
          background: '#ffffff',
          borderRadius: 12,
          border: '1px solid #e2e8f0',
          padding: '18px 20px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <i className="fas fa-calendar-day" style={{ color: 'var(--school-primary, #3b82f6)' }}></i>
              <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, color: '#0f172a' }}>
                This Week Timeline
              </h3>
            </div>
            <Link
              to="/parent/calendar"
              style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--school-primary, #3b82f6)', textDecoration: 'none' }}
            >
              Full Calendar <i className="fas fa-arrow-right" style={{ fontSize: '0.65rem' }}></i>
            </Link>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {(!summary || summary.timeline.length === 0) ? (
              <div style={{ fontSize: '0.85rem', color: '#64748b', padding: '12px 0' }}>
                No scheduled calendar events for this week.
              </div>
            ) : (
              summary.timeline.map((item, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    alignItems: 'baseline',
                    padding: '8px 10px',
                    borderRadius: 6,
                    background: '#f8fafc',
                    borderLeft: '3px solid var(--school-primary, #3b82f6)',
                    gap: 12
                  }}
                >
                  <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#334155', minWidth: 85 }}>
                    {item.day} {item.date}
                  </span>
                  <span style={{ fontSize: '0.82rem', color: '#475569', flex: 1 }}>
                    {item.event}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* SECTION 4: Recent Notices & Circulars */}
        <div style={{
          background: '#ffffff',
          borderRadius: 12,
          border: '1px solid #e2e8f0',
          padding: '18px 20px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <i className="fas fa-bullhorn" style={{ color: '#8b5cf6' }}></i>
              <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, color: '#0f172a' }}>
                Recent Notices & Announcements
              </h3>
            </div>
            <Link
              to="/parent/notices"
              style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--school-primary, #3b82f6)', textDecoration: 'none' }}
            >
              View All <i className="fas fa-arrow-right" style={{ fontSize: '0.65rem' }}></i>
            </Link>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {(!summary || summary.messages.length === 0) ? (
              <div style={{ fontSize: '0.85rem', color: '#64748b', padding: '12px 0' }}>
                No recent notices or circulars.
              </div>
            ) : (
              summary.messages.map((m) => (
                <div
                  key={m.id}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                    <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0f172a' }}>
                      {m.senderName} <span style={{ fontWeight: 400, color: '#64748b' }}>({m.senderRole})</span>
                    </div>
                    <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>{m.timestamp}</span>
                  </div>

                  <p style={{ margin: '0 0 8px 0', fontSize: '0.8rem', color: '#475569', lineHeight: 1.4 }}>
                    {m.preview}
                  </p>

                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <Link
                      to={m.actionUrl}
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        color: 'var(--school-primary, #3b82f6)',
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4
                      }}
                    >
                      {m.actionType === 'REPLY' ? (
                        <><span>Reply in Inbox</span> <i className="fas fa-reply" style={{ fontSize: '0.65rem' }}></i></>
                      ) : (
                        <><span>Read Circular</span> <i className="fas fa-chevron-right" style={{ fontSize: '0.65rem' }}></i></>
                      )}
                    </Link>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* ── MODAL 1: QUICK PAY (Paynow Gateway) ── */}
      <PaynowCheckoutModal
        isOpen={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        studentId={summary?.child.id || activeEntity?.id || ''}
        studentName={summary?.child.name || activeEntity?.name}
        purpose="FEES"
        defaultAmount={parseFloat(payAmount) || summary?.fees.balanceDue || 50}
        balanceDue={summary?.fees.balanceDue}
        currency={summary?.fees.currency || 'USD'}
        userPhone={user?.phone}
        userEmail={user?.email}
        onSuccess={() => {
          const targetChildId = activeChildId || summary?.child.id || activeEntity?.id;
          if (targetChildId) {
            fetchDashboardData(targetChildId);
          }
        }}
      />

      {/* ── MODAL 2: QUICK TRIP APPROVAL (10-Second Inline Action) ── */}
      {tripModalOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.65)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: 16
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: 14,
            maxWidth: 460,
            width: '100%',
            padding: 24,
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ width: 34, height: 34, borderRadius: '50%', background: '#fef3c7', color: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <i className="fas fa-file-signature"></i>
                </span>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>Excursion Consent</h3>
              </div>
              <button
                type="button"
                onClick={() => setTripModalOpen(false)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', fontSize: '1.2rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>

            <div style={{ background: '#f8fafc', borderRadius: 8, padding: '12px 14px', marginBottom: 14, border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
                {tripData?.tripTitle}
              </div>
              <div style={{ fontSize: '0.78rem', color: '#64748b', display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div><i className="fas fa-calendar-alt mr-1"></i> Date: <strong>{tripData?.date}</strong></div>
                <div><i className="fas fa-map-marker-alt mr-1"></i> Destination: {tripData?.destination}</div>
                <div><i className="fas fa-bus mr-1"></i> Transport: {tripData?.transport}</div>
                <div><i className="fas fa-tag mr-1"></i> Cost: {tripData?.costCovered}</div>
              </div>
              <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid #e2e8f0', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {tripData?.blankFormUrl && !tripData.blankFormUrl.includes('cdn.acadex.app') ? (
                  <a
                    href={tripData.blankFormUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      padding: '6px 10px',
                      borderRadius: 6,
                      background: '#eff6ff',
                      color: '#2563eb',
                      border: '1px solid #bfdbfe',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5
                    }}
                  >
                    <i className="fas fa-file-download"></i> Download Blank Form
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setTripModalOpen(false);
                      navigate('/parent/approvals');
                    }}
                    style={{
                      padding: '6px 10px',
                      borderRadius: 6,
                      background: '#eff6ff',
                      color: '#2563eb',
                      border: '1px solid #bfdbfe',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5
                    }}
                  >
                    <i className="fas fa-print"></i> Print Blank Consent Form
                  </button>
                )}

                <label style={{
                  padding: '6px 10px',
                  borderRadius: 6,
                  background: '#f0fdf4',
                  color: '#15803d',
                  border: '1px solid #86efac',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  cursor: uploadingTripForm ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5
                }}>
                  <i className={uploadingTripForm ? 'fas fa-spinner fa-spin' : 'fas fa-file-upload'}></i>
                  {uploadingTripForm ? 'Uploading...' : tripSignedFormUrl ? 'Signed Form Attached ✓' : 'Upload Signed Form'}
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                    onChange={handleUploadDashboardTripForm}
                    style={{ display: 'none' }}
                  />
                </label>
              </div>
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: 4 }}>
                Digital Signature (Type Full Legal Name)
              </label>
              <input
                type="text"
                value={tripSignature}
                onChange={e => setTripSignature(e.target.value)}
                placeholder="Type your full legal name"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  fontSize: '0.85rem',
                  fontWeight: 600
                }}
              />
            </div>

            <div style={{
              background: '#f0fdf4',
              border: '1px solid #bbf7d0',
              borderRadius: 8,
              padding: '10px 12px',
              fontSize: '0.78rem',
              color: '#166534',
              marginBottom: 18,
              lineHeight: 1.4
            }}>
              <i className="fas fa-shield-alt" style={{ marginRight: 6 }}></i>
              I, as the registered guardian of <strong>{currentChildName}</strong>, hereby grant permission for participation in this school field trip and authorize on-site medical attention in case of necessity.
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                onClick={() => {
                  setTripModalOpen(false);
                  navigate('/parent/approvals');
                }}
                style={{
                  flex: 1,
                  padding: '10px 14px',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  fontWeight: 600,
                  fontSize: '0.85rem',
                  cursor: 'pointer'
                }}
              >
                Review Full Form
              </button>
              <button
                type="button"
                onClick={handleAuthorizeTrip}
                disabled={tripApproved}
                style={{
                  flex: 2,
                  padding: '10px 14px',
                  borderRadius: 8,
                  border: 'none',
                  background: '#10b981',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '0.85rem',
                  cursor: tripApproved ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6
                }}
              >
                {tripApproved ? (
                  <><i className="fas fa-check"></i> Authorized!</>
                ) : (
                  <><i className="fas fa-signature"></i> I Consent & Authorize</>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
