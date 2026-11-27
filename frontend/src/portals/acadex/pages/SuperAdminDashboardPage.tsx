import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import api from '../../../lib/api';

interface AttentionItem {
  id: string;
  priority: 'Urgent' | 'High' | 'Medium';
  category: string;
  title: string;
  detail: string;
  schoolId?: string;
  schoolName?: string;
  link: string;
  actionLabel: string;
}

interface SchoolRow {
  id: string;
  name: string;
  code: string;
  city: string;
  schoolType: string;
  payrollMode: string;
  plan: string;
  planId: string;
  students: number;
  hasCalendar: boolean;
  nextBillingDate: string | null;
  nextBillingSource: string;
  status: string;
  createdAt: string;
}

interface PaymentRow {
  id: string;
  schoolId: string;
  schoolName: string;
  schoolCode: string;
  invoiceNumber: string;
  amount: number;
  method: string;
  reference: string;
  status: string;
  createdAt: string;
}

interface DashboardData {
  subRole: string;
  cards: {
    totalSchools: number;
    activeSchools: number;
    trialSchools: number;
    suspendedSchools: number;
    activeStudents: number;
    totalTeachers: number;
    usersOnline: number;
    monthlyRevenue: number;
    lastMonthRevenue: number;
    revenueDeltaPct: number;
    overdueSchoolsCount: number;
    overdueAmountOwed: number;
    pendingTrials: number;
    pendingProofs: number;
    pendingProofsAmount: number;
    expiringIn7Days: number;
    openSupportTickets: number;
    urgentSupportTickets: number;
  };
  attentionItems: AttentionItem[];
  plans: Array<{ id: string; name: string }>;
  systemHealth: { serverStatus: string; failedLoginsToday: number; timestamp: string };
  recentSchools: SchoolRow[];
  recentPayments: PaymentRow[];
  overdueSchools: Array<{ id: string; name: string; code: string; email: string; plan: string; status: string }>;
  recentAuditLogs: Array<{ id: string; action: string; entityType: string; createdAt: string; actor?: { name: string } | null; school?: { name: string } | null }>;
}

const PRIORITY_STYLE: Record<'Urgent' | 'High' | 'Medium', { bg: string; color: string; border: string }> = {
  Urgent: { bg: '#fef2f2', color: '#dc2626', border: '#fecaca' },
  High: { bg: '#fffbeb', color: '#d97706', border: '#fde68a' },
  Medium: { bg: '#eff6ff', color: '#2563eb', border: '#bfdbfe' }
};

export default function SuperAdminDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters for Recent Schools table
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterType, setFilterType] = useState('All');
  const [filterPlanId, setFilterPlanId] = useState('');
  const [filterProvince, setFilterProvince] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string> = {};
      if (filterStatus !== 'All') params.status = filterStatus;
      if (filterType !== 'All') params.schoolType = filterType;
      if (filterPlanId) params.planId = filterPlanId;
      if (filterProvince.trim()) params.province = filterProvince.trim();

      const res = await api.get('/api/super-admin/overview/dashboard', { params });
      setData(res.data);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [filterStatus, filterType, filterPlanId, filterProvince]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading && !data) {
    return <div style={{ padding: 36, textAlign: 'center', color: '#64748b' }}>Loading platform overview...</div>;
  }
  if (!data) {
    return <div style={{ padding: 36, textAlign: 'center', color: '#dc2626' }}>Unable to load platform dashboard.</div>;
  }

  const { cards, attentionItems, systemHealth, recentSchools, recentPayments, recentAuditLogs, plans } = data;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.45rem', fontWeight: 900, color: '#0f172a' }}>
            ACADEX Super Admin Dashboard
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>
            Multi-school operations, calendar-linked billing, and action queue &bull; Role: <strong>{data.subRole}</strong>
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link to="/acadex/provision" className="portal-btn-primary" style={{ padding: '8px 14px', borderRadius: 10, textDecoration: 'none', fontSize: '0.84rem' }}>
            + Provision School
          </Link>
          <button
            type="button"
            onClick={loadDashboard}
            className="portal-btn-secondary"
            style={{ padding: '8px 14px', borderRadius: 10, fontSize: '0.84rem' }}
          >
            Refresh
          </button>
        </div>
      </div>

      {/* Row 1 Clickable KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
        <Link to="/acadex/schools" style={{ textDecoration: 'none', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 16, display: 'block' }}>
          <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Total Schools</div>
          <div style={{ fontSize: '1.65rem', fontWeight: 900, color: '#0f172a', marginTop: 4 }}>{cards.totalSchools}</div>
          <div style={{ fontSize: '0.76rem', color: '#475569', marginTop: 6, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ color: '#059669', fontWeight: 700 }}>{cards.activeSchools} Active</span>
            <span style={{ color: '#2563eb', fontWeight: 700 }}>{cards.trialSchools} Trial</span>
            <span style={{ color: '#dc2626', fontWeight: 700 }}>{cards.suspendedSchools} Suspended</span>
          </div>
        </Link>

        <Link to="/acadex/revenue" style={{ textDecoration: 'none', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 16, display: 'block' }}>
          <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Monthly Revenue</div>
          <div style={{ fontSize: '1.65rem', fontWeight: 900, color: '#059669', marginTop: 4 }}>${cards.monthlyRevenue.toFixed(2)}</div>
          <div style={{ fontSize: '0.76rem', color: cards.revenueDeltaPct >= 0 ? '#059669' : '#dc2626', fontWeight: 700, marginTop: 6 }}>
            {cards.revenueDeltaPct >= 0 ? '+' : ''}{cards.revenueDeltaPct}% vs last month (${cards.lastMonthRevenue.toFixed(0)})
          </div>
        </Link>

        <Link to="/acadex/trial-requests" style={{ textDecoration: 'none', background: '#fff', border: cards.pendingTrials > 0 ? '1px solid #fde68a' : '1px solid #e2e8f0', borderRadius: 14, padding: 16, display: 'block' }}>
          <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Trial Requests Pending</div>
          <div style={{ fontSize: '1.65rem', fontWeight: 900, color: cards.pendingTrials > 0 ? '#d97706' : '#0f172a', marginTop: 4 }}>{cards.pendingTrials}</div>
          <div style={{ fontSize: '0.76rem', color: '#475569', marginTop: 6 }}>Click to review &amp; approve trials &rarr;</div>
        </Link>

        <Link to="/acadex/billing" style={{ textDecoration: 'none', background: '#fff', border: cards.pendingProofs > 0 ? '1px solid #fecaca' : '1px solid #e2e8f0', borderRadius: 14, padding: 16, display: 'block' }}>
          <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Payments To Verify</div>
          <div style={{ fontSize: '1.65rem', fontWeight: 900, color: cards.pendingProofs > 0 ? '#dc2626' : '#059669', marginTop: 4 }}>
            {cards.pendingProofs} <span style={{ fontSize: '1rem', fontWeight: 700 }}>(${cards.pendingProofsAmount.toFixed(2)})</span>
          </div>
          <div style={{ fontSize: '0.76rem', color: '#475569', marginTop: 6 }}>Click to verify submitted proofs &rarr;</div>
        </Link>
      </div>

      {/* Row 2 Clickable KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
        <Link to="/acadex/schools" style={{ textDecoration: 'none', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 16, display: 'block' }}>
          <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Total Students</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#2563eb', marginTop: 4 }}>{cards.activeStudents.toLocaleString()}</div>
          <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 4 }}>{cards.usersOnline} users online now</div>
        </Link>

        <Link to="/acadex/users" style={{ textDecoration: 'none', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 16, display: 'block' }}>
          <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Total Teachers</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#7c3aed', marginTop: 4 }}>{cards.totalTeachers.toLocaleString()}</div>
          <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 4 }}>Active across all schools</div>
        </Link>

        <Link to="/acadex/schools" style={{ textDecoration: 'none', background: '#fff', border: cards.expiringIn7Days > 0 ? '1px solid #fde68a' : '1px solid #e2e8f0', borderRadius: 14, padding: 16, display: 'block' }}>
          <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Expiring In 7 Days</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 900, color: cards.expiringIn7Days > 0 ? '#d97706' : '#059669', marginTop: 4 }}>{cards.expiringIn7Days}</div>
          <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 4 }}>Trials &amp; subscriptions renewing soon</div>
        </Link>

        <Link to="/acadex/schools" style={{ textDecoration: 'none', background: '#fff', border: cards.urgentSupportTickets > 0 ? '1px solid #fecaca' : '1px solid #e2e8f0', borderRadius: 14, padding: 16, display: 'block' }}>
          <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Open Support Tickets</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 900, color: cards.urgentSupportTickets > 0 ? '#dc2626' : '#0f172a', marginTop: 4 }}>
            {cards.openSupportTickets}
          </div>
          <div style={{ fontSize: '0.75rem', color: cards.urgentSupportTickets > 0 ? '#dc2626' : '#64748b', fontWeight: cards.urgentSupportTickets > 0 ? 700 : 400, marginTop: 4 }}>
            {cards.urgentSupportTickets} urgent priority
          </div>
        </Link>
      </div>

      {/* Need Your Attention Priority Table */}
      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>
            Need Your Attention ({attentionItems.length})
          </h3>
          <span style={{ fontSize: '0.76rem', color: '#64748b' }}>Sorted by priority: Urgent &rarr; High &rarr; Medium</span>
        </div>

        {attentionItems.length === 0 ? (
          <div style={{ padding: '18px 16px', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 12, color: '#166534', fontWeight: 700, fontSize: '0.9rem' }}>
            All clear! No urgent actions.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="portal-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>Priority</th>
                  <th>Category</th>
                  <th>Issue</th>
                  <th>Details</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {attentionItems.map(item => {
                  const style = PRIORITY_STYLE[item.priority];
                  return (
                    <tr key={item.id}>
                      <td>
                        <span style={{ padding: '3px 10px', borderRadius: 999, fontSize: '0.72rem', fontWeight: 800, background: style.bg, color: style.color, border: `1px solid ${style.border}` }}>
                          {item.priority}
                        </span>
                      </td>
                      <td style={{ fontWeight: 700, fontSize: '0.82rem', color: '#475569' }}>{item.category}</td>
                      <td style={{ fontWeight: 700, color: '#0f172a' }}>{item.title}</td>
                      <td style={{ fontSize: '0.82rem', color: '#64748b' }}>{item.detail}</td>
                      <td>
                        <Link to={item.link} className="portal-btn-secondary" style={{ padding: '5px 10px', borderRadius: 8, textDecoration: 'none', fontSize: '0.78rem', fontWeight: 700 }}>
                          {item.actionLabel}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* System Health Bar */}
      <div style={{ background: '#0f172a', color: '#fff', borderRadius: 12, padding: '12px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, fontSize: '0.84rem' }}>
        <div><strong>System Health:</strong> <span style={{ color: '#4ade80' }}>{systemHealth.serverStatus}</span></div>
        <div><strong>Failed Logins Today:</strong> <span style={{ color: systemHealth.failedLoginsToday > 10 ? '#f87171' : '#38bdf8' }}>{systemHealth.failedLoginsToday}</span></div>
        <div><strong>Overdue Balance:</strong> <span style={{ color: cards.overdueAmountOwed > 0 ? '#fbbf24' : '#4ade80' }}>${cards.overdueAmountOwed.toFixed(2)} ({cards.overdueSchoolsCount} schools)</span></div>
        <Link to="/acadex/audit-logs" style={{ color: '#38bdf8', textDecoration: 'none', fontWeight: 700 }}>View Audit &amp; Login Logs &rarr;</Link>
      </div>

      {/* Recent Schools with Filters + Next Billing Date */}
      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800 }}>Schools Directory &amp; Next Billing Date</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <select className="portal-input" style={{ width: 'auto', padding: '6px 10px', fontSize: '0.8rem' }} value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
              <option value="All">All Statuses</option>
              <option value="Active">Active</option>
              <option value="Trial">Trial</option>
              <option value="Overdue">Overdue</option>
              <option value="Suspended">Suspended</option>
            </select>
            <select className="portal-input" style={{ width: 'auto', padding: '6px 10px', fontSize: '0.8rem' }} value={filterType} onChange={e => setFilterType(e.target.value)}>
              <option value="All">All Types</option>
              <option value="ECD">ECD</option>
              <option value="Primary">Primary</option>
              <option value="Secondary">Secondary</option>
              <option value="Combined">Combined</option>
              <option value="Tertiary College">Tertiary College</option>
              <option value="Tertiary University">Tertiary University</option>
              <option value="Short Courses">Short Courses</option>
            </select>
            <select className="portal-input" style={{ width: 'auto', padding: '6px 10px', fontSize: '0.8rem' }} value={filterPlanId} onChange={e => setFilterPlanId(e.target.value)}>
              <option value="">All Plans</option>
              {plans.map(p => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <input
              type="text"
              className="portal-input"
              style={{ width: 150, padding: '6px 10px', fontSize: '0.8rem' }}
              placeholder="City / Province..."
              value={filterProvince}
              onChange={e => setFilterProvince(e.target.value)}
            />
          </div>
        </div>

        {recentSchools.length === 0 ? (
          <div style={{ color: '#94a3b8', fontSize: '0.86rem', padding: '12px 0' }}>No schools match the selected filters.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="portal-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>School</th>
                  <th>Type / City</th>
                  <th>Plan</th>
                  <th>Students</th>
                  <th>Next Billing Date</th>
                  <th>Status</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {recentSchools.map(s => (
                  <tr key={s.id}>
                    <td>
                      <div style={{ fontWeight: 700, color: '#0f172a' }}>{s.name}</div>
                      <div style={{ fontSize: '0.74rem', color: '#64748b', fontFamily: 'monospace' }}>
                        {s.code} {!s.hasCalendar && <span style={{ color: '#dc2626', fontFamily: 'inherit', fontWeight: 700 }}>&bull; No Calendar</span>}
                      </div>
                    </td>
                    <td style={{ fontSize: '0.82rem' }}>
                      {s.schoolType}
                      <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{s.city}</div>
                    </td>
                    <td style={{ fontSize: '0.82rem', fontWeight: 600 }}>{s.plan}</td>
                    <td style={{ fontWeight: 700 }}>{s.students}</td>
                    <td style={{ fontSize: '0.82rem' }}>
                      {s.nextBillingDate ? new Date(s.nextBillingDate).toLocaleDateString() : '—'}
                      <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                        {s.nextBillingSource === 'academic_period_start' ? 'From Academic Period' : s.nextBillingSource === 'monthly_first' ? 'Monthly (1st)' : 'Subscription End'}
                      </div>
                    </td>
                    <td>
                      <span className={`portal-badge ${s.status.toLowerCase() === 'active' ? 'success' : s.status.toLowerCase() === 'trial' ? 'info' : 'danger'}`}>
                        {s.status}
                      </span>
                    </td>
                    <td>
                      <Link to={`/acadex/schools/${s.code}`} className="portal-btn-secondary" style={{ padding: '4px 10px', borderRadius: 8, textDecoration: 'none', fontSize: '0.76rem', fontWeight: 700 }}>
                        Open Tabs &rarr;
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent Payments & Audit Activity */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800 }}>Recent Payments</h3>
            <Link to="/acadex/billing" style={{ fontSize: '0.78rem', fontWeight: 700, color: '#2563eb', textDecoration: 'none' }}>All Billing &rarr;</Link>
          </div>
          {recentPayments.length === 0 ? (
            <div style={{ color: '#94a3b8', fontSize: '0.84rem' }}>No payment submissions yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {recentPayments.map(p => (
                <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 10, background: '#f8fafc', borderRadius: 10, fontSize: '0.82rem' }}>
                  <div>
                    <strong>{p.schoolName}</strong> &bull; <span style={{ fontFamily: 'monospace' }}>{p.invoiceNumber}</span>
                    <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                      {p.method} ({p.reference}) &bull; {new Date(p.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: 800, color: '#0f172a' }}>${p.amount.toFixed(2)}</div>
                    <span style={{ fontSize: '0.72rem', fontWeight: 800, color: p.status === 'Approved' ? '#059669' : p.status === 'Pending' ? '#d97706' : '#dc2626' }}>
                      {p.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 16 }}>
          <h3 style={{ margin: '0 0 10px', fontSize: '0.96rem', fontWeight: 800 }}>Recent Activity Feed</h3>
          {recentAuditLogs.length === 0 ? (
            <div style={{ color: '#94a3b8', fontSize: '0.84rem' }}>No recent audit logs.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {recentAuditLogs.map(log => (
                <div key={log.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', padding: '6px 0', borderBottom: '1px solid #f1f5f9' }}>
                  <div>
                    <strong>{log.action}</strong> &bull; {log.actor?.name || 'System'}{log.school?.name ? ` (${log.school.name})` : ''}
                  </div>
                  <span style={{ color: '#64748b', fontSize: '0.74rem' }}>{new Date(log.createdAt).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
