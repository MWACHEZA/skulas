import React, { useState, useMemo } from "react";
import { PaginatedTable } from '../../../components/shared/Pagination';
import api from "../../../lib/api";
import { useToast } from "../../../context/ToastContext";
import { format } from "date-fns";
import { useAuth } from "../../../contexts/AuthContext";
import ManagementDetailPanel from "../../../components/shared/ManagementDetailPanel";
import AdminUserCreateModal from "../../../components/shared/AdminUserCreateModal";
import '../../../styles/portal.css';
import { useAccountingQuery, invalidateAllAccountingKeys } from "../../../hooks/useAccountingQuery";
import { EmptyState } from "../../../components/common/EmptyState";
import SkeletonLoader from "../../../components/shared/SkeletonLoader";

export interface UniformItem {
  id: string;
  name: string;
  orderPrice: number;
  sellingPrice: number;
  stockLevel: number;
  category?: string;
}

export interface SupplierMetadata {
  companyName?: string;
  location?: string;
  orgType?: string;
  businessOwnedBy?: string;
  prazRegistered?: string;
  prazNo?: string;
  prazReg?: string;
  regNo?: string;
  incorpYear?: string;
  category?: string;
  selectedCategories?: { code?: string; name?: string; section?: string }[];
  specialization?: string;
  taxNumber?: string;
  taxClearance?: string;
  taxExpiry?: string;
  prazExpiry?: string;
  nssaExpiry?: string;
  contactTitle?: string;
  contactFirstName?: string;
  contactMiddleName?: string;
  contactLastName?: string;
  contactGender?: string;
  contactPosition?: string;
  designation?: string;
  contactEmail?: string;
  mobileNumber?: string;
  country?: string;
  province?: string;
  city?: string;
  address?: string;
  landlineNumber?: string;
  landlineAreaCode?: string;
  landlineExtension?: string;
  faxNumber?: string;
  faxAreaCode?: string;
  faxExtension?: string;
  bankAccounts?: { accountType?: string; bankName?: string; bankBranch?: string; branchCode?: string; accountName?: string; accountNumber?: string }[];
  categoryPayment?: { currency?: string; amount?: number; disclaimerAccepted?: boolean };
  docs?: {
    membershipDocs?: string;
    profile?: string;
    cv?: string;
    supportingDoc?: string;
    taxClearance?: string;
    certIncorp?: string;
    prazCert?: string;
    nssaClearance?: string;
    vendorRegFile?: string;
  };
  [key: string]: unknown;
}

export interface Supplier {
  id: string;
  companyName: string;
  contactName?: string;
  phone?: string;
  name?: string;
  email?: string;
  globalId?: string;
  regNo?: string;
  incorpYear?: string;
  category?: string;
  specialization?: string;
  address?: string;
  taxClearance?: string;
  prazCert?: string;
  approvalStatus?: 'APPROVED' | 'PENDING' | 'REJECTED' | string;
  schoolSpecificId?: string;
  schoolSupplierId?: string;
  user?: {
    metadata?: SupplierMetadata;
  };
  metadata?: SupplierMetadata;
}

export interface StockOrder {
  id: string;
  orderDate: string;
  supplier?: Supplier | null;
  supplierId?: string | null;
  totalAmount: number;
  paymentMode?: string | null;
  reference?: string | null;
  items: { item?: UniformItem; quantity: number; unitPrice: number; itemId?: string }[];
}

export interface Sale {
  id: string;
  saleDate: string;
  studentId?: string | null;
  parentId?: string | null;
  student?: {
    name?: string;
    studentId?: string;
    user?: { firstName?: string; lastName?: string };
    class?: { name?: string };
  } | null;
  totalAmount: number;
  paymentMode?: string | null;
  reference?: string | null;
  items?: { item?: UniformItem; quantity: number; unitPrice: number; itemId?: string }[];
}

export interface SupplierPayment {
  id: string;
  supplierId: string;
  amount: number;
  date: string;
  paymentMode?: string | null;
  reference?: string | null;
  supplier?: { id: string; companyName: string } | null;
}

interface StudentOption {
  id: string;
  name?: string;
  studentId?: string;
  user?: { firstName?: string; lastName?: string };
  class?: { name?: string };
}

const ZIG_RATE = 26.5;

function formatUSD(val?: number | null): string {
  const safeVal = Number.isFinite(Number(val)) ? Number(val) : 0;
  return `$${safeVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatZiG(usdVal?: number | null): string {
  const safeVal = Number.isFinite(Number(usdVal)) ? Number(usdVal) : 0;
  return `ZiG ${(safeVal * ZIG_RATE).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function UniformsPage() {
  const { user, hasRole } = useAuth();
  const isBursarRole = user?.role === 'BURSAR' || (user?.secondaryRoles || []).includes('BURSAR');
  const [viewMode, setViewMode] = useState<'STORES_CLERK' | 'BURSAR'>(isBursarRole ? 'BURSAR' : 'STORES_CLERK');
  const [activeTab, setActiveTab] = useState<string>("items");

  const canManage = hasRole('BURSAR', 'SCHOOL_ADMIN', 'SUPER_ADMIN');
  const isSupplier = hasRole('SUPPLIER');
  const isParentOrStudent = hasRole('PARENT', 'STUDENT');

  const [showAddItemModal, setShowAddItemModal] = useState(false);
  const [showRestockModal, setShowRestockModal] = useState(false);
  const [showSalesModal, setShowSalesModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);

  // Queries with reactive caching
  const { data: items = [], isLoading: itemsLoading } = useAccountingQuery<UniformItem[]>({
    key: 'uniforms:items',
    fetcher: async () => {
      const res = await api.get('/api/uniforms/items');
      return Array.isArray(res.data) ? res.data : [];
    }
  });

  const { data: suppliers = [] } = useAccountingQuery<Supplier[]>({
    key: 'uniforms:suppliers',
    fetcher: async () => {
      const res = await api.get('/api/uniforms/suppliers');
      return Array.isArray(res.data) ? res.data : [];
    }
  });

  const { data: orders = [] } = useAccountingQuery<StockOrder[]>({
    key: 'uniforms:orders',
    fetcher: async () => {
      const res = await api.get('/api/uniforms/stock-orders');
      return Array.isArray(res.data) ? res.data : [];
    }
  });

  const { data: rawSales = [] } = useAccountingQuery<Sale[]>({
    key: 'uniforms:sales',
    fetcher: async () => {
      const res = await api.get('/api/uniforms/sales');
      return Array.isArray(res.data) ? res.data : [];
    }
  });

  const { data: supplierPayments = [] } = useAccountingQuery<SupplierPayment[]>({
    key: 'uniforms:supplier-payments',
    fetcher: async () => {
      const res = await api.get('/api/uniforms/supplier-payments');
      return Array.isArray(res.data) ? res.data : [];
    }
  });

  const sales = useMemo(() => {
    if (isParentOrStudent) {
      return rawSales.filter((s: Sale) => s.studentId === user?.id || s.parentId === user?.id);
    }
    return rawSales;
  }, [rawSales, isParentOrStudent, user]);

  const fetchData = () => invalidateAllAccountingKeys();

  // Metrics calculations
  const totalValuation = useMemo(() => {
    return items.reduce((sum, item) => sum + (item.stockLevel * (item.orderPrice || 0)), 0);
  }, [items]);

  const totalRevenue = useMemo(() => {
    return sales.reduce((sum, s) => sum + (s.totalAmount || 0), 0);
  }, [sales]);

  const supplierLiabilitySummary = useMemo(() => {
    const map = new Map<string, { gross: number; settled: number; supplierName: string }>();

    suppliers.forEach(s => {
      map.set(s.id, { gross: 0, settled: 0, supplierName: s.companyName });
    });

    orders.forEach(o => {
      const suppId = o.supplierId || o.supplier?.id;
      if (suppId) {
        const cur = map.get(suppId) || { gross: 0, settled: 0, supplierName: o.supplier?.companyName || 'Unknown Vendor' };
        cur.gross += o.totalAmount || 0;
        map.set(suppId, cur);
      }
    });

    supplierPayments.forEach(p => {
      if (p.supplierId) {
        const cur = map.get(p.supplierId) || { gross: 0, settled: 0, supplierName: p.supplier?.companyName || 'Unknown Vendor' };
        cur.settled += p.amount || 0;
        map.set(p.supplierId, cur);
      }
    });

    let totalGross = 0;
    let totalSettled = 0;
    map.forEach(val => {
      totalGross += val.gross;
      totalSettled += val.settled;
    });

    return {
      bySupplier: map,
      totalGross,
      totalSettled,
      totalOutstanding: Math.max(0, totalGross - totalSettled)
    };
  }, [suppliers, orders, supplierPayments]);

  const lowStockCount = useMemo(() => {
    return items.filter(i => i.stockLevel <= 5).length;
  }, [items]);

  // Tab configurations: adapted for Bursar, Stores Clerk, and Supplier users
  const tabs = useMemo(() => {
    if (isSupplier) {
      return [
        { id: "stock", label: "Incoming Deliveries & Stock", icon: "fa-truck-loading" },
        { id: "payments", label: "Supplier Payment Vouchers", icon: "fa-money-check-alt" },
        { id: "items", label: "Uniform Stock & Sizes", icon: "fa-tshirt" }
      ];
    }

    if (viewMode === 'BURSAR') {
      return [
        { id: "items", label: "Pricing & Catalog", icon: "fa-tshirt" },
        { id: "sales", label: "Sales Receipts & Billing", icon: "fa-shopping-cart" },
        { id: "suppliers", label: "Supplier Directory", icon: "fa-address-book" },
        { id: "payments", label: "Supplier Payment Vouchers", icon: "fa-money-check-alt" }
      ];
    } else {
      return [
        { id: "items", label: "Uniform Stock & Sizes", icon: "fa-tshirt" },
        { id: "stock", label: "Incoming Deliveries & Stock", icon: "fa-truck-loading" },
        { id: "sales", label: "Issue / Dispatch to Students", icon: "fa-shopping-cart" }
      ];
    }
  }, [isSupplier, viewMode]);

  // Derived current tab to avoid cascading re-renders during state synchronization
  const currentTab = useMemo(() => {
    const exists = tabs.some(t => t.id === activeTab);
    return exists ? activeTab : (tabs[0]?.id || 'items');
  }, [tabs, activeTab]);

  return (
    <div className="portal-container">
      {/* Header with View Toggle & Contextual Actions */}
      <div className="portal-page-header">
        <div className="header-content">
          <h1 style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: '1.75rem', fontWeight: 800, color: '#0f172a' }}>
            Uniforms Management
          </h1>
          <p style={{ color: '#64748b', fontSize: '0.9rem', marginTop: 4 }}>
            {canManage
              ? "Comprehensive oversight of institutional uniform inventory, procurement, and distribution."
              : isSupplier
              ? "Review institutional apparel purchase orders and settlement vouchers."
              : "View available uniforms and monitor your transaction history."}
          </p>
        </div>

        <div className="portal-header-actions-row" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          {canManage && !isSupplier && (
            <div style={{ display: 'flex', background: '#f1f5f9', borderRadius: 10, padding: 4, border: '1px solid #e2e8f0' }}>
              <button
                type="button"
                onClick={() => { setViewMode('STORES_CLERK'); setActiveTab('items'); }}
                style={{
                  padding: '7px 16px', borderRadius: 8, border: 'none', cursor: 'pointer',
                  fontWeight: viewMode === 'STORES_CLERK' ? 700 : 500,
                  fontSize: '0.85rem',
                  background: viewMode === 'STORES_CLERK' ? '#ffffff' : 'transparent',
                  color: viewMode === 'STORES_CLERK' ? '#0f172a' : '#64748b',
                  boxShadow: viewMode === 'STORES_CLERK' ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
                  transition: 'all 0.2s ease',
                  display: 'flex', alignItems: 'center', gap: 8
                }}
              >
                <i className="fas fa-boxes text-blue-600" /> Stores Clerk View
              </button>
              <button
                type="button"
                onClick={() => { setViewMode('BURSAR'); setActiveTab('items'); }}
                style={{
                  padding: '7px 16px', borderRadius: 8, border: 'none', cursor: 'pointer',
                  fontWeight: viewMode === 'BURSAR' ? 700 : 500,
                  fontSize: '0.85rem',
                  background: viewMode === 'BURSAR' ? '#ffffff' : 'transparent',
                  color: viewMode === 'BURSAR' ? '#0f172a' : '#64748b',
                  boxShadow: viewMode === 'BURSAR' ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
                  transition: 'all 0.2s ease',
                  display: 'flex', alignItems: 'center', gap: 8
                }}
              >
                <i className="fas fa-file-invoice-dollar text-emerald-600" /> Bursar & Revenue View
              </button>
            </div>
          )}

          <div
            style={{
              padding: '6px 14px',
              borderRadius: 8,
              fontSize: '0.78rem',
              fontWeight: 800,
              letterSpacing: '0.04em',
              background: isSupplier ? '#fef3c7' : viewMode === 'BURSAR' ? '#ecfdf5' : '#eff6ff',
              color: isSupplier ? '#b45309' : viewMode === 'BURSAR' ? '#065f46' : '#1e40af',
              border: isSupplier ? '1px solid #fde68a' : viewMode === 'BURSAR' ? '1px solid #a7f3d0' : '1px solid #bfdbfe',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            <i className={isSupplier ? "fas fa-truck" : viewMode === 'BURSAR' ? "fas fa-shield-alt" : "fas fa-dolly"} />
            {isSupplier ? 'SUPPLIER PORTAL' : viewMode === 'BURSAR' ? 'BURSAR REVENUE' : 'STORES CLERK'}
          </div>

          {canManage && currentTab === "items" && (
            <button
              onClick={() => setShowAddItemModal(true)}
              className="portal-btn-primary"
              style={{ padding: '9px 18px', fontSize: '0.88rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 8, borderRadius: 8 }}
            >
              <i className="fas fa-plus-circle" /> Catalog Item
            </button>
          )}

          {canManage && currentTab === "stock" && (
            <button
              onClick={() => setShowRestockModal(true)}
              className="portal-btn-primary"
              style={{ background: '#059669', borderColor: '#059669', padding: '9px 18px', fontSize: '0.88rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 8, borderRadius: 8 }}
            >
              <i className="fas fa-truck-loading" /> Authorize Restock
            </button>
          )}

          {canManage && currentTab === "sales" && (
            <button
              onClick={() => setShowSalesModal(true)}
              className="portal-btn-primary"
              style={{ background: '#0f172a', borderColor: '#0f172a', padding: '9px 18px', fontSize: '0.88rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 8, borderRadius: 8 }}
            >
              <i className="fas fa-cart-plus" /> Record Sale
            </button>
          )}

          {canManage && currentTab === "payments" && (
            <button
              onClick={() => setShowPaymentModal(true)}
              className="portal-btn-primary"
              style={{ background: '#059669', borderColor: '#059669', padding: '9px 18px', fontSize: '0.88rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 8, borderRadius: 8 }}
            >
              <i className="fas fa-money-check-alt" /> Settle Voucher
            </button>
          )}
        </div>
      </div>

      {/* KPI Financial & Store Overview Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 24 }}>
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 16, boxShadow: '0 1px 3px rgba(0,0,0,0.03)' }}>
          <div style={{ width: 48, height: 48, borderRadius: 10, background: '#eff6ff', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
            <i className="fas fa-tshirt" />
          </div>
          <div>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', color: '#64748b' }}>Apparel Matrix</div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a' }}>{items.length} Articles</div>
            <div style={{ fontSize: '0.75rem', color: '#2563eb', fontWeight: 600 }}>{items.reduce((s, i) => s + (i.stockLevel || 0), 0)} Total Units in Stock</div>
          </div>
        </div>

        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 16, boxShadow: '0 1px 3px rgba(0,0,0,0.03)' }}>
          <div style={{ width: 48, height: 48, borderRadius: 10, background: '#f0fdf4', color: '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
            <i className="fas fa-warehouse" />
          </div>
          <div>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', color: '#64748b' }}>Store Valuation (GL 1201)</div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a' }}>{formatUSD(totalValuation)}</div>
            <div style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: 600 }}>{formatZiG(totalValuation)}</div>
          </div>
        </div>

        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 16, boxShadow: '0 1px 3px rgba(0,0,0,0.03)' }}>
          <div style={{ width: 48, height: 48, borderRadius: 10, background: '#fef3c7', color: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
            <i className="fas fa-receipt" />
          </div>
          <div>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', color: '#64748b' }}>Total Sales (GL 4041)</div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a' }}>{formatUSD(totalRevenue)}</div>
            <div style={{ fontSize: '0.75rem', color: '#d97706', fontWeight: 600 }}>{sales.length} Completed Distributions</div>
          </div>
        </div>

        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 16, boxShadow: '0 1px 3px rgba(0,0,0,0.03)' }}>
          <div style={{
            width: 48, height: 48, borderRadius: 10,
            background: viewMode === 'BURSAR' ? (supplierLiabilitySummary.totalOutstanding > 0 ? '#fef2f2' : '#f0fdf4') : (lowStockCount > 0 ? '#fffbeb' : '#f0fdf4'),
            color: viewMode === 'BURSAR' ? (supplierLiabilitySummary.totalOutstanding > 0 ? '#dc2626' : '#16a34a') : (lowStockCount > 0 ? '#d97706' : '#16a34a'),
            display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem'
          }}>
            <i className={viewMode === 'BURSAR' ? "fas fa-file-invoice-dollar" : "fas fa-bell"} />
          </div>
          <div>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', color: '#64748b' }}>
              {viewMode === 'BURSAR' ? 'Vendor Liabilities (GL 2010)' : 'Stock Health'}
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a' }}>
              {viewMode === 'BURSAR' ? formatUSD(supplierLiabilitySummary.totalOutstanding) : `${lowStockCount} Low / Out`}
            </div>
            <div style={{
              fontSize: '0.75rem',
              fontWeight: 600,
              color: viewMode === 'BURSAR' ? (supplierLiabilitySummary.totalOutstanding > 0 ? '#dc2626' : '#16a34a') : (lowStockCount > 0 ? '#d97706' : '#16a34a')
            }}>
              {viewMode === 'BURSAR' ? `${suppliers.length} Registered Suppliers` : 'Reorder threshold <= 5'}
            </div>
          </div>
        </div>
      </div>

      {/* Modern Tab Bar */}
      <div className="portal-tabs-bar-container" style={{ marginBottom: 20 }}>
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`portal-btn-${currentTab === tab.id ? 'primary' : 'ghost'} portal-tab-btn-pill`}
            style={{
              padding: '9px 20px',
              fontWeight: currentTab === tab.id ? 700 : 500,
              fontSize: '0.88rem'
            }}
          >
            <i className={`fas ${tab.icon} mr-2`} />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Content Area */}
      {itemsLoading ? (
        <div style={{ padding: '24px', background: '#fff', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
          <SkeletonLoader type="table" rows={8} columns={5} />
        </div>
      ) : (
        <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
          {currentTab === "items" && (
            <ItemsTab
              items={items}
              onUpdate={fetchData}
              canManage={canManage}
              showModal={showAddItemModal}
              setShowModal={setShowAddItemModal}
            />
          )}

          {currentTab === "sales" && (
            <SalesTab
              items={items}
              sales={sales}
              onUpdate={fetchData}
              canManage={canManage}
              showModal={showSalesModal}
              setShowModal={setShowSalesModal}
            />
          )}

          {currentTab === "suppliers" && (
            <SuppliersTab
              suppliers={suppliers}
              onUpdate={fetchData}
              canManage={canManage}
            />
          )}

          {currentTab === "payments" && (
            <PaymentsTab
              suppliers={suppliers}
              orders={orders}
              payments={supplierPayments}
              canManage={canManage}
              onUpdate={fetchData}
              showModal={showPaymentModal}
              setShowModal={setShowPaymentModal}
            />
          )}

          {currentTab === "stock" && (
            <StockTab
              items={items}
              suppliers={suppliers}
              orders={orders}
              onUpdate={fetchData}
              canManage={canManage}
              showModal={showRestockModal}
              setShowModal={setShowRestockModal}
            />
          )}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
// TAB 1: PRICING & CATALOG / UNIFORM STOCK & SIZES (Screenshot 1)
// ═══════════════════════════════════════════════════════════════════

interface ItemsTabProps {
  items: UniformItem[];
  onUpdate: () => void;
  canManage: boolean;
  showModal: boolean;
  setShowModal: (show: boolean) => void;
}

const ItemsTab: React.FC<ItemsTabProps> = ({ items, onUpdate, canManage, showModal, setShowModal }) => {
  const [formData, setFormData] = useState({ name: '', orderPrice: '', sellingPrice: '', initialStock: '0', category: 'General Uniform' });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'ALL' | 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK'>('ALL');
  const { showToast } = useToast();

  const handleEdit = (item: UniformItem) => {
    setFormData({
      name: item.name,
      orderPrice: item.orderPrice.toString(),
      sellingPrice: item.sellingPrice.toString(),
      initialStock: item.stockLevel.toString(),
      category: item.category || 'General Uniform'
    });
    setEditingId(item.id);
    setShowModal(true);
  };

  const handleDelete = async (id: string) => {
    if (!canManage) return;
    if (!window.confirm("Are you sure you want to delete this uniform item from the catalog?")) return;
    try {
      await api.delete(`/api/uniforms/items/${id}`);
      showToast("Item deleted successfully", "success");
      onUpdate();
    } catch {
      showToast("Failed to delete item", "error");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    try {
      const payload = {
        name: formData.name.trim(),
        orderPrice: parseFloat(formData.orderPrice) || 0,
        sellingPrice: parseFloat(formData.sellingPrice) || 0,
        stockLevel: parseInt(formData.initialStock) || 0
      };

      if (editingId) {
        await api.patch(`/api/uniforms/items/${editingId}`, payload);
        showToast("Inventory item updated successfully", "success");
      } else {
        await api.post("/api/uniforms/items", payload);
        showToast("Inventory item cataloged and archived into GL system", "success");
      }
      setFormData({ name: '', orderPrice: '', sellingPrice: '', initialStock: '0', category: 'General Uniform' });
      setEditingId(null);
      setShowModal(false);
      onUpdate();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { error?: string } } };
      showToast(error.response?.data?.error || "Failed to save uniform item", "error");
    }
  };

  const filteredItems = useMemo(() => {
    return items.filter(item => {
      const matchesSearch = !search ||
        item.name.toLowerCase().includes(search.toLowerCase()) ||
        item.id.toLowerCase().includes(search.toLowerCase());

      if (!matchesSearch) return false;

      if (stockFilter === 'IN_STOCK') return item.stockLevel > 0;
      if (stockFilter === 'LOW_STOCK') return item.stockLevel > 0 && item.stockLevel <= 5;
      if (stockFilter === 'OUT_OF_STOCK') return item.stockLevel <= 0;
      return true;
    });
  }, [items, search, stockFilter]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Table Card matching Screenshot 1 */}
      <div className="management-table-card" style={{ background: '#ffffff', borderRadius: 14, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#0f172a' }}>Uniform Inventory Matrix</h3>
            <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#64748b' }}>Real-time oversight of institutional apparel stock levels.</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span
              style={{
                background: '#eff6ff',
                color: '#1d4ed8',
                border: '1px solid #bfdbfe',
                padding: '4px 12px',
                borderRadius: 6,
                fontWeight: 800,
                fontSize: '0.78rem',
                letterSpacing: '0.04em'
              }}
            >
              {items.length} REGISTERED ARTICLES
            </span>
          </div>
        </div>

        {/* Search & Stock Filter Bar */}
        <div style={{ padding: '12px 24px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 260 }}>
            <i className="fas fa-search text-slate-400" />
            <input
              type="text"
              placeholder="Search by article name or SKU..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.85rem', width: '100%', maxWidth: 360 }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {(['ALL', 'IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK'] as const).map(f => (
              <button
                key={f}
                type="button"
                onClick={() => setStockFilter(f)}
                style={{
                  padding: '5px 12px',
                  borderRadius: 6,
                  border: stockFilter === f ? '1px solid #2563eb' : '1px solid #cbd5e1',
                  background: stockFilter === f ? '#eff6ff' : '#ffffff',
                  color: stockFilter === f ? '#1d4ed8' : '#64748b',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                {f === 'ALL' ? 'All' : f === 'IN_STOCK' ? 'In Stock' : f === 'LOW_STOCK' ? 'Low Stock' : 'Out of Stock'}
              </button>
            ))}
          </div>
        </div>

        <div className="table-responsive">
          <table className="management-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '0.82rem', fontWeight: 700 }}>
                <th style={{ padding: '14px 24px' }}>Inventory Item</th>
                {canManage && <th style={{ padding: '14px 16px' }}>Procurement Price</th>}
                <th style={{ padding: '14px 16px' }}>Standard Retail</th>
                <th style={{ padding: '14px 16px' }}>Availability</th>
                {canManage && <th style={{ padding: '14px 24px', textAlign: 'right' }}>Management</th>}
              </tr>
            </thead>
            <tbody>
              {filteredItems.length > 0 ? filteredItems.map(item => (
                <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '14px 24px' }}>
                    <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.92rem' }}>{item.name}</div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b', fontFamily: 'monospace', marginTop: 2 }}>
                      SKU: {item.id.slice(0, 8).toUpperCase()}
                    </div>
                  </td>
                  {canManage && (
                    <td style={{ padding: '14px 16px', fontWeight: 700, color: '#475569' }}>
                      {formatUSD(item.orderPrice)}
                    </td>
                  )}
                  <td style={{ padding: '14px 16px' }}>
                    <div style={{ fontWeight: 800, color: '#2563eb', fontSize: '0.92rem' }}>{formatUSD(item.sellingPrice)}</div>
                    <div style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: 700, marginTop: 2 }}>
                      {formatZiG(item.sellingPrice)}
                    </div>
                  </td>
                  <td style={{ padding: '14px 16px' }}>
                    {item.stockLevel > 0 ? (
                      <span
                        style={{
                          padding: '4px 10px',
                          borderRadius: 9999,
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          background: item.stockLevel <= 5 ? '#fef3c7' : '#ecfdf5',
                          color: item.stockLevel <= 5 ? '#b45309' : '#047857',
                          border: item.stockLevel <= 5 ? '1px solid #fde68a' : '1px solid #a7f3d0',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6
                        }}
                      >
                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: item.stockLevel <= 5 ? '#f59e0b' : '#10b981' }} />
                        {item.stockLevel} In Stock
                      </span>
                    ) : (
                      <span
                        style={{
                          padding: '4px 10px',
                          borderRadius: 9999,
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          background: '#fef2f2',
                          color: '#b91c1c',
                          border: '1px solid #fecaca',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6
                        }}
                      >
                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#ef4444' }} />
                        Out of Stock
                      </span>
                    )}
                  </td>
                  {canManage && (
                    <td style={{ padding: '14px 24px', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <button
                          className="portal-btn-ghost"
                          title="Edit Item"
                          onClick={() => handleEdit(item)}
                          style={{ width: 32, height: 32, padding: 0, borderRadius: 6, color: '#2563eb' }}
                        >
                          <i className="fas fa-pencil-alt" />
                        </button>
                        <button
                          className="portal-btn-ghost"
                          title="Delete Item"
                          onClick={() => handleDelete(item.id)}
                          style={{ width: 32, height: 32, padding: 0, borderRadius: 6, color: '#dc2626' }}
                        >
                          <i className="fas fa-trash" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              )) : (
                <tr>
                  <td colSpan={canManage ? 5 : 3} style={{ padding: '40px 24px', textAlign: 'center' }}>
                    <EmptyState
                      icon="fas fa-tshirt"
                      title={search ? "No Matching Uniform Items" : "No Uniform Items Cataloged Yet"}
                      description={search ? "Try adjusting your search criteria." : "Catalog school blazers, shirts, ties, and skirts to begin tracking stock and revenue."}
                      actionLabel={canManage && !search ? "Catalog New Item" : undefined}
                      onAction={canManage && !search ? () => setShowModal(true) : undefined}
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Catalog / Update Item Modal */}
      {showModal && (
        <div className="portal-modal-overlay">
          <div className="portal-modal-card animate-in zoom-in duration-200" style={{ maxWidth: 540, width: '100%', borderRadius: 16 }}>
            <div className="portal-modal-header" style={{ padding: '20px 28px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#0f172a' }}>
                  {editingId ? 'Update Apparel Item' : 'Catalog New Apparel Item'}
                </h3>
                <p style={{ margin: '4px 0 0 0', fontSize: '0.82rem', color: '#64748b' }}>
                  {editingId ? 'Modify apparel specifications and standard retail price.' : 'Register a new institutional apparel article into the store registry.'}
                </p>
              </div>
              <button
                title="Close"
                onClick={() => { setShowModal(false); setEditingId(null); setFormData({ name: '', orderPrice: '', sellingPrice: '', initialStock: '0', category: 'General Uniform' }); }}
                className="portal-btn-ghost"
                style={{ fontSize: '1.1rem', color: '#64748b' }}
              >
                <i className="fas fa-times" />
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div style={{ padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="form-group">
                  <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.82rem', color: '#334155' }}>
                    Canonical Item Name *
                  </label>
                  <input
                    type="text"
                    required
                    className="portal-input"
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. Lobengula Primary Pleated Skirt / Khaki Shorts"
                    style={{ height: 44, borderRadius: 8, fontSize: '0.9rem' }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                  <div className="form-group">
                    <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.82rem', color: '#334155' }}>
                      Procurement Cost ($ USD) *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      className="portal-input"
                      value={formData.orderPrice}
                      onChange={e => setFormData({ ...formData, orderPrice: e.target.value })}
                      placeholder="9.00"
                      style={{ height: 44, borderRadius: 8, fontSize: '0.9rem' }}
                    />
                  </div>

                  <div className="form-group">
                    <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.82rem', color: '#334155' }}>
                      Standard Retail Price ($ USD) *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      className="portal-input"
                      value={formData.sellingPrice}
                      onChange={e => setFormData({ ...formData, sellingPrice: e.target.value })}
                      placeholder="14.00"
                      style={{ height: 44, borderRadius: 8, fontSize: '0.9rem' }}
                    />
                    {parseFloat(formData.sellingPrice) > 0 && (
                      <div style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: 700, marginTop: 4 }}>
                        ZiG equivalent: {formatZiG(parseFloat(formData.sellingPrice))}
                      </div>
                    )}
                  </div>
                </div>

                {!editingId && (
                  <div className="form-group">
                    <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.82rem', color: '#334155' }}>
                      Initial Stock Level (Units in Store)
                    </label>
                    <input
                      type="number"
                      min="0"
                      className="portal-input"
                      value={formData.initialStock}
                      onChange={e => setFormData({ ...formData, initialStock: e.target.value })}
                      placeholder="0"
                      style={{ height: 44, borderRadius: 8, fontSize: '0.9rem' }}
                    />
                    <small style={{ color: '#64748b', fontSize: '0.75rem', marginTop: 3 }}>
                      Initial stock auto-creates a beginning inventory journal in GL 1201.
                    </small>
                  </div>
                )}
              </div>

              <div style={{ padding: '16px 28px', borderTop: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', justifyContent: 'flex-end', gap: 10, borderRadius: '0 0 16px 16px' }}>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="portal-btn-secondary"
                  style={{ padding: '8px 18px', fontSize: '0.85rem' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="portal-btn-primary"
                  style={{ padding: '8px 22px', fontSize: '0.85rem', fontWeight: 700 }}
                >
                  {editingId ? 'Save Changes' : 'Catalog Article'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════
// TAB 2: SALES RECEIPTS & BILLING (Screenshot 2)
// ═══════════════════════════════════════════════════════════════════

interface SalesTabProps {
  items: UniformItem[];
  sales: Sale[];
  onUpdate: () => void;
  canManage: boolean;
  showModal: boolean;
  setShowModal: (show: boolean) => void;
}

const SalesTab: React.FC<SalesTabProps> = ({ items, sales, onUpdate, canManage, showModal, setShowModal }) => {
  const [studentId, setStudentId] = useState('');
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [selectedItems, setSelectedItems] = useState<{ itemId: string; quantity: number; unitPrice: number }[]>([]);
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'BANK' | 'ECOCASH' | 'WALLET' | 'INVOICE'>('CASH');
  const [reference, setReference] = useState('');
  const [search, setSearch] = useState('');
  const [selectedSaleForReceipt, setSelectedSaleForReceipt] = useState<Sale | null>(null);
  const { showToast } = useToast();

  const fetchStudents = async () => {
    try {
      setLoadingStudents(true);
      const res = await api.get('/api/students?limit=150');
      setStudents(res.data?.students || []);
    } catch {
      // ignore
    } finally {
      setLoadingStudents(false);
    }
  };

  const handleOpenSaleModal = () => {
    setShowModal(true);
    fetchStudents();
  };

  const handleSaveSale = async () => {
    if (!canManage || selectedItems.length === 0) return;

    // Check stock availability
    for (const line of selectedItems) {
      const match = items.find(i => i.id === line.itemId);
      if (match && match.stockLevel < line.quantity) {
        showToast(`Insufficient stock for "${match.name}". In stock: ${match.stockLevel}, requested: ${line.quantity}`, 'error');
        return;
      }
    }

    try {
      const res = await api.post("/api/uniforms/sales", {
        studentId: studentId || null,
        saleDate: new Date().toISOString(),
        items: selectedItems,
        paymentMode,
        reference: reference.trim() || undefined
      });

      showToast("Distribution record secured & double-entry GL updated", "success");
      setStudentId('');
      setSelectedItems([]);
      setReference('');
      setShowModal(false);
      onUpdate();

      // Open receipt viewer
      if (res.data) {
        setSelectedSaleForReceipt(res.data);
      }
    } catch (err: unknown) {
      const error = err as { response?: { data?: { error?: string } } };
      showToast(error.response?.data?.error || "Failed to secure distribution record", "error");
    }
  };

  const filteredSales = useMemo(() => {
    return sales.filter(s => {
      if (!search) return true;
      const q = search.toLowerCase();
      const studentName = (s.student?.name || `${s.student?.user?.firstName || ''} ${s.student?.user?.lastName || ''}`).toLowerCase();
      const idMatch = s.id.toLowerCase().includes(q);
      const refMatch = (s.reference || '').toLowerCase().includes(q);
      return studentName.includes(q) || idMatch || refMatch;
    });
  }, [sales, search]);

  const totalSaleAmount = useMemo(() => {
    return selectedItems.reduce((acc, curr) => acc + (curr.quantity * curr.unitPrice), 0);
  }, [selectedItems]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Table Card matching Screenshot 2 */}
      <div className="management-table-card" style={{ background: '#ffffff', borderRadius: 14, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#0f172a' }}>Institutional Distribution Ledger</h3>
            <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#64748b' }}>Comprehensive audit of uniform sales and distributions.</p>
          </div>
          <span
            style={{
              background: '#fef3c7',
              color: '#b45309',
              border: '1px solid #fde68a',
              padding: '4px 12px',
              borderRadius: 6,
              fontWeight: 800,
              fontSize: '0.78rem',
              letterSpacing: '0.04em'
            }}
          >
            {sales.length} COMPLETED TRANSACTIONS
          </span>
        </div>

        {/* Filter Bar */}
        <div style={{ padding: '12px 24px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 12 }}>
          <i className="fas fa-search text-slate-400" />
          <input
            type="text"
            placeholder="Search by student name, receipt ID, or reference..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.85rem', width: 340 }}
          />
        </div>

        <div className="table-responsive">
          <table className="management-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '0.82rem', fontWeight: 700 }}>
                <th style={{ padding: '14px 24px' }}>Temporal Log</th>
                <th style={{ padding: '14px 16px' }}>Beneficiary Entity</th>
                <th style={{ padding: '14px 16px' }}>Transaction Volume</th>
                <th style={{ padding: '14px 16px' }}>Payment Mode</th>
                <th style={{ padding: '14px 24px', textAlign: 'right' }}>Settlement Total</th>
              </tr>
            </thead>
            <tbody>
              {filteredSales.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: '60px 24px', textAlign: 'center' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                      <i className="fas fa-shopping-cart" style={{ fontSize: '2.5rem', color: '#cbd5e1' }} />
                      <p style={{ margin: 0, fontWeight: 700, color: '#64748b', fontSize: '1rem' }}>No distribution records identified</p>
                      <p style={{ margin: 0, fontSize: '0.85rem', color: '#94a3b8' }}>Uniform sales, billing receipts, and student distributions will appear here.</p>
                      {canManage && (
                        <button
                          onClick={handleOpenSaleModal}
                          className="portal-btn-primary"
                          style={{ marginTop: 12, padding: '8px 18px', fontSize: '0.85rem', fontWeight: 700 }}
                        >
                          <i className="fas fa-cart-plus mr-2" /> Record Distribution Sale
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredSales.map(sale => {
                  const studentName = sale.student?.name ||
                    (sale.student?.user ? `${sale.student.user.firstName || ''} ${sale.student.user.lastName || ''}`.trim() : null) ||
                    'Walk-in Beneficiary';

                  return (
                    <tr key={sale.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '14px 24px' }}>
                        <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.88rem' }}>
                          {format(new Date(sale.saleDate), 'dd MMM yyyy')}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b', fontFamily: 'monospace', marginTop: 2 }}>
                          ID: {sale.id.slice(0, 8).toUpperCase()}
                        </div>
                      </td>
                      <td style={{ padding: '14px 16px' }}>
                        <div style={{ fontWeight: 700, color: '#1e293b', fontSize: '0.88rem' }}>{studentName}</div>
                        {sale.student?.class?.name && (
                          <div style={{ fontSize: '0.75rem', color: '#2563eb' }}>{sale.student.class.name}</div>
                        )}
                      </td>
                      <td style={{ padding: '14px 16px', color: '#475569', fontSize: '0.85rem', fontWeight: 600 }}>
                        {sale.items && sale.items.length > 0 ? (
                          `${sale.items.reduce((s, it) => s + it.quantity, 0)} item(s)`
                        ) : (
                          'Processed Order'
                        )}
                      </td>
                      <td style={{ padding: '14px 16px' }}>
                        <span
                          style={{
                            padding: '3px 8px',
                            borderRadius: 4,
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            background: '#f1f5f9',
                            color: '#334155'
                          }}
                        >
                          {sale.paymentMode || 'CASH'}
                        </span>
                      </td>
                      <td style={{ padding: '14px 24px', textAlign: 'right' }}>
                        <div style={{ fontWeight: 800, color: '#2563eb', fontSize: '0.95rem' }}>
                          {formatUSD(sale.totalAmount)}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: '#16a34a', fontWeight: 700 }}>
                          {formatZiG(sale.totalAmount)}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Sale Modal */}
      {showModal && (
        <div className="portal-modal-overlay">
          <div className="portal-modal-card animate-in zoom-in duration-200" style={{ maxWidth: 720, width: '100%', borderRadius: 16 }}>
            <div className="portal-modal-header" style={{ padding: '20px 28px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#0f172a' }}>Record Uniform Distribution</h3>
                <p style={{ margin: '4px 0 0 0', fontSize: '0.82rem', color: '#64748b' }}>
                  Log and authorize the distribution of apparel articles with automatic GL posting.
                </p>
              </div>
              <button
                title="Close"
                onClick={() => setShowModal(false)}
                className="portal-btn-ghost"
                style={{ fontSize: '1.1rem', color: '#64748b' }}
              >
                <i className="fas fa-times" />
              </button>
            </div>

            <div style={{ padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div className="form-group">
                  <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.82rem', color: '#334155' }}>
                    Beneficiary Student User
                  </label>
                  <select
                    value={studentId}
                    onChange={e => setStudentId(e.target.value)}
                    className="portal-input"
                    style={{ height: 44, borderRadius: 8, fontSize: '0.88rem' }}
                  >
                    <option value="">-- General / Walk-in Cash Buyer --</option>
                    {loadingStudents ? (
                      <option disabled>Loading students...</option>
                    ) : (
                      students.map(s => (
                        <option key={s.id} value={s.id}>
                          {s.name || `${s.user?.firstName || ''} ${s.user?.lastName || ''}`} ({s.studentId || s.id.slice(0, 6)}) {s.class?.name ? `— ${s.class.name}` : ''}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="form-group">
                  <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.82rem', color: '#334155' }}>
                    Add Article to Cart
                  </label>
                  <select
                    className="portal-input"
                    defaultValue=""
                    onChange={e => {
                      const item = items.find(i => i.id === e.target.value);
                      if (item) {
                        const existing = selectedItems.find(si => si.itemId === item.id);
                        if (existing) {
                          setSelectedItems(selectedItems.map(si => si.itemId === item.id ? { ...si, quantity: si.quantity + 1 } : si));
                        } else {
                          setSelectedItems([...selectedItems, { itemId: item.id, quantity: 1, unitPrice: item.sellingPrice }]);
                        }
                      }
                      e.target.value = "";
                    }}
                    style={{ height: 44, borderRadius: 8, fontSize: '0.88rem' }}
                  >
                    <option value="" disabled>-- Select Catalog Article --</option>
                    {items.map(i => (
                      <option key={i.id} value={i.id} disabled={i.stockLevel <= 0}>
                        {i.name} ({formatUSD(i.sellingPrice)} — {i.stockLevel > 0 ? `${i.stockLevel} in stock` : 'Out of stock'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Items in Cart Table */}
              {selectedItems.length > 0 ? (
                <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                    <thead>
                      <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', textAlign: 'left' }}>
                        <th style={{ padding: '10px 16px' }}>Inventory Item</th>
                        <th style={{ padding: '10px 12px', textAlign: 'center', width: 100 }}>Quantity</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right' }}>Unit Retail</th>
                        <th style={{ padding: '10px 16px', textAlign: 'right' }}>Total</th>
                        <th style={{ padding: '10px 12px', textAlign: 'center', width: 40 }} />
                      </tr>
                    </thead>
                    <tbody>
                      {selectedItems.map((si, idx) => {
                        const item = items.find(i => i.id === si.itemId);
                        const isStockLow = item && item.stockLevel < si.quantity;

                        return (
                          <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9', background: isStockLow ? '#fef2f2' : 'transparent' }}>
                            <td style={{ padding: '10px 16px' }}>
                              <div style={{ fontWeight: 700, color: '#0f172a' }}>{item?.name || 'Unknown Article'}</div>
                              <div style={{ fontSize: '0.72rem', color: isStockLow ? '#dc2626' : '#64748b' }}>
                                Available: {item?.stockLevel ?? 0} units
                              </div>
                            </td>
                            <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                              <input
                                type="number"
                                min="1"
                                max={item?.stockLevel || 999}
                                value={si.quantity}
                                onChange={e => {
                                  const val = parseInt(e.target.value) || 1;
                                  const updated = [...selectedItems];
                                  updated[idx].quantity = val;
                                  setSelectedItems(updated);
                                }}
                                style={{ width: 64, padding: '4px 8px', borderRadius: 6, border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 700 }}
                              />
                            </td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, color: '#475569' }}>
                              {formatUSD(si.unitPrice)}
                            </td>
                            <td style={{ padding: '10px 16px', textAlign: 'right', fontWeight: 800, color: '#2563eb' }}>
                              {formatUSD(si.quantity * si.unitPrice)}
                            </td>
                            <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                              <button
                                type="button"
                                onClick={() => setSelectedItems(selectedItems.filter((_, i) => i !== idx))}
                                style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: 4 }}
                              >
                                <i className="fas fa-trash-alt" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot style={{ background: '#f8fafc', borderTop: '2px solid #e2e8f0' }}>
                      <tr>
                        <td colSpan={3} style={{ padding: '12px 16px', fontWeight: 800, color: '#0f172a' }}>
                          TRANSACTION SETTLEMENT TOTAL:
                        </td>
                        <td style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 900, fontSize: '1.05rem', color: '#2563eb' }}>
                          <div>{formatUSD(totalSaleAmount)}</div>
                          <div style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: 700 }}>{formatZiG(totalSaleAmount)}</div>
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              ) : (
                <div style={{ border: '2px dashed #cbd5e1', borderRadius: 12, padding: 32, textAlign: 'center', color: '#64748b' }}>
                  <i className="fas fa-cart-plus" style={{ fontSize: '2rem', color: '#cbd5e1', marginBottom: 8 }} />
                  <p style={{ margin: 0, fontWeight: 700 }}>Cart is currently empty</p>
                  <p style={{ margin: '4px 0 0 0', fontSize: '0.82rem' }}>Select articles from the dropdown above to add them to this sale.</p>
                </div>
              )}

              {/* Payment Method & General Ledger Integration */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div className="form-group">
                  <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.82rem', color: '#334155' }}>
                    Payment Account Mode *
                  </label>
                  <select
                    value={paymentMode}
                    onChange={e => setPaymentMode(e.target.value as 'CASH' | 'BANK' | 'ECOCASH' | 'WALLET' | 'INVOICE')}
                    className="portal-input"
                    style={{ height: 44, borderRadius: 8, fontSize: '0.88rem' }}
                  >
                    <option value="CASH">Cash Till (GL 1024 - Uniform Cash)</option>
                    <option value="BANK">Bank Account / Swipe (GL 1010 - Main Operations)</option>
                    <option value="ECOCASH">Mobile Money / EcoCash (GL 1022 - Float)</option>
                    <option value="WALLET">Student Pocket Wallet (GL 2110 - Wallets)</option>
                    <option value="INVOICE">Charge to Student Bill (GL 1110 - AR)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.82rem', color: '#334155' }}>
                    Reference / Receipt Note
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. POS Receipt #9482 or Cash"
                    value={reference}
                    onChange={e => setReference(e.target.value)}
                    className="portal-input"
                    style={{ height: 44, borderRadius: 8, fontSize: '0.88rem' }}
                  />
                </div>
              </div>

              {/* Financial Auto-Posting Note */}
              <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 10, padding: '10px 16px', fontSize: '0.78rem', color: '#1e40af', display: 'flex', alignItems: 'center', gap: 10 }}>
                <i className="fas fa-balance-scale" style={{ fontSize: '1rem' }} />
                <span>
                  <strong>Financial System Sync:</strong> This transaction posts revenue to <strong>GL 4041 (Uniform Sales)</strong> and records COGS expense to <strong>GL 5081</strong> while relieving <strong>GL 1201 (Inventory)</strong>.
                </span>
              </div>
            </div>

            <div style={{ padding: '16px 28px', borderTop: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', justifyContent: 'flex-end', gap: 10, borderRadius: '0 0 16px 16px' }}>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="portal-btn-secondary"
                style={{ padding: '8px 18px', fontSize: '0.85rem' }}
              >
                Abort Transaction
              </button>
              <button
                type="button"
                onClick={handleSaveSale}
                disabled={selectedItems.length === 0}
                className="portal-btn-primary"
                style={{ padding: '8px 24px', fontSize: '0.85rem', fontWeight: 700, background: '#0f172a', borderColor: '#0f172a' }}
              >
                <i className="fas fa-check-circle mr-2" /> Authorize Distribution
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sale Receipt Preview Modal */}
      {selectedSaleForReceipt && (
        <div className="portal-modal-overlay">
          <div className="portal-modal-card animate-in zoom-in duration-200" style={{ maxWidth: 500, width: '100%', borderRadius: 16 }}>
            <div style={{ padding: 24, textAlign: 'center', borderBottom: '1px dashed #cbd5e1' }}>
              <div style={{ width: 48, height: 48, borderRadius: '50%', background: '#ecfdf5', color: '#059669', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.5rem', marginBottom: 12 }}>
                <i className="fas fa-check" />
              </div>
              <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>Distribution Receipt</h3>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.8rem', color: '#64748b' }}>Lobengula Primary School — Apparel Operations</p>
              <div style={{ marginTop: 12, fontSize: '0.75rem', fontFamily: 'monospace', color: '#475569' }}>
                Receipt No: #{selectedSaleForReceipt.id.slice(0, 8).toUpperCase()} | {format(new Date(selectedSaleForReceipt.saleDate), 'dd MMM yyyy, HH:mm')}
              </div>
            </div>

            <div style={{ padding: '20px 24px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16, fontSize: '0.85rem' }}>
                <span style={{ color: '#64748b' }}>Beneficiary:</span>
                <strong style={{ color: '#0f172a' }}>
                  {selectedSaleForReceipt.student?.name || 'Walk-in Beneficiary'}
                </strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16, fontSize: '0.85rem' }}>
                <span style={{ color: '#64748b' }}>Payment Mode:</span>
                <span style={{ fontWeight: 700, color: '#059669' }}>{selectedSaleForReceipt.paymentMode || 'CASH'}</span>
              </div>

              <div style={{ borderTop: '1px solid #e2e8f0', borderBottom: '1px solid #e2e8f0', padding: '12px 0', marginBottom: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.1rem', fontWeight: 800, color: '#0f172a' }}>
                  <span>Total Settled:</span>
                  <span>{formatUSD(selectedSaleForReceipt.totalAmount)}</span>
                </div>
                <div style={{ textAlign: 'right', fontSize: '0.8rem', color: '#16a34a', fontWeight: 700, marginTop: 2 }}>
                  {formatZiG(selectedSaleForReceipt.totalAmount)}
                </div>
              </div>

              <p style={{ margin: 0, fontSize: '0.75rem', color: '#94a3b8', textAlign: 'center' }}>
                Double-entry transaction posted to general ledger. Thank you!
              </p>
            </div>

            <div style={{ padding: '16px 24px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', borderRadius: '0 0 16px 16px' }}>
              <button
                type="button"
                onClick={() => window.print()}
                className="portal-btn-secondary"
                style={{ padding: '8px 16px', fontSize: '0.85rem' }}
              >
                <i className="fas fa-print mr-2" /> Print Receipt
              </button>
              <button
                type="button"
                onClick={() => setSelectedSaleForReceipt(null)}
                className="portal-btn-primary"
                style={{ padding: '8px 20px', fontSize: '0.85rem' }}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════
// TAB 3: SUPPLIER DIRECTORY (UNIFIED WITH SUPPLIER MANAGEMENT & PROCUREMENT)
// ═══════════════════════════════════════════════════════════════════

const INITIAL_VENDOR_FORM = {
  companyName: '',
  contactName: '',
  designation: '',
  email: '',
  phone: '',
  regNo: '',
  incorpYear: String(new Date().getFullYear()),
  category: 'Uniforms & Apparel',
  specialization: '',
  itemsSupplied: '',
  address: '',
  bankName: '',
  branchCode: '',
  accountNumber: '',
  prazNo: '',
  prazExpiry: '',
  taxNumber: '',
  taxExpiry: '',
  nssaExpiry: ''
};

export const SuppliersTab: React.FC<{ suppliers: Supplier[]; onUpdate: () => void; canManage: boolean }> = ({ suppliers, onUpdate, canManage }) => {
  const [formData, setFormData] = useState({ ...INITIAL_VENDOR_FORM });
  const [docs, setDocs] = useState<Record<string, string>>({});
  const [showFullForm, setShowFullForm] = useState(true);
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [selectedSupplierForDetail, setSelectedSupplierForDetail] = useState<Supplier | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<Supplier | null>(null);
  const [editForm, setEditForm] = useState({ ...INITIAL_VENDOR_FORM });
  const [savingEdit, setSavingEdit] = useState(false);
  const [search, setSearch] = useState('');
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const { showToast } = useToast();

  const handleDocUpload = (e: React.ChangeEvent<HTMLInputElement>, docKey: string) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      showToast('Document size exceeds 15MB limit', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setDocs(prev => ({ ...prev, [docKey]: String(reader.result || '') }));
      showToast(`${docKey.replace(/([A-Z])/g, ' $1').trim()} attached`, 'success');
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!canManage) return;
    if (!formData.companyName.trim()) {
      showToast('Company / Enterprise Name is required', 'error');
      return;
    }
    if (!formData.contactName.trim()) {
      showToast('Liaison / Contact Person Name is required', 'error');
      return;
    }
    if (!formData.phone.trim()) {
      showToast('Phone / Communication Channel is required', 'error');
      return;
    }

    try {
      setSubmitting(true);
      await api.post("/api/uniforms/suppliers", {
        ...formData,
        docs
      });
      showToast("Supplier vendor cataloged with full enterprise, banking & compliance profile", "success");
      setFormData({ ...INITIAL_VENDOR_FORM });
      setDocs({});
      onUpdate();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { error?: string } } };
      showToast(error.response?.data?.error || "Failed to catalog institutional vendor", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproveSupplier = async (supplierId: string) => {
    if (!canManage) return;
    try {
      setApprovingId(supplierId);
      await api.patch(`/api/uniforms/suppliers/${supplierId}/approve`);
      showToast("Vendor verified & approved for institutional orders and settlements", "success");
      if (selectedSupplierForDetail && selectedSupplierForDetail.id === supplierId) {
        setSelectedSupplierForDetail({ ...selectedSupplierForDetail, approvalStatus: 'APPROVED' });
      }
      onUpdate();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { error?: string } } };
      showToast(error.response?.data?.error || "Failed to approve supplier", "error");
    } finally {
      setApprovingId(null);
    }
  };

  const openEditModal = (supp: Supplier) => {
    const meta = (supp.metadata || supp.user?.metadata || {}) as Record<string, string | number | undefined>;
    setEditingVendor(supp);
    setEditForm({
      companyName: supp.companyName || String(meta.companyName || ''),
      contactName: supp.contactName || String(meta.contactName || supp.name || ''),
      designation: String(meta.designation || meta.contactPosition || ''),
      email: supp.email || String(meta.contactEmail || ''),
      phone: supp.phone || String(meta.mobileNumber || ''),
      regNo: supp.regNo || String(meta.regNo || ''),
      incorpYear: supp.incorpYear || String(meta.incorpYear || new Date().getFullYear()),
      category: supp.category || String(meta.category || 'Uniforms & Apparel'),
      specialization: supp.specialization || String(meta.specialization || ''),
      itemsSupplied: String(meta.itemsSupplied || ''),
      address: supp.address || String(meta.address || ''),
      bankName: String(meta.bankName || ''),
      branchCode: String(meta.branchCode || ''),
      accountNumber: String(meta.accountNumber || ''),
      prazNo: supp.prazCert || String(meta.prazNo || meta.prazReg || ''),
      prazExpiry: String(meta.prazExpiry || ''),
      taxNumber: supp.taxClearance || String(meta.taxNumber || ''),
      taxExpiry: String(meta.taxExpiry || ''),
      nssaExpiry: String(meta.nssaExpiry || '')
    });
  };

  const handleSaveEdit = async () => {
    if (!editingVendor) return;
    try {
      setSavingEdit(true);
      await api.patch(`/api/uniforms/suppliers/${editingVendor.id}`, editForm);
      showToast('Supplier vendor profile updated successfully', 'success');
      setEditingVendor(null);
      onUpdate();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { error?: string } } };
      showToast(error.response?.data?.error || 'Failed to update vendor profile', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const openProfileDetail = (supp: Supplier) => {
    const meta = (supp.metadata || supp.user?.metadata || {}) as SupplierMetadata;
    const normalized: Supplier = {
      ...supp,
      name: supp.contactName || supp.name,
      email: supp.email || String(meta.contactEmail || ''),
      phone: supp.phone || String(meta.mobileNumber || ''),
      regNo: supp.regNo || String(meta.regNo || ''),
      incorpYear: supp.incorpYear || String(meta.incorpYear || ''),
      category: supp.category || String(meta.category || 'Uniforms & Apparel'),
      specialization: supp.specialization || String(meta.specialization || ''),
      address: supp.address || String(meta.address || ''),
      taxClearance: supp.taxClearance || String(meta.taxNumber || ''),
      prazCert: supp.prazCert || String(meta.prazNo || meta.prazReg || ''),
      metadata: {
        ...meta,
        companyName: supp.companyName,
        regNo: supp.regNo || meta.regNo,
        incorpYear: supp.incorpYear || meta.incorpYear,
        category: supp.category || meta.category || 'Uniforms & Apparel',
        specialization: supp.specialization || meta.specialization,
        address: supp.address || meta.address,
        taxNumber: supp.taxClearance || meta.taxNumber,
        prazNo: supp.prazCert || meta.prazNo || meta.prazReg
      }
    };
    setSelectedSupplierForDetail(normalized);
    setIsDetailOpen(true);
  };

  const filteredSuppliers = useMemo(() => {
    return suppliers.filter(s => {
      if (!search) return true;
      const q = search.toLowerCase();
      return (s.companyName || '').toLowerCase().includes(q) ||
        (s.contactName || '').toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q) ||
        (s.email || '').toLowerCase().includes(q) ||
        (s.category || '').toLowerCase().includes(q) ||
        (s.regNo || '').toLowerCase().includes(q);
    });
  }, [suppliers, search]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Unified Supplier / Vendor Registration Card */}
      {canManage && (
        <div style={{ background: '#ffffff', borderRadius: 14, border: '1px solid #e2e8f0', padding: 24, boxShadow: '0 1px 3px rgba(0,0,0,0.02)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 20, paddingBottom: 16, borderBottom: '1px solid #f1f5f9' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 10 }}>
                <span role="img" aria-label="truck">🚚</span> Vendor Registry &amp; Supplier Onboarding
              </h3>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.84rem', color: '#64748b' }}>
                Cataloging a vendor registers a complete institutional Supplier record (Enterprise Profile, Banking &amp; Settlement, and PRAZ / ZIMRA Tax Compliance).
              </p>
            </div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <button
                type="button"
                onClick={() => setShowFullForm(prev => !prev)}
                className="portal-btn-secondary"
                style={{ padding: '8px 14px', fontSize: '0.82rem', fontWeight: 700, borderRadius: 8 }}
              >
                <i className={`fas ${showFullForm ? 'fa-chevron-up' : 'fa-chevron-down'} mr-1`} />
                {showFullForm ? 'Collapse Form' : 'Expand Supplier Form'}
              </button>
              <button
                type="button"
                onClick={() => setIsAdminModalOpen(true)}
                className="portal-btn-primary"
                style={{ padding: '8px 16px', fontSize: '0.82rem', fontWeight: 800, borderRadius: 8, background: '#2563eb', borderColor: '#2563eb', display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <i className="fas fa-truck-loading" /> Open Full Supplier Wizard
              </button>
            </div>
          </div>

          {showFullForm && (
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {/* 1. Enterprise & Liaison Profile */}
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 800, textTransform: 'uppercase', color: '#1e40af', letterSpacing: '0.05em', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <i className="fas fa-building" /> 1. Enterprise &amp; Liaison Profile
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.76rem', textTransform: 'uppercase', color: '#475569' }}>
                      Company / Enterprise Name *
                    </label>
                    <input
                      type="text"
                      value={formData.companyName}
                      onChange={e => setFormData({ ...formData, companyName: e.target.value })}
                      className="portal-input"
                      style={{ height: 42, borderRadius: 8, fontSize: '0.86rem' }}
                      placeholder="e.g. Apex Textiles Ltd"
                      required
                    />
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.76rem', textTransform: 'uppercase', color: '#475569' }}>
                      Liaison / Contact Person *
                    </label>
                    <input
                      type="text"
                      value={formData.contactName}
                      onChange={e => setFormData({ ...formData, contactName: e.target.value })}
                      className="portal-input"
                      style={{ height: 42, borderRadius: 8, fontSize: '0.86rem' }}
                      placeholder="e.g. Tendai Moyo"
                      required
                    />
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.76rem', textTransform: 'uppercase', color: '#475569' }}>
                      Contact Designation
                    </label>
                    <input
                      type="text"
                      value={formData.designation}
                      onChange={e => setFormData({ ...formData, designation: e.target.value })}
                      className="portal-input"
                      style={{ height: 42, borderRadius: 8, fontSize: '0.86rem' }}
                      placeholder="e.g. Sales Manager"
                    />
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.76rem', textTransform: 'uppercase', color: '#475569' }}>
                      Email Address *
                    </label>
                    <input
                      type="email"
                      value={formData.email}
                      onChange={e => setFormData({ ...formData, email: e.target.value })}
                      className="portal-input"
                      style={{ height: 42, borderRadius: 8, fontSize: '0.86rem' }}
                      placeholder="orders@apextextiles.co.zw"
                      required
                    />
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.76rem', textTransform: 'uppercase', color: '#475569' }}>
                      Communication Channel (Phone) *
                    </label>
                    <input
                      type="text"
                      value={formData.phone}
                      onChange={e => setFormData({ ...formData, phone: e.target.value })}
                      className="portal-input"
                      style={{ height: 42, borderRadius: 8, fontSize: '0.86rem' }}
                      placeholder="+263 77..."
                      required
                    />
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.76rem', textTransform: 'uppercase', color: '#475569' }}>
                      BP / Registration No *
                    </label>
                    <input
                      type="text"
                      value={formData.regNo}
                      onChange={e => setFormData({ ...formData, regNo: e.target.value })}
                      className="portal-input"
                      style={{ height: 42, borderRadius: 8, fontSize: '0.86rem' }}
                      placeholder="e.g. BP-20049182"
                      required
                    />
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.76rem', textTransform: 'uppercase', color: '#475569' }}>
                      Year of Incorporation *
                    </label>
                    <input
                      type="number"
                      value={formData.incorpYear}
                      onChange={e => setFormData({ ...formData, incorpYear: e.target.value })}
                      className="portal-input"
                      style={{ height: 42, borderRadius: 8, fontSize: '0.86rem' }}
                      placeholder="e.g. 2018"
                      required
                    />
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.76rem', textTransform: 'uppercase', color: '#475569' }}>
                      Business Category *
                    </label>
                    <select
                      value={formData.category}
                      onChange={e => setFormData({ ...formData, category: e.target.value })}
                      className="portal-input"
                      style={{ height: 42, borderRadius: 8, fontSize: '0.86rem' }}
                      required
                    >
                      <option value="Uniforms & Apparel">Uniforms &amp; Apparel</option>
                      <option value="Stationery & Printing">Stationery &amp; Printing</option>
                      <option value="ICT / Software">ICT / Software</option>
                      <option value="Transport & Logistics">Transport &amp; Logistics</option>
                      <option value="Building & Construction">Building &amp; Construction</option>
                      <option value="Food & Catering">Food &amp; Catering</option>
                      <option value="General Services">General Services</option>
                    </select>
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.76rem', textTransform: 'uppercase', color: '#475569' }}>
                      Primary Specialization
                    </label>
                    <input
                      type="text"
                      value={formData.specialization}
                      onChange={e => setFormData({ ...formData, specialization: e.target.value })}
                      className="portal-input"
                      style={{ height: 42, borderRadius: 8, fontSize: '0.86rem' }}
                      placeholder="e.g. School Blazers, Tracksuits & Sportswear"
                    />
                  </div>

                  <div className="form-group" style={{ margin: 0, gridColumn: 'span 2' }}>
                    <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.76rem', textTransform: 'uppercase', color: '#475569' }}>
                      Items Supplied &amp; Product Catalog
                    </label>
                    <input
                      type="text"
                      value={formData.itemsSupplied}
                      onChange={e => setFormData({ ...formData, itemsSupplied: e.target.value })}
                      className="portal-input"
                      style={{ height: 42, borderRadius: 8, fontSize: '0.86rem' }}
                      placeholder="e.g. Blazers, ties, white shirts, jerseys, hats, sports kits..."
                    />
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.76rem', textTransform: 'uppercase', color: '#475569' }}>
                      Physical Business Address *
                    </label>
                    <input
                      type="text"
                      value={formData.address}
                      onChange={e => setFormData({ ...formData, address: e.target.value })}
                      className="portal-input"
                      style={{ height: 42, borderRadius: 8, fontSize: '0.86rem' }}
                      placeholder="e.g. 42 Belmont Industrial Site, Bulawayo"
                      required
                    />
                  </div>
                </div>
              </div>

              {/* 2. Banking & Settlement Profile */}
              <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: 16 }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 800, textTransform: 'uppercase', color: '#059669', letterSpacing: '0.05em', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <i className="fas fa-university" /> 2. Banking &amp; Settlement Profile
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.76rem', textTransform: 'uppercase', color: '#475569' }}>
                      Bank Name
                    </label>
                    <input
                      type="text"
                      value={formData.bankName}
                      onChange={e => setFormData({ ...formData, bankName: e.target.value })}
                      className="portal-input"
                      style={{ height: 42, borderRadius: 8, fontSize: '0.86rem' }}
                      placeholder="e.g. Stanbic Bank / CBZ Bank"
                    />
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.76rem', textTransform: 'uppercase', color: '#475569' }}>
                      Branch &amp; Code
                    </label>
                    <input
                      type="text"
                      value={formData.branchCode}
                      onChange={e => setFormData({ ...formData, branchCode: e.target.value })}
                      className="portal-input"
                      style={{ height: 42, borderRadius: 8, fontSize: '0.86rem' }}
                      placeholder="e.g. Bulawayo Main — 03102"
                    />
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.76rem', textTransform: 'uppercase', color: '#475569' }}>
                      Account Number
                    </label>
                    <input
                      type="text"
                      value={formData.accountNumber}
                      onChange={e => setFormData({ ...formData, accountNumber: e.target.value })}
                      className="portal-input"
                      style={{ height: 42, borderRadius: 8, fontSize: '0.86rem' }}
                      placeholder="Corporate Account No."
                    />
                  </div>
                </div>
              </div>

              {/* 3. Compliance Documentation & Certificates */}
              <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: 16 }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 800, textTransform: 'uppercase', color: '#b45309', letterSpacing: '0.05em', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <i className="fas fa-file-shield" /> 3. Statutory Compliance (PRAZ, ZIMRA ITF263 &amp; NSSA)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 14 }}>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.76rem', textTransform: 'uppercase', color: '#475569' }}>
                      PRAZ Registration No *
                    </label>
                    <input
                      type="text"
                      value={formData.prazNo}
                      onChange={e => setFormData({ ...formData, prazNo: e.target.value })}
                      className="portal-input"
                      style={{ height: 42, borderRadius: 8, fontSize: '0.86rem' }}
                      placeholder="e.g. PRAZ-2026-9912"
                      required
                    />
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.76rem', textTransform: 'uppercase', color: '#475569' }}>
                      PRAZ Expiry Date *
                    </label>
                    <input
                      type="date"
                      value={formData.prazExpiry}
                      onChange={e => setFormData({ ...formData, prazExpiry: e.target.value })}
                      className="portal-input"
                      style={{ height: 42, borderRadius: 8, fontSize: '0.86rem' }}
                      required
                    />
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.76rem', textTransform: 'uppercase', color: '#475569' }}>
                      Tax Clearance (BP/ITF263) *
                    </label>
                    <input
                      type="text"
                      value={formData.taxNumber}
                      onChange={e => setFormData({ ...formData, taxNumber: e.target.value })}
                      className="portal-input"
                      style={{ height: 42, borderRadius: 8, fontSize: '0.86rem' }}
                      placeholder="e.g. ITF263-88210"
                      required
                    />
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.76rem', textTransform: 'uppercase', color: '#475569' }}>
                      Tax Clearance Expiry *
                    </label>
                    <input
                      type="date"
                      value={formData.taxExpiry}
                      onChange={e => setFormData({ ...formData, taxExpiry: e.target.value })}
                      className="portal-input"
                      style={{ height: 42, borderRadius: 8, fontSize: '0.86rem' }}
                      required
                    />
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.76rem', textTransform: 'uppercase', color: '#475569' }}>
                      NSSA Expiry Date
                    </label>
                    <input
                      type="date"
                      value={formData.nssaExpiry}
                      onChange={e => setFormData({ ...formData, nssaExpiry: e.target.value })}
                      className="portal-input"
                      style={{ height: 42, borderRadius: 8, fontSize: '0.86rem' }}
                    />
                  </div>
                </div>

                {/* Compliance Document Attachments */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginTop: 14 }}>
                  {[
                    { key: 'taxClearance', label: 'Tax Clearance (ITF263)' },
                    { key: 'prazCert', label: 'PRAZ Certificate' },
                    { key: 'certIncorp', label: 'Certificate of Incorporation' },
                    { key: 'nssaClearance', label: 'NSSA Clearance' }
                  ].map(docItem => (
                    <div
                      key={docItem.key}
                      style={{
                        border: `1px dashed ${docs[docItem.key] ? '#16a34a' : '#cbd5e1'}`,
                        background: docs[docItem.key] ? '#f0fdf4' : '#f8fafc',
                        borderRadius: 8,
                        padding: '8px 12px',
                        fontSize: '0.76rem'
                      }}
                    >
                      <div style={{ fontWeight: 700, color: docs[docItem.key] ? '#15803d' : '#475569', marginBottom: 4 }}>
                        {docs[docItem.key] ? `✅ ${docItem.label} Attached` : `📎 ${docItem.label}`}
                      </div>
                      <input
                        type="file"
                        accept=".pdf,image/*"
                        onChange={e => handleDocUpload(e, docItem.key)}
                        style={{ fontSize: '0.72rem', width: '100%' }}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, paddingTop: 8 }}>
                <button
                  type="button"
                  onClick={() => { setFormData({ ...INITIAL_VENDOR_FORM }); setDocs({}); }}
                  className="portal-btn-secondary"
                  style={{ height: 42, padding: '0 18px', borderRadius: 8, fontSize: '0.85rem', fontWeight: 700 }}
                >
                  Clear Fields
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="portal-btn-primary"
                  style={{ height: 42, padding: '0 24px', borderRadius: 8, fontSize: '0.86rem', fontWeight: 800, background: '#0f172a', borderColor: '#0f172a', display: 'inline-flex', alignItems: 'center', gap: 8 }}
                >
                  <i className={submitting ? "fas fa-spinner fa-spin" : "fas fa-user-plus"} />
                  {submitting ? 'Cataloging Supplier...' : 'Catalog Supplier Vendor'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Vendor Table */}
      <div className="management-table-card" style={{ background: '#ffffff', borderRadius: 14, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
        <div style={{ padding: '12px 24px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <i className="fas fa-search text-slate-400" />
            <input
              type="text"
              placeholder="Search vendor by company, liaison, BP/Reg No, category or phone..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.85rem', width: 340 }}
            />
          </div>
          <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#64748b' }}>
            {filteredSuppliers.length} Registered Supplier(s)
          </span>
        </div>

        <div className="table-responsive">
          <table className="management-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '0.8rem', fontWeight: 700 }}>
                <th style={{ padding: '14px 24px' }}>Vendor Entity &amp; Reg No</th>
                <th style={{ padding: '14px 16px' }}>Category &amp; Specialization</th>
                <th style={{ padding: '14px 16px' }}>Liaison Agent</th>
                <th style={{ padding: '14px 16px' }}>Direct Channel</th>
                <th style={{ padding: '14px 16px' }}>Compliance (PRAZ / Tax)</th>
                <th style={{ padding: '14px 16px' }}>Approval Status</th>
                <th style={{ padding: '14px 24px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredSuppliers.length > 0 ? filteredSuppliers.map((supp: Supplier) => {
                const isApproved = (supp.approvalStatus || 'APPROVED').toUpperCase() === 'APPROVED';
                const isPending = (supp.approvalStatus || '').toUpperCase() === 'PENDING';
                const meta = (supp.metadata || supp.user?.metadata || {}) as Record<string, string | number | undefined>;
                const regNo = supp.regNo || meta.regNo || '—';
                const category = supp.category || meta.category || 'Uniforms & Apparel';
                const spec = supp.specialization || meta.specialization || meta.itemsSupplied || '';
                const praz = supp.prazCert || meta.prazNo || meta.prazReg || '';
                const tax = supp.taxClearance || meta.taxNumber || '';

                return (
                  <tr key={supp.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '14px 24px' }}>
                      <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.92rem' }}>{supp.companyName}</div>
                      <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: 2, fontFamily: 'monospace' }}>
                        {supp.schoolSpecificId || `ID: ${supp.id.slice(0, 8).toUpperCase()}`} {regNo !== '—' ? `• BP: ${regNo}` : ''}
                      </div>
                    </td>
                    <td style={{ padding: '14px 16px' }}>
                      <span style={{ fontSize: '0.75rem', fontWeight: 700, background: '#eff6ff', color: '#1d4ed8', padding: '2px 8px', borderRadius: 6 }}>
                        {category}
                      </span>
                      {spec && (
                        <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 4, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={String(spec)}>
                          {String(spec)}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '14px 16px', fontWeight: 700, color: '#334155', fontSize: '0.86rem' }}>
                      <div>{supp.contactName || 'Primary liaison agent'}</div>
                      {meta.designation && (
                        <div style={{ fontSize: '0.73rem', color: '#64748b', fontWeight: 500 }}>{String(meta.designation)}</div>
                      )}
                    </td>
                    <td style={{ padding: '14px 16px', color: '#475569', fontSize: '0.84rem' }}>
                      <div>{supp.phone || '—'}</div>
                      {supp.email && <div style={{ fontSize: '0.74rem', color: '#0284c7' }}>{supp.email}</div>}
                    </td>
                    <td style={{ padding: '14px 16px', fontSize: '0.76rem' }}>
                      <div style={{ color: praz ? '#059669' : '#94a3b8', fontWeight: 700 }}>
                        PRAZ: {praz || 'Pending'}
                      </div>
                      <div style={{ color: tax ? '#0284c7' : '#94a3b8', fontWeight: 600, marginTop: 2 }}>
                        Tax: {tax || 'Pending'}
                      </div>
                    </td>
                    <td style={{ padding: '14px 16px' }}>
                      {isApproved ? (
                        <span
                          style={{
                            padding: '3px 10px',
                            borderRadius: 9999,
                            fontSize: '0.75rem',
                            fontWeight: 800,
                            background: '#ecfdf5',
                            color: '#065f46',
                            border: '1px solid #a7f3d0',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5
                          }}
                        >
                          <i className="fas fa-check-circle" style={{ fontSize: '0.7rem' }} />
                          APPROVED
                        </span>
                      ) : isPending ? (
                        <span
                          style={{
                            padding: '3px 10px',
                            borderRadius: 9999,
                            fontSize: '0.75rem',
                            fontWeight: 800,
                            background: '#fffbeb',
                            color: '#b45309',
                            border: '1px solid #fde68a',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5
                          }}
                        >
                          <i className="fas fa-clock" style={{ fontSize: '0.7rem' }} />
                          PENDING APPROVAL
                        </span>
                      ) : (
                        <span
                          style={{
                            padding: '3px 10px',
                            borderRadius: 9999,
                            fontSize: '0.75rem',
                            fontWeight: 800,
                            background: '#fef2f2',
                            color: '#991b1b',
                            border: '1px solid #fecaca',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5
                          }}
                        >
                          <i className="fas fa-ban" style={{ fontSize: '0.7rem' }} />
                          REJECTED
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '14px 24px', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {canManage && isPending && (
                          <button
                            className="portal-btn-primary"
                            title="Verify & Approve Vendor Connection"
                            onClick={() => handleApproveSupplier(supp.id)}
                            disabled={approvingId === supp.id}
                            style={{
                              padding: '5px 12px',
                              borderRadius: 6,
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              background: '#059669',
                              borderColor: '#059669',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4
                            }}
                          >
                            <i className="fas fa-user-check" />
                            {approvingId === supp.id ? 'Approving...' : 'Approve'}
                          </button>
                        )}
                        <button
                          className="portal-btn-ghost"
                          title="View Full Compliance Profile"
                          onClick={() => openProfileDetail(supp)}
                          style={{ width: 32, height: 32, padding: 0, borderRadius: 6, color: '#475569' }}
                        >
                          <i className="fas fa-eye" />
                        </button>
                        {canManage && (
                          <button
                            className="portal-btn-ghost"
                            title="Edit Supplier Vendor"
                            onClick={() => openEditModal(supp)}
                            style={{ width: 32, height: 32, padding: 0, borderRadius: 6, color: '#2563eb' }}
                          >
                            <i className="fas fa-pencil-alt" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              }) : (
                <tr>
                  <td colSpan={7} style={{ padding: '60px 24px', textAlign: 'center' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                      <i className="fas fa-id-badge" style={{ fontSize: '2.5rem', color: '#cbd5e1' }} />
                      <p style={{ margin: 0, fontWeight: 700, color: '#64748b', fontSize: '1rem' }}>Vendor registry is empty</p>
                      <p style={{ margin: 0, fontSize: '0.85rem', color: '#94a3b8' }}>Catalog apparel suppliers and vendors above to manage procurement contracts.</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Full Admin Supplier Creation Modal */}
      {isAdminModalOpen && (
        <AdminUserCreateModal
          isOpen={isAdminModalOpen}
          onClose={() => setIsAdminModalOpen(false)}
          onSuccess={() => {
            setIsAdminModalOpen(false);
            onUpdate();
          }}
          defaultRole="SUPPLIER"
        />
      )}

      {/* Edit Vendor Modal (Full Supplier Fields) */}
      {editingVendor && (
        <div className="portal-modal-overlay">
          <div className="portal-modal-card animate-in zoom-in duration-200" style={{ maxWidth: 680, width: '100%', borderRadius: 16, maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div className="portal-modal-header" style={{ padding: '20px 24px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>Edit Supplier Vendor Profile</h3>
              <button title="Close" onClick={() => setEditingVendor(null)} className="portal-btn-ghost">
                <i className="fas fa-times" />
              </button>
            </div>
            <div style={{ padding: 24, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 14 }}>
              <div className="form-group">
                <label className="portal-label">Company / Enterprise Name *</label>
                <input type="text" className="portal-input" value={editForm.companyName} onChange={e => setEditForm({ ...editForm, companyName: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="portal-label">Liaison / Contact Person *</label>
                <input type="text" className="portal-input" value={editForm.contactName} onChange={e => setEditForm({ ...editForm, contactName: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="portal-label">Contact Designation</label>
                <input type="text" className="portal-input" value={editForm.designation} onChange={e => setEditForm({ ...editForm, designation: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="portal-label">Email Address *</label>
                <input type="email" className="portal-input" value={editForm.email} onChange={e => setEditForm({ ...editForm, email: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="portal-label">Phone / Communication Channel *</label>
                <input type="text" className="portal-input" value={editForm.phone} onChange={e => setEditForm({ ...editForm, phone: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="portal-label">BP / Registration No</label>
                <input type="text" className="portal-input" value={editForm.regNo} onChange={e => setEditForm({ ...editForm, regNo: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="portal-label">Business Category</label>
                <select className="portal-input" value={editForm.category} onChange={e => setEditForm({ ...editForm, category: e.target.value })}>
                  <option value="Uniforms & Apparel">Uniforms &amp; Apparel</option>
                  <option value="Stationery & Printing">Stationery &amp; Printing</option>
                  <option value="ICT / Software">ICT / Software</option>
                  <option value="Transport & Logistics">Transport &amp; Logistics</option>
                  <option value="Building & Construction">Building &amp; Construction</option>
                  <option value="Food & Catering">Food &amp; Catering</option>
                  <option value="General Services">General Services</option>
                </select>
              </div>
              <div className="form-group">
                <label className="portal-label">Specialization</label>
                <input type="text" className="portal-input" value={editForm.specialization} onChange={e => setEditForm({ ...editForm, specialization: e.target.value })} />
              </div>
              <div className="form-group" style={{ gridColumn: 'span 2' }}>
                <label className="portal-label">Physical Business Address</label>
                <input type="text" className="portal-input" value={editForm.address} onChange={e => setEditForm({ ...editForm, address: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="portal-label">Bank Name</label>
                <input type="text" className="portal-input" value={editForm.bankName} onChange={e => setEditForm({ ...editForm, bankName: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="portal-label">Account Number</label>
                <input type="text" className="portal-input" value={editForm.accountNumber} onChange={e => setEditForm({ ...editForm, accountNumber: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="portal-label">PRAZ Registration No</label>
                <input type="text" className="portal-input" value={editForm.prazNo} onChange={e => setEditForm({ ...editForm, prazNo: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="portal-label">Tax Clearance (BP / ITF263)</label>
                <input type="text" className="portal-input" value={editForm.taxNumber} onChange={e => setEditForm({ ...editForm, taxNumber: e.target.value })} />
              </div>
            </div>
            <div style={{ padding: '16px 24px', borderTop: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button className="portal-btn-secondary" onClick={() => setEditingVendor(null)}>Cancel</button>
              <button
                className="portal-btn-primary"
                disabled={savingEdit}
                onClick={handleSaveEdit}
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Compliance / Profile Detail Drawer */}
      {selectedSupplierForDetail && (
        <ManagementDetailPanel
          isOpen={isDetailOpen}
          onClose={() => setIsDetailOpen(false)}
          title={selectedSupplierForDetail.metadata?.companyName || selectedSupplierForDetail.companyName || 'Vendor'}
          subTitle={`Local ID: ${selectedSupplierForDetail.schoolSpecificId || selectedSupplierForDetail.id.slice(0, 8).toUpperCase()} | Global: ${selectedSupplierForDetail.globalId || 'SUP-GLB'}`}
          role="Supplier"
          avatarText={(selectedSupplierForDetail.metadata?.companyName || selectedSupplierForDetail.companyName || 'V').charAt(0)}
          onEdit={() => { setIsDetailOpen(false); openEditModal(selectedSupplierForDetail); }}
          sections={[
            {
              title: "Enterprise & Business Profile",
              fields: [
                { label: "Company Name", value: selectedSupplierForDetail.companyName },
                { label: "Approval Status", value: selectedSupplierForDetail.approvalStatus || 'APPROVED' },
                { label: "Institutional Code", value: selectedSupplierForDetail.schoolSpecificId || 'N/A' },
                { label: "BP / Registration No", value: selectedSupplierForDetail.regNo || String(selectedSupplierForDetail.metadata?.regNo || 'N/A') },
                { label: "Year of Incorporation", value: selectedSupplierForDetail.incorpYear || String(selectedSupplierForDetail.metadata?.incorpYear || 'N/A') },
                { label: "Business Category", value: selectedSupplierForDetail.category || String(selectedSupplierForDetail.metadata?.category || 'Uniforms & Apparel') },
                { label: "Specialization", value: selectedSupplierForDetail.specialization || String(selectedSupplierForDetail.metadata?.specialization || 'N/A') },
                { label: "Items Supplied", value: String(selectedSupplierForDetail.metadata?.itemsSupplied || 'N/A') },
                { label: "Physical Address", value: selectedSupplierForDetail.address || String(selectedSupplierForDetail.metadata?.address || 'N/A') }
              ]
            },
            {
              title: "Liaison & Banking Settlement",
              fields: [
                { label: "Liaison Agent", value: selectedSupplierForDetail.contactName || 'Primary Contact' },
                { label: "Designation", value: String(selectedSupplierForDetail.metadata?.designation || 'N/A') },
                { label: "Phone", value: selectedSupplierForDetail.phone || 'N/A' },
                { label: "Email", value: selectedSupplierForDetail.email || 'N/A' },
                { label: "Bank Name", value: String(selectedSupplierForDetail.metadata?.bankName || 'N/A') },
                { label: "Branch & Code", value: String(selectedSupplierForDetail.metadata?.branchCode || 'N/A') },
                { label: "Account Number", value: String(selectedSupplierForDetail.metadata?.accountNumber || 'N/A') }
              ]
            },
            {
              title: "Statutory Compliance (PRAZ / ZIMRA / NSSA)",
              fields: [
                { label: "PRAZ Registration No", value: selectedSupplierForDetail.prazCert || String(selectedSupplierForDetail.metadata?.prazNo || 'Pending') },
                { label: "PRAZ Expiry Date", value: String(selectedSupplierForDetail.metadata?.prazExpiry || 'N/A') },
                { label: "Tax Clearance (BP/ITF263)", value: selectedSupplierForDetail.taxClearance || String(selectedSupplierForDetail.metadata?.taxNumber || 'Pending') },
                { label: "Tax Clearance Expiry", value: String(selectedSupplierForDetail.metadata?.taxExpiry || 'N/A') },
                { label: "NSSA Expiry Date", value: String(selectedSupplierForDetail.metadata?.nssaExpiry || 'N/A') }
              ]
            }
          ]}
        />
      )}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════
// TAB 4: SUPPLIER PAYMENT VOUCHERS (Screenshot 4)
// ═══════════════════════════════════════════════════════════════════

interface PaymentsTabProps {
  suppliers: Supplier[];
  orders: StockOrder[];
  payments: SupplierPayment[];
  canManage: boolean;
  onUpdate: () => void;
  showModal: boolean;
  setShowModal: (show: boolean) => void;
}

const PaymentsTab: React.FC<PaymentsTabProps> = ({
  suppliers,
  orders,
  payments,
  canManage,
  onUpdate,
  showModal,
  setShowModal
}) => {
  const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(null);
  const [amount, setAmount] = useState<string>('');
  const [paymentAccountCode, setPaymentAccountCode] = useState<string>('1010');
  const [paymentMode, setPaymentMode] = useState<string>('BANK_TRANSFER');
  const [reference, setReference] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const { showToast } = useToast();

  // Compute live liabilities per supplier
  const supplierRows = useMemo(() => {
    return suppliers.map(supp => {
      const suppOrders = orders.filter(o => o.supplierId === supp.id || o.supplier?.id === supp.id);
      const grossLiabilities = suppOrders.reduce((acc, curr) => acc + (curr.totalAmount || 0), 0);

      const suppPayments = payments.filter(p => p.supplierId === supp.id);
      const settledAmounts = suppPayments.reduce((acc, curr) => acc + (curr.amount || 0), 0);

      const outstandingBalance = Math.max(0, grossLiabilities - settledAmounts);

      return {
        supplier: supp,
        grossLiabilities,
        settledAmounts,
        outstandingBalance
      };
    });
  }, [suppliers, orders, payments]);

  const activeLiabilities = useMemo(() => {
    return supplierRows.filter(r => r.grossLiabilities > 0 || r.settledAmounts > 0);
  }, [supplierRows]);

  const handleInitiateSettlement = (supp: Supplier, outstanding: number) => {
    setSelectedSupplier(supp);
    setAmount(outstanding > 0 ? outstanding.toFixed(2) : '');
    setReference(`PV-${Date.now().toString().slice(-6)}`);
    setShowModal(true);
  };

  const handleSettle = async () => {
    if (!selectedSupplier) return;
    const parsedAmount = parseFloat(amount);
    if (!parsedAmount || parsedAmount <= 0) {
      showToast('Please enter a valid settlement amount', 'error');
      return;
    }

    try {
      setSubmitting(true);
      await api.post('/api/uniforms/supplier-payments', {
        supplierId: selectedSupplier.id,
        amount: parsedAmount,
        paymentMode,
        reference: reference.trim() || undefined
      });

      showToast(`Settlement voucher authorized & recorded in General Ledger (DR 2010 / CR ${paymentAccountCode})`, 'success');
      setShowModal(false);
      setSelectedSupplier(null);
      setAmount('');
      setReference('');
      onUpdate();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { error?: string } } };
      showToast(error.response?.data?.error || 'Failed to post settlement', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Title Card matching Screenshot 4 */}
      <div style={{ background: '#ffffff', borderRadius: 14, border: '1px solid #e2e8f0', padding: '24px 28px', boxShadow: '0 1px 3px rgba(0,0,0,0.02)' }}>
        <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 10 }}>
          <span role="img" aria-label="settlements">💵</span> Financial Settlements
        </h3>
        <p style={{ margin: '8px 0 0 0', fontSize: '0.88rem', color: '#64748b' }}>
          Monitor vendor procurement balances and settle outstanding financial obligations into the general ledger.
        </p>
      </div>

      {/* Liabilities Table matching Screenshot 4 */}
      <div className="management-table-card" style={{ background: '#ffffff', borderRadius: 14, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
        <div className="table-responsive">
          <PaginatedTable className="management-table">
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '0.82rem', fontWeight: 700 }}>
                <th style={{ padding: '14px 24px' }}>Vendor Entity</th>
                <th style={{ padding: '14px 16px' }}>Gross Liabilities</th>
                <th style={{ padding: '14px 16px' }}>Settled Amounts</th>
                <th style={{ padding: '14px 16px' }}>Outstanding Balance</th>
                {canManage && <th style={{ padding: '14px 24px', textAlign: 'right' }}>Settle Liability</th>}
              </tr>
            </thead>
            <tbody>
              {activeLiabilities.length > 0 ? (
                activeLiabilities.map(row => (
                  <tr key={row.supplier.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '14px 24px' }}>
                      <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.92rem' }}>{row.supplier.companyName}</div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 2 }}>
                        {row.supplier.contactName || 'Apparel Vendor'}
                      </div>
                    </td>
                    <td style={{ padding: '14px 16px', fontWeight: 800, color: '#0f172a', fontSize: '0.92rem' }}>
                      {formatUSD(row.grossLiabilities)}
                    </td>
                    <td style={{ padding: '14px 16px', fontWeight: 800, color: '#16a34a', fontSize: '0.92rem' }}>
                      {formatUSD(row.settledAmounts)}
                    </td>
                    <td style={{ padding: '14px 16px' }}>
                      <div style={{ fontWeight: 900, color: row.outstandingBalance > 0 ? '#dc2626' : '#16a34a', fontSize: '0.95rem' }}>
                        {formatUSD(row.outstandingBalance)}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>
                        {formatZiG(row.outstandingBalance)}
                      </div>
                    </td>
                    {canManage && (
                      <td style={{ padding: '14px 24px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <button
                            className="portal-btn-primary"
                            onClick={() => handleInitiateSettlement(row.supplier, row.outstandingBalance)}
                            disabled={row.outstandingBalance <= 0}
                            style={{
                              padding: '6px 14px',
                              borderRadius: 6,
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              background: row.outstandingBalance > 0 ? '#059669' : '#cbd5e1',
                              borderColor: row.outstandingBalance > 0 ? '#059669' : '#cbd5e1'
                            }}
                          >
                            <i className="fas fa-plus mr-1" /> Settle
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} style={{ padding: '60px 24px', textAlign: 'center' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                      <div style={{ fontSize: '2.5rem', color: '#cbd5e1', fontWeight: 800 }}>$=</div>
                      <p style={{ margin: 0, fontWeight: 700, color: '#64748b', fontSize: '1rem' }}>No active vendor liabilities detected</p>
                      <p style={{ margin: 0, fontSize: '0.85rem', color: '#94a3b8' }}>Procurement deliveries and restock orders with outstanding vendor balances will appear here.</p>
                      {canManage && suppliers.length > 0 && (
                        <button
                          onClick={() => {
                            setSelectedSupplier(suppliers[0]);
                            setAmount('');
                            setReference(`PV-${Date.now().toString().slice(-6)}`);
                            setShowModal(true);
                          }}
                          className="portal-btn-primary"
                          style={{ marginTop: 12, padding: '8px 18px', fontSize: '0.85rem', fontWeight: 700, background: '#059669', borderColor: '#059669' }}
                        >
                          <i className="fas fa-money-check-alt mr-2" /> Disburse Vendor Payment
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </PaginatedTable>
        </div>
      </div>

      {/* Settle Liability Modal */}
      {showModal && (
        <div className="portal-modal-overlay">
          <div className="portal-modal-card animate-in zoom-in duration-200" style={{ maxWidth: 520, width: '100%', borderRadius: 16 }}>
            <div className="portal-modal-header" style={{ padding: '20px 28px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#0f172a' }}>Initiate Vendor Settlement</h3>
                <p style={{ margin: '4px 0 0 0', fontSize: '0.82rem', color: '#64748b' }}>Post payment voucher against Trade Creditors (GL 2010).</p>
              </div>
              <button
                title="Close"
                onClick={() => setShowModal(false)}
                className="portal-btn-ghost"
                style={{ fontSize: '1.1rem', color: '#64748b' }}
              >
                <i className="fas fa-times" />
              </button>
            </div>

            <div style={{ padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="form-group">
                <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.82rem', color: '#334155' }}>
                  Target Vendor Entity *
                </label>
                <select
                  value={selectedSupplier?.id || ''}
                  onChange={e => {
                    const match = suppliers.find(s => s.id === e.target.value);
                    if (match) setSelectedSupplier(match);
                  }}
                  className="portal-input"
                  style={{ height: 44, borderRadius: 8, fontSize: '0.88rem' }}
                >
                  <option value="" disabled>-- Select Vendor Entity --</option>
                  {suppliers.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.companyName} {s.approvalStatus ? `[${s.approvalStatus}]` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div className="form-group">
                  <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.82rem', color: '#334155' }}>
                    Settlement Amount ($ USD) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={amount}
                    onChange={e => setAmount(e.target.value)}
                    className="portal-input"
                    placeholder="0.00"
                    style={{ height: 44, borderRadius: 8, fontSize: '0.9rem', fontWeight: 700 }}
                  />
                  {parseFloat(amount) > 0 && (
                    <div style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: 700, marginTop: 4 }}>
                      ZiG equivalent: {formatZiG(parseFloat(amount))}
                    </div>
                  )}
                </div>

                <div className="form-group">
                  <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.82rem', color: '#334155' }}>
                    Disbursement Channel
                  </label>
                  <select
                    value={paymentMode}
                    onChange={e => setPaymentMode(e.target.value)}
                    className="portal-input"
                    style={{ height: 44, borderRadius: 8, fontSize: '0.88rem' }}
                  >
                    <option value="BANK_TRANSFER">Direct Bank Transfer</option>
                    <option value="CASH">Cash Voucher (Safe)</option>
                    <option value="ECOCASH">EcoCash (Mobile Money)</option>
                    <option value="CHECK">Institutional Check</option>
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.82rem', color: '#334155' }}>
                  Funding Source Account (Chart of Accounts) *
                </label>
                <select
                  value={paymentAccountCode}
                  onChange={e => setPaymentAccountCode(e.target.value)}
                  className="portal-input"
                  style={{ height: 44, borderRadius: 8, fontSize: '0.88rem' }}
                >
                  <option value="1010">1010 — Bank Account (Main School Operations)</option>
                  <option value="1020">1020 — Main Cash Safe / Petty Cash</option>
                  <option value="1022">1022 — Mobile Money Float (EcoCash USD/ZiG)</option>
                </select>
              </div>

              <div className="form-group">
                <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.82rem', color: '#334155' }}>
                  Voucher Reference / Memo
                </label>
                <input
                  type="text"
                  value={reference}
                  onChange={e => setReference(e.target.value)}
                  placeholder="e.g. PV-849201"
                  className="portal-input"
                  style={{ height: 44, borderRadius: 8, fontSize: '0.88rem' }}
                />
              </div>

              <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 10, padding: '10px 16px', fontSize: '0.78rem', color: '#065f46', display: 'flex', alignItems: 'center', gap: 10 }}>
                <i className="fas fa-check-double" style={{ fontSize: '1rem' }} />
                <span>
                  <strong>Accounting Double-Entry:</strong> Posts <strong>DR 2010 (Trade Creditors)</strong> to eliminate liability and <strong>CR {paymentAccountCode}</strong> to disburse funds.
                </span>
              </div>
            </div>

            <div style={{ padding: '16px 28px', borderTop: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', justifyContent: 'flex-end', gap: 10, borderRadius: '0 0 16px 16px' }}>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="portal-btn-secondary"
                style={{ padding: '8px 18px', fontSize: '0.85rem' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSettle}
                disabled={submitting || !selectedSupplier || !parseFloat(amount)}
                className="portal-btn-primary"
                style={{ padding: '8px 24px', fontSize: '0.85rem', fontWeight: 700, background: '#059669', borderColor: '#059669' }}
              >
                {submitting ? 'Posting Settlement...' : 'Authorize Settlement'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════
// TAB 5: INCOMING DELIVERIES & STOCK (Screenshot 5)
// ═══════════════════════════════════════════════════════════════════

interface StockTabProps {
  items: UniformItem[];
  suppliers: Supplier[];
  orders: StockOrder[];
  onUpdate: () => void;
  canManage: boolean;
  showModal: boolean;
  setShowModal: (show: boolean) => void;
}

export const StockTab: React.FC<StockTabProps> = ({
  items,
  suppliers,
  orders,
  onUpdate,
  canManage,
  showModal,
  setShowModal
}) => {
  const [supplierId, setSupplierId] = useState('');
  const [orderItems, setOrderItems] = useState<{ itemId: string; quantity: number; unitPrice: number }[]>([]);
  const [reference, setReference] = useState('');
  const [search, setSearch] = useState('');
  const { showToast } = useToast();

  const handleSaveOrder = async () => {
    if (!canManage || orderItems.length === 0) return;
    try {
      await api.post("/api/uniforms/stock-orders", {
        supplierId: supplierId || null,
        orderDate: new Date().toISOString(),
        items: orderItems,
        paymentMode: 'CREDIT',
        reference: reference.trim() || undefined
      });

      showToast("Stock order manifest finalized & inventory posted to GL 1201", "success");
      setOrderItems([]);
      setReference('');
      setSupplierId('');
      setShowModal(false);
      onUpdate();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { error?: string } } };
      showToast(error.response?.data?.error || "Failed to finalize institutional stock order", "error");
    }
  };

  const filteredOrders = useMemo(() => {
    return orders.filter(o => {
      if (!search) return true;
      const q = search.toLowerCase();
      const suppName = (o.supplier?.companyName || '').toLowerCase();
      const idMatch = o.id.toLowerCase().includes(q);
      const refMatch = (o.reference || '').toLowerCase().includes(q);
      return suppName.includes(q) || idMatch || refMatch;
    });
  }, [orders, search]);

  const manifestTotal = useMemo(() => {
    return orderItems.reduce((acc, curr) => acc + (curr.quantity * curr.unitPrice), 0);
  }, [orderItems]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Table Card matching Screenshot 5 */}
      <div className="management-table-card" style={{ background: '#ffffff', borderRadius: 14, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#0f172a' }}>Procurement History Ledger</h3>
            <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#64748b' }}>Comprehensive audit of institutional apparel procurement.</p>
          </div>
          <span
            style={{
              background: '#f1f5f9',
              color: '#334155',
              border: '1px solid #cbd5e1',
              padding: '4px 12px',
              borderRadius: 6,
              fontWeight: 800,
              fontSize: '0.78rem',
              letterSpacing: '0.04em'
            }}
          >
            {orders.length} AUTHORIZED ORDERS
          </span>
        </div>

        {/* Filter Bar */}
        <div style={{ padding: '12px 24px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 12 }}>
          <i className="fas fa-search text-slate-400" />
          <input
            type="text"
            placeholder="Search by order ID, vendor, or delivery note..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.85rem', width: 340 }}
          />
        </div>

        <div className="table-responsive">
          <PaginatedTable className="management-table">
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '0.82rem', fontWeight: 700 }}>
                <th style={{ padding: '14px 24px' }}>Settlement Date</th>
                <th style={{ padding: '14px 16px' }}>Manifest Summary</th>
                <th style={{ padding: '14px 16px' }}>Unit Procurement</th>
                <th style={{ padding: '14px 16px' }}>Total Settlement</th>
                <th style={{ padding: '14px 24px', textAlign: 'right' }}>Associated Supplier</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: '60px 24px', textAlign: 'center' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                      <i className="fas fa-history" style={{ fontSize: '2.5rem', color: '#cbd5e1' }} />
                      <p style={{ margin: 0, fontWeight: 700, color: '#64748b', fontSize: '1rem' }}>No procurement logs recorded</p>
                      <p style={{ margin: 0, fontSize: '0.85rem', color: '#94a3b8' }}>Goods received notes, restocking deliveries, and apparel orders will appear here.</p>
                      {canManage && (
                        <button
                          onClick={() => setShowModal(true)}
                          className="portal-btn-primary"
                          style={{ marginTop: 12, padding: '8px 18px', fontSize: '0.85rem', fontWeight: 700, background: '#059669', borderColor: '#059669' }}
                        >
                          <i className="fas fa-truck-loading mr-2" /> Authorize Restock Manifest
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredOrders.map(order => (
                  <tr key={order.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '14px 24px' }}>
                      <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.88rem' }}>
                        {format(new Date(order.orderDate), 'dd MMM yyyy')}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b', fontFamily: 'monospace', marginTop: 2 }}>
                        ORDER #{order.id.slice(0, 8).toUpperCase()}
                      </div>
                    </td>
                    <td style={{ padding: '14px 16px' }}>
                      <div style={{ fontWeight: 700, color: '#1e293b', fontSize: '0.88rem' }}>
                        {order.items && order.items.length > 0 ? (
                          order.items.map((it, idx) => (
                            <span key={idx}>
                              {it.quantity}x {it.item?.name || 'Item'}
                              {idx < order.items.length - 1 ? ', ' : ''}
                            </span>
                          ))
                        ) : (
                          'Apparel Restock'
                        )}
                      </div>
                      {order.reference && (
                        <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Ref: {order.reference}</div>
                      )}
                    </td>
                    <td style={{ padding: '14px 16px', color: '#475569', fontSize: '0.85rem' }}>
                      {order.items && order.items.length > 0 ? (
                        `${formatUSD(order.items[0].unitPrice)} avg`
                      ) : (
                        '—'
                      )}
                    </td>
                    <td style={{ padding: '14px 16px' }}>
                      <div style={{ fontWeight: 800, color: '#2563eb', fontSize: '0.92rem' }}>
                        {formatUSD(order.totalAmount)}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: '#16a34a', fontWeight: 700 }}>
                        {formatZiG(order.totalAmount)}
                      </div>
                    </td>
                    <td style={{ padding: '14px 24px', textAlign: 'right' }}>
                      <span
                        style={{
                          padding: '4px 10px',
                          borderRadius: 6,
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          background: '#f1f5f9',
                          color: '#0f172a',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6
                        }}
                      >
                        <i className="fas fa-truck text-slate-400" />
                        {order.supplier?.companyName || 'General Supplier'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </PaginatedTable>
        </div>
      </div>

      {/* Authorize Restock Modal */}
      {showModal && (
        <div className="portal-modal-overlay">
          <div className="portal-modal-card animate-in zoom-in duration-200" style={{ maxWidth: 740, width: '100%', borderRadius: 16 }}>
            <div className="portal-modal-header" style={{ padding: '20px 28px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#0f172a' }}>Authorize Restock Manifest (GRN)</h3>
                <p style={{ margin: '4px 0 0 0', fontSize: '0.82rem', color: '#64748b' }}>
                  Register incoming supplier delivery, increase inventory levels, and post AP liability to GL 2010.
                </p>
              </div>
              <button
                title="Close"
                onClick={() => setShowModal(false)}
                className="portal-btn-ghost"
                style={{ fontSize: '1.1rem', color: '#64748b' }}
              >
                <i className="fas fa-times" />
              </button>
            </div>

            <div style={{ padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div className="form-group">
                  <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.82rem', color: '#334155' }}>
                    Designated Supplier *
                  </label>
                  <select
                    value={supplierId}
                    onChange={e => setSupplierId(e.target.value)}
                    className="portal-input"
                    style={{ height: 44, borderRadius: 8, fontSize: '0.88rem' }}
                  >
                    <option value="">-- Generic Procurement / Cash Vendor --</option>
                    {suppliers.map(s => {
                      const isAppr = (s.approvalStatus || 'APPROVED').toUpperCase() === 'APPROVED';
                      return (
                        <option key={s.id} value={s.id}>
                          {s.companyName} {isAppr ? '(Verified & Approved)' : `[${s.approvalStatus}]`}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="form-group">
                  <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.82rem', color: '#334155' }}>
                    Add Item to Manifest
                  </label>
                  <select
                    className="portal-input"
                    defaultValue=""
                    onChange={e => {
                      const item = items.find(i => i.id === e.target.value);
                      if (item) {
                        setOrderItems([...orderItems, { itemId: item.id, quantity: 10, unitPrice: item.orderPrice }]);
                      }
                      e.target.value = "";
                    }}
                    style={{ height: 44, borderRadius: 8, fontSize: '0.88rem' }}
                  >
                    <option value="" disabled>-- Select Catalog Article --</option>
                    {items.map(i => (
                      <option key={i.id} value={i.id}>{i.name} (Cost: {formatUSD(i.orderPrice)})</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Manifest Items Table */}
              {orderItems.length > 0 ? (
                <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                    <thead>
                      <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', textAlign: 'left' }}>
                        <th style={{ padding: '10px 16px' }}>Manifest Item</th>
                        <th style={{ padding: '10px 12px', textAlign: 'center', width: 100 }}>Quantity</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right', width: 130 }}>Unit Cost ($)</th>
                        <th style={{ padding: '10px 16px', textAlign: 'right' }}>Sub-Total</th>
                        <th style={{ padding: '10px 12px', textAlign: 'center', width: 40 }} />
                      </tr>
                    </thead>
                    <tbody>
                      {orderItems.map((oi, idx) => {
                        const item = items.find(i => i.id === oi.itemId);
                        return (
                          <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ padding: '10px 16px', fontWeight: 700, color: '#0f172a' }}>
                              {item?.name || 'Unknown Article'}
                            </td>
                            <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                              <input
                                type="number"
                                min="1"
                                value={oi.quantity}
                                onChange={e => {
                                  const val = parseInt(e.target.value) || 1;
                                  const updated = [...orderItems];
                                  updated[idx].quantity = val;
                                  setOrderItems(updated);
                                }}
                                style={{ width: 64, padding: '4px 8px', borderRadius: 6, border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 700 }}
                              />
                            </td>
                            <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={oi.unitPrice}
                                onChange={e => {
                                  const val = parseFloat(e.target.value) || 0;
                                  const updated = [...orderItems];
                                  updated[idx].unitPrice = val;
                                  setOrderItems(updated);
                                }}
                                style={{ width: 80, padding: '4px 8px', borderRadius: 6, border: '1px solid #cbd5e1', textAlign: 'right', fontWeight: 700 }}
                              />
                            </td>
                            <td style={{ padding: '10px 16px', textAlign: 'right', fontWeight: 800, color: '#2563eb' }}>
                              {formatUSD(oi.quantity * oi.unitPrice)}
                            </td>
                            <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                              <button
                                type="button"
                                onClick={() => setOrderItems(orderItems.filter((_, i) => i !== idx))}
                                style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: 4 }}
                              >
                                <i className="fas fa-trash-alt" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot style={{ background: '#f8fafc', borderTop: '2px solid #e2e8f0' }}>
                      <tr>
                        <td colSpan={3} style={{ padding: '12px 16px', fontWeight: 800, color: '#0f172a' }}>
                          MANIFEST TOTAL SETTLEMENT:
                        </td>
                        <td style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 900, fontSize: '1.05rem', color: '#059669' }}>
                          <div>{formatUSD(manifestTotal)}</div>
                          <div style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: 700 }}>{formatZiG(manifestTotal)}</div>
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              ) : (
                <div style={{ border: '2px dashed #cbd5e1', borderRadius: 12, padding: 32, textAlign: 'center', color: '#64748b' }}>
                  <i className="fas fa-clipboard-list" style={{ fontSize: '2rem', color: '#cbd5e1', marginBottom: 8 }} />
                  <p style={{ margin: 0, fontWeight: 700 }}>Manifest is currently empty</p>
                  <p style={{ margin: '4px 0 0 0', fontSize: '0.82rem' }}>Select articles above to record goods received into inventory.</p>
                </div>
              )}

              <div className="form-group">
                <label className="portal-label" style={{ fontWeight: 700, fontSize: '0.82rem', color: '#334155' }}>
                  Delivery Note / Invoice Reference Number
                </label>
                <input
                  type="text"
                  placeholder="e.g. GRN-2026-0042 / Inv-9821"
                  value={reference}
                  onChange={e => setReference(e.target.value)}
                  className="portal-input"
                  style={{ height: 44, borderRadius: 8, fontSize: '0.88rem' }}
                />
              </div>

              {/* Financial Auto-Posting Notice */}
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10, padding: '10px 16px', fontSize: '0.78rem', color: '#166534', display: 'flex', alignItems: 'center', gap: 10 }}>
                <i className="fas fa-cubes" style={{ fontSize: '1rem' }} />
                <span>
                  <strong>Inventory & GL Impact:</strong> Restocks increment article physical stock counts, debit <strong>GL 1201 (Inventory Uniforms)</strong>, and record vendor liability in <strong>GL 2010 (Accounts Payable)</strong>.
                </span>
              </div>
            </div>

            <div style={{ padding: '16px 28px', borderTop: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', justifyContent: 'flex-end', gap: 10, borderRadius: '0 0 16px 16px' }}>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="portal-btn-secondary"
                style={{ padding: '8px 18px', fontSize: '0.85rem' }}
              >
                Abort Manifest
              </button>
              <button
                type="button"
                onClick={handleSaveOrder}
                disabled={orderItems.length === 0}
                className="portal-btn-primary"
                style={{ padding: '8px 24px', fontSize: '0.85rem', fontWeight: 700, background: '#059669', borderColor: '#059669' }}
              >
                <i className="fas fa-check-circle mr-2" /> Authorize Order Manifest
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
