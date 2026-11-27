import { useNavigate } from 'react-router-dom';
import api from '../../../lib/api';
import { useAuth } from '../../../contexts/AuthContext';
import { useAccountingQuery } from '../../../hooks/useAccountingQuery';
import { SkeletonLoader, PaginatedTable } from '../../../components/shared';

interface DashboardData {
  metrics: {
    expected: number;
    collected: number;
    outstanding: number;
    walletDeposits: number;
  };
  recentTransactions: {
    id: string;
    entryNumber: string;
    date: string;
    description: string;
    sourceType: string;
    status: string;
    lines: {
      id: string;
      debit: number;
      credit: number;
      account: { name: string; type: string };
    }[];
  }[];
}

export default function BursarDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const { data, isLoading, isFetching, refetch } = useAccountingQuery<DashboardData>({
    key: 'accounting:dashboard:bursar:metrics',
    fetcher: async () => {
      const r = await api.get('/api/bursar-dashboard/metrics');
      return r.data;
    }
  });

  if (isLoading) {
    return (
      <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: 20 }}>
        <SkeletonLoader type="stats" count={4} />
        <SkeletonLoader type="table" rows={6} columns={6} />
      </div>
    );
  }

  const m = data?.metrics;
  const expected = m?.expected ?? 0;
  const collected = m?.collected ?? 0;
  const outstanding = m?.outstanding ?? 0;
  const walletDeposits = m?.walletDeposits ?? 0;
  const collectionRate = expected > 0 ? Math.min(100, Math.round((collected / expected) * 100)) : 0;

  const getSourceBadgeStyle = (source: string) => {
    const s = (source || '').toUpperCase();
    if (s.includes('PAYMENT') || s.includes('RECEIPT')) return { bg: '#dcfce7', color: '#15803d', border: '#bbf7d0' };
    if (s.includes('INVOICE') || s.includes('FEE')) return { bg: '#dbeafe', color: '#1d4ed8', border: '#bfdbfe' };
    if (s.includes('PROCUREMENT') || s.includes('ASSET')) return { bg: '#fef3c7', color: '#b45309', border: '#fde68a' };
    if (s.includes('PAYROLL')) return { bg: '#f3e8ff', color: '#7e22ce', border: '#e9d5ff' };
    return { bg: '#f1f5f9', color: '#475569', border: '#e2e8f0' };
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <span style={{
              background: 'rgba(16, 185, 129, 0.2)',
              color: '#34d399',
              border: '1px solid rgba(52, 211, 153, 0.35)',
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
              <i className="fas fa-landmark" /> Treasury & Finance Command Center
            </span>
            <span style={{ fontSize: '0.78rem', color: '#94a3b8', fontWeight: 600 }}>
              {user?.school?.name || user?.schoolName || 'Institutional Bursary'}
            </span>
          </div>
          <h1 style={{ fontSize: '1.8rem', fontWeight: 800, margin: '0 0 6px 0', color: '#f8fafc', letterSpacing: '-0.02em' }}>
            Bursar Financial Dashboard
          </h1>
          <p style={{ margin: 0, fontSize: '0.92rem', color: '#94a3b8' }}>
            Welcome back, <strong style={{ color: '#e2e8f0' }}>{user?.name}</strong>. Monitor real-time revenue collections, ledger integrity, and arrears.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            style={{
              background: 'rgba(255,255,255,0.1)',
              color: '#f8fafc',
              border: '1px solid rgba(255,255,255,0.18)',
              borderRadius: 10,
              padding: '10px 16px',
              fontSize: '0.86rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8
            }}
          >
            <i className={`fas fa-sync-alt ${isFetching ? 'fa-spin' : ''}`} />
            Refresh Metrics
          </button>

          <button
            type="button"
            onClick={() => navigate('/bursar/fees?tab=collection')}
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
            <i className="fas fa-cash-register" />
            Open Cashier Terminal
          </button>
        </div>
      </div>

      {/* 4 Modern Financial KPI Cards */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
        gap: 16,
        marginBottom: 24
      }}>
        {/* Card 1: Expected (Billed) */}
        <div style={{
          background: '#fff',
          borderRadius: 14,
          padding: '20px 22px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
          display: 'flex',
          alignItems: 'center',
          gap: 16
        }}>
          <div style={{
            width: 50,
            height: 50,
            borderRadius: 12,
            background: '#dbeafe',
            color: '#2563eb',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.35rem',
            flexShrink: 0
          }}>
            <i className="fas fa-file-invoice-dollar" />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Expected (Billed)
            </div>
            <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#0f172a', lineHeight: 1.2, marginTop: 2 }}>
              ${expected.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.76rem', color: '#2563eb', fontWeight: 600, marginTop: 2 }}>
              Gross termly &amp; annual fees
            </div>
          </div>
        </div>

        {/* Card 2: Collected */}
        <div style={{
          background: '#fff',
          borderRadius: 14,
          padding: '20px 22px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
          display: 'flex',
          alignItems: 'center',
          gap: 16
        }}>
          <div style={{
            width: 50,
            height: 50,
            borderRadius: 12,
            background: '#dcfce7',
            color: '#16a34a',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.35rem',
            flexShrink: 0
          }}>
            <i className="fas fa-check-double" />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Collected Revenue
            </div>
            <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#059669', lineHeight: 1.2, marginTop: 2 }}>
              ${collected.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.76rem', color: '#16a34a', fontWeight: 700, marginTop: 2 }}>
              {collectionRate}% collection efficiency
            </div>
          </div>
        </div>

        {/* Card 3: Outstanding */}
        <div style={{
          background: '#fff',
          borderRadius: 14,
          padding: '20px 22px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          cursor: 'pointer'
        }} onClick={() => navigate('/bursar/fees?tab=defaulters')}>
          <div style={{
            width: 50,
            height: 50,
            borderRadius: 12,
            background: '#fee2e2',
            color: '#dc2626',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.35rem',
            flexShrink: 0
          }}>
            <i className="fas fa-exclamation-circle" />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Outstanding Arrears
            </div>
            <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#b91c1c', lineHeight: 1.2, marginTop: 2 }}>
              ${outstanding.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.76rem', color: '#dc2626', fontWeight: 600, marginTop: 2 }}>
              View Debtors Aging &rarr;
            </div>
          </div>
        </div>

        {/* Card 4: Wallet Deposits */}
        <div style={{
          background: '#fff',
          borderRadius: 14,
          padding: '20px 22px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
          display: 'flex',
          alignItems: 'center',
          gap: 16
        }}>
          <div style={{
            width: 50,
            height: 50,
            borderRadius: 12,
            background: '#ccfbf1',
            color: '#0d9488',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.35rem',
            flexShrink: 0
          }}>
            <i className="fas fa-wallet" />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Wallet Deposits
            </div>
            <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#0f766e', lineHeight: 1.2, marginTop: 2 }}>
              ${walletDeposits.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.76rem', color: '#0d9488', fontWeight: 600, marginTop: 2 }}>
              Prepaid student balances
            </div>
          </div>
        </div>
      </div>

      {/* Main 2-Column Workspace */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
        gap: 24,
        alignItems: 'start'
      }}>
        {/* Left: Recent Ledger Transactions (spans wider on desktop via grid) */}
        <div style={{
          gridColumn: 'span 2',
          background: '#fff',
          borderRadius: 14,
          border: '1px solid #e2e8f0',
          overflow: 'hidden',
          boxShadow: '0 2px 8px rgba(0,0,0,0.03)'
        }} className="bursar-ledger-panel">
          <div style={{
            padding: '16px 22px',
            borderBottom: '1px solid #f1f5f9',
            background: '#fafafa',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                background: '#dcfce7',
                color: '#16a34a',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <i className="fas fa-history" />
              </div>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                  Recent General Ledger Transactions
                </h2>
                <p style={{ margin: 0, fontSize: '0.76rem', color: '#64748b' }}>
                  Latest immutable double-entry postings across all modules
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => navigate('/bursar/accounts/gl')}
              style={{
                background: '#fff',
                color: '#2563eb',
                border: '1px solid #bfdbfe',
                borderRadius: 8,
                padding: '6px 14px',
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              View Full GL &rarr;
            </button>
          </div>

          <div style={{ overflowX: 'auto' }}>
            {!data?.recentTransactions?.length ? (
              <div style={{ padding: 44, textAlign: 'center', color: '#64748b' }}>
                <i className="fas fa-book" style={{ fontSize: '1.8rem', opacity: 0.35, marginBottom: 10 }} />
                <div style={{ fontWeight: 700, color: '#334155' }}>No Ledger Transactions Found</div>
                <div style={{ fontSize: '0.82rem', marginTop: 4 }}>Posted fee invoices, payments, and requisitions will appear here.</div>
              </div>
            ) : (
              <PaginatedTable className="portal-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0', textAlign: 'left' }}>
                    <th style={{ padding: '12px 16px', fontSize: '0.73rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Date</th>
                    <th style={{ padding: '12px 16px', fontSize: '0.73rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Entry #</th>
                    <th style={{ padding: '12px 16px', fontSize: '0.73rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Description</th>
                    <th style={{ padding: '12px 16px', fontSize: '0.73rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Source</th>
                    <th style={{ padding: '12px 16px', fontSize: '0.73rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', textAlign: 'right' }}>Amount</th>
                    <th style={{ padding: '12px 16px', fontSize: '0.73rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', textAlign: 'right' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentTransactions.map((tx) => {
                    const txAmount = tx.lines?.reduce((s, l) => s + (Number(l.debit) || 0), 0) ?? 0;
                    const badge = getSourceBadgeStyle(tx.sourceType);
                    return (
                      <tr key={tx.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '12px 16px', fontSize: '0.82rem', color: '#64748b', whiteSpace: 'nowrap' }}>
                          {new Date(tx.date).toLocaleDateString()}
                        </td>
                        <td style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>
                          <span style={{
                            fontFamily: 'monospace',
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            background: '#f8fafc',
                            color: '#1e293b',
                            border: '1px solid #e2e8f0',
                            padding: '3px 8px',
                            borderRadius: 6
                          }}>
                            {tx.entryNumber}
                          </span>
                        </td>
                        <td style={{ padding: '12px 16px', fontSize: '0.85rem', color: '#1e293b', fontWeight: 600, maxWidth: 320 }}>
                          {tx.description}
                        </td>
                        <td style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>
                          <span style={{
                            background: badge.bg,
                            color: badge.color,
                            border: `1px solid ${badge.border}`,
                            padding: '2px 8px',
                            borderRadius: 6,
                            fontSize: '0.72rem',
                            fontWeight: 800
                          }}>
                            {tx.sourceType}
                          </span>
                        </td>
                        <td style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 800, color: '#0f172a', fontSize: '0.86rem', whiteSpace: 'nowrap' }}>
                          ${txAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td style={{ padding: '12px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <span style={{
                            background: tx.status === 'POSTED' ? '#dcfce7' : '#fef3c7',
                            color: tx.status === 'POSTED' ? '#15803d' : '#b45309',
                            padding: '3px 9px',
                            borderRadius: 999,
                            fontSize: '0.72rem',
                            fontWeight: 800
                          }}>
                            {tx.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </PaginatedTable>
            )}
          </div>
        </div>

        {/* Right: Collection Health + Styled Quick Actions */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Collection Efficiency Card */}
          <div style={{
            background: '#fff',
            borderRadius: 14,
            border: '1px solid #e2e8f0',
            padding: 20,
            boxShadow: '0 2px 8px rgba(0,0,0,0.03)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                Term Collection Progress
              </span>
              <span style={{ fontSize: '0.92rem', fontWeight: 900, color: '#059669' }}>
                {collectionRate}%
              </span>
            </div>
            <div style={{ height: 10, background: '#f1f5f9', borderRadius: 999, overflow: 'hidden', marginBottom: 10 }}>
              <div style={{
                width: `${collectionRate}%`,
                height: '100%',
                background: 'linear-gradient(90deg, #10b981 0%, #059669 100%)',
                borderRadius: 999,
                transition: 'width 0.4s ease'
              }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', color: '#64748b', fontWeight: 600 }}>
              <span>Collected: ${collected.toLocaleString()}</span>
              <span>Target: ${expected.toLocaleString()}</span>
            </div>
          </div>

          {/* Quick Actions Card */}
          <div style={{
            background: '#fff',
            borderRadius: 14,
            border: '1px solid #e2e8f0',
            overflow: 'hidden',
            boxShadow: '0 2px 8px rgba(0,0,0,0.03)'
          }}>
            <div style={{
              padding: '15px 20px',
              borderBottom: '1px solid #f1f5f9',
              background: '#fafafa',
              display: 'flex',
              alignItems: 'center',
              gap: 8
            }}>
              <i className="fas fa-bolt" style={{ color: '#f59e0b' }} />
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>
                Quick Bursar Actions
              </h3>
            </div>

            <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                type="button"
                onClick={() => navigate('/bursar/fees?tab=collection')}
                style={{
                  width: '100%',
                  padding: '12px 16px',
                  borderRadius: 10,
                  border: 'none',
                  background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: '0.88rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  boxShadow: '0 4px 10px rgba(37, 99, 235, 0.25)'
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <i className="fas fa-cash-register" /> Receive Counter Payment
                </span>
                <i className="fas fa-chevron-right" style={{ fontSize: '0.75rem', opacity: 0.85 }} />
              </button>

              {[
                { label: 'Bill & Bulk Invoice Students', icon: 'fas fa-file-invoice', color: '#0284c7', bg: '#e0f2fe', route: '/bursar/fees?tab=billing' },
                { label: 'Manage Payment Plans', icon: 'fas fa-calendar-check', color: '#7c3aed', bg: '#f3e8ff', route: '/bursar/payment-plans' },
                { label: 'General Ledger (GL)', icon: 'fas fa-book-open', color: '#059669', bg: '#dcfce7', route: '/bursar/accounts/gl' },
                { label: 'Debtors Aging & Demand Letters', icon: 'fas fa-user-clock', color: '#dc2626', bg: '#fee2e2', route: '/bursar/fees?tab=defaulters' },
                { label: 'Financial Reports Suite', icon: 'fas fa-chart-line', color: '#d97706', bg: '#fef3c7', route: '/bursar/accounts/financial-reports' }
              ].map((action, i) => (
                <button
                  type="button"
                  key={i}
                  onClick={() => navigate(action.route)}
                  style={{
                    width: '100%',
                    padding: '11px 14px',
                    borderRadius: 10,
                    border: '1px solid #e2e8f0',
                    background: '#fff',
                    color: '#1e293b',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    transition: 'all 0.15s ease'
                  }}
                  onMouseEnter={e => { e.currentTarget.style.background = '#f8fafc'; e.currentTarget.style.borderColor = '#cbd5e1'; }}
                  onMouseLeave={e => { e.currentTarget.style.background = '#fff'; e.currentTarget.style.borderColor = '#e2e8f0'; }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      background: action.bg,
                      color: action.color,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.8rem'
                    }}>
                      <i className={action.icon} />
                    </span>
                    {action.label}
                  </span>
                  <i className="fas fa-chevron-right" style={{ fontSize: '0.72rem', color: '#94a3b8' }} />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <style>{`
        @media (max-width: 1024px) {
          .bursar-ledger-panel {
            grid-column: span 1 !important;
          }
        }
      `}</style>
    </div>
  );
}
