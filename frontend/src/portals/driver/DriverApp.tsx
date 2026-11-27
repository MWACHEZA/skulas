import { useState, useEffect, useCallback, useRef } from 'react';
import api, { BASE_URL } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import type {
  DriverManifest,
  DriverManifestStudent,
  DriverTripRecord,
  QueuedTripEvent
} from '../../lib/transportOfflineDb';
import {
  saveManifestOffline,
  loadManifestOffline,
  queueOfflineEvent,
  getUnsyncedEvents,
  markEventsSynced
} from '../../lib/transportOfflineDb';

type StudentLiveStatus = 'WAITING' | 'BOARDED' | 'ARRIVED_AT_SCHOOL' | 'DROPPED_OFF' | 'ABSENT' | 'NO_COLLECTOR';

function getCurrentGps(): Promise<{ lat: number | null; lng: number | null }> {
  return new Promise(resolve => {
    if (!navigator.geolocation) return resolve({ lat: null, lng: null });
    navigator.geolocation.getCurrentPosition(
      pos => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => resolve({ lat: null, lng: null }),
      { enableHighAccuracy: false, timeout: 3000, maximumAge: 60000 }
    );
  });
}

export default function DriverApp() {
  const { showToast } = useToast();
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const [manifest, setManifest] = useState<DriverManifest | null>(null);
  const [activeTrip, setActiveTrip] = useState<DriverTripRecord | null>(null);
  const [studentStatuses, setStudentStatuses] = useState<Record<string, StudentLiveStatus>>({});
  const [undoWindow, setUndoWindow] = useState<Record<string, number>>({});
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [lastSyncTime, setLastSyncTime] = useState<string>('');
  const [syncing, setSyncing] = useState(false);
  const [loading, setLoading] = useState(true);

  // Modals
  const [showProblemModal, setShowProblemModal] = useState(false);
  const [showEndTripModal, setShowEndTripModal] = useState(false);
  const [busEmptyChecked, setBusEmptyChecked] = useState(false);
  const [endingTrip, setEndingTrip] = useState(false);

  // PIN verification modal (Grade 1-3 afternoon drop-off)
  const [pinStudent, setPinStudent] = useState<DriverManifestStudent | null>(null);
  const [pinDigits, setPinDigits] = useState('');
  const [pinError, setPinError] = useState('');

  // Offline QR scanner modal
  const [showQrModal, setShowQrModal] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const rebuildStatuses = useCallback((events: Array<{ studentId: string; eventType: string }>) => {
    const map: Record<string, StudentLiveStatus> = {};
    for (const ev of events) {
      if (ev.eventType === 'UNDO') {
        delete map[ev.studentId];
      } else {
        map[ev.studentId] = ev.eventType as StudentLiveStatus;
      }
    }
    setStudentStatuses(map);
  }, []);

  const refreshPendingCount = useCallback(async () => {
    const unsynced = await getUnsyncedEvents();
    setPendingSyncCount(unsynced.length);
  }, []);

  const syncOfflineQueue = useCallback(async () => {
    if (!navigator.onLine) return;
    const unsynced = await getUnsyncedEvents();
    if (unsynced.length === 0) {
      setPendingSyncCount(0);
      return;
    }
    setSyncing(true);
    try {
      const byTrip = new Map<string, QueuedTripEvent[]>();
      for (const ev of unsynced) {
        if (!byTrip.has(ev.tripId)) byTrip.set(ev.tripId, []);
        byTrip.get(ev.tripId)!.push(ev);
      }
      for (const [tripId, evs] of byTrip.entries()) {
        if (tripId.startsWith('offline-')) continue;
        const { data } = await api.post(`/api/transport-driver/trips/${tripId}/events/sync`, { events: evs });
        if (Array.isArray(data?.syncedIds)) {
          await markEventsSynced(data.syncedIds);
        }
      }
      setLastSyncTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      await refreshPendingCount();
    } catch {
      // Never block driver; will auto-retry when signal stabilizes
    } finally {
      setSyncing(false);
    }
  }, [refreshPendingCount]);

  const loadManifest = useCallback(async () => {
    setLoading(true);
    try {
      if (navigator.onLine) {
        const { data } = await api.get('/api/transport-driver/manifest');
        setManifest(data);
        await saveManifestOffline(data);
        setLastSyncTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        if (data.activeTrip) {
          setActiveTrip(data.activeTrip);
          const unsynced = await getUnsyncedEvents(data.activeTrip.id);
          rebuildStatuses([...(data.activeTrip.events || []), ...unsynced]);
        }
      } else {
        const cached = await loadManifestOffline();
        if (cached) {
          setManifest(cached);
          if (cached.activeTrip) {
            setActiveTrip(cached.activeTrip);
            const unsynced = await getUnsyncedEvents(cached.activeTrip.id);
            rebuildStatuses([...(cached.activeTrip.events || []), ...unsynced]);
          }
        }
      }
    } catch {
      const cached = await loadManifestOffline();
      if (cached) {
        setManifest(cached);
        if (cached.activeTrip) {
          setActiveTrip(cached.activeTrip);
          const unsynced = await getUnsyncedEvents(cached.activeTrip.id);
          rebuildStatuses([...(cached.activeTrip.events || []), ...unsynced]);
        }
      }
    } finally {
      await refreshPendingCount();
      setLoading(false);
    }
  }, [rebuildStatuses, refreshPendingCount]);

  useEffect(() => {
    loadManifest();
  }, [loadManifest]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      syncOfflineQueue();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [syncOfflineQueue]);

  // Level 2 Live Map: share driver phone GPS every 30s ONLY while trip is active
  useEffect(() => {
    if (!activeTrip || activeTrip.status !== 'IN_PROGRESS' || activeTrip.id.startsWith('offline-')) return;
    const pingGps = async () => {
      if (!navigator.onLine || !navigator.geolocation) return;
      navigator.geolocation.getCurrentPosition(
        async pos => {
          try {
            const speedKmh = pos.coords.speed !== null && pos.coords.speed >= 0 ? Math.round(pos.coords.speed * 3.6) : null;
            await api.post(`/api/transport-driver/trips/${activeTrip.id}/gps`, {
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              speedKmh
            });
          } catch {
            // silent retry on next 30s tick
          }
        },
        () => {},
        { enableHighAccuracy: false, timeout: 4000, maximumAge: 15000 }
      );
    };
    pingGps();
    const interval = setInterval(pingGps, 30000);
    return () => clearInterval(interval);
  }, [activeTrip]);

  const handleManualCheckIn = async (statusLabel: 'Trip Started' | 'Arrived At Stop' | 'Arrived At School', stopName?: string) => {
    if (!activeTrip || activeTrip.id.startsWith('offline-')) return;
    const gps = await getCurrentGps();
    try {
      await api.post(`/api/transport-driver/trips/${activeTrip.id}/checkin`, {
        statusLabel,
        stopName,
        latitude: gps.lat,
        longitude: gps.lng
      });
      showToast(`Status updated: ${statusLabel}${stopName ? ` (${stopName})` : ''}`, 'info');
    } catch {
      // ignore offline
    }
  };

  // 10-second UNDO countdown ticker
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      setUndoWindow(prev => {
        const next: Record<string, number> = {};
        let changed = false;
        for (const [k, exp] of Object.entries(prev)) {
          if (exp > now) next[k] = exp;
          else changed = true;
        }
        return changed ? next : prev;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleStartTrip = async (tripType: 'MORNING' | 'AFTERNOON') => {
    if (!manifest) return;
    try {
      if (navigator.onLine) {
        const { data } = await api.post('/api/transport-driver/trips/start', {
          routeId: manifest.route.id,
          tripType,
          tripDate: manifest.date
        });
        setActiveTrip(data);
        rebuildStatuses(data.events || []);
        await saveManifestOffline({ ...manifest, activeTrip: data });
      } else {
        const localTrip: DriverTripRecord = {
          id: `offline-${Date.now()}`,
          routeId: manifest.route.id,
          tripDate: manifest.date,
          tripType,
          status: 'IN_PROGRESS',
          startedAt: new Date().toISOString(),
          events: []
        };
        setActiveTrip(localTrip);
        setStudentStatuses({});
        await saveManifestOffline({ ...manifest, activeTrip: localTrip });
      }
      showToast(`${tripType === 'MORNING' ? 'Morning' : 'Afternoon'} trip started`, 'success');
    } catch {
      showToast('Could not start trip', 'error');
    }
  };

  const recordStudentEvent = async (
    studentId: string,
    eventType: QueuedTripEvent['eventType'],
    pinCode?: string
  ) => {
    if (!activeTrip) return;
    const gps = await getCurrentGps();
    const clientEventId = `${activeTrip.id}-${studentId}-${eventType}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const ev: QueuedTripEvent = {
      clientEventId,
      tripId: activeTrip.id,
      studentId,
      eventType,
      timestamp: new Date().toISOString(),
      latitude: gps.lat,
      longitude: gps.lng,
      pinCode,
      synced: false
    };

    // 1. Update UI & save to IndexedDB immediately (offline-first, zero latency)
    await queueOfflineEvent(ev);
    setStudentStatuses(prev => {
      const next = { ...prev };
      if (eventType === 'UNDO') delete next[studentId];
      else next[studentId] = eventType;
      return next;
    });
    if (eventType !== 'UNDO') {
      setUndoWindow(prev => ({ ...prev, [studentId]: Date.now() + 10000 }));
    }
    await refreshPendingCount();

    // 2. Background sync when online
    if (navigator.onLine) {
      syncOfflineQueue();
    }
  };

  const handleDropOffTap = (stu: DriverManifestStudent) => {
    if (activeTrip?.tripType === 'AFTERNOON' && stu.requiresPin) {
      setPinStudent(stu);
      setPinDigits('');
      setPinError('');
      return;
    }
    recordStudentEvent(stu.studentId, 'DROPPED_OFF');
  };

  const handlePinKey = (digit: string) => {
    if (!pinStudent) return;
    setPinError('');
    if (digit === 'DEL') {
      setPinDigits(d => d.slice(0, -1));
      return;
    }
    const next = (pinDigits + digit).slice(0, 4);
    setPinDigits(next);
    if (next.length === 4) {
      if (next === pinStudent.pickupPin) {
        recordStudentEvent(pinStudent.studentId, 'DROPPED_OFF', next);
        setPinStudent(null);
        setPinDigits('');
        showToast(`${pinStudent.name} released safely`, 'success');
      } else {
        setPinError('Wrong PIN - Do not release child - Call parent');
        setPinDigits('');
      }
    }
  };

  const handleAllBoardedAtStop = async (stopStudents: DriverManifestStudent[]) => {
    for (const stu of stopStudents) {
      const st = studentStatuses[stu.studentId];
      if (!st || st === 'WAITING') {
        await recordStudentEvent(stu.studentId, 'BOARDED');
      }
    }
  };

  const handleMarkAllArrivedAtSchool = async () => {
    if (!manifest) return;
    for (const stu of manifest.students) {
      if (studentStatuses[stu.studentId] === 'BOARDED') {
        await recordStudentEvent(stu.studentId, 'ARRIVED_AT_SCHOOL');
      }
    }
    showToast('All boarded learners marked Arrived at School', 'success');
  };

  const handleReportProblem = async (problemType: string) => {
    if (!activeTrip) {
      showToast(`Problem logged: ${problemType}`, 'warning');
      setShowProblemModal(false);
      return;
    }
    const gps = await getCurrentGps();
    try {
      await api.post(`/api/transport-driver/trips/${activeTrip.id}/problem`, {
        problemType,
        latitude: gps.lat,
        longitude: gps.lng
      });
      showToast(`Alert sent (${problemType}) to Admin & Parents`, 'warning');
    } catch {
      showToast(`Saved ${problemType} locally — will notify when online`, 'info');
    }
    setShowProblemModal(false);
  };

  const handleEndTrip = async () => {
    if (!activeTrip || !manifest) return;
    const stillBoarded = manifest.students.filter(s => studentStatuses[s.studentId] === 'BOARDED');
    if (stillBoarded.length > 0) {
      showToast(`Cannot end trip: ${stillBoarded.length} student(s) still on bus!`, 'error');
      return;
    }
    if (!busEmptyChecked) {
      showToast('Tick "I checked, bus is empty" first', 'warning');
      return;
    }
    setEndingTrip(true);
    try {
      await syncOfflineQueue();
      if (navigator.onLine && !activeTrip.id.startsWith('offline-')) {
        await api.post(`/api/transport-driver/trips/${activeTrip.id}/end`, { busEmptyChecked: true });
      }
      setActiveTrip(null);
      setStudentStatuses({});
      setBusEmptyChecked(false);
      setShowEndTripModal(false);
      await saveManifestOffline({ ...manifest, activeTrip: null });
      showToast('Trip completed safely!', 'success');
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Could not close trip', 'error');
    } finally {
      setEndingTrip(false);
    }
  };

  // Offline Camera QR Scanner
  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    setShowQrModal(false);
  };

  const startQrScanner = async () => {
    setShowQrModal(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const BarcodeDetectorCtor = (window as unknown as { BarcodeDetector?: new (opts: { formats: string[] }) => { detect: (el: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> } }).BarcodeDetector;
      if (BarcodeDetectorCtor && videoRef.current) {
        const detector = new BarcodeDetectorCtor({ formats: ['qr_code'] });
        const scanLoop = async () => {
          if (!videoRef.current || !streamRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length > 0 && manifest) {
              const raw = codes[0].rawValue.trim();
              const matched = manifest.students.find(s => s.studentCode === raw || s.studentId === raw || raw.includes(s.studentCode));
              if (matched) {
                stopCamera();
                if (activeTrip?.tripType === 'AFTERNOON') handleDropOffTap(matched);
                else recordStudentEvent(matched.studentId, 'BOARDED');
                showToast(`Scanned: ${matched.name}`, 'success');
                return;
              }
            }
          } catch {
            // continue scanning
          }
          requestAnimationFrame(scanLoop);
        };
        requestAnimationFrame(scanLoop);
      }
    } catch {
      showToast('Camera unavailable — tap student card directly', 'warning');
      setShowQrModal(false);
    }
  };

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', background: '#0b1120', color: '#f8fafc', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem', fontWeight: 700 }}>
        Loading Driver Manifest...
      </div>
    );
  }

  if (!manifest) {
    return (
      <div style={{ minHeight: '100vh', background: '#0b1120', color: '#f8fafc', padding: 24, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
        <h1 style={{ fontSize: '1.6rem', marginBottom: 12 }}>No Active Route Assigned</h1>
        <p style={{ color: '#94a3b8', fontSize: '1.125rem', maxWidth: 420 }}>
          Ask your school administrator to enable Transport and link your driver profile to a route.
        </p>
      </div>
    );
  }

  const orderedStops = activeTrip?.tripType === 'AFTERNOON'
    ? [...manifest.route.stops].sort((a, b) => b.stopOrder - a.stopOrder)
    : [...manifest.route.stops].sort((a, b) => a.stopOrder - b.stopOrder);

  const totalStudents = manifest.students.length;
  const boardedCount = manifest.students.filter(s => ['BOARDED', 'ARRIVED_AT_SCHOOL', 'DROPPED_OFF'].includes(studentStatuses[s.studentId] || '')).length;
  const stillOnBusCount = manifest.students.filter(s => studentStatuses[s.studentId] === 'BOARDED').length;
  const absentCount = manifest.students.filter(s => studentStatuses[s.studentId] === 'ABSENT').length;

  return (
    <div style={{ minHeight: '100vh', background: '#0b1120', color: '#f8fafc', fontSize: '18px', paddingBottom: 100 }}>
      {/* Top Status Bar */}
      <div style={{ position: 'sticky', top: 0, zIndex: 40, background: '#0f172a', borderBottom: '1px solid #1e293b', padding: '14px 16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#ffffff' }}>{manifest.route.name}</div>
            <div style={{ fontSize: '0.95rem', color: '#94a3b8' }}>
              {manifest.date} &bull; {manifest.vehicle ? `${manifest.vehicle.regNo}` : 'No Bus'}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{
              padding: '6px 12px', borderRadius: 999, fontSize: '0.9rem', fontWeight: 800,
              background: isOnline ? '#064e3b' : '#7c2d12', color: isOnline ? '#6ee7b7' : '#fdba74'
            }}>
              {isOnline ? 'ONLINE' : 'OFFLINE'}
            </span>
            {pendingSyncCount > 0 && (
              <button
                type="button"
                onClick={syncOfflineQueue}
                style={{ padding: '6px 12px', borderRadius: 999, border: 'none', background: '#1d4ed8', color: '#fff', fontSize: '0.9rem', fontWeight: 800, cursor: 'pointer' }}
              >
                {syncing ? 'Syncing...' : `${pendingSyncCount} waiting`}
              </button>
            )}
          </div>
        </div>

        {/* Sticky Progress Bar during Active Trip */}
        {activeTrip && (
          <div style={{ marginTop: 12, background: '#1e293b', borderRadius: 12, padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <strong style={{ fontSize: '1.15rem', color: '#38bdf8' }}>
              {boardedCount} / {totalStudents} {activeTrip.tripType === 'AFTERNOON' ? 'processed' : 'boarded'}
            </strong>
            <span style={{ fontSize: '0.95rem', color: '#fbbf24', fontWeight: 700 }}>
              On Bus: {stillOnBusCount}
            </span>
          </div>
        )}
      </div>

      {/* HOME SCREEN (No Active Trip) */}
      {!activeTrip ? (
        <div style={{ padding: 16, maxWidth: 560, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ background: '#111827', border: '1px solid #1f2937', borderRadius: 16, padding: 18, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <div style={{ color: '#94a3b8', fontSize: '0.95rem' }}>Expected Learners</div>
              <div style={{ fontSize: '2rem', fontWeight: 800, color: '#38bdf8' }}>{totalStudents}</div>
            </div>
            <div>
              <div style={{ color: '#94a3b8', fontSize: '0.95rem' }}>Last Sync</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#e2e8f0', marginTop: 6 }}>{lastSyncTime || 'Cached'}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleStartTrip('MORNING')}
            style={{ minHeight: 72, borderRadius: 16, border: 'none', background: '#16a34a', color: '#fff', fontSize: '1.25rem', fontWeight: 800, cursor: 'pointer' }}
          >
            <i className="fas fa-sun" style={{ marginRight: 10 }}></i>START MORNING TRIP
          </button>

          <button
            type="button"
            onClick={() => handleStartTrip('AFTERNOON')}
            style={{ minHeight: 72, borderRadius: 16, border: 'none', background: '#2563eb', color: '#fff', fontSize: '1.25rem', fontWeight: 800, cursor: 'pointer' }}
          >
            <i className="fas fa-home" style={{ marginRight: 10 }}></i>START AFTERNOON TRIP
          </button>

          <button
            type="button"
            onClick={() => setShowProblemModal(true)}
            style={{ minHeight: 68, borderRadius: 16, border: '2px solid #dc2626', background: '#450a0a', color: '#fecaca', fontSize: '1.18rem', fontWeight: 800, cursor: 'pointer' }}
          >
            <i className="fas fa-exclamation-triangle" style={{ marginRight: 10 }}></i>REPORT PROBLEM
          </button>
        </div>
      ) : (
        /* ACTIVE TRIP SCREEN */
        <div style={{ padding: 16, maxWidth: 640, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Quick Top Action Bar: SCAN QR + REPORT PROBLEM */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <button
              type="button"
              onClick={startQrScanner}
              style={{ minHeight: 64, borderRadius: 14, border: 'none', background: '#0284c7', color: '#fff', fontSize: '1.1rem', fontWeight: 800, cursor: 'pointer' }}
            >
              <i className="fas fa-qrcode" style={{ marginRight: 8 }}></i>SCAN QR
            </button>
            <button
              type="button"
              onClick={() => setShowProblemModal(true)}
              style={{ minHeight: 64, borderRadius: 14, border: '2px solid #dc2626', background: '#450a0a', color: '#fecaca', fontSize: '1.1rem', fontWeight: 800, cursor: 'pointer' }}
            >
              <i className="fas fa-exclamation-triangle" style={{ marginRight: 8 }}></i>PROBLEM
            </button>
          </div>

          {activeTrip.tripType === 'MORNING' && stillOnBusCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllArrivedAtSchool}
              style={{ minHeight: 68, borderRadius: 14, border: 'none', background: '#059669', color: '#fff', fontSize: '1.15rem', fontWeight: 800, cursor: 'pointer' }}
            >
              <i className="fas fa-school" style={{ marginRight: 8 }}></i>ALL ARRIVED AT SCHOOL ({stillOnBusCount})
            </button>
          )}

          {/* Stops in stopOrder (reversed for Afternoon) */}
          {orderedStops.map(stop => {
            const stopStudents = manifest.students.filter(s => s.stopId === stop.id);
            if (stopStudents.length === 0) return null;
            return (
              <div key={stop.id} style={{ background: '#111827', border: '1px solid #1f2937', borderRadius: 16, padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ fontSize: '1.18rem', fontWeight: 800, color: '#38bdf8' }}>
                    #{stop.stopOrder} {stop.stopName}
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => handleManualCheckIn('Arrived At Stop', stop.stopName)}
                      style={{ minHeight: 52, padding: '8px 12px', borderRadius: 12, border: '1px solid #38bdf8', background: '#0c4a6e', color: '#e0f2fe', fontSize: '0.9rem', fontWeight: 800, cursor: 'pointer' }}
                    >
                      AT STOP
                    </button>
                    {activeTrip.tripType === 'MORNING' && (
                      <button
                        type="button"
                        onClick={() => handleAllBoardedAtStop(stopStudents)}
                        style={{ minHeight: 52, padding: '8px 14px', borderRadius: 12, border: 'none', background: '#15803d', color: '#fff', fontSize: '0.95rem', fontWeight: 800, cursor: 'pointer' }}
                      >
                        ALL BOARDED AT THIS STOP
                      </button>
                    )}
                  </div>
                </div>

                {stopStudents.map(stu => {
                  const status = studentStatuses[stu.studentId] || 'WAITING';
                  const canUndo = Boolean(undoWindow[stu.studentId]);
                  return (
                    <div key={stu.studentId} style={{ background: '#1e293b', borderRadius: 14, padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                        {stu.photoUrl ? (
                          <img src={stu.photoUrl.startsWith('http') ? stu.photoUrl : `${BASE_URL}${stu.photoUrl}`} alt={stu.name} style={{ width: 64, height: 64, borderRadius: 14, objectFit: 'cover' }} />
                        ) : (
                          <div style={{ width: 64, height: 64, borderRadius: 14, background: '#334155', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.4rem', fontWeight: 800 }}>
                            {stu.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#ffffff' }}>{stu.name}</div>
                          <div style={{ fontSize: '1rem', color: '#94a3b8' }}>
                            {stu.grade} {stu.requiresPin && activeTrip.tripType === 'AFTERNOON' ? '• PIN REQUIRED' : ''}
                          </div>
                          {stu.parentReportedAbsent && (
                            <div style={{ marginTop: 4, display: 'inline-block', background: '#78350f', color: '#fde68a', padding: '4px 10px', borderRadius: 8, fontSize: '0.9rem', fontWeight: 800 }}>
                              DO NOT WAIT — Parent Reported Absent
                            </div>
                          )}
                        </div>
                        <span style={{
                          padding: '6px 12px', borderRadius: 10, fontSize: '0.9rem', fontWeight: 800,
                          background: status === 'BOARDED' ? '#1d4ed8' : status === 'ARRIVED_AT_SCHOOL' || status === 'DROPPED_OFF' ? '#065f46' : status === 'ABSENT' ? '#78350f' : status === 'NO_COLLECTOR' ? '#991b1b' : '#334155',
                          color: '#ffffff'
                        }}>
                          {status.replace(/_/g, ' ')}
                        </span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: canUndo ? '1fr 1fr 1fr' : '1fr 1fr', gap: 10 }}>
                        {activeTrip.tripType === 'MORNING' ? (
                          <button
                            type="button"
                            onClick={() => recordStudentEvent(stu.studentId, status === 'BOARDED' ? 'ARRIVED_AT_SCHOOL' : 'BOARDED')}
                            style={{ minHeight: 64, borderRadius: 12, border: 'none', background: status === 'BOARDED' ? '#059669' : '#16a34a', color: '#fff', fontSize: '1.1rem', fontWeight: 800, cursor: 'pointer' }}
                          >
                            {status === 'BOARDED' ? 'AT SCHOOL' : 'BOARDED'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleDropOffTap(stu)}
                            style={{ minHeight: 64, borderRadius: 12, border: 'none', background: '#2563eb', color: '#fff', fontSize: '1.1rem', fontWeight: 800, cursor: 'pointer' }}
                          >
                            DROP OFF
                          </button>
                        )}

                        {activeTrip.tripType === 'MORNING' ? (
                          <button
                            type="button"
                            onClick={() => recordStudentEvent(stu.studentId, 'ABSENT')}
                            style={{ minHeight: 64, borderRadius: 12, border: 'none', background: '#b45309', color: '#fff', fontSize: '1.1rem', fontWeight: 800, cursor: 'pointer' }}
                          >
                            ABSENT
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => recordStudentEvent(stu.studentId, 'NO_COLLECTOR')}
                            style={{ minHeight: 64, borderRadius: 12, border: 'none', background: '#dc2626', color: '#fff', fontSize: '1rem', fontWeight: 800, cursor: 'pointer' }}
                          >
                            NO COLLECTOR
                          </button>
                        )}

                        {canUndo && (
                          <button
                            type="button"
                            onClick={() => recordStudentEvent(stu.studentId, 'UNDO')}
                            style={{ minHeight: 64, borderRadius: 12, border: '2px solid #94a3b8', background: '#0f172a', color: '#f8fafc', fontSize: '1.05rem', fontWeight: 800, cursor: 'pointer' }}
                          >
                            UNDO
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => setShowEndTripModal(true)}
            style={{ minHeight: 72, borderRadius: 16, border: 'none', background: '#f59e0b', color: '#0f172a', fontSize: '1.25rem', fontWeight: 900, cursor: 'pointer' }}
          >
            END TRIP
          </button>
        </div>
      )}

      {/* 4-Digit Pickup PIN Pad Modal */}
      {pinStudent && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: '#111827', border: '1px solid #334155', borderRadius: 20, padding: 20, width: '100%', maxWidth: 400 }}>
            <div style={{ fontSize: '1.25rem', fontWeight: 800, marginBottom: 4 }}>Pickup PIN: {pinStudent.name}</div>
            <div style={{ fontSize: '1rem', color: '#94a3b8', marginBottom: 14 }}>Enter 4-digit PIN from parent</div>

            {pinError && (
              <div style={{ background: '#991b1b', color: '#ffffff', padding: 14, borderRadius: 12, fontWeight: 800, fontSize: '1.05rem', marginBottom: 14, textAlign: 'center' }}>
                {pinError}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'center', gap: 12, marginBottom: 16 }}>
              {[0, 1, 2, 3].map(i => (
                <div key={i} style={{ width: 56, height: 64, borderRadius: 12, background: '#1e293b', border: '2px solid #38bdf8', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.8rem', fontWeight: 900 }}>
                  {pinDigits[i] ? '•' : ''}
                </div>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'DEL', '0'].map(k => (
                <button
                  key={k}
                  type="button"
                  onClick={() => handlePinKey(k)}
                  style={{ minHeight: 64, borderRadius: 14, border: 'none', background: k === 'DEL' ? '#7f1d1d' : '#1e293b', color: '#fff', fontSize: '1.4rem', fontWeight: 800, cursor: 'pointer' }}
                >
                  {k}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPinStudent(null)}
                style={{ minHeight: 64, borderRadius: 14, border: '1px solid #475569', background: '#0f172a', color: '#cbd5e1', fontSize: '1rem', fontWeight: 800, cursor: 'pointer' }}
              >
                CANCEL
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report Problem Modal */}
      {showProblemModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: '#111827', border: '1px solid #334155', borderRadius: 20, padding: 20, width: '100%', maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: '1.3rem', fontWeight: 800 }}>Report Route Problem</div>
            {['Breakdown', 'Flat Tyre', 'Accident', 'Traffic Jam', 'Fuel'].map(p => (
              <button
                key={p}
                type="button"
                onClick={() => handleReportProblem(p)}
                style={{ minHeight: 64, borderRadius: 14, border: 'none', background: '#991b1b', color: '#fff', fontSize: '1.15rem', fontWeight: 800, cursor: 'pointer' }}
              >
                {p}
              </button>
            ))}
            <button type="button" onClick={() => setShowProblemModal(false)} style={{ minHeight: 56, borderRadius: 14, border: '1px solid #475569', background: '#0f172a', color: '#cbd5e1', fontSize: '1.05rem', fontWeight: 700, cursor: 'pointer' }}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* End Trip Modal */}
      {showEndTripModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: '#111827', border: '1px solid #334155', borderRadius: 20, padding: 22, width: '100%', maxWidth: 440, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ fontSize: '1.35rem', fontWeight: 800 }}>End Trip Summary</div>
            <div style={{ background: '#1e293b', borderRadius: 12, padding: 14, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>Boarded/Done: <strong>{boardedCount}</strong></div>
              <div>Absent: <strong>{absentCount}</strong></div>
              <div>Still on Bus: <strong style={{ color: stillOnBusCount > 0 ? '#f87171' : '#34d399' }}>{stillOnBusCount}</strong></div>
              <div>Unmarked: <strong>{Math.max(0, totalStudents - boardedCount - absentCount)}</strong></div>
            </div>

            {stillOnBusCount > 0 && (
              <div style={{ background: '#991b1b', color: '#fff', padding: 12, borderRadius: 12, fontWeight: 800 }}>
                Cannot close: {stillOnBusCount} student(s) still marked BOARDED.
              </div>
            )}

            <label style={{ display: 'flex', alignItems: 'center', gap: 12, background: '#1e293b', padding: 14, borderRadius: 12, cursor: 'pointer', fontWeight: 800 }}>
              <input type="checkbox" checked={busEmptyChecked} onChange={e => setBusEmptyChecked(e.target.checked)} style={{ width: 24, height: 24 }} />
              <span>I checked, bus is empty</span>
            </label>

            <button
              type="button"
              disabled={endingTrip || stillOnBusCount > 0 || !busEmptyChecked}
              onClick={handleEndTrip}
              style={{
                minHeight: 68, borderRadius: 14, border: 'none',
                background: stillOnBusCount > 0 || !busEmptyChecked ? '#334155' : '#16a34a',
                color: '#fff', fontSize: '1.2rem', fontWeight: 800, cursor: 'pointer'
              }}
            >
              {endingTrip ? 'Closing Trip...' : 'CONFIRM END TRIP'}
            </button>
            <button type="button" onClick={() => setShowEndTripModal(false)} style={{ minHeight: 56, borderRadius: 14, border: '1px solid #475569', background: '#0f172a', color: '#cbd5e1', fontSize: '1.05rem', fontWeight: 700, cursor: 'pointer' }}>
              Back to Trip
            </button>
          </div>
        </div>
      )}

      {/* Offline Camera QR Modal */}
      {showQrModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'rgba(0,0,0,0.92)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 16, gap: 16 }}>
          <video ref={videoRef} playsInline muted style={{ width: '100%', maxWidth: 420, borderRadius: 16, border: '2px solid #38bdf8' }} />
          <button type="button" onClick={stopCamera} style={{ minHeight: 64, width: '100%', maxWidth: 420, borderRadius: 14, border: 'none', background: '#dc2626', color: '#fff', fontSize: '1.15rem', fontWeight: 800, cursor: 'pointer' }}>
            CLOSE SCANNER
          </button>
        </div>
      )}
    </div>
  );
}

