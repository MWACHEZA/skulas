import { useState, useEffect, useCallback } from 'react';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import { useAuth } from '../../../contexts/AuthContext';
import { useTerminology } from '../../../hooks/useTerminology';
import SkeletonLoader from '../../../components/shared/SkeletonLoader';

const ALL_DAYS = [
  { dayOfWeek: 1, label: 'Monday', short: 'Mon' },
  { dayOfWeek: 2, label: 'Tuesday', short: 'Tue' },
  { dayOfWeek: 3, label: 'Wednesday', short: 'Wed' },
  { dayOfWeek: 4, label: 'Thursday', short: 'Thu' },
  { dayOfWeek: 5, label: 'Friday', short: 'Fri' },
  { dayOfWeek: 6, label: 'Saturday', short: 'Sat' },
  { dayOfWeek: 7, label: 'Sunday', short: 'Sun' }
];

interface TimetablePeriod {
  label: string;
  start: string;
  end: string;
  type: 'lesson' | 'break' | 'lunch';
}

interface TimetableSessionConfig {
  id: string;
  name: string;
  activeDays: number[];
  periods: TimetablePeriod[];
}

interface TimetableConfig {
  sessions: TimetableSessionConfig[];
}

const addMinutesToTime = (t: string, m: number) => {
  const [h, min] = t.split(':').map(Number);
  const total = h * 60 + min + m;
  return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

// Default Time Structure
const generateDefaultPeriods = (): TimetablePeriod[] => {
  const periods: TimetablePeriod[] = [];
  let time = '07:30';

  // Morning (4 periods)
  for (let i = 1; i <= 4; i++) {
    const end = addMinutesToTime(time, 35);
    periods.push({ label: `Period ${i}`, start: time, end, type: 'lesson' });
    time = end;
  }
  // Break
  const breakEnd = addMinutesToTime(time, 15);
  periods.push({ label: 'Break', start: time, end: breakEnd, type: 'break' });
  time = breakEnd;

  // Mid-Morning (5 periods)
  for (let i = 5; i <= 9; i++) {
    const end = addMinutesToTime(time, 35);
    periods.push({ label: `Period ${i}`, start: time, end, type: 'lesson' });
    time = end;
  }
  // Lunch
  const lunchEnd = addMinutesToTime(time, 60);
  periods.push({ label: 'Lunch', start: time, end: lunchEnd, type: 'lunch' });
  time = lunchEnd;

  // Afternoon (4 periods)
  for (let i = 10; i <= 13; i++) {
    const end = addMinutesToTime(time, 30);
    periods.push({ label: `Period ${i}`, start: time, end, type: 'lesson' });
    time = end;
  }

  return periods;
};

const createDefaultConfig = (): TimetableConfig => ({
  sessions: [
    {
      id: 'default',
      name: 'Standard / Full Day',
      activeDays: [1, 2, 3, 4, 5],
      periods: generateDefaultPeriods()
    }
  ]
});

interface ClassOption {
  id: string;
  name: string;
  section?: { id: string; name: string } | null;
}

interface SubjectOption {
  id: string;
  name: string;
}

interface TimetableSlot {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  subjectId: string;
  isPublished?: boolean;
}

export default function AdminTimetable() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { isMedical, isPoly, isUniversity, isSeminary } = useTerminology();
  const isSemester = isUniversity || isPoly || isMedical || isSeminary;

  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [selectedClass, setSelectedClass] = useState('');
  const [term, setTerm] = useState(isSemester ? 'Semester 1' : 'Term 1');
  const [year, setYear] = useState(2025);
  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [isPublished, setIsPublished] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  // Schedule Structure Config State
  const [scheduleConfig, setScheduleConfig] = useState<TimetableConfig>(createDefaultConfig);
  const [activeSessionId, setActiveSessionId] = useState<string>('default');
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [draftConfig, setDraftConfig] = useState<TimetableConfig>(createDefaultConfig);
  const [editingSessionId, setEditingSessionId] = useState<string>('default');
  const [savingConfig, setSavingConfig] = useState(false);
  const [genForm, setGenForm] = useState({
    startTime: '07:30',
    periodMinutes: 35,
    lessonCount: 8,
    breakAfter: 4,
    breakMinutes: 15
  });

  useEffect(() => {
    setTerm(isSemester ? 'Semester 1' : 'Term 1');
  }, [isSemester]);

  const fetchMetadata = useCallback(async () => {
    try {
      const [clsRes, subRes, cfgRes] = await Promise.all([
        api.get('/api/classes'),
        api.get('/api/subjects'),
        api.get('/api/timetable/config').catch(() => ({ data: null }))
      ]);
      setClasses(clsRes.data);
      setSubjects(subRes.data);
      if (clsRes.data.length > 0) setSelectedClass(clsRes.data[0].id);
      if (cfgRes.data && Array.isArray(cfgRes.data.sessions) && cfgRes.data.sessions.length > 0) {
        setScheduleConfig(cfgRes.data);
        setActiveSessionId(cfgRes.data.sessions[0].id);
      }
    } catch {
      showToast('Failed to load classes/subjects', 'error');
    }
  }, [showToast]);

  const fetchTimetable = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get(`/api/timetable/class/${selectedClass}?term=${term}&year=${year}`);
      setSlots(data);
      setIsPublished(data.length > 0 ? data[0].isPublished : false);
      setIsDirty(false);
    } catch {
      showToast('Failed to load timetable', 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedClass, term, year, showToast]);

  useEffect(() => {
    fetchMetadata();
  }, [fetchMetadata]);

  useEffect(() => {
    if (selectedClass) {
      fetchTimetable();
    }
  }, [selectedClass, fetchTimetable]);

  const handleSlotChange = (dayIdx: number, startTime: string, endTime: string, subjectId: string) => {
    const updated = [...slots];
    const existingIdx = updated.findIndex(s => s.dayOfWeek === dayIdx && s.startTime === startTime);

    if (subjectId === '') {
      if (existingIdx > -1) updated.splice(existingIdx, 1);
    } else {
      if (existingIdx > -1) {
        updated[existingIdx].subjectId = subjectId;
      } else {
        updated.push({ dayOfWeek: dayIdx, startTime, endTime, subjectId, isPublished });
      }
    }
    setSlots(updated);
    setIsDirty(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.post('/api/timetable/save', {
        classId: selectedClass,
        term,
        year,
        slots: slots.map(s => ({
          dayOfWeek: s.dayOfWeek,
          startTime: s.startTime,
          endTime: s.endTime,
          subjectId: s.subjectId,
          isPublished
        }))
      });
      setIsDirty(false);
      showToast('Timetable saved successfully!', 'success');
    } catch {
      showToast('Failed to save changes', 'error');
    } finally {
      setSaving(false);
    }
  };

  const togglePublish = async () => {
    if (isDirty) {
      showToast('You have unsaved changes. Please save the timetable before publishing.', 'warning');
      return;
    }
    if (slots.length === 0) {
      showToast('Cannot publish an empty timetable. Please add some slots first.', 'error');
      return;
    }
    try {
      const newState = !isPublished;
      await api.post('/api/timetable/publish', {
        classId: selectedClass,
        term,
        year,
        isPublished: newState
      });
      setIsPublished(newState);
      showToast(newState ? 'Timetable published to students!' : 'Timetable retracted', 'success');
    } catch {
      showToast('Failed to toggle visibility', 'error');
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const activeSession = scheduleConfig.sessions.find(s => s.id === activeSessionId) || scheduleConfig.sessions[0];
  const activeDays = ALL_DAYS.filter(d => activeSession.activeDays.includes(d.dayOfWeek));
  const periods = activeSession.periods;

  // Auto-select matching session when class changes (if class section name matches a configured session)
  useEffect(() => {
    const cls = classes.find(c => c.id === selectedClass);
    const secName = cls?.section?.name?.trim().toLowerCase();
    if (secName) {
      const matched = scheduleConfig.sessions.find(s => s.name.trim().toLowerCase().includes(secName) || secName.includes(s.name.trim().toLowerCase()));
      if (matched) setActiveSessionId(matched.id);
    }
  }, [selectedClass, classes, scheduleConfig.sessions]);

  const openConfigModal = () => {
    setDraftConfig(JSON.parse(JSON.stringify(scheduleConfig)) as TimetableConfig);
    setEditingSessionId(activeSession.id);
    setShowConfigModal(true);
  };

  const editingSession = draftConfig.sessions.find(s => s.id === editingSessionId) || draftConfig.sessions[0];

  const updateEditingSession = (updater: (s: TimetableSessionConfig) => TimetableSessionConfig) => {
    setDraftConfig(prev => ({
      ...prev,
      sessions: prev.sessions.map(s => (s.id === editingSession.id ? updater(s) : s))
    }));
  };

  const handleToggleDay = (dayOfWeek: number) => {
    updateEditingSession(s => {
      const exists = s.activeDays.includes(dayOfWeek);
      if (exists && s.activeDays.length <= 1) {
        showToast('At least one active day is required', 'warning');
        return s;
      }
      const next = exists
        ? s.activeDays.filter(d => d !== dayOfWeek)
        : [...s.activeDays, dayOfWeek].sort((a, b) => a - b);
      return { ...s, activeDays: next };
    });
  };

  const handleGeneratePeriods = () => {
    const generated: TimetablePeriod[] = [];
    let cursor = genForm.startTime || '07:30';
    for (let i = 1; i <= Math.max(1, genForm.lessonCount); i++) {
      const end = addMinutesToTime(cursor, Math.max(10, genForm.periodMinutes));
      generated.push({ label: `Period ${i}`, start: cursor, end, type: 'lesson' });
      cursor = end;
      if (genForm.breakAfter > 0 && i === genForm.breakAfter && genForm.breakMinutes > 0) {
        const bEnd = addMinutesToTime(cursor, genForm.breakMinutes);
        generated.push({ label: 'Break', start: cursor, end: bEnd, type: 'break' });
        cursor = bEnd;
      }
    }
    updateEditingSession(s => ({ ...s, periods: generated }));
    showToast('Periods generated for this session', 'success');
  };

  const handleApplyTwoSessionPreset = () => {
    const morningPeriods: TimetablePeriod[] = [];
    let mTime = '07:30';
    for (let i = 1; i <= 6; i++) {
      const end = addMinutesToTime(mTime, 35);
      morningPeriods.push({ label: `Period ${i}`, start: mTime, end, type: 'lesson' });
      mTime = end;
      if (i === 3) {
        const bEnd = addMinutesToTime(mTime, 15);
        morningPeriods.push({ label: 'Break', start: mTime, end: bEnd, type: 'break' });
        mTime = bEnd;
      }
    }

    const afternoonPeriods: TimetablePeriod[] = [];
    let aTime = '12:30';
    for (let i = 1; i <= 6; i++) {
      const end = addMinutesToTime(aTime, 35);
      afternoonPeriods.push({ label: `Period ${i}`, start: aTime, end, type: 'lesson' });
      aTime = end;
      if (i === 3) {
        const bEnd = addMinutesToTime(aTime, 15);
        afternoonPeriods.push({ label: 'Break', start: aTime, end: bEnd, type: 'break' });
        aTime = bEnd;
      }
    }

    const days = [...editingSession.activeDays];
    const preset: TimetableConfig = {
      sessions: [
        { id: 'morning', name: 'Morning Session', activeDays: days, periods: morningPeriods },
        { id: 'afternoon', name: 'Afternoon Session', activeDays: days, periods: afternoonPeriods }
      ]
    };
    setDraftConfig(preset);
    setEditingSessionId('morning');
    showToast('Applied Morning & Afternoon 2-session split', 'info');
  };

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      await api.put('/api/timetable/config', draftConfig);
      setScheduleConfig(draftConfig);
      if (!draftConfig.sessions.some(s => s.id === activeSessionId)) {
        setActiveSessionId(draftConfig.sessions[0].id);
      }
      setShowConfigModal(false);
      showToast('Timetable structure saved!', 'success');
    } catch {
      showToast('Failed to save timetable structure', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const getSlot = (dayOfWeek: number, start: string) => {
    return slots.find(s => s.dayOfWeek === dayOfWeek && s.startTime === start);
  };

  const totalLessonSlots = periods.filter(p => p.type === 'lesson').length * activeDays.length;
  const filledSlotsCount = slots.filter(
    s => Boolean(s.subjectId) && activeDays.some(d => d.dayOfWeek === s.dayOfWeek) && periods.some(p => p.type === 'lesson' && p.start === s.startTime)
  ).length;

  return (
    <>
      <div className="portal-card" style={{ borderRadius: 16, border: '1px solid #e2e8f0', overflow: 'hidden', boxShadow: '0 4px 20px rgba(15, 23, 42, 0.04)' }}>
        {/* Redesigned Control Bar */}
        <div className="no-print" style={{
          padding: '18px 22px',
          background: '#ffffff',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 14
        }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Class / Cohort</span>
              <select
                value={selectedClass}
                onChange={e => setSelectedClass(e.target.value)}
                className="portal-input"
                style={{ width: 'auto', minWidth: 140, height: 38, borderRadius: 10, fontWeight: 600, fontSize: '0.86rem' }}
              >
                {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>

            {scheduleConfig.sessions.length > 1 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Session</span>
                <select
                  value={activeSession.id}
                  onChange={e => setActiveSessionId(e.target.value)}
                  className="portal-input"
                  style={{ width: 'auto', minWidth: 150, height: 38, borderRadius: 10, fontWeight: 600, fontSize: '0.86rem', borderColor: '#bfdbfe', background: '#eff6ff', color: '#1e3a8a' }}
                >
                  {scheduleConfig.sessions.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Term</span>
              <select
                value={term}
                onChange={e => setTerm(e.target.value)}
                className="portal-input"
                style={{ width: 'auto', minWidth: 120, height: 38, borderRadius: 10, fontWeight: 600, fontSize: '0.86rem' }}
              >
                {isSemester ? (
                  <>
                    <option value="Semester 1">Semester 1</option>
                    <option value="Semester 2">Semester 2</option>
                  </>
                ) : (
                  <>
                    <option value="Term 1">Term 1</option>
                    <option value="Term 2">Term 2</option>
                    <option value="Term 3">Term 3</option>
                  </>
                )}
              </select>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Year</span>
              <select
                value={year}
                onChange={e => setYear(parseInt(e.target.value))}
                className="portal-input"
                style={{ width: 'auto', minWidth: 96, height: 38, borderRadius: 10, fontWeight: 600, fontSize: '0.86rem' }}
              >
                <option>2025</option><option>2026</option>
              </select>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 6, paddingTop: 14 }}>
              <span style={{
                padding: '5px 11px',
                borderRadius: 999,
                fontSize: '0.75rem',
                fontWeight: 700,
                background: isPublished ? '#ecfdf5' : '#fef3c7',
                color: isPublished ? '#065f46' : '#92400e',
                border: `1px solid ${isPublished ? '#a7f3d0' : '#fde68a'}`,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6
              }}>
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: isPublished ? '#10b981' : '#f59e0b' }}></span>
                {isPublished ? 'Published' : 'Draft'}
              </span>

              <span style={{
                padding: '5px 11px',
                borderRadius: 999,
                fontSize: '0.75rem',
                fontWeight: 700,
                background: '#f1f5f9',
                color: '#334155',
                border: '1px solid #e2e8f0'
              }}>
                {filledSlotsCount} / {totalLessonSlots} slots filled
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', paddingTop: 12 }}>
            <button
              type="button"
              onClick={openConfigModal}
              className="portal-btn-secondary"
              style={{ height: 38, borderRadius: 10, padding: '0 14px', fontWeight: 600, fontSize: '0.84rem', borderColor: '#cbd5e1', color: '#0f172a' }}
              title="Configure learning days, sessions, and period/break times"
            >
              <i className="fas fa-sliders-h" style={{ marginRight: 6, color: '#2563eb' }}></i>Schedule Structure
            </button>
            <button
              onClick={handlePrint}
              className="portal-btn-secondary"
              style={{ height: 38, borderRadius: 10, padding: '0 14px', fontWeight: 600, fontSize: '0.84rem' }}
            >
              <i className="fas fa-print" style={{ marginRight: 6 }}></i>Print / PDF
            </button>
            <button
              onClick={togglePublish}
              className={`portal-btn-${isPublished ? 'danger' : 'success'}`}
              disabled={slots.length === 0}
              style={{ opacity: slots.length === 0 ? 0.6 : 1, height: 38, borderRadius: 10, padding: '0 16px', fontWeight: 700, fontSize: '0.84rem' }}
            >
              <i className={`fas fa-${isPublished ? 'low-vision' : 'eye'}`} style={{ marginRight: 6 }}></i>
              {isPublished ? 'Unpublish' : 'Publish'}
            </button>
            <button
              onClick={handleSave}
              disabled={saving || !selectedClass}
              className="portal-btn-primary"
              style={{ padding: '0 18px', fontWeight: 700, height: 38, borderRadius: 10, display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem', whiteSpace: 'nowrap' }}
            >
              <i className="fas fa-save"></i>
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>

        <div className="portal-card-body" style={{ padding: 0, width: '100%', overflowX: 'auto', WebkitOverflowScrolling: 'touch', display: 'block' }}>
          <div className="print-header only-print" style={{ textAlign: 'center', marginBottom: 20 }}>
            <h1>{user?.schoolName || 'School'} Timetable</h1>
            <h2>{classes.find(c => c.id === selectedClass)?.name} — {activeSession.name} — {term}, {year}</h2>
          </div>
          {loading ? (
            <div style={{ padding: '16px' }}>
              <SkeletonLoader type="table" rows={6} columns={6} />
            </div>
          ) : (
            <table className="timetable-table" style={{ width: '100%', minWidth: 740, borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={{ background: '#f8fafc', padding: '14px 12px', borderBottom: '2px solid #e2e8f0', borderRight: '1px solid #e2e8f0', minWidth: 130, fontSize: '0.76rem', textTransform: 'uppercase', letterSpacing: '0.06em', color: '#475569' }}>
                    Time / Period
                  </th>
                  {activeDays.map((d) => (
                    <th key={d.dayOfWeek} style={{ background: '#f8fafc', padding: '14px 12px', borderBottom: '2px solid #e2e8f0', borderRight: '1px solid #e2e8f0', fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.06em', color: '#0f172a' }}>
                      {d.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {periods.map((p, pIdx) => (
                  <tr key={pIdx} className={p.type !== 'lesson' ? 'break-row' : ''}>
                    <td style={{
                      padding: '10px 12px',
                      borderBottom: '1px solid #e2e8f0',
                      borderRight: '1px solid #e2e8f0',
                      background: p.type !== 'lesson' ? '#f8fafc' : '#f1f5f9',
                      textAlign: 'center'
                    }}>
                      <div style={{ color: '#0f172a', fontWeight: 700, fontSize: '0.82rem' }}>{p.label}</div>
                      <div style={{ color: '#64748b', fontSize: '0.72rem', marginTop: 2 }}>{p.start} – {p.end}</div>
                    </td>
                    {activeDays.map((day) => {
                      if (p.type !== 'lesson') {
                        return (
                          <td
                            key={day.dayOfWeek}
                            colSpan={1}
                            style={{
                              background: '#f8fafc',
                              borderBottom: '1px solid #e2e8f0',
                              borderRight: '1px solid #e2e8f0',
                              textAlign: 'center',
                              padding: '10px'
                            }}
                          >
                            <span style={{
                              display: 'inline-block',
                              padding: '3px 10px',
                              borderRadius: 999,
                              background: '#e2e8f0',
                              color: '#475569',
                              fontSize: '0.74rem',
                              fontWeight: 700
                            }}>
                              {p.label}
                            </span>
                          </td>
                        );
                      }
                      const slot = getSlot(day.dayOfWeek, p.start);
                      const isFilled = Boolean(slot?.subjectId);
                      return (
                        <td
                          key={day.dayOfWeek}
                          style={{
                            borderBottom: '1px solid #e2e8f0',
                            borderRight: '1px solid #e2e8f0',
                            padding: 6,
                            minWidth: 145,
                            background: isFilled ? '#f8fafc' : '#ffffff'
                          }}
                        >
                          <select
                            style={{
                              width: '100%',
                              border: isFilled ? '1px solid #bfdbfe' : '1px solid transparent',
                              background: isFilled ? '#eff6ff' : 'transparent',
                              color: isFilled ? '#1e3a8a' : '#94a3b8',
                              fontWeight: isFilled ? 700 : 500,
                              borderRadius: 8,
                              padding: '8px 10px',
                              outline: 'none',
                              fontSize: '0.83rem',
                              cursor: 'pointer'
                            }}
                            value={slot?.subjectId || ''}
                            onChange={(e) => handleSlotChange(day.dayOfWeek, p.start, p.end, e.target.value)}
                            className="no-print"
                          >
                            <option value="">— Empty —</option>
                            {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                          </select>
                          <div className="only-print" style={{ fontSize: '0.9rem', fontWeight: 600, textAlign: 'center' }}>
                            {subjects.find(s => s.id === slot?.subjectId)?.name || ''}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Configure Timetable Structure Modal */}
      {showConfigModal && (
        <div className="portal-modal-overlay no-print">
          <div
            className="portal-modal"
            style={{
              maxWidth: 780,
              width: '95%',
              borderRadius: 18,
              overflow: 'hidden',
              border: '1px solid #e2e8f0',
              boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.3)',
              background: '#ffffff',
              display: 'flex',
              flexDirection: 'column',
              maxHeight: '90vh'
            }}
          >
            {/* Header */}
            <div style={{
              background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
              padding: '20px 24px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexShrink: 0
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{
                  width: 42,
                  height: 42,
                  borderRadius: 12,
                  background: 'rgba(59, 130, 246, 0.18)',
                  border: '1px solid rgba(96, 165, 250, 0.3)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#60a5fa',
                  fontSize: '1.05rem'
                }}>
                  <i className="fas fa-sliders-h"></i>
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#ffffff' }}>
                    Configure Timetable Structure
                  </h2>
                  <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>
                    Customize learning days (Mon–Sat), daily sessions, and period/break times
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
                style={{
                  background: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: '#e2e8f0',
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  fontSize: '1.15rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                &times;
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: '20px 24px', background: '#f8fafc', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Card 1: Sessions Management */}
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <i className="fas fa-layer-group" style={{ color: '#2563eb', fontSize: '0.85rem' }}></i>
                    <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Daily Sessions / Shifts
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={handleApplyTwoSessionPreset}
                      className="portal-btn-secondary"
                      style={{ padding: '5px 10px', fontSize: '0.76rem', borderRadius: 8, fontWeight: 600 }}
                    >
                      <i className="fas fa-columns" style={{ marginRight: 5 }}></i>2-Session Preset (AM/PM)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const newId = `session-${Date.now()}`;
                        const nextIdx = draftConfig.sessions.length + 1;
                        setDraftConfig(prev => ({
                          ...prev,
                          sessions: [
                            ...prev.sessions,
                            {
                              id: newId,
                              name: `Session ${nextIdx}`,
                              activeDays: [...editingSession.activeDays],
                              periods: editingSession.periods.map(p => ({ ...p }))
                            }
                          ]
                        }));
                        setEditingSessionId(newId);
                      }}
                      className="portal-btn-primary"
                      style={{ padding: '5px 12px', fontSize: '0.76rem', borderRadius: 8, fontWeight: 700 }}
                    >
                      + Add Session
                    </button>
                  </div>
                </div>

                {/* Session Tabs */}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                  {draftConfig.sessions.map(s => {
                    const isSel = s.id === editingSession.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setEditingSessionId(s.id)}
                        style={{
                          padding: '7px 14px',
                          borderRadius: 9,
                          border: isSel ? '1px solid #0f172a' : '1px solid #cbd5e1',
                          background: isSel ? '#0f172a' : '#f8fafc',
                          color: isSel ? '#ffffff' : '#334155',
                          fontWeight: 700,
                          fontSize: '0.82rem',
                          cursor: 'pointer'
                        }}
                      >
                        {s.name}
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 4 }}>
                      Session Name
                    </label>
                    <input
                      type="text"
                      className="portal-input"
                      value={editingSession.name}
                      onChange={e => updateEditingSession(s => ({ ...s, name: e.target.value }))}
                      placeholder="e.g. Morning Session, Afternoon Session, Full Day"
                    />
                  </div>
                  {draftConfig.sessions.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const remaining = draftConfig.sessions.filter(s => s.id !== editingSession.id);
                        setDraftConfig({ sessions: remaining });
                        setEditingSessionId(remaining[0].id);
                      }}
                      style={{
                        marginTop: 18,
                        background: '#fee2e2',
                        color: '#dc2626',
                        border: 'none',
                        borderRadius: 9,
                        padding: '9px 14px',
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      <i className="fas fa-trash-alt" style={{ marginRight: 6 }}></i>Remove Session
                    </button>
                  )}
                </div>
              </div>

              {/* Card 2: Active Learning Days */}
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <i className="fas fa-calendar-week" style={{ color: '#10b981', fontSize: '0.85rem' }}></i>
                    <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Active Learning Days ({editingSession.name})
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => updateEditingSession(s => ({ ...s, activeDays: [1, 2, 3, 4, 5] }))}
                      style={{ fontSize: '0.72rem', fontWeight: 700, padding: '4px 10px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#f8fafc', color: '#334155', cursor: 'pointer' }}
                    >
                      Mon – Fri
                    </button>
                    <button
                      type="button"
                      onClick={() => updateEditingSession(s => ({ ...s, activeDays: [1, 2, 3, 4, 5, 6] }))}
                      style={{ fontSize: '0.72rem', fontWeight: 700, padding: '4px 10px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#f8fafc', color: '#334155', cursor: 'pointer' }}
                    >
                      Mon – Sat
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {ALL_DAYS.map(d => {
                    const active = editingSession.activeDays.includes(d.dayOfWeek);
                    return (
                      <button
                        key={d.dayOfWeek}
                        type="button"
                        onClick={() => handleToggleDay(d.dayOfWeek)}
                        style={{
                          padding: '8px 14px',
                          borderRadius: 10,
                          border: active ? '1px solid #2563eb' : '1px solid #e2e8f0',
                          background: active ? '#eff6ff' : '#f8fafc',
                          color: active ? '#1d4ed8' : '#64748b',
                          fontWeight: 700,
                          fontSize: '0.82rem',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6
                        }}
                      >
                        <i className={`fas ${active ? 'fa-check-circle' : 'fa-circle'}`} style={{ fontSize: '0.75rem' }}></i>
                        {d.short}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Card 3: Quick Period Generator + Manual Period Breakdown */}
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <i className="fas fa-clock" style={{ color: '#8b5cf6', fontSize: '0.85rem' }}></i>
                    <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Period &amp; Break Time Breakdown
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      onClick={() => {
                        const last = editingSession.periods[editingSession.periods.length - 1];
                        const start = last ? last.end : '07:30';
                        const end = addMinutesToTime(start, 35);
                        const lessonNum = editingSession.periods.filter(p => p.type === 'lesson').length + 1;
                        updateEditingSession(s => ({
                          ...s,
                          periods: [...s.periods, { label: `Period ${lessonNum}`, start, end, type: 'lesson' }]
                        }));
                      }}
                      className="portal-btn-secondary"
                      style={{ padding: '5px 10px', fontSize: '0.75rem', borderRadius: 8, fontWeight: 700 }}
                    >
                      + Add Period
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const last = editingSession.periods[editingSession.periods.length - 1];
                        const start = last ? last.end : '10:00';
                        const end = addMinutesToTime(start, 15);
                        updateEditingSession(s => ({
                          ...s,
                          periods: [...s.periods, { label: 'Break', start, end, type: 'break' }]
                        }));
                      }}
                      className="portal-btn-secondary"
                      style={{ padding: '5px 10px', fontSize: '0.75rem', borderRadius: 8, fontWeight: 700 }}
                    >
                      + Add Break
                    </button>
                  </div>
                </div>

                {/* Quick Generator Bar */}
                <div style={{
                  background: '#f8fafc',
                  border: '1px dashed #cbd5e1',
                  borderRadius: 10,
                  padding: '10px 12px',
                  marginBottom: 14,
                  display: 'flex',
                  gap: 10,
                  flexWrap: 'wrap',
                  alignItems: 'flex-end'
                }}>
                  <div>
                    <span style={{ display: 'block', fontSize: '0.68rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Start</span>
                    <input type="time" value={genForm.startTime} onChange={e => setGenForm({ ...genForm, startTime: e.target.value })} style={{ padding: '5px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.8rem' }} />
                  </div>
                  <div>
                    <span style={{ display: 'block', fontSize: '0.68rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Mins/Period</span>
                    <input type="number" min={10} max={120} value={genForm.periodMinutes} onChange={e => setGenForm({ ...genForm, periodMinutes: parseInt(e.target.value) || 35 })} style={{ width: 72, padding: '5px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.8rem' }} />
                  </div>
                  <div>
                    <span style={{ display: 'block', fontSize: '0.68rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Periods</span>
                    <input type="number" min={1} max={16} value={genForm.lessonCount} onChange={e => setGenForm({ ...genForm, lessonCount: parseInt(e.target.value) || 8 })} style={{ width: 64, padding: '5px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.8rem' }} />
                  </div>
                  <div>
                    <span style={{ display: 'block', fontSize: '0.68rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Break After #</span>
                    <input type="number" min={0} max={15} value={genForm.breakAfter} onChange={e => setGenForm({ ...genForm, breakAfter: parseInt(e.target.value) || 0 })} style={{ width: 74, padding: '5px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.8rem' }} />
                  </div>
                  <div>
                    <span style={{ display: 'block', fontSize: '0.68rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Break Mins</span>
                    <input type="number" min={0} max={90} value={genForm.breakMinutes} onChange={e => setGenForm({ ...genForm, breakMinutes: parseInt(e.target.value) || 15 })} style={{ width: 70, padding: '5px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: '0.8rem' }} />
                  </div>
                  <button
                    type="button"
                    onClick={handleGeneratePeriods}
                    style={{ background: '#0f172a', color: '#fff', border: 'none', borderRadius: 7, padding: '6px 12px', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                  >
                    <i className="fas fa-magic" style={{ marginRight: 5 }}></i>Auto-Generate
                  </button>
                </div>

                {/* Period Rows */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 250, overflowY: 'auto' }}>
                  {editingSession.periods.map((p, idx) => (
                    <div key={idx} style={{
                      display: 'grid',
                      gridTemplateColumns: '1.3fr 1fr 1fr 1fr auto',
                      gap: 8,
                      alignItems: 'center',
                      background: p.type === 'lesson' ? '#ffffff' : '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: 9,
                      padding: '8px 10px'
                    }}>
                      <input
                        type="text"
                        className="portal-input"
                        style={{ padding: '6px 8px', fontSize: '0.82rem', fontWeight: 600 }}
                        value={p.label}
                        onChange={e => updateEditingSession(s => ({
                          ...s,
                          periods: s.periods.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item))
                        }))}
                      />
                      <select
                        className="portal-input"
                        style={{ padding: '6px 8px', fontSize: '0.8rem' }}
                        value={p.type}
                        onChange={e => updateEditingSession(s => ({
                          ...s,
                          periods: s.periods.map((item, i) => (i === idx ? { ...item, type: e.target.value as TimetablePeriod['type'] } : item))
                        }))}
                      >
                        <option value="lesson">Lesson</option>
                        <option value="break">Break</option>
                        <option value="lunch">Lunch</option>
                      </select>
                      <input
                        type="time"
                        className="portal-input"
                        style={{ padding: '6px 8px', fontSize: '0.8rem' }}
                        value={p.start}
                        onChange={e => updateEditingSession(s => ({
                          ...s,
                          periods: s.periods.map((item, i) => (i === idx ? { ...item, start: e.target.value } : item))
                        }))}
                      />
                      <input
                        type="time"
                        className="portal-input"
                        style={{ padding: '6px 8px', fontSize: '0.8rem' }}
                        value={p.end}
                        onChange={e => updateEditingSession(s => ({
                          ...s,
                          periods: s.periods.map((item, i) => (i === idx ? { ...item, end: e.target.value } : item))
                        }))}
                      />
                      <button
                        type="button"
                        disabled={editingSession.periods.length <= 1}
                        onClick={() => updateEditingSession(s => ({
                          ...s,
                          periods: s.periods.filter((_, i) => i !== idx)
                        }))}
                        style={{
                          background: '#fee2e2',
                          color: '#dc2626',
                          border: 'none',
                          borderRadius: 7,
                          width: 30,
                          height: 30,
                          cursor: editingSession.periods.length <= 1 ? 'not-allowed' : 'pointer',
                          opacity: editingSession.periods.length <= 1 ? 0.4 : 1
                        }}
                        title="Remove slot"
                      >
                        <i className="fas fa-trash-alt" style={{ fontSize: '0.75rem' }}></i>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div style={{
              padding: '14px 24px',
              background: '#ffffff',
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              justifyContent: 'flex-end',
              gap: 10,
              flexShrink: 0
            }}>
              <button
                type="button"
                className="portal-btn-secondary"
                style={{ borderRadius: 10, padding: '9px 18px', fontWeight: 600 }}
                onClick={() => setShowConfigModal(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="portal-btn-primary"
                disabled={savingConfig}
                style={{ borderRadius: 10, padding: '9px 20px', fontWeight: 700 }}
                onClick={handleSaveConfig}
              >
                {savingConfig ? <i className="fas fa-spinner fa-spin" style={{ marginRight: 6 }}></i> : <i className="fas fa-check" style={{ marginRight: 6 }}></i>}
                Save Structure
              </button>
            </div>
          </div>
        </div>
      )}
      
      <style>{`
        @media print {
          .no-print { display: none !important; }
          .only-print { display: block !important; }
          .portal-card { border: none !important; box-shadow: none !important; }
          table { width: 100% !important; border: 2px solid black !important; }
          th, td { border: 1px solid black !important; color: black !important; }
          .timetable-table { font-size: 10pt !important; }
        }
        .only-print { display: none; }
        .break-row td { background: #f8fafc; }
        .timetable-table th { font-weight: 700; color: #475569; }
      `}</style>
    </>
  );
}
