import React, { useState, useEffect } from 'react';
import api from '../../../lib/api';

interface AuditItem {
  id: string;
  action: string;
  entityType: string;
  ipAddress?: string | null;
  createdAt: string;
  actor?: { name: string; email: string } | null;
  school?: { name: string; code: string } | null;
}

interface LoginHistoryItem {
  id: string;
  email: string;
  ipAddress?: string | null;
  device?: string | null;
  portal?: string | null;
  success: boolean;
  failureReason?: string | null;
  createdAt: string;
}

export default function SuperAdminAuditLogsPage() {
  const [tab, setTab] = useState<'audit' | 'logins'>('audit');
  const [auditLogs, setAuditLogs] = useState<AuditItem[]>([]);
  const [loginHistory, setLoginHistory] = useState<LoginHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/api/super-admin/overview/audit-logs')
      .then(res => {
        setAuditLogs(res.data.auditLogs || []);
        setLoginHistory(res.data.loginHistory || []);
      })
      .catch(err => setError(err?.response?.data?.error || 'Failed to load audit logs'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div style={{ padding: 32, textAlign: 'center', color: '#64748b' }}>Loading security logs...</div>;
  if (error) return <div style={{ padding: 32, textAlign: 'center', color: '#dc2626', fontWeight: 700 }}>{error}</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div>
        <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800 }}>Audit Logs &amp; Login History</h2>
        <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#64748b' }}>
          Complete platform audit trail and authentication attempts across all portals.
        </p>
      </div>

      <div style={{ display: 'inline-flex', gap: 6, background: '#f1f5f9', padding: 5, borderRadius: 12, alignSelf: 'flex-start' }}>
        <button type="button" onClick={() => setTab('audit')} style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: tab === 'audit' ? '#0f172a' : 'transparent', color: tab === 'audit' ? '#fff' : '#475569', fontWeight: 700, cursor: 'pointer' }}>
          Audit Logs ({auditLogs.length})
        </button>
        <button type="button" onClick={() => setTab('logins')} style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: tab === 'logins' ? '#0f172a' : 'transparent', color: tab === 'logins' ? '#fff' : '#475569', fontWeight: 700, cursor: 'pointer' }}>
          Login History ({loginHistory.length})
        </button>
      </div>

      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, overflow: 'hidden' }}>
        {tab === 'audit' ? (
          <table className="portal-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: 12, textAlign: 'left' }}>Action</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Actor</th>
                <th style={{ padding: 12, textAlign: 'left' }}>School</th>
                <th style={{ padding: 12, textAlign: 'left' }}>IP</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Time</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map(a => (
                <tr key={a.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: 12, fontWeight: 700 }}>{a.action}</td>
                  <td style={{ padding: 12 }}>{a.actor ? `${a.actor.name} (${a.actor.email})` : 'System'}</td>
                  <td style={{ padding: 12 }}>{a.school ? a.school.name : 'Platform'}</td>
                  <td style={{ padding: 12 }}>{a.ipAddress || '—'}</td>
                  <td style={{ padding: 12, color: '#64748b' }}>{new Date(a.createdAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="portal-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: 12, textAlign: 'left' }}>Email</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Portal</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Result</th>
                <th style={{ padding: 12, textAlign: 'left' }}>IP</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Time</th>
              </tr>
            </thead>
            <tbody>
              {loginHistory.map(l => (
                <tr key={l.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: 12, fontWeight: 700 }}>{l.email}</td>
                  <td style={{ padding: 12 }}>{l.portal || '—'}</td>
                  <td style={{ padding: 12, fontWeight: 700, color: l.success ? '#059669' : '#dc2626' }}>
                    {l.success ? 'Success' : `Failed (${l.failureReason || 'Invalid'})`}
                  </td>
                  <td style={{ padding: 12 }}>{l.ipAddress || '—'}</td>
                  <td style={{ padding: 12, color: '#64748b' }}>{new Date(l.createdAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

