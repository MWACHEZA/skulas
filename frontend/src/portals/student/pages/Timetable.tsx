import { useState, useEffect } from 'react';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import { useAuth } from '../../../contexts/AuthContext';
import { SkeletonLoader } from '../../../components/shared';
import '../../../styles/portal.css';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

// Shared Period Generator (Match Admin)
const generatePeriods = () => {
    const periods = [];
    let time = '07:30';
    const addMinutes = (t: string, m: number) => {
        const [h, min] = t.split(':').map(Number);
        const total = h * 60 + min + m;
        return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
    };
    for (let i = 1; i <= 4; i++) {
        const end = addMinutes(time, 35);
        periods.push({ label: `Period ${i}`, start: time, end, type: 'lesson' });
        time = end;
    }
    const breakEnd = addMinutes(time, 15);
    periods.push({ label: 'Break', start: time, end: breakEnd, type: 'break' });
    time = breakEnd;
    for (let i = 5; i <= 9; i++) {
        const end = addMinutes(time, 35);
        periods.push({ label: `Period ${i}`, start: time, end, type: 'lesson' });
        time = end;
    }
    const lunchEnd = addMinutes(time, 60);
    periods.push({ label: 'Lunch', start: time, end: lunchEnd, type: 'lunch' });
    time = lunchEnd;
    for (let i = 10; i <= 13; i++) {
        const end = addMinutes(time, 30);
        periods.push({ label: `Period ${i}`, start: time, end, type: 'lesson' });
        time = end;
    }
    return periods;
};

export default function StudentTimetable() {
  const { user, activeEntity } = useAuth();
  const [slots, setSlots] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDay, setSelectedDay] = useState<number>(() => {
    const current = new Date().getDay();
    return current >= 1 && current <= 5 ? current : 1;
  });
  const [viewMode, setViewMode] = useState<'day' | 'table'>('day');
  const { showToast } = useToast();
  const periods = generatePeriods();

  useEffect(() => {
    fetchTimetable();
  }, [activeEntity?.id]);

  const fetchTimetable = async () => {
    try {
      setLoading(true);
      const isParent = user?.role === 'PARENT';
      const studentId = isParent ? activeEntity?.id : undefined;
      
      const { data } = await api.get('/api/timetable/my', {
        params: { studentId }
      });
      setSlots(data || []);
    } catch {
      showToast('Failed to load timetable', 'error');
    } finally {
      setLoading(false);
    }
  };

  const getSlot = (dayIdx: number, start: string) => {
    return slots.find(s => s.dayOfWeek === dayIdx && s.startTime === start);
  };

  return (
    <div className="portal-container student-timetable-page">
      <div className="portal-page-header">
        <h1>{user?.role === 'PARENT' ? `${activeEntity?.name}'s Timetable` : 'My School Timetable'}</h1>
        <p>{user?.role === 'PARENT' ? `Weekly schedule for ${activeEntity?.name}.` : 'Your weekly academic schedule and assigned teachers.'}</p>
      </div>

      <div className="portal-card">
        <div className="portal-card-header" style={{ flexWrap: 'wrap', gap: 10 }}>
           <h2><i className="fas fa-calendar-alt" style={{ marginRight: 8, color: 'var(--portal-primary)' }}></i>Weekly View</h2>
           <button onClick={() => window.print()} className="portal-btn-secondary" style={{ padding: '8px 14px', fontSize: '0.85rem' }}>
             <i className="fas fa-print" style={{ marginRight: 6 }}></i>Print Timetable
           </button>
        </div>

        {/* Mobile Day Selector Bar */}
        <div className="timetable-mobile-controls">
          <div className="timetable-day-pills">
            {DAYS.map((d, idx) => (
              <button
                key={d}
                type="button"
                onClick={() => { setSelectedDay(idx + 1); setViewMode('day'); }}
                className={`timetable-day-pill ${viewMode === 'day' && selectedDay === idx + 1 ? 'active' : ''}`}
              >
                {d.slice(0, 3)}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`timetable-day-pill ${viewMode === 'table' ? 'active' : ''}`}
            >
              <i className="fas fa-table" style={{ marginRight: 4 }}></i> Full Week
            </button>
          </div>
        </div>

        <div className="portal-card-body" style={{ padding: 0 }}>
          {loading ? (
            <div style={{ padding: 20 }}><SkeletonLoader type="table" rows={6} columns={6} /></div>
          ) : slots.length === 0 ? (
            <div style={{ padding: 60, textAlign: 'center' }}>
              <i className="fas fa-clock" style={{ fontSize: '3rem', color: '#cbd5e0', marginBottom: 20 }}></i>
              <h3>Timetable Pending</h3>
              <p>Your official timetable hasn't been published by the admin yet.</p>
            </div>
          ) : (
            <>
              {/* Mobile Single Day Timeline View */}
              {viewMode === 'day' && (
                <div className="timetable-day-timeline">
                  <div className="timetable-day-header">
                    <h3>{DAYS[selectedDay - 1]}</h3>
                    <span className="timetable-day-sub">
                      {periods.filter(p => p.type === 'lesson').length} Periods
                    </span>
                  </div>
                  <div className="timetable-period-list">
                    {periods.map((p, pIdx) => {
                      if (p.type !== 'lesson') {
                        return (
                          <div key={pIdx} className="timetable-break-item">
                            <div className="timetable-break-icon">
                              <i className={`fas ${p.type === 'lunch' ? 'fa-utensils' : 'fa-mug-hot'}`}></i>
                            </div>
                            <div className="timetable-break-info">
                              <span className="timetable-break-label">{p.label}</span>
                              <span className="timetable-break-time">{p.start} – {p.end}</span>
                            </div>
                          </div>
                        );
                      }
                      const slot = getSlot(selectedDay, p.start);
                      return (
                        <div key={pIdx} className={`timetable-lesson-card ${slot ? 'has-lesson' : 'free'}`}>
                          <div className="timetable-lesson-time">
                            <span className="timetable-period-badge">{p.label}</span>
                            <span className="timetable-time-range">{p.start} – {p.end}</span>
                          </div>
                          <div className="timetable-lesson-details">
                            {slot ? (
                              <>
                                <h4 className="timetable-subject-name">{slot.subject?.name}</h4>
                                <div className="timetable-room-tag">
                                  <i className="fas fa-map-marker-alt"></i> Room: <strong>{slot.room || 'TBA'}</strong>
                                </div>
                              </>
                            ) : (
                              <span className="timetable-free-text">No class scheduled</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Desktop & Full Week Matrix Table View */}
              <div className={`timetable-desktop-table ${viewMode === 'table' ? 'show-table' : ''}`} style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
                <table className="timetable-table" style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}>
                  <thead>
                    <tr>
                      <th style={{ background: '#f8fafc', padding: '12px', border: '1px solid #e2e8f0', minWidth: 80 }}>Period</th>
                      {DAYS.map(d => <th key={d} style={{ background: '#f8fafc', padding: '12px', border: '1px solid #e2e8f0', minWidth: 130 }}>{d}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {periods.map((p, pIdx) => (
                      <tr key={pIdx} className={p.type !== 'lesson' ? 'break-row' : ''}>
                        <td style={{ padding: '10px', border: '1px solid #e2e8f0', background: '#f1f5f9', textAlign: 'center' }}>
                          <div style={{ fontWeight: 700, fontSize: '0.8rem', color: 'var(--portal-primary)' }}>{p.label}</div>
                          <div style={{ fontSize: '0.7rem', color: '#64748b' }}>{p.start}</div>
                        </td>
                        {DAYS.map((_, dIdx) => {
                           if (p.type !== 'lesson') {
                             return (
                                <td key={dIdx} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', textAlign: 'center', color: '#94a3b8', fontStyle: 'italic', fontSize: '0.8rem' }}>
                                  {p.label}
                                </td>
                             );
                           }
                           const slot = getSlot(dIdx + 1, p.start);
                           return (
                             <td key={dIdx} style={{ border: '1px solid #e2e8f0', padding: 10, textAlign: 'center' }}>
                               {slot ? (
                                 <>
                                   <div style={{ fontWeight: 700, color: '#2d3748', fontSize: '0.88rem' }}>{slot.subject?.name}</div>
                                   <div style={{ fontSize: '0.75rem', color: '#718096', marginTop: 4 }}>
                                     <i className="fas fa-map-marker-alt" style={{ marginRight: 4 }}></i>{slot.room || 'TBA'}
                                   </div>
                                 </>
                               ) : (
                                 <span style={{ color: '#cbd5e0' }}>—</span>
                               )}
                             </td>
                           );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
      
      <style>{`
        .timetable-table th { font-weight: 700; color: #475569; }
        .break-row td { background: #f8fafc; }

        /* Timetable Mobile Controls */
        .timetable-mobile-controls {
          display: none;
          padding: 10px 14px;
          background: #f8fafc;
          border-bottom: 1px solid #e2e8f0;
        }

        .timetable-day-pills {
          display: flex;
          gap: 6px;
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
          scrollbar-width: none;
        }

        .timetable-day-pills::-webkit-scrollbar {
          display: none;
        }

        .timetable-day-pill {
          flex: 1 0 auto;
          padding: 7px 14px;
          border-radius: 8px;
          border: 1px solid #e2e8f0;
          background: #ffffff;
          color: #64748b;
          font-weight: 700;
          font-size: 0.8rem;
          cursor: pointer;
          white-space: nowrap;
          transition: all 0.15s ease;
        }

        .timetable-day-pill.active {
          background: var(--portal-primary, #2563eb);
          color: #ffffff;
          border-color: var(--portal-primary, #2563eb);
          box-shadow: 0 2px 6px rgba(37, 99, 235, 0.25);
        }

        .timetable-day-timeline {
          display: none;
          padding: 16px;
        }

        .timetable-day-header {
          margin-bottom: 14px;
          display: flex;
          justify-content: space-between;
          align-items: baseline;
        }

        .timetable-day-header h3 {
          margin: 0;
          font-size: 1.05rem;
          font-weight: 800;
          color: #0f172a;
        }

        .timetable-day-sub {
          font-size: 0.78rem;
          color: #64748b;
          font-weight: 600;
        }

        .timetable-period-list {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .timetable-lesson-card {
          display: flex;
          align-items: center;
          padding: 12px 14px;
          border-radius: 10px;
          background: #ffffff;
          border: 1px solid #e2e8f0;
          gap: 14px;
          transition: border-color 0.15s;
        }

        .timetable-lesson-card.has-lesson {
          border-left: 4px solid var(--portal-primary, #2563eb);
        }

        .timetable-lesson-card.free {
          border-left: 4px solid #cbd5e1;
          opacity: 0.75;
        }

        .timetable-lesson-time {
          display: flex;
          flex-direction: column;
          min-width: 75px;
          flex-shrink: 0;
        }

        .timetable-period-badge {
          font-size: 0.78rem;
          font-weight: 800;
          color: var(--portal-primary, #2563eb);
        }

        .timetable-time-range {
          font-size: 0.7rem;
          color: #64748b;
          margin-top: 2px;
        }

        .timetable-lesson-details {
          flex: 1;
          min-width: 0;
        }

        .timetable-subject-name {
          margin: 0;
          font-size: 0.92rem;
          font-weight: 800;
          color: #1e293b;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .timetable-room-tag {
          font-size: 0.75rem;
          color: #64748b;
          margin-top: 3px;
          display: flex;
          align-items: center;
          gap: 4px;
        }

        .timetable-free-text {
          font-size: 0.8rem;
          color: #94a3b8;
          font-style: italic;
        }

        .timetable-break-item {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 8px 14px;
          border-radius: 8px;
          background: #f8fafc;
          border: 1px dashed #cbd5e1;
        }

        .timetable-break-icon {
          width: 28px;
          height: 28px;
          border-radius: 6px;
          background: #f1f5f9;
          color: #64748b;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 11px;
          flex-shrink: 0;
        }

        .timetable-break-info {
          display: flex;
          gap: 10px;
          align-items: center;
          flex-wrap: wrap;
        }

        .timetable-break-label {
          font-size: 0.78rem;
          font-weight: 700;
          color: #475569;
        }

        .timetable-break-time {
          font-size: 0.72rem;
          color: #94a3b8;
        }

        @media (max-width: 768px) {
          .timetable-mobile-controls {
            display: block;
          }
          .timetable-day-timeline {
            display: block;
          }
          .timetable-desktop-table {
            display: none;
          }
          .timetable-desktop-table.show-table {
            display: block;
          }
        }

        @media (min-width: 769px) {
          .timetable-day-timeline {
            display: none !important;
          }
          .timetable-desktop-table {
            display: block !important;
          }
        }

        @media print {
          .portal-page-header, .portal-btn-secondary, .timetable-mobile-controls { display: none !important; }
          .portal-card { border: none !important; box-shadow: none !important; }
          .timetable-day-timeline { display: none !important; }
          .timetable-desktop-table { display: block !important; }
          table { width: 100% !important; border: 2px solid black !important; }
          th, td { border: 1px solid black !important; color: black !important; }
        }
      `}</style>
    </div>
  );
}
