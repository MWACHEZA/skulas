import { useState, useEffect, useMemo, useCallback } from 'react';
import { PaginatedTable } from '../../../components/shared/Pagination';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import SkeletonLoader from '../../../components/shared/SkeletonLoader';

interface ReportData {
  revenueToday: number;
  itemsSoldToday: number;
  topItems: {
    name: string;
    units: number;
    revenue: number;
    stock: number;
  }[];
}

export default function TuckshopReports() {
  const { showToast } = useToast();
  const [report, setReport] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchReports = useCallback(async (isManual = false) => {
    try {
      if (isManual) setRefreshing(true);
      const res = await api.get('/api/tuckshop/reports');
      setReport(res.data);
    } catch (e) {
      console.error('Failed to fetch tuckshop reports', e);
      if (isManual) showToast('Failed to refresh tuckshop analytics', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const summary = useMemo(() => {
    if (!report) return { totalItemRev: 0, lowStockCount: 0, topLeader: '—' };
    const totalItemRev = report.topItems.reduce((sum, item) => sum + (item.revenue || 0), 0);
    const lowStockCount = report.topItems.filter(item => item.stock < 10).length;
    const topLeader = report.topItems.length > 0 ? report.topItems[0].name : 'No sales yet';
    return { totalItemRev, lowStockCount, topLeader };
  }, [report]);

  const handleExport = () => {
    if (!report || report.topItems.length === 0) {
      showToast('No sales analytics data available to export yet', 'info');
      return;
    }
    const headers = ['Rank', 'Item Name', 'Units Sold', 'Revenue Generated ($)', 'Stock Remaining', 'Status'];
    const rows = report.topItems.map((item, idx) => [
      String(idx + 1),
      `"${item.name.replace(/"/g, '""')}"`,
      String(item.units),
      item.revenue.toFixed(2),
      String(item.stock),
      item.stock < 10 ? 'Low Stock' : 'In Stock'
    ]);
    const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tuckshop_analytics_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Tuckshop analytics exported to CSV', 'success');
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <SkeletonLoader type="stats" count={4} />
        <SkeletonLoader type="table" rows={6} columns={4} />
      </div>
    );
  }

  if (!report) {
    return (
      <div style={{ padding: 40, textAlign: 'center', background: '#fff', borderRadius: 14, border: '1px solid #e2e8f0' }}>
        <i className="fas fa-exclamation-triangle" style={{ fontSize: '2rem', color: '#f59e0b', marginBottom: 10 }} />
        <h3 style={{ margin: '0 0 6px', color: '#0f172a' }}>Failed to load tuckshop analytics</h3>
        <button
          type="button"
          onClick={() => fetchReports(true)}
          style={{ marginTop: 10, padding: '8px 18px', borderRadius: 8, border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Executive Analytics Header */}
      <div style={{
        background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
        borderRadius: 14,
        padding: '22px 26px',
        color: '#fff',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 16,
        boxShadow: '0 8px 20px -4px rgba(15, 23, 42, 0.2)'
      }}>
        <div>
          <span style={{
            background: 'rgba(59, 130, 246, 0.2)',
            color: '#93c5fd',
            border: '1px solid rgba(147, 197, 253, 0.35)',
            fontSize: '0.72rem',
            fontWeight: 800,
            letterSpacing: '0.05em',
            textTransform: 'uppercase',
            padding: '2px 10px',
            borderRadius: 20,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            marginBottom: 8
          }}>
            <i className="fas fa-chart-pie" /> Live Tuckshop & POS Telemetry
          </span>
          <h2 style={{ margin: 0, fontSize: '1.45rem', fontWeight: 800, color: '#f8fafc', letterSpacing: '-0.01em' }}>
            Tuckshop Analytics & Revenue Reports
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: '#94a3b8' }}>
            Track daily counter revenue, unit velocity, top-performing stock items, and replenishment alerts.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            onClick={() => fetchReports(true)}
            disabled={refreshing}
            style={{
              background: 'rgba(255,255,255,0.1)',
              color: '#f8fafc',
              border: '1px solid rgba(255,255,255,0.18)',
              borderRadius: 10,
              padding: '9px 16px',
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
            onClick={handleExport}
            style={{
              background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
              color: '#fff',
              border: 'none',
              borderRadius: 10,
              padding: '9px 18px',
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              boxShadow: '0 4px 12px rgba(37, 99, 235, 0.35)'
            }}
          >
            <i className="fas fa-download" />
            Export CSV
          </button>
        </div>
      </div>

      {/* 4 Modern KPI Cards */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
        gap: 16
      }}>
        {/* Card 1: Today's Revenue */}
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
            width: 48,
            height: 48,
            borderRadius: 12,
            background: '#dcfce7',
            color: '#16a34a',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.35rem'
          }}>
            <i className="fas fa-cash-register" />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Today&apos;s Revenue
            </div>
            <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#059669', lineHeight: 1.2, marginTop: 2 }}>
              ${report.revenueToday.toFixed(2)}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: 600, marginTop: 2 }}>
              GL 4040 Tuckshop Sales
            </div>
          </div>
        </div>

        {/* Card 2: Units Sold Today */}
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
            width: 48,
            height: 48,
            borderRadius: 12,
            background: '#e0f2fe',
            color: '#0284c7',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.35rem'
          }}>
            <i className="fas fa-shopping-bag" />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Units Sold Today
            </div>
            <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#0369a1', lineHeight: 1.2, marginTop: 2 }}>
              {report.itemsSoldToday}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#0284c7', fontWeight: 600, marginTop: 2 }}>
              Counter items dispensed
            </div>
          </div>
        </div>

        {/* Card 3: Cumulative Top-Items Revenue */}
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
            width: 48,
            height: 48,
            borderRadius: 12,
            background: '#fef3c7',
            color: '#d97706',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.35rem'
          }}>
            <i className="fas fa-trophy" />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Top Tracked Revenue
            </div>
            <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#b45309', lineHeight: 1.2, marginTop: 2 }}>
              ${summary.totalItemRev.toFixed(2)}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#d97706', fontWeight: 600, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              Leader: {summary.topLeader}
            </div>
          </div>
        </div>

        {/* Card 4: Stock Alerts */}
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
            width: 48,
            height: 48,
            borderRadius: 12,
            background: summary.lowStockCount > 0 ? '#fee2e2' : '#f3e8ff',
            color: summary.lowStockCount > 0 ? '#dc2626' : '#7e22ce',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.35rem'
          }}>
            <i className={summary.lowStockCount > 0 ? 'fas fa-exclamation-circle' : 'fas fa-boxes'} />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Low Stock Warnings
            </div>
            <div style={{ fontSize: '1.65rem', fontWeight: 800, color: summary.lowStockCount > 0 ? '#b91c1c' : '#6b21a8', lineHeight: 1.2, marginTop: 2 }}>
              {summary.lowStockCount}
            </div>
            <div style={{ fontSize: '0.75rem', color: summary.lowStockCount > 0 ? '#dc2626' : '#7e22ce', fontWeight: 600, marginTop: 2 }}>
              {summary.lowStockCount > 0 ? 'Items below 10 units' : 'All tracked items healthy'}
            </div>
          </div>
        </div>
      </div>

      {/* Top Performing Items Table Card */}
      <div style={{
        background: '#fff',
        borderRadius: 14,
        border: '1px solid #e2e8f0',
        overflow: 'hidden',
        boxShadow: '0 2px 8px rgba(0,0,0,0.03)'
      }}>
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
              background: '#eff6ff',
              color: '#2563eb',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <i className="fas fa-chart-line" />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                Top Performing Products
              </h3>
              <p style={{ margin: 0, fontSize: '0.78rem', color: '#64748b' }}>
                Ranked by units sold and gross tuckshop revenue generated
              </p>
            </div>
          </div>

          <span style={{
            background: '#f1f5f9',
            color: '#475569',
            padding: '4px 10px',
            borderRadius: 999,
            fontSize: '0.76rem',
            fontWeight: 700
          }}>
            {report.topItems.length} Tracked {report.topItems.length === 1 ? 'Product' : 'Products'}
          </span>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <PaginatedTable className="portal-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0', textAlign: 'left' }}>
                <th style={{ padding: '12px 18px', fontSize: '0.75rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Rank & Product</th>
                <th style={{ padding: '12px 18px', fontSize: '0.75rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', textAlign: 'center' }}>Units Sold</th>
                <th style={{ padding: '12px 18px', fontSize: '0.75rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', textAlign: 'right' }}>Revenue Generated</th>
                <th style={{ padding: '12px 18px', fontSize: '0.75rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', textAlign: 'right' }}>Stock Status</th>
              </tr>
            </thead>
            <tbody>
              {report.topItems.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', padding: '48px 20px' }}>
                    <div style={{
                      width: 52,
                      height: 52,
                      borderRadius: '50%',
                      background: '#f1f5f9',
                      color: '#94a3b8',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '1.4rem',
                      margin: '0 auto 12px'
                    }}>
                      <i className="fas fa-chart-bar" />
                    </div>
                    <div style={{ fontWeight: 700, color: '#334155', fontSize: '0.95rem' }}>No Sales Recorded Yet</div>
                    <div style={{ color: '#64748b', fontSize: '0.82rem', marginTop: 4 }}>
                      Process a sale in the Point of Sale tab to view real-time item velocity and revenue metrics.
                    </div>
                  </td>
                </tr>
              ) : (
                report.topItems.map((item, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '14px 18px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{
                          width: 26,
                          height: 26,
                          borderRadius: 6,
                          background: idx === 0 ? '#fef3c7' : '#f1f5f9',
                          color: idx === 0 ? '#b45309' : '#475569',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '0.75rem',
                          fontWeight: 800
                        }}>
                          #{idx + 1}
                        </span>
                        <span style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.9rem' }}>{item.name}</span>
                      </div>
                    </td>
                    <td style={{ padding: '14px 18px', textAlign: 'center' }}>
                      <span style={{
                        background: '#eff6ff',
                        color: '#1d4ed8',
                        padding: '3px 10px',
                        borderRadius: 6,
                        fontWeight: 700,
                        fontSize: '0.82rem'
                      }}>
                        {item.units} units
                      </span>
                    </td>
                    <td style={{ padding: '14px 18px', textAlign: 'right', fontWeight: 800, color: '#059669', fontSize: '0.92rem' }}>
                      ${item.revenue.toFixed(2)}
                    </td>
                    <td style={{ padding: '14px 18px', textAlign: 'right' }}>
                      <span style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '3px 10px',
                        borderRadius: 999,
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        background: item.stock < 10 ? '#fef3c7' : '#dcfce7',
                        color: item.stock < 10 ? '#b45309' : '#15803d'
                      }}>
                        <i className={item.stock < 10 ? 'fas fa-exclamation-triangle' : 'fas fa-check-circle'} />
                        {item.stock < 10 ? `Low Stock (${item.stock})` : `In Stock (${item.stock})`}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </PaginatedTable>
        </div>
      </div>
    </div>
  );
}
