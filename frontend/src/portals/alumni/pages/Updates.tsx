import { useState, useEffect } from 'react';
import api from '../../../lib/api';

export default function AlumniUpdates() {
  const [updates, setUpdates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/api/alumni/stories')
      .then(res => setUpdates(Array.isArray(res.data) ? res.data : []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  return (
    <>
      <div className="portal-page-header">
        <h1>Alumni Stories & News</h1>
        <p>Keep up with the latest institutional achievements, announcements, and fellow graduate stories.</p>
      </div>

      {loading ? (
        <div className="portal-card" style={{ padding: 60, textAlign: 'center' }}>
          <i className="fas fa-spinner fa-spin fa-2x" style={{ color: '#0284c7', marginBottom: 16 }} />
          <p>Loading news and stories...</p>
        </div>
      ) : updates.length === 0 ? (
        <div className="portal-card" style={{ padding: 60, textAlign: 'center', color: '#64748b' }}>
          <i className="fas fa-newspaper fa-3x" style={{ color: '#cbd5e1', marginBottom: 16 }} />
          <h3>No Stories Published Yet</h3>
          <p>Check back soon for inspiring alumni stories and school milestones.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {updates.map((u) => (
            <div key={u.id} className="portal-card" style={{ marginBottom: 0 }}>
              <div className="portal-card-body" style={{ padding: 20 }}>
                <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
                  <div style={{
                    width: 52,
                    height: 52,
                    borderRadius: 12,
                    background: '#e0f2fe',
                    color: '#0369a1',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.4rem',
                    flexShrink: 0
                  }}>
                    <i className="fas fa-bullhorn" />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="portal-badge info" style={{ fontSize: '0.72rem' }}>{u.category || 'News'}</span>
                      <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                        <i className="fas fa-calendar" style={{ marginRight: 4 }} />
                        {new Date(u.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <h3 style={{ margin: '8px 0 4px', fontSize: '1.1rem', color: '#0f172a' }}>{u.title}</h3>
                    <div style={{ fontSize: '0.78rem', color: '#64748b', marginBottom: 10 }}>
                      Published by: <strong>{u.authorName}</strong>
                    </div>
                    <p style={{ margin: 0, color: '#334155', lineHeight: 1.6, fontSize: '0.9rem' }}>{u.content}</p>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
