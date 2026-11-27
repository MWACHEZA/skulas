import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../../lib/api';
import { formatCurrency } from '../../../utils/formatters';
import { SearchInput, ExportButton, SkeletonLoader, PaginatedTable } from '../../../components/shared';
import '../../../styles/portal.css';

type TuckshopAdminTab = 'sales' | 'inventory';

interface SaleRow {
  id?: string;
  student?: { user?: { name?: string }; studentId?: string };
  studentName?: string;
  itemNames?: string;
  quantity?: number;
  paymentMethod?: string;
  totalAmount?: number;
  amount?: number;
  createdAt?: string;
  soldAt?: string;
}

interface InventoryRow {
  id?: string;
  name?: string;
  category?: string;
  price?: number;
  stock?: number;
}

export default function FinanceWallets() {
  const [searchParams, setSearchParams] = useSearchParams();

  const subtabParam = searchParams.get('subtab') as TuckshopAdminTab | null;
  const tabParam = searchParams.get('tab');
  const activeTab: TuckshopAdminTab = (subtabParam && ['sales', 'inventory'].includes(subtabParam))
    ? subtabParam
    : (tabParam && ['sales', 'inventory'].includes(tabParam) ? (tabParam as TuckshopAdminTab) : 'sales');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);

  // Data states
  const [sales, setSales] = useState<SaleRow[]>([]);
  const [inventory, setInventory] = useState<InventoryRow[]>([]);

  const fetchTabData = useCallback(async () => {
    setLoading(true);
    try {
      if (activeTab === 'sales') {
        const { data } = await api.get('/api/tuckshop/sales');
        setSales(Array.isArray(data) ? data : data.sales || []);
      } else if (activeTab === 'inventory') {
        const { data } = await api.get('/api/tuckshop/items');
        setInventory(Array.isArray(data) ? data : data.items || []);
      }
    } catch (err) {
      console.error('Failed to load tuckshop domain data:', err);
      if (activeTab === 'sales') setSales([]);
      else setInventory([]);
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    fetchTabData();
  }, [fetchTabData]);

  const handleTabChange = (tab: TuckshopAdminTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', 'wallets');
    next.set('subtab', tab);
    setSearchParams(next);
  };

  const filteredSales = sales.filter((s: SaleRow) => {
    const term = searchTerm.toLowerCase();
    return (
      (s.student?.user?.name || s.studentName || '').toLowerCase().includes(term) ||
      (s.id || '').toLowerCase().includes(term) ||
      (s.itemNames || '').toLowerCase().includes(term) ||
      (s.paymentMethod || '').toLowerCase().includes(term)
    );
  });

  const filteredInventory = inventory.filter((item: InventoryRow) => {
    const term = searchTerm.toLowerCase();
    return (
      (item.name || '').toLowerCase().includes(term) ||
      (item.category || '').toLowerCase().includes(term)
    );
  });

  const exportData: Record<string, string | number>[] =
    activeTab === 'sales'
      ? filteredSales.map((s: SaleRow, idx: number) => ({
          receiptId: s.id?.slice(0, 8) || `SALE-${idx + 1}`,
          customer: s.student?.user?.name || s.studentName || 'Walk-in Student',
          items: s.itemNames || `${s.quantity || 1} items`,
          paymentMethod: s.paymentMethod || 'POS Card / Cash',
          amount: s.totalAmount || s.amount || 0,
          date: (s.soldAt || s.createdAt) ? new Date(s.soldAt || s.createdAt || '').toLocaleString() : 'Today'
        }))
      : filteredInventory.map((item: InventoryRow) => ({
          name: item.name || '',
          category: item.category || 'Snack',
          price: item.price || 0,
          stock: item.stock || 0,
          status: (item.stock || 0) <= 5 ? 'Critical Stock' : (item.stock || 0) <= 15 ? 'Low Stock' : 'Adequate'
        }));

  return (
    <>
      <div className="portal-page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <div>
          <h1 style={{ fontSize: 'clamp(1.2rem, 4vw, 1.5rem)', fontWeight: 800, margin: 0 }}>Tuckshop & Canteen POS (Card & Cash)</h1>
          <p style={{ margin: 0, color: '#64748b' }}>
            Consolidated daily canteen and tuckshop POS sales (Bank Card Swipe / Tap & Cash) and store snack inventory.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 8, borderBottom: '2px solid #e2e8f0', marginBottom: 20, overflowX: 'auto', WebkitOverflowScrolling: 'touch', flexWrap: 'nowrap' }}>
        {[
          { id: 'sales', label: 'Tuckshop & Canteen Sales', icon: 'fas fa-cash-register' },
          { id: 'inventory', label: 'Store & Snack Inventory', icon: 'fas fa-boxes' }
        ].map(t => (
          <button
            key={t.id}
            onClick={() => handleTabChange(t.id as TuckshopAdminTab)}
            style={{
              padding: '10px 14px', border: 'none', background: 'none', borderBottom: activeTab === t.id ? '3px solid #2563eb' : '3px solid transparent', color: activeTab === t.id ? '#2563eb' : '#64748b', fontWeight: activeTab === t.id ? 800 : 600, fontSize: '0.88rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, whiteSpace: 'nowrap', flexShrink: 0
            }}
          >
            <i className={t.icon}></i>
            {t.label}
          </button>
        ))}
      </div>

      {/* Search & Export Toolbar */}
      <div className="portal-card" style={{ padding: '14px 20px', marginBottom: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 min(100%, 240px)', minWidth: 0, maxWidth: 450 }}>
          <SearchInput
            value={searchTerm}
            onChange={setSearchTerm}
            placeholder={
              activeTab === 'sales'
                ? 'Search sales by customer, items, receipt ID...'
                : 'Search items by name, category...'
            }
          />
        </div>
        <ExportButton
          data={exportData}
          columns={
            activeTab === 'sales' ? [
              { header: 'Receipt ID', key: 'receiptId', width: 16 },
              { header: 'Student / Customer', key: 'customer', width: 25 },
              { header: 'Items Purchased', key: 'items', width: 28 },
              { header: 'Payment Mode', key: 'paymentMethod', width: 16 },
              { header: 'Amount ($)', key: 'amount', width: 14 },
              { header: 'Date & Time', key: 'date', width: 20 }
            ] : [
              { header: 'Item Name', key: 'name', width: 28 },
              { header: 'Category', key: 'category', width: 18 },
              { header: 'Selling Price ($)', key: 'price', width: 16 },
              { header: 'Stock on Hand', key: 'stock', width: 16 },
              { header: 'Stock Status', key: 'status', width: 16 }
            ]
          }
          filename={`tuckshop-${activeTab}-${new Date().toISOString().slice(0, 10)}`}
          title={`Tuckshop & Canteen: ${activeTab.toUpperCase()}`}
          subtitle={`Generated on ${new Date().toLocaleDateString()}`}
        />
      </div>

      {/* Content */}
      <div className="portal-card" style={{ padding: 0 }}>
        {loading ? (
          <div style={{ padding: '16px' }}>
            <SkeletonLoader type="table" rows={8} columns={6} />
          </div>
        ) : (
          <>
            {/* View 1: Sales */}
            {activeTab === 'sales' && (
              <div className="portal-card-body portal-card-body-flat" style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
                {filteredSales.length === 0 ? (
                  <div style={{ padding: 40, textAlign: 'center', color: '#64748b' }}>
                    No sales recorded for this period matching search.
                  </div>
                ) : (
                  <table className="portal-table" style={{ minWidth: 640 }}>
                    <thead>
                      <tr>
                        <th>Receipt ID</th>
                        <th>Student / Customer</th>
                        <th>Items Purchased</th>
                        <th>Payment Mode</th>
                        <th>Total Amount</th>
                        <th>Date & Time</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSales.map((s, idx) => (
                        <tr key={s.id || idx}>
                          <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{s.id?.slice(0, 8) || `SALE-${idx + 1}`}</td>
                          <td><strong>{s.student?.user?.name || s.studentName || 'Walk-in Student'}</strong></td>
                          <td>{s.itemNames || `${s.quantity || 1} items`}</td>
                          <td><span className="portal-badge info">{s.paymentMethod || 'POS Card / Cash'}</span></td>
                          <td style={{ fontWeight: 800, color: '#059669' }}>{formatCurrency(s.totalAmount || s.amount || 0)}</td>
                          <td style={{ color: '#64748b' }}>{(s.soldAt || s.createdAt) ? new Date(s.soldAt || s.createdAt || '').toLocaleString() : 'Today'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* View 2: Inventory */}
            {activeTab === 'inventory' && (
              <div className="portal-card-body portal-card-body-flat" style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
                {filteredInventory.length === 0 ? (
                  <div style={{ padding: 40, textAlign: 'center', color: '#64748b' }}>
                    No inventory items listed matching search.
                  </div>
                ) : (
                  <PaginatedTable className="portal-table" style={{ minWidth: 620 }}>
                    <thead>
                      <tr>
                        <th>Item Name</th>
                        <th>Category</th>
                        <th>Selling Price</th>
                        <th>Stock on Hand</th>
                        <th>Stock Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredInventory.map((item, idx) => (
                        <tr key={item.id || idx}>
                          <td style={{ fontWeight: 700 }}>{item.name}</td>
                          <td><span className="portal-badge neutral">{item.category || 'Snack'}</span></td>
                          <td style={{ fontWeight: 700 }}>{formatCurrency(item.price || 0)}</td>
                          <td style={{ fontWeight: 800 }}>{item.stock || 0}</td>
                          <td>
                            <span className={`portal-badge ${(item.stock || 0) <= 5 ? 'danger' : (item.stock || 0) <= 15 ? 'warning' : 'success'}`}>
                              {(item.stock || 0) <= 5 ? 'Critical Stock' : (item.stock || 0) <= 15 ? 'Low Stock' : 'Adequate'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </PaginatedTable>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
