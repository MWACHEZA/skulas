import { useState, useEffect, useCallback } from 'react';
import { useToast } from '../../../context/ToastContext';
import { formatCurrency } from '../../../utils/formatters';
import api from '../../../lib/api';

interface AlumniEventItem {
  id: string;
  title: string;
  description?: string | null;
  date: string;
  endDate?: string | null;
  venue: string;
  type: string;
  ticketFee: number;
  attendeeCount?: number;
  myRsvp?: {
    id: string;
    status: string;
    guestsCount?: number;
  } | null;
}

export default function AlumniEvents() {
  const { showToast } = useToast();
  const [events, setEvents] = useState<AlumniEventItem[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/api/alumni/events');
      setEvents(Array.isArray(data) ? data : []);
    } catch {
      showToast('Failed to load events', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  const handleRsvp = async (eventId: string, title: string) => {
    try {
      await api.post(`/api/alumni/events/${eventId}/rsvp`, {
        status: 'ATTENDING',
        guestsCount: 0
      });
      showToast(`Successfully registered your RSVP for ${title}!`, 'success');
      fetchEvents();
    } catch {
      showToast('Failed to submit RSVP.', 'error');
    }
  };

  const handleDownloadIcs = (event: AlumniEventItem) => {
    const startDate = new Date(event.date);
    const endDate = event.endDate ? new Date(event.endDate) : new Date(startDate.getTime() + 2 * 60 * 60 * 1000);

    const pad = (n: number) => (n < 10 ? '0' + n : n);
    const formatIcsDate = (d: Date) =>
      `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;

    const icsContent = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Skulas ERP//Alumni Portal//EN',
      'BEGIN:VEVENT',
      `UID:alumni-${event.id}@skulas.internal`,
      `DTSTAMP:${formatIcsDate(new Date())}`,
      `DTSTART:${formatIcsDate(startDate)}`,
      `DTEND:${formatIcsDate(endDate)}`,
      `SUMMARY:${event.title}`,
      `DESCRIPTION:${event.description || 'Alumni Reunion / Event'}`,
      `LOCATION:${event.venue || 'Campus'}`,
      'STATUS:CONFIRMED',
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n');

    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${event.title.replace(/[^a-z0-9]/gi, '_')}.ics`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
    showToast('Calendar event file downloaded.', 'info');
  };

  return (
    <>
      <div className="portal-page-header">
        <h1>Events & Reunions</h1>
        <p>Stay connected through alumni events, fundraisers, and reunions with institutional calendar synchronization.</p>
      </div>

      {loading ? (
        <div className="portal-card" style={{ padding: 60, textAlign: 'center' }}>
          <i className="fas fa-spinner fa-spin fa-2x" style={{ color: '#0284c7', marginBottom: 16 }} />
          <p>Loading scheduled events...</p>
        </div>
      ) : events.length === 0 ? (
        <div className="portal-card" style={{ padding: 60, textAlign: 'center', color: '#64748b' }}>
          <i className="fas fa-calendar-alt fa-3x" style={{ color: '#cbd5e1', marginBottom: 16 }} />
          <h3>No Upcoming Events</h3>
          <p>There are no active reunions or networking sessions scheduled at this time.</p>
        </div>
      ) : (
        <div className="portal-grid-3">
          {events.map(e => (
            <div key={e.id} className="portal-card" style={{ marginBottom: 0, borderTop: '4px solid #0284c7' }}>
              <div className="portal-card-body" style={{ padding: 20 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <span className="portal-badge primary">{e.type}</span>
                  {e.myRsvp ? (
                    <span className="portal-badge success">
                      <i className="fas fa-check-circle" style={{ marginRight: 4 }} /> Attending
                    </span>
                  ) : null}
                </div>

                <h3 style={{ margin: '0 0 10px', fontSize: '1.05rem', color: '#0f172a' }}>{e.title}</h3>
                {e.description && (
                  <p style={{ fontSize: '0.82rem', color: '#64748b', lineHeight: 1.4, marginBottom: 14 }}>
                    {e.description}
                  </p>
                )}

                <div style={{ fontSize: '0.85rem', color: '#475569', display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
                  <div><i className="fas fa-calendar" style={{ width: 20, color: '#0284c7' }} /> {new Date(e.date).toLocaleString()}</div>
                  <div><i className="fas fa-map-marker-alt" style={{ width: 20, color: '#dc2626' }} /> {e.venue}</div>
                  <div><i className="fas fa-ticket-alt" style={{ width: 20, color: '#16a34a' }} /> {e.ticketFee > 0 ? formatCurrency(e.ticketFee) : 'Free Admission'}</div>
                  <div><i className="fas fa-users" style={{ width: 20, color: '#7c3aed' }} /> {e.attendeeCount} Confirmed Attendees</div>
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    style={{ flex: 1, padding: '9px 12px', background: e.myRsvp ? '#10b981' : '#0284c7', color: 'white', border: 'none', borderRadius: 8, fontWeight: 600, cursor: 'pointer', fontSize: '0.85rem' }}
                    onClick={() => handleRsvp(e.id, e.title)}
                  >
                    <i className="fas fa-ticket-alt" style={{ marginRight: 6 }} />
                    {e.myRsvp ? 'Update RSVP' : 'Register / RSVP'}
                  </button>
                  <button
                    style={{ padding: '9px 12px', background: '#f1f5f9', color: '#334155', border: '1px solid #cbd5e1', borderRadius: 8, cursor: 'pointer', fontSize: '0.85rem' }}
                    onClick={() => handleDownloadIcs(e)}
                    title="Add to Google / Apple / Outlook Calendar"
                  >
                    <i className="fas fa-calendar-plus" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
