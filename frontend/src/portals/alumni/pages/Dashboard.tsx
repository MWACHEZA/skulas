import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../context/ToastContext';
import api from '../../../lib/api';

export default function AlumniDashboard() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [eventsCount, setEventsCount] = useState(0);
  const [directoryCount, setDirectoryCount] = useState(0);
  const [stories, setStories] = useState<any[]>([]);

  useEffect(() => {
    api.get('/api/alumni/events')
      .then(r => setEventsCount(Array.isArray(r.data) ? r.data.length : 0))
      .catch(() => {});

    api.get('/api/alumni/directory')
      .then(r => setDirectoryCount(Array.isArray(r.data) ? r.data.length : 0))
      .catch(() => {});

    api.get('/api/alumni/stories')
      .then(r => setStories(Array.isArray(r.data) ? r.data.slice(0, 3) : []))
      .catch(() => {});
  }, []);

  return (
    <>
      <div className="portal-page-header">
        <h1>Alumni Dashboard</h1>
        <p>Welcome back, {user?.name || 'Graduate'}. Stay connected with your alma mater, fellow alumni, and institutional initiatives.</p>
      </div>

      <div className="portal-stats-grid" style={{ marginBottom: 20 }}>
        <div className="portal-stat-card">
          <div className="portal-stat-icon blue"><i className="fas fa-users" /></div>
          <div className="portal-stat-info">
            <h3>{directoryCount}</h3>
            <p>Consented Network Members</p>
          </div>
        </div>
        <div className="portal-stat-card">
          <div className="portal-stat-icon green"><i className="fas fa-calendar-check" /></div>
          <div className="portal-stat-info">
            <h3>{eventsCount}</h3>
            <p>Upcoming Events & Reunions</p>
          </div>
        </div>
        <div className="portal-stat-card">
          <div className="portal-stat-icon purple"><i className="fas fa-user-shield" /></div>
          <div className="portal-stat-info">
            <Link to="/alumni/privacy" style={{ textDecoration: 'none', color: 'inherit' }}>
              <h3>Privacy</h3>
              <p>Control Your Directory Data</p>
            </Link>
          </div>
        </div>
      </div>

      <div className="portal-grid-2">
        <div className="portal-card">
          <div className="portal-card-header">
            <h2><i className="fas fa-newspaper" style={{ marginRight: 8, color: '#0284c7' }} /> Latest Alumni Stories</h2>
          </div>
          <div className="portal-card-body">
            {stories.length === 0 ? (
              <p style={{ color: '#64748b', fontSize: '0.9rem' }}>No recent alumni stories published.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {stories.map(s => (
                  <div key={s.id} style={{ borderLeft: '3px solid #0284c7', paddingLeft: 12 }}>
                    <h4 style={{ margin: '0 0 4px', fontSize: '0.95rem' }}>{s.title}</h4>
                    <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b', lineHeight: 1.4 }}>
                      {s.content?.slice(0, 110)}...
                    </p>
                  </div>
                ))}
              </div>
            )}
            <Link to="/alumni/updates" style={{ display: 'inline-block', marginTop: 16, fontSize: '0.85rem', color: '#0284c7', textDecoration: 'none', fontWeight: 600 }}>
              Read all school updates &rarr;
            </Link>
          </div>
        </div>

        <div className="portal-card">
          <div className="portal-card-header">
            <h2><i className="fas fa-hand-holding-heart" style={{ marginRight: 8, color: '#16a34a' }} /> Support Your School</h2>
          </div>
          <div className="portal-card-body" style={{ textAlign: 'center' }}>
            <p style={{ color: '#475569', fontSize: '0.88rem', lineHeight: 1.6, marginBottom: 20 }}>
              Support the next generation of students through the Legacy Scholarship Endowment, STEM laboratories, or school development initiatives.
            </p>
            <Link to="/alumni/fees" className="portal-btn-primary" style={{ display: 'block', textAlign: 'center', textDecoration: 'none', padding: '12px 20px', borderRadius: 8 }}>
              Contribute to Endowment
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}
