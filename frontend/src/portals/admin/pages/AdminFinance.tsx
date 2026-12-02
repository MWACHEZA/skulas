import { useSearchParams } from 'react-router-dom';
import AdminFees from './Fees';
import AdminFinanceBilling from './FinanceBilling';
import FeeGroupsPage from '../../shared/pages/FeeGroupsPage';
import ManagePaymentPlans from '../../shared/pages/human-resources/ManagePaymentPlans';
import AdminFinanceWallets from './FinanceWallets';

export type AdminFinanceTab = 'overview' | 'billing' | 'fee-groups' | 'payment-plans' | 'wallets';

export default function AdminFinance() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab') as AdminFinanceTab | null;
  const activeTab: AdminFinanceTab =
    tabParam && ['overview', 'billing', 'fee-groups', 'payment-plans', 'wallets'].includes(tabParam)
      ? tabParam
      : 'overview';

  const handleTabChange = (tab: AdminFinanceTab) => {
    setSearchParams({ tab });
  };

  return (
    <div className="portal-container" style={{ padding: '16px 0', maxWidth: '1400px', margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
      {/* Top Header */}
      <div className="portal-page-header" style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 'clamp(1.25rem, 4vw, 1.6rem)', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 10, margin: 0 }}>
          <i className="fas fa-receipt" style={{ color: 'var(--school-primary, #0284c7)' }} />
          Financial Administration & Billing
        </h1>
        <p style={{ color: '#64748b', fontSize: '0.95rem', marginTop: 4 }}>
          Comprehensive oversight of institutional fees, billing statements, student payment plans, and tuckshop POS sales.
        </p>
      </div>

      {/* Level 1 Navigation Tabs */}
      <div
        className="portal-tabs" style={{ display: 'flex', gap: 8, borderBottom: '2px solid #e2e8f0', marginBottom: 24, background: '#fff', padding: '8px 12px 0 12px', borderRadius: '8px 8px 0 0', overflowX: 'auto', WebkitOverflowScrolling: 'touch', flexWrap: 'nowrap' }}
      >
        <button
          type="button"
          onClick={() => handleTabChange('overview')}
          style={{
            padding: '10px 14px', border: 'none', background: 'none', cursor: 'pointer', fontWeight: activeTab === 'overview' ? 700 : 500, color: activeTab === 'overview' ? '#0284c7' : '#64748b', borderBottom: activeTab === 'overview' ? '3px solid #0284c7' : '3px solid transparent', marginBottom: '-2px', fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: 8, whiteSpace: 'nowrap', flexShrink: 0
          }}
        >
          <i className="fas fa-chart-pie" />
          Overview
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('billing')}
          style={{
            padding: '10px 14px', border: 'none', background: 'none', cursor: 'pointer', fontWeight: activeTab === 'billing' ? 700 : 500, color: activeTab === 'billing' ? '#0284c7' : '#64748b', borderBottom: activeTab === 'billing' ? '3px solid #0284c7' : '3px solid transparent', marginBottom: '-2px', fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: 8, whiteSpace: 'nowrap', flexShrink: 0
          }}
        >
          <i className="fas fa-file-invoice-dollar" />
          Billing & Invoices
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('fee-groups')}
          style={{
            padding: '10px 14px', border: 'none', background: 'none', cursor: 'pointer', fontWeight: activeTab === 'fee-groups' ? 700 : 500, color: activeTab === 'fee-groups' ? '#0284c7' : '#64748b', borderBottom: activeTab === 'fee-groups' ? '3px solid #0284c7' : '3px solid transparent', marginBottom: '-2px', fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: 8, whiteSpace: 'nowrap', flexShrink: 0
          }}
        >
          <i className="fas fa-layer-group" />
          Fee Groups &amp; Structure
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('payment-plans')}
          style={{
            padding: '10px 14px', border: 'none', background: 'none', cursor: 'pointer', fontWeight: activeTab === 'payment-plans' ? 700 : 500, color: activeTab === 'payment-plans' ? '#0284c7' : '#64748b', borderBottom: activeTab === 'payment-plans' ? '3px solid #0284c7' : '3px solid transparent', marginBottom: '-2px', fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: 8, whiteSpace: 'nowrap', flexShrink: 0
          }}
        >
          <i className="fas fa-calendar-check" />
          Payment Plans
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('wallets')}
          style={{
            padding: '10px 14px', border: 'none', background: 'none', cursor: 'pointer', fontWeight: activeTab === 'wallets' ? 700 : 500, color: activeTab === 'wallets' ? '#0284c7' : '#64748b', borderBottom: activeTab === 'wallets' ? '3px solid #0284c7' : '3px solid transparent', marginBottom: '-2px', fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: 8, whiteSpace: 'nowrap', flexShrink: 0
          }}
        >
          <i className="fas fa-cash-register" />
          Tuckshop & Canteen
        </button>
      </div>

      {/* Tab Panels */}
      <div>
        {activeTab === 'overview' && <AdminFees />}
        {activeTab === 'billing' && <AdminFinanceBilling />}
        {activeTab === 'fee-groups' && <FeeGroupsPage />}
        {activeTab === 'payment-plans' && <ManagePaymentPlans />}
        {activeTab === 'wallets' && <AdminFinanceWallets />}
      </div>
    </div>
  );
}
