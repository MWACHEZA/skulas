import { useState, useEffect, useMemo, useCallback } from 'react';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import SkeletonLoader from '../../../components/shared/SkeletonLoader';
import { SearchInput } from '../../../components/shared';
import '../../../styles/portal.css';

interface HelpdeskTicket {
  id: string;
  title: string;
  category?: string;
  priority?: string;
  status: string;
  createdAt: string;
  requester?: {
    name?: string;
    role?: string;
  };
}

export default function Helpdesk() {
  const [tickets, setTickets] = useState<HelpdeskTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const { showToast } = useToast();

  const fetchTickets = useCallback(async (isManual = false) => {
    try {
      if (isManual) setRefreshing(true);
      const { data } = await api.get('/api/support/admin');
      setTickets(Array.isArray(data) ? data : []);
    } catch {
      showToast('Failed to synchronize helpdesk audit registry', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  const handleUpdateStatus = async (id: string, newStatus: string) => {
    setUpdatingId(id);
    try {
      await api.patch(`/api/support/${id}`, { status: newStatus });
      showToast('Incident status updated', 'success');
      fetchTickets();
    } catch {
      showToast('Failed to update incident status', 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  const stats = useMemo(() => {
    const open = tickets.filter(t => t.status === 'open').length;
    const inProgress = tickets.filter(t => t.status === 'in_progress').length;
    const critical = tickets.filter(t => (t.priority === 'high' || t.priority === 'urgent') && t.status !== 'resolved' && t.status !== 'closed').length;
    const resolved = tickets.filter(t => t.status === 'resolved' || t.status === 'closed').length;
    return { open, inProgress, critical, resolved };
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return tickets.filter(t => {
      const matchesSearch =
        !q ||
        (t.title || '').toLowerCase().includes(q) ||
        (t.id || '').toLowerCase().includes(q) ||
        (t.requester?.name || '').toLowerCase().includes(q) ||
        (t.category || '').toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'ALL' || (t.status || '').toLowerCase() === statusFilter;
      const matchesPriority = priorityFilter === 'ALL' || (t.priority || '').toLowerCase() === priorityFilter;
      return matchesSearch && matchesStatus && matchesPriority;
    });
  }, [tickets, searchQuery, statusFilter, priorityFilter]);

  const getPriorityBadge = (p?: string) => {
    const priority = (p || 'low').toLowerCase();
    let style = { bg: '#f1f5f9', color: '#475569', border: '#e2e8f0' };
    if (priority === 'urgent') style = { bg: '#fee2e2', color: '#b91c1c', border: '#fecaca' };
    else if (priority === 'high') style = { bg: '#fef3c7', color: '#b45309', border: '#fde68a' };
    else if (priority === 'medium') style = { bg: '#dbeafe', color: '#1d4ed8', border: '#bfdbfe' };

    return (
      <span style={{
        background: style.bg,
        color: style.color,
        border: `1px solid ${style.border}`,
        padding: '3px 10px',
        borderRadius: 999,
        fontSize: '0.7rem',
        fontWeight: 800,
        textTransform: 'uppercase'
      }}>
        {priority}
      </span>
    );
  };

  const getStatusBadge = (s?: string) => {
    const status = (s || 'open').toLowerCase();
    let style = { bg: '#fef3c7', color: '#b45309', border: '#fde68a' };
    if (status === 'resolved' || status === 'closed') style = { bg: '#dcfce7', color: '#15803d', border: '#bbf7d0' };
    else if (status === 'in_progress') style = { bg: '#dbeafe', color: '#1d4ed8', border: '#bfdbfe' };

    return (
      <span style={{
        background: style.bg,
        color: style.color,
        border: `1px solid ${style.border}`,
        padding: '3px 10px',
        borderRadius: 999,
        fontSize: '0.7rem',
        fontWeight: 800,
        textTransform: 'uppercase'
      }}>
        {status.replace('_', ' ')}
      </span>
    );
  };

  return (
    <div style={{ padding: '20px 24px', maxWidth: 1440, margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
      {/* Executive Header Banner */}
      <div style={{
        background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
        borderRadius: 16,
        padding: '26px 30px',
        color: '#fff',
        marginBottom: 24,
        boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.25)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 20
      }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8, flexWrap: 'wrap' }}>
            <span style={{
              background: 'rgba(239, 68, 68, 0.2)',
              color: '#fca5a5',
              border: '1px solid rgba(252, 165, 165, 0.35)',
              fontSize: '0.72rem',
              fontWeight: 800,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              padding: '3px 10px',
              borderRadius: 20,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6
            }}>
              <i className="fas fa-shield-virus" /> Systems Audit &amp; Support
            </span>
            <span style={{ fontSize: '0.78rem', color: '#94a3b8', fontWeight: 600 }}>
              {tickets.length} Total Logged Incidents
            </span>
          </div>
          <h1 style={{ fontSize: '1.8rem', fontWeight: 800, margin: '0 0 6px 0', color: '#f8fafc', letterSpacing: '-0.02em' }}>
            Global IT Helpdesk
          </h1>
          <p style={{ margin: 0, fontSize: '0.92rem', color: '#94a3b8' }}>
            Audit, prioritize, and mitigate technical support incidents from students, parents, and institutional staff.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchTickets(true)}
          disabled={refreshing}
          style={{
            background: 'rgba(255,255,255,0.1)',
            color: '#f8fafc',
            border: '1px solid rgba(255,255,255,0.18)',
            borderRadius: 10,
            padding: '10px 18px',
            fontSize: '0.86rem',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8
          }}
        >
          <i className={`fas fa-sync-alt ${refreshing ? 'fa-spin' : ''}`} />
          Refresh Registry
        </button>
      </div>

      {/* 4 KPI Cards */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
        gap: 16,
        marginBottom: 24
      }}>
        <div style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: '#fef3c7', color: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
            <i className="fas fa-plus-square" />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>New Incidents</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#b45309', lineHeight: 1.2 }}>{stats.open}</div>
            <div style={{ fontSize: '0.74rem', color: '#d97706', fontWeight: 600 }}>Awaiting triage</div>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: '#dbeafe', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
            <i className="fas fa-tools" />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Active Mitigations</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#1d4ed8', lineHeight: 1.2 }}>{stats.inProgress}</div>
            <div style={{ fontSize: '0.74rem', color: '#2563eb', fontWeight: 600 }}>Currently in progress</div>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: '#fee2e2', color: '#dc2626', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
            <i className="fas fa-fire" />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Critical Priority</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#b91c1c', lineHeight: 1.2 }}>{stats.critical}</div>
            <div style={{ fontSize: '0.74rem', color: '#dc2626', fontWeight: 600 }}>High &amp; urgent open</div>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: '#dcfce7', color: '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
            <i className="fas fa-check-double" />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Resolved / Closed</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#15803d', lineHeight: 1.2 }}>{stats.resolved}</div>
            <div style={{ fontSize: '0.74rem', color: '#16a34a', fontWeight: 600 }}>Finalized audits</div>
          </div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div style={{
        background: '#fff',
        borderRadius: 14,
        border: '1px solid #e2e8f0',
        padding: '16px 20px',
        marginBottom: 20,
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 12,
        boxShadow: '0 2px 8px rgba(0,0,0,0.02)'
      }}>
        <div style={{ flex: '1 1 280px', maxWidth: 420 }}>
          <SearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search incidents by title, trace ID, requester, category..."
          />
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.84rem', fontWeight: 600, color: '#334155', background: '#fff' }}
          >
            <option value="ALL">All Statuses</option>
            <option value="open">Open - New</option>
            <option value="in_progress">In Progress</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </select>

          <select
            value={priorityFilter}
            onChange={e => setPriorityFilter(e.target.value)}
            style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.84rem', fontWeight: 600, color: '#334155', background: '#fff' }}
          >
            <option value="ALL">All Priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>
      </div>

      {/* Incident Registry Table */}
      <div style={{
        background: '#fff',
        borderRadius: 14,
        border: '1px solid #e2e8f0',
        overflow: 'hidden',
        boxShadow: '0 2px 8px rgba(0,0,0,0.02)'
      }}>
        <div style={{ padding: '16px 22px', borderBottom: '1px solid #f1f5f9', background: '#fafafa', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>Global Incident Registry</h2>
            <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: '#64748b' }}>Real-time monitoring of all institutional technical support requests</p>
          </div>
          <span style={{ background: '#f1f5f9', color: '#475569', padding: '4px 10px', borderRadius: 999, fontSize: '0.76rem', fontWeight: 700 }}>
            {filteredTickets.length} Showing
          </span>
        </div>

        <div style={{ overflowX: 'auto' }}>
          {loading ? (
            <div style={{ padding: 24 }}>
              <SkeletonLoader type="table" rows={6} columns={6} />
            </div>
          ) : filteredTickets.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '56px 24px' }}>
              <div style={{
                width: 56,
                height: 56,
                borderRadius: '50%',
                background: '#f1f5f9',
                color: '#94a3b8',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.5rem',
                margin: '0 auto 14px'
              }}>
                <i className="fas fa-headset" />
              </div>
              <h3 style={{ fontWeight: 800, color: '#334155', fontSize: '1.05rem', margin: '0 0 6px' }}>No Matching Incidents</h3>
              <p style={{ color: '#64748b', fontSize: '0.84rem', margin: 0 }}>
                {tickets.length === 0 ? 'System healthy — all technical support requests resolved.' : 'Try adjusting your search or filter criteria.'}
              </p>
            </div>
          ) : (
            <table style={{ width: '100%', minWidth: 740, borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                  <th style={{ padding: '13px 18px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Incident Trace</th>
                  <th style={{ padding: '13px 18px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Requester Entity</th>
                  <th style={{ padding: '13px 18px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Classification</th>
                  <th style={{ padding: '13px 18px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', textAlign: 'center' }}>Priority</th>
                  <th style={{ padding: '13px 18px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', textAlign: 'center' }}>Status</th>
                  <th style={{ padding: '13px 18px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', textAlign: 'right' }}>Mitigation Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredTickets.map(t => (
                  <tr key={t.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '14px 18px' }}>
                      <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.9rem' }}>{t.title}</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                        <span style={{ fontFamily: 'monospace', fontSize: '0.72rem', fontWeight: 700, background: '#f1f5f9', color: '#475569', padding: '2px 6px', borderRadius: 4 }}>
                          #{t.id.slice(-8).toUpperCase()}
                        </span>
                        <span style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 600 }}>
                          {new Date(t.createdAt).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })}
                        </span>
                      </div>
                    </td>
                    <td style={{ padding: '14px 18px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{
                          width: 36,
                          height: 36,
                          borderRadius: '50%',
                          background: '#eff6ff',
                          color: '#2563eb',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 800,
                          fontSize: '0.84rem',
                          border: '1px solid #bfdbfe',
                          flexShrink: 0
                        }}>
                          {(t.requester?.name || '?').charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#1e293b' }}>{t.requester?.name || 'Authorized User'}</div>
                          <span style={{ fontSize: '0.68rem', padding: '1px 7px', background: '#f1f5f9', color: '#475569', fontWeight: 700, borderRadius: 4 }}>
                            {t.requester?.role?.replace(/_/g, ' ') || 'USER'}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: '14px 18px' }}>
                      <span style={{ background: '#f8fafc', color: '#334155', fontWeight: 700, border: '1px solid #e2e8f0', padding: '3px 9px', borderRadius: 6, fontSize: '0.74rem', textTransform: 'uppercase' }}>
                        {t.category || 'GENERAL'}
                      </span>
                    </td>
                    <td style={{ padding: '14px 18px', textAlign: 'center' }}>{getPriorityBadge(t.priority)}</td>
                    <td style={{ padding: '14px 18px', textAlign: 'center' }}>{getStatusBadge(t.status)}</td>
                    <td style={{ padding: '14px 18px', textAlign: 'right' }}>
                      <select
                        style={{
                          width: 156,
                          padding: '8px 10px',
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          borderRadius: 8,
                          border: '1px solid #cbd5e1',
                          background: '#fff',
                          color: '#1e293b',
                          cursor: 'pointer'
                        }}
                        value={t.status}
                        disabled={updatingId === t.id}
                        onChange={(e) => handleUpdateStatus(t.id, e.target.value)}
                      >
                        <option value="open">Open - New</option>
                        <option value="in_progress">Mitigating</option>
                        <option value="resolved">Resolved</option>
                        <option value="closed">Finalized Audit</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
