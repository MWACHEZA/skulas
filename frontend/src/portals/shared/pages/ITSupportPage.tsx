import React, { useState, useEffect, useMemo, useCallback } from 'react';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import { SkeletonLoader, SearchInput } from '../../../components/shared';
import '../../../styles/portal.css';

interface SupportTicket {
  id: string;
  title: string;
  description?: string;
  category?: string;
  priority?: string;
  status: string;
  createdAt: string;
}

export default function ITSupportPage() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const { showToast } = useToast();
  const [submitting, setSubmitting] = useState(false);

  const [newTicket, setNewTicket] = useState({
    title: '',
    description: '',
    category: 'Software',
    priority: 'medium'
  });

  const fetchTickets = useCallback(async (isManual = false) => {
    try {
      if (isManual) setRefreshing(true);
      else setLoading(true);
      const { data } = await api.get('/api/support/my');
      setTickets(Array.isArray(data) ? data : []);
    } catch {
      showToast('Failed to synchronize technical support registry', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/api/support', newTicket);
      showToast('Technical support request submitted successfully', 'success');
      setIsModalOpen(false);
      setNewTicket({ title: '', description: '', category: 'Software', priority: 'medium' });
      fetchTickets();
    } catch {
      showToast('Failed to submit support request', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const stats = useMemo(() => {
    const open = tickets.filter(t => t.status === 'open').length;
    const inProgress = tickets.filter(t => t.status === 'in_progress').length;
    const resolved = tickets.filter(t => t.status === 'resolved' || t.status === 'closed').length;
    const critical = tickets.filter(t => (t.priority === 'high' || t.priority === 'urgent') && t.status !== 'resolved' && t.status !== 'closed').length;
    return { open, inProgress, resolved, critical };
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return tickets.filter(t => {
      const matchesSearch =
        !q ||
        (t.title || '').toLowerCase().includes(q) ||
        (t.id || '').toLowerCase().includes(q) ||
        (t.category || '').toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'ALL' || (t.status || '').toLowerCase() === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [tickets, searchQuery, statusFilter]);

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
      {/* Executive Dark Header Banner */}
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <span style={{
              background: 'rgba(59, 130, 246, 0.2)',
              color: '#93c5fd',
              border: '1px solid rgba(147, 197, 253, 0.35)',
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
              <i className="fas fa-headset" /> Technical Support &amp; Help Desk
            </span>
            <span style={{ fontSize: '0.78rem', color: '#94a3b8', fontWeight: 600 }}>
              {tickets.length} My Submitted Tickets
            </span>
          </div>
          <h1 style={{ fontSize: '1.8rem', fontWeight: 800, margin: '0 0 6px 0', color: '#f8fafc', letterSpacing: '-0.02em' }}>
            IT Help Desk &amp; Support Center
          </h1>
          <p style={{ margin: 0, fontSize: '0.92rem', color: '#94a3b8' }}>
            Report technical issues, track live mitigation progress, and communicate with your school&apos;s IT team.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => fetchTickets(true)}
            disabled={refreshing}
            style={{
              background: 'rgba(255,255,255,0.1)',
              color: '#f8fafc',
              border: '1px solid rgba(255,255,255,0.18)',
              borderRadius: 10,
              padding: '10px 16px',
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7
            }}
          >
            <i className={`fas fa-sync-alt ${refreshing ? 'fa-spin' : ''}`} />
            Refresh
          </button>

          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            style={{
              background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
              color: '#fff',
              border: 'none',
              borderRadius: 10,
              padding: '10px 20px',
              fontSize: '0.88rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              boxShadow: '0 4px 14px rgba(37, 99, 235, 0.35)'
            }}
          >
            <i className="fas fa-plus-circle" />
            New Support Ticket
          </button>
        </div>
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
            <i className="fas fa-ticket-alt" />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Open Tickets</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#b45309', lineHeight: 1.2 }}>{stats.open}</div>
            <div style={{ fontSize: '0.74rem', color: '#d97706', fontWeight: 600 }}>Pending IT review</div>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: '#dbeafe', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
            <i className="fas fa-tools" />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>In Progress</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#1d4ed8', lineHeight: 1.2 }}>{stats.inProgress}</div>
            <div style={{ fontSize: '0.74rem', color: '#2563eb', fontWeight: 600 }}>Being investigated</div>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: '#fee2e2', color: '#dc2626', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
            <i className="fas fa-fire" />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>High / Urgent</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#b91c1c', lineHeight: 1.2 }}>{stats.critical}</div>
            <div style={{ fontSize: '0.74rem', color: '#dc2626', fontWeight: 600 }}>Active critical issues</div>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: '#dcfce7', color: '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
            <i className="fas fa-check-circle" />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Resolved</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#15803d', lineHeight: 1.2 }}>{stats.resolved}</div>
            <div style={{ fontSize: '0.74rem', color: '#16a34a', fontWeight: 600 }}>Completed support items</div>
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
            placeholder="Search your tickets by subject, ID, or category..."
          />
        </div>

        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.84rem', fontWeight: 600, color: '#334155', background: '#fff' }}
        >
          <option value="ALL">All Statuses</option>
          <option value="open">Open</option>
          <option value="in_progress">In Progress</option>
          <option value="resolved">Resolved</option>
          <option value="closed">Closed</option>
        </select>
      </div>

      {/* Tickets Table */}
      <div style={{
        background: '#fff',
        borderRadius: 14,
        border: '1px solid #e2e8f0',
        overflow: 'hidden',
        boxShadow: '0 2px 8px rgba(0,0,0,0.02)'
      }}>
        <div style={{ overflowX: 'auto' }}>
          {loading ? (
            <div style={{ padding: 24 }}>
              <SkeletonLoader type="table" rows={5} columns={5} />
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
              <h3 style={{ fontWeight: 800, color: '#334155', fontSize: '1.05rem', margin: '0 0 6px' }}>No Support Tickets</h3>
              <p style={{ color: '#64748b', fontSize: '0.84rem', margin: 0 }}>
                {tickets.length === 0 ? 'Need technical assistance? Click "New Support Ticket" above to reach IT.' : 'No tickets match your search filter.'}
              </p>
            </div>
          ) : (
            <table style={{ width: '100%', minWidth: 680, borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                  <th style={{ padding: '13px 18px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Ticket &amp; Subject</th>
                  <th style={{ padding: '13px 18px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Category</th>
                  <th style={{ padding: '13px 18px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', textAlign: 'center' }}>Priority</th>
                  <th style={{ padding: '13px 18px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', textAlign: 'center' }}>Status</th>
                  <th style={{ padding: '13px 18px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', textAlign: 'right' }}>Submitted</th>
                </tr>
              </thead>
              <tbody>
                {filteredTickets.map(t => (
                  <tr key={t.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '14px 18px' }}>
                      <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.9rem' }}>{t.title}</div>
                      {t.description && (
                        <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 2, maxWidth: 420, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {t.description}
                        </div>
                      )}
                      <span style={{ display: 'inline-block', marginTop: 4, fontFamily: 'monospace', fontSize: '0.7rem', fontWeight: 700, background: '#f1f5f9', color: '#475569', padding: '1px 6px', borderRadius: 4 }}>
                        #{t.id.slice(-8).toUpperCase()}
                      </span>
                    </td>
                    <td style={{ padding: '14px 18px' }}>
                      <span style={{ background: '#f8fafc', color: '#334155', fontWeight: 700, border: '1px solid #e2e8f0', padding: '3px 9px', borderRadius: 6, fontSize: '0.74rem', textTransform: 'uppercase' }}>
                        {t.category || 'GENERAL'}
                      </span>
                    </td>
                    <td style={{ padding: '14px 18px', textAlign: 'center' }}>{getPriorityBadge(t.priority)}</td>
                    <td style={{ padding: '14px 18px', textAlign: 'center' }}>{getStatusBadge(t.status)}</td>
                    <td style={{ padding: '14px 18px', textAlign: 'right', fontSize: '0.82rem', color: '#64748b', fontWeight: 600 }}>
                      {new Date(t.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* New Ticket Modal */}
      {isModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}>
          <div style={{ width: '100%', maxWidth: 520, borderRadius: 16, background: '#fff', overflow: 'hidden', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.3)' }}>
            <div style={{ padding: '18px 24px', background: '#0f172a', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#f8fafc' }}>Submit IT Support Ticket</h3>
              <button type="button" onClick={() => setIsModalOpen(false)} style={{ background: 'none', border: 'none', fontSize: '1.3rem', cursor: 'pointer', color: '#94a3b8' }}>
                &times;
              </button>
            </div>
            <form onSubmit={handleCreateTicket} style={{ padding: 24 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 6 }}>Subject / Issue Title *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Unable to print student receipts"
                    value={newTicket.title}
                    onChange={e => setNewTicket({ ...newTicket, title: e.target.value })}
                    style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.88rem', boxSizing: 'border-box' }}
                  />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 6 }}>Category</label>
                    <select
                      value={newTicket.category}
                      onChange={e => setNewTicket({ ...newTicket, category: e.target.value })}
                      style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
                    >
                      <option value="Software">Software / Portal</option>
                      <option value="Hardware">Hardware / Printer</option>
                      <option value="Account Access">Account Access / Password</option>
                      <option value="Network">Network / Wi-Fi</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 6 }}>Priority</label>
                    <select
                      value={newTicket.priority}
                      onChange={e => setNewTicket({ ...newTicket, priority: e.target.value })}
                      style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                      <option value="urgent">Urgent</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 6 }}>Description *</label>
                  <textarea
                    rows={4}
                    required
                    placeholder="Describe the issue, error message, or steps to reproduce..."
                    value={newTicket.description}
                    onChange={e => setNewTicket({ ...newTicket, description: e.target.value })}
                    style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.88rem', boxSizing: 'border-box', resize: 'vertical' }}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 22 }}>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  style={{ padding: '10px 18px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: 700, cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ padding: '10px 22px', borderRadius: 8, border: 'none', background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                >
                  {submitting ? 'Submitting...' : 'Submit Ticket'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
