import { useState, useEffect, useCallback } from 'react';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import SkeletonLoader from '../../../components/shared/SkeletonLoader';

interface ParentChildTransport {
  studentId: string;
  studentCode: string;
  studentName: string;
  grade: string;
  routeName: string;
  currentStop: { id: string; stopName: string; stopOrder: number; feePerTerm: number; feePerMonth: number } | null;
  availableStops: Array<{ id: string; stopName: string; stopOrder: number; feePerTerm: number; feePerMonth: number }>;
  statusCard: { status: string; color: string; etaText: string };
  timeline: Array<{ id: string; eventType: string; timestamp: string; confirmedBy: string; notes?: string | null }>;
  pickupPin: { code: string; date: string; used: boolean };
  driver: { fullName: string; phone: string; regNo: string; vehicleName: string; photoUrl: string | null } | null;
  liveMap: {
    tripActive: boolean;
    lastStatusLabel: string;
    busLat: number | null;
    busLng: number | null;
    speedKmh: number | null;
    lastUpdated: string | null;
    etaMinutes: number | null;
    myStopLat: number | null;
    myStopLng: number | null;
    myStopName: string;
    schoolName: string;
  };
  fees: {
    collectedBySchool: boolean;
    total: number;
    paid: number;
    balance: number;
    paymentPlan: string;
    note: string | null;
  };
  todayOverrides: Array<{ id: string; overrideType: string; status: string; notes?: string | null }>;
}

export default function ParentTransportTracker() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [transportEnabled, setTransportEnabled] = useState(true);
  const [upgradeRequired, setUpgradeRequired] = useState(false);
  const [children, setChildren] = useState<ParentChildTransport[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [lowDataMode, setLowDataMode] = useState(true); // Text-first default for Zimbabwe low-data networks
  const [busy, setBusy] = useState(false);

  const [showStopModal, setShowStopModal] = useState(false);
  const [selectedNewStopId, setSelectedNewStopId] = useState('');

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/api/transport-parent/overview');
      setTransportEnabled(Boolean(data?.transportEnabled));
      setUpgradeRequired(Boolean(data?.upgradeRequired));
      setChildren(data?.children || []);
    } catch {
      showToast('Failed to load transport tracking', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchOverview();
    const timer = setInterval(fetchOverview, 30000);
    return () => clearInterval(timer);
  }, [fetchOverview]);

  const child = children[selectedIdx] || null;

  const handleReportAbsence = async () => {
    if (!child || busy) return;
    if (!window.confirm(`Report ${child.studentName} absent from school transport today? The driver will see "Do not wait".`)) return;
    setBusy(true);
    try {
      const { data } = await api.post('/api/transport-parent/absence', { studentId: child.studentId });
      showToast(data?.message || 'Absence reported', 'success');
      fetchOverview();
    } catch {
      showToast('Failed to report absence', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleChangeStop = async () => {
    if (!child || !selectedNewStopId || busy) return;
    setBusy(true);
    try {
      const { data } = await api.post('/api/transport-parent/change-stop', {
        studentId: child.studentId,
        requestedStopId: selectedNewStopId
      });
      showToast(data?.message || 'Stop change submitted', 'success');
      setShowStopModal(false);
      fetchOverview();
    } catch {
      showToast('Failed to request stop change', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReportLateBus = async () => {
    if (!child || busy) return;
    if (!window.confirm('Report bus delayed by more than 30 minutes? This alerts the school admin and driver.')) return;
    setBusy(true);
    try {
      const { data } = await api.post('/api/transport-parent/report-late', { studentId: child.studentId });
      showToast(data?.message || 'Late bus alert sent', 'warning');
    } catch {
      showToast('Failed to send late bus alert', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <SkeletonLoader type="card" count={3} />;

  if (!transportEnabled) {
    return (
      <div style={{ padding: 32, textAlign: 'center', background: '#fff', borderRadius: 16, border: '1px solid #e2e8f0' }}>
        <h3>School Transport Not Enabled</h3>
        <p style={{ color: '#64748b' }}>Your school has not activated the Transport &amp; Fleet module.</p>
      </div>
    );
  }

  if (upgradeRequired) {
    return (
      <div style={{ padding: 32, textAlign: 'center', background: '#fff', borderRadius: 16, border: '1px solid #e2e8f0' }}>
        <h3>Live Transport Tracking Unavailable on Basic Tier</h3>
        <p style={{ color: '#64748b' }}>Your school is currently on the Basic transport plan (records &amp; fees only). Live tracking, boarding notifications, and pickup PINs require the Standard tier.</p>
      </div>
    );
  }

  if (!child) {
    return (
      <div style={{ padding: 32, textAlign: 'center', background: '#fff', borderRadius: 16, border: '1px solid #e2e8f0' }}>
        <h3>No Active Transport Allocation</h3>
        <p style={{ color: '#64748b' }}>None of your linked children are currently assigned to a school bus route.</p>
      </div>
    );
  }

  const mapLat = child.liveMap.busLat ?? child.liveMap.myStopLat;
  const mapLng = child.liveMap.busLng ?? child.liveMap.myStopLng;

  return (
    <div style={{ maxWidth: 920, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Child selector (if parent has multiple children) + Low Data Toggle */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {children.map((c, idx) => (
            <button
              key={c.studentId}
              type="button"
              onClick={() => setSelectedIdx(idx)}
              style={{
                padding: '8px 14px', borderRadius: 10, border: 'none', cursor: 'pointer', fontWeight: 700,
                background: idx === selectedIdx ? '#0f172a' : '#e2e8f0',
                color: idx === selectedIdx ? '#ffffff' : '#334155'
              }}
            >
              {c.studentName} ({c.grade})
            </button>
          ))}
        </div>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', fontWeight: 700, color: '#334155', background: '#f1f5f9', padding: '7px 12px', borderRadius: 10, cursor: 'pointer' }}>
          <input type="checkbox" checked={lowDataMode} onChange={e => setLowDataMode(e.target.checked)} />
          Low Data Mode (Text First)
        </label>
      </div>

      {/* 1. TOP STATUS CARD (Text first, map second) */}
      <div style={{
        background: '#ffffff',
        border: `2px solid ${child.statusCard.color}`,
        borderRadius: 16,
        padding: '20px 22px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 14
      }}>
        <div>
          <span style={{
            display: 'inline-block', padding: '4px 12px', borderRadius: 999, fontSize: '0.78rem', fontWeight: 800,
            background: child.statusCard.color, color: '#ffffff', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8
          }}>
            {child.statusCard.status}
          </span>
          <h2 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 800, color: '#0f172a' }}>{child.statusCard.etaText}</h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: '#64748b' }}>
            {child.routeName} &bull; Stop: <strong>{child.currentStop?.stopName || 'Main Stop'}</strong>
          </p>
        </div>

        {/* Daily Pickup PIN — shown ONLY to Parent */}
        <div style={{ background: '#0f172a', color: '#ffffff', borderRadius: 14, padding: '12px 18px', textAlign: 'center', minWidth: 160 }}>
          <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: '#94a3b8', fontWeight: 700 }}>
            Today&apos;s Pickup PIN
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 900, letterSpacing: '0.2em', color: '#38bdf8', marginTop: 2 }}>
            {child.pickupPin.code}
          </div>
          <div style={{ fontSize: '0.7rem', color: child.pickupPin.used ? '#34d399' : '#cbd5e1' }}>
            {child.pickupPin.used ? 'Used Today' : 'Share only with collector'}
          </div>
        </div>
      </div>

      {/* 2. LIVE MAP / LOW DATA PIN CARD */}
      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 16, padding: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
          <strong style={{ fontSize: '0.92rem', color: '#0f172a' }}>
            <i className="fas fa-map-marked-alt" style={{ color: '#2563eb', marginRight: 6 }}></i>
            Live Bus Position {child.liveMap.tripActive ? '(Active)' : '(Last Check-in)'}
          </strong>
          <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
            {child.liveMap.speedKmh !== null ? `${child.liveMap.speedKmh} km/h • ` : ''}
            {child.liveMap.lastUpdated ? `Updated ${new Date(child.liveMap.lastUpdated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Waiting for trip start'}
          </span>
        </div>

        {lowDataMode || !mapLat || !mapLng ? (
          <div style={{ background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: 12, padding: 14, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, fontSize: '0.84rem' }}>
            <div><strong>Bus Pin:</strong> {child.liveMap.busLat ? `${child.liveMap.busLat.toFixed(4)}, ${child.liveMap.busLng?.toFixed(4)}` : child.liveMap.lastStatusLabel}</div>
            <div><strong>My Stop Pin:</strong> {child.liveMap.myStopName}</div>
            <div><strong>School Pin:</strong> {child.liveMap.schoolName}</div>
          </div>
        ) : (
          <iframe
            title="Live Bus Map"
            sandbox="allow-scripts allow-same-origin"
            width="100%"
            height="240"
            style={{ border: '1px solid #e2e8f0', borderRadius: 12 }}
            src={`https://www.openstreetmap.org/export/embed.html?bbox=${mapLng - 0.02},${mapLat - 0.02},${mapLng + 0.02},${mapLat + 0.02}&layer=mapnik&marker=${mapLat},${mapLng}`}
          />
        )}
      </div>

      {/* 3. PARENT ACTIONS + DRIVER + TRANSPORT FEE */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
        {/* Actions Card */}
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <strong style={{ fontSize: '0.88rem', color: '#0f172a' }}>Parent Actions</strong>
          <button type="button" disabled={busy} onClick={handleReportAbsence} className="portal-btn-secondary" style={{ borderRadius: 10, padding: '10px 14px', fontWeight: 700, textAlign: 'left' }}>
            <i className="fas fa-user-times" style={{ marginRight: 8, color: '#d97706' }}></i>Report Absence for Today
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => { setSelectedNewStopId(child.currentStop?.id || ''); setShowStopModal(true); }}
            className="portal-btn-secondary"
            style={{ borderRadius: 10, padding: '10px 14px', fontWeight: 700, textAlign: 'left' }}
          >
            <i className="fas fa-map-pin" style={{ marginRight: 8, color: '#2563eb' }}></i>Change Stop for Today
          </button>
          <button type="button" disabled={busy} onClick={handleReportLateBus} style={{ borderRadius: 10, padding: '10px 14px', fontWeight: 700, textAlign: 'left', background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', cursor: 'pointer' }}>
            <i className="fas fa-clock" style={{ marginRight: 8 }}></i>Report Late Bus (&gt;30 min)
          </button>
        </div>

        {/* Driver Card */}
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
          <div>
            <strong style={{ fontSize: '0.88rem', color: '#0f172a' }}>Assigned Driver &amp; Bus</strong>
            {child.driver ? (
              <div style={{ marginTop: 10, fontSize: '0.88rem', color: '#334155', display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div><strong>{child.driver.fullName}</strong></div>
                <div>Bus: {child.driver.vehicleName} (<span style={{ fontFamily: 'monospace' }}>{child.driver.regNo}</span>)</div>
                <div>Phone: {child.driver.phone}</div>
              </div>
            ) : (
              <p style={{ color: '#94a3b8', fontSize: '0.84rem' }}>Driver details pending assignment.</p>
            )}
          </div>
          {child.driver?.phone && (
            <a
              href={`tel:${child.driver.phone}`}
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, background: '#16a34a', color: '#ffffff', fontWeight: 700, textDecoration: 'none' }}
            >
              <i className="fas fa-phone"></i> Tap to Call Driver
            </a>
          )}
        </div>

        {/* Transport Fee Card (separate from tuition) */}
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 16 }}>
          <strong style={{ fontSize: '0.88rem', color: '#0f172a' }}>Transport Fee ({child.fees.paymentPlan})</strong>
          {child.fees.collectedBySchool ? (
            <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, textAlign: 'center' }}>
              <div style={{ background: '#f8fafc', padding: 8, borderRadius: 8 }}><div style={{ fontSize: '0.7rem', color: '#64748b' }}>Total</div><strong>${child.fees.total.toFixed(2)}</strong></div>
              <div style={{ background: '#f0fdf4', padding: 8, borderRadius: 8 }}><div style={{ fontSize: '0.7rem', color: '#15803d' }}>Paid</div><strong style={{ color: '#15803d' }}>${child.fees.paid.toFixed(2)}</strong></div>
              <div style={{ background: '#fef2f2', padding: 8, borderRadius: 8 }}><div style={{ fontSize: '0.7rem', color: '#b91c1c' }}>Balance</div><strong style={{ color: '#b91c1c' }}>${child.fees.balance.toFixed(2)}</strong></div>
            </div>
          ) : (
            <div style={{ marginTop: 12, background: '#fef3c7', color: '#92400e', padding: 10, borderRadius: 10, fontSize: '0.82rem', fontWeight: 700 }}>
              {child.fees.note}
            </div>
          )}
        </div>
      </div>

      {/* 4. TODAY'S TIMELINE */}
      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 18 }}>
        <strong style={{ fontSize: '0.92rem', color: '#0f172a', display: 'block', marginBottom: 12 }}>Today&apos;s Transport Timeline</strong>
        {child.timeline.length === 0 ? (
          <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.85rem' }}>No boarding or drop-off events recorded yet today.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {child.timeline.map(ev => (
              <div key={ev.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0', fontSize: '0.85rem' }}>
                <div>
                  <strong>{ev.eventType.replace(/_/g, ' ')}</strong>
                  <span style={{ color: '#64748b', marginLeft: 8, fontSize: '0.78rem' }}>Confirmed by Driver</span>
                </div>
                <span style={{ fontFamily: 'monospace', color: '#334155', fontWeight: 700 }}>
                  {new Date(ev.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Change Stop Modal */}
      {showStopModal && (
        <div className="portal-modal-overlay">
          <div className="portal-modal" style={{ maxWidth: 440, width: '95%', borderRadius: 16, overflow: 'hidden', background: '#fff' }}>
            <div style={{ background: 'linear-gradient(135deg,#0f172a,#1e293b)', padding: '18px 22px', color: '#fff', display: 'flex', justifyContent: 'space-between' }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem' }}>Change Stop For Today</h3>
              <button type="button" onClick={() => setShowStopModal(false)} style={{ background: 'none', border: 'none', color: '#cbd5e1', fontSize: '1.3rem', cursor: 'pointer' }}>&times;</button>
            </div>
            <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <select className="portal-input" value={selectedNewStopId} onChange={e => setSelectedNewStopId(e.target.value)}>
                <option value="">Select Stop...</option>
                {child.availableStops.map(s => (
                  <option key={s.id} value={s.id}>#{s.stopOrder} {s.stopName} (${s.feePerTerm}/term)</option>
                ))}
              </select>
              <p style={{ margin: 0, fontSize: '0.78rem', color: '#64748b' }}>
                If the selected stop has a different fee, the request is sent to the Bursar for approval — your term fee will never change automatically.
              </p>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" className="portal-btn-secondary" onClick={() => setShowStopModal(false)}>Cancel</button>
                <button type="button" disabled={busy || !selectedNewStopId} onClick={handleChangeStop} className="portal-btn-primary">Submit Request</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

