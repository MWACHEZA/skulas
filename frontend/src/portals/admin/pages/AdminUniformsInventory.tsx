import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import { SearchInput, ExportButton, SearchableCombobox, Pagination, usePagination, type ComboboxOption, PaginatedTable, SkeletonLoader } from '../../../components/shared';
import '../../../styles/portal.css';

type UniformTab = 'stock' | 'requirements' | 'kits' | 'issue' | 'alerts' | 'reports';

interface UniformRequirementItem {
  id: string;
  name: string;
  category: string;
  requiredQty: number;
  gender: string;
  classLevel: string;
  isSeasonal: boolean;
  seasonNotes: string;
  linkedProductId?: string | null;
}

interface UniformProduct {
  id: string;
  name: string;
  categoryId?: string | null;
  category?: { name: string } | null;
  gender: string;
  size: string;
  ageRange?: string | null;
  costPrice: number;
  sellingPrice: number;
  stockQty: number;
  minStockAlert: number;
  barcode?: string | null;
}

interface UniformCategory {
  id: string;
  name: string;
  description?: string;
}

interface UniformKit {
  id: string;
  name: string;
  classLevel: string;
  gender: string;
  items: Array<{ productId: string; productName: string; qty: number; defaultSize?: string; unitPrice: number }>;
  totalPrice: number;
}


interface StockLedgerEntry {
  id: string;
  type: string;
  qtyChange: number;
  referenceId?: string;
  balanceAfter: number;
  unitCost: number;
  notes?: string;
  createdAt: string;
  product?: { name: string; size: string };
}

interface UniformStudentOption {
  id: string;
  name: string;
  studentId?: string;
  admissionNumber?: string;
  currentClass?: string;
  grade?: string;
  status?: string;
}

export default function AdminUniformsInventory() {
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab: UniformTab = (searchParams.get('tab') as UniformTab) || 'stock';

  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<UniformProduct[]>([]);
  const [categories, setCategories] = useState<UniformCategory[]>([]);
  const [kits, setKits] = useState<UniformKit[]>([]);
  const [requirementsList, setRequirementsList] = useState<UniformRequirementItem[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<StockLedgerEntry[]>([]);
  const [lowStockAlerts, setLowStockAlerts] = useState<UniformProduct[]>([]);

  // Search & Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [genderFilter, setGenderFilter] = useState('ALL');

  // Modals & Forms
  const [showAddProductModal, setShowAddProductModal] = useState(false);
  const [showAddKitModal, setShowAddKitModal] = useState(false);
  const [showRequirementModal, setShowRequirementModal] = useState(false);
  const [editingRequirementId, setEditingRequirementId] = useState<string | null>(null);
  const [requirementForm, setRequirementForm] = useState({
    name: '',
    category: 'Uniform',
    requiredQty: 1,
    gender: 'UNISEX',
    classLevel: 'All',
    isSeasonal: false,
    seasonNotes: 'Standard daily curriculum dress code',
    linkedProductId: ''
  });
  const [submitting, setSubmitting] = useState(false);
  const [showInlineCategory, setShowInlineCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);

  const generateUniformBarcode = () => `UNI-${Math.floor(100000 + Math.random() * 900000)}`;

  // Add Product Form State
  const [productForm, setProductForm] = useState({
    name: '',
    categoryId: '',
    gender: 'UNISEX',
    size: 'M',
    ageRange: 'Secondary',
    costPrice: '',
    sellingPrice: '',
    stockQty: 50,
    minStockAlert: 10,
    barcode: ''
  });

  const openAddProductModal = () => {
    setProductForm({
      name: '',
      categoryId: '',
      gender: 'UNISEX',
      size: 'M',
      ageRange: 'Secondary',
      costPrice: '',
      sellingPrice: '',
      stockQty: 50,
      minStockAlert: 10,
      barcode: generateUniformBarcode()
    });
    setShowAddProductModal(true);
  };

  // Kits Builder Form State
  const [kitForm, setKitForm] = useState({
    name: '',
    classLevel: 'Form 1',
    gender: 'UNISEX',
    selectedProductIds: [] as string[]
  });

  // Issuance Form State
  const [studentOptions, setStudentOptions] = useState<ComboboxOption[]>([]);
  const [isSearchingStudents, setIsSearchingStudents] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<UniformStudentOption | null>(null);
  const [selectedKitId, setSelectedKitId] = useState('');
  const [issueCart, setIssueCart] = useState<Array<{ productId: string; productName: string; size: string; qty: number; unitPrice: number }>>([]);

  const searchStudents = async (query: string = '') => {
    setIsSearchingStudents(true);
    try {
      const res = await api.get(`/api/students?search=${encodeURIComponent(query)}`);
      const list: UniformStudentOption[] = Array.isArray(res.data) ? res.data : res.data?.students || [];
      setStudentOptions(list.map((s: UniformStudentOption) => ({
        value: s.id,
        label: s.name,
        subLabel: `${s.studentId || s.admissionNumber || ''} • ${s.currentClass || s.grade || 'Enrolled'}`.trim(),
        badge: s.status || 'Active',
        extra: s
      })));
    } catch (e) {
      console.error(e);
    } finally {
      setIsSearchingStudents(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'issue' && studentOptions.length === 0) {
      searchStudents('');
    }
  }, [activeTab, studentOptions.length]);


  const fetchInitialData = useCallback(async () => {
    setLoading(true);
    try {
      const [prodsRes, catsRes, kitsRes, alertsRes, reqsRes] = await Promise.all([
        api.get('/api/uniforms/products'),
        api.get('/api/uniforms/categories'),
        api.get('/api/uniforms/kits'),
        api.get('/api/uniforms/low-stock-alerts'),
        api.get('/api/uniforms/requirements').catch(() => ({ data: { requirements: [] } }))
      ]);

      setProducts(Array.isArray(prodsRes.data) ? prodsRes.data : []);
      setCategories(Array.isArray(catsRes.data) ? catsRes.data : []);
      setKits(Array.isArray(kitsRes.data) ? kitsRes.data : []);
      setLowStockAlerts(Array.isArray(alertsRes.data) ? alertsRes.data : []);
      setRequirementsList(Array.isArray(reqsRes.data?.requirements) ? reqsRes.data.requirements : []);

      if (activeTab === 'reports') {
        const ledgerRes = await api.get('/api/uniforms/stock-ledger');
        setLedgerEntries(Array.isArray(ledgerRes.data) ? ledgerRes.data : []);
      }
    } catch (err: unknown) {
      console.error('Error fetching uniform data:', err);
      showToast('Failed to load uniform store data', 'error');
    } finally {
      setLoading(false);
    }
  }, [activeTab, showToast]);

  useEffect(() => {
    fetchInitialData();
  }, [fetchInitialData]);

  const handleTabChange = (tab: UniformTab) => {
    setSearchParams({ tab });
  };

  // 1. Create Product Handler
  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.post('/api/uniforms/products', {
        name: productForm.name,
        categoryId: productForm.categoryId || undefined,
        gender: productForm.gender,
        size: productForm.size,
        ageRange: productForm.ageRange,
        costPrice: parseFloat(productForm.costPrice) || 0,
        sellingPrice: parseFloat(productForm.sellingPrice) || 0,
        stockQty: Number(productForm.stockQty) || 0,
        minStockAlert: Number(productForm.minStockAlert) || 5,
        barcode: productForm.barcode || undefined
      });
      showToast('Product added with initial stock ledger entry', 'success');
      setProducts(prev => [res.data, ...prev]);
      setShowAddProductModal(false);
      setProductForm({
        name: '',
        categoryId: '',
        gender: 'UNISEX',
        size: 'M',
        ageRange: 'Secondary',
        costPrice: '',
        sellingPrice: '',
        stockQty: 50,
        minStockAlert: 10,
        barcode: ''
      });
    } catch (err: unknown) {
      const error = err as { response?: { data?: { error?: string } } };
      showToast(error.response?.data?.error || 'Failed to save product', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateCategory = async () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) {
      showToast('Please enter a category name', 'warning');
      return;
    }
    setCreatingCategory(true);
    try {
      const res = await api.post('/api/uniforms/categories', { name: trimmed });
      const created: UniformCategory = res.data;
      setCategories(prev => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      setProductForm(prev => ({ ...prev, categoryId: created.id }));
      setNewCategoryName('');
      setShowInlineCategory(false);
      showToast(`Category "${created.name}" added`, 'success');
    } catch (err: unknown) {
      const error = err as { response?: { data?: { error?: string } } };
      showToast(error.response?.data?.error || 'Failed to add category', 'error');
    } finally {
      setCreatingCategory(false);
    }
  };

  // 2. Create Kit Handler
  const handleCreateKit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (kitForm.selectedProductIds.length === 0) {
      showToast('Please select at least one item for this bundle', 'warning');
      return;
    }
    setSubmitting(true);
    try {
      const kitItems = kitForm.selectedProductIds.map(id => {
        const p = products.find(prod => prod.id === id);
        return {
          productId: id,
          productName: p ? p.name : 'Uniform Item',
          qty: 1,
          defaultSize: p ? p.size : 'Standard',
          unitPrice: p ? p.sellingPrice : 0
        };
      });

      const res = await api.post('/api/uniforms/kits', {
        name: kitForm.name,
        classLevel: kitForm.classLevel,
        gender: kitForm.gender,
        items: kitItems
      });

      showToast('Uniform kit bundle created', 'success');
      setKits(prev => [res.data, ...prev]);
      setShowAddKitModal(false);
      setKitForm({ name: '', classLevel: 'Form 1', gender: 'UNISEX', selectedProductIds: [] });
    } catch (err: unknown) {
      const error = err as { response?: { data?: { error?: string } } };
      showToast(error.response?.data?.error || 'Failed to create kit', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // 3. Issue Kit / Uniform to Student
  const handleIssueSubmit = async () => {
    if (!selectedStudent) {
      showToast('Please search and select a student first', 'warning');
      return;
    }
    if (issueCart.length === 0) {
      showToast('Add at least one product to issue', 'warning');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/api/uniforms/issue-kit', {
        studentId: selectedStudent.id,
        items: issueCart,
        termId: 'term_1',
        term: 'Term 1',
        year: 2026,
        autoInvoice: true
      });

      showToast(`Uniform kit issued and invoiced! Invoice #${res.data?.invoice?.invoiceNumber || ''}`, 'success');
      setIssueCart([]);
      setSelectedStudent(null);
      setSelectedKitId('');
      fetchInitialData();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { error?: string } } };
      showToast(error.response?.data?.error || 'Failed to issue uniform', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // 4. Requisition creation from Low Stock alerts
  const handleCreateRequisition = async () => {
    if (lowStockAlerts.length === 0) {
      showToast('No low stock items currently require reordering', 'info');
      return;
    }

    setSubmitting(true);
    try {
      const items = lowStockAlerts.map(p => ({
        productId: p.id,
        name: p.name,
        size: p.size,
        reorderQty: Math.max(10, p.minStockAlert * 2),
        costPrice: p.costPrice
      }));

      const res = await api.post('/api/uniforms/reorder-requisition', {
        items,
        notes: `Bulk replenishment for ${lowStockAlerts.length} depleted uniform sizes`
      });

      showToast(`Purchase requisition ${res.data.refNumber} submitted to Bursar!`, 'success');
    } catch (err: unknown) {
      const error = err as { response?: { data?: { error?: string } } };
      showToast(error.response?.data?.error || 'Failed to create requisition', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Requirement Checklist Handlers (Admin & Senior Teacher)
  const openAddRequirementModal = () => {
    setEditingRequirementId(null);
    setRequirementForm({
      name: '',
      category: 'Uniform',
      requiredQty: 1,
      gender: 'UNISEX',
      classLevel: 'All',
      isSeasonal: false,
      seasonNotes: 'Standard daily curriculum dress code',
      linkedProductId: ''
    });
    setShowRequirementModal(true);
  };

  const openEditRequirementModal = (item: UniformRequirementItem) => {
    setEditingRequirementId(item.id);
    setRequirementForm({
      name: item.name,
      category: item.category || 'Uniform',
      requiredQty: item.requiredQty || 1,
      gender: item.gender || 'UNISEX',
      classLevel: item.classLevel || 'All',
      isSeasonal: Boolean(item.isSeasonal),
      seasonNotes: item.seasonNotes || 'Standard daily curriculum dress code',
      linkedProductId: item.linkedProductId || ''
    });
    setShowRequirementModal(true);
  };

  const handleSaveRequirement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requirementForm.name.trim()) {
      showToast('Requirement item name is required', 'warning');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        ...requirementForm,
        linkedProductId: requirementForm.linkedProductId || null
      };
      if (editingRequirementId) {
        const res = await api.put(`/api/uniforms/requirements/${editingRequirementId}`, payload);
        if (Array.isArray(res.data?.requirements)) {
          setRequirementsList(res.data.requirements);
        }
        showToast('Dress code requirement updated!', 'success');
      } else {
        const res = await api.post('/api/uniforms/requirements', payload);
        if (Array.isArray(res.data?.requirements)) {
          setRequirementsList(res.data.requirements);
        }
        showToast('Dress code requirement added to checklist!', 'success');
      }
      setShowRequirementModal(false);
    } catch (err: unknown) {
      const error = err as { response?: { data?: { error?: string } } };
      showToast(error.response?.data?.error || 'Failed to save requirement item', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteRequirement = async (id: string) => {
    if (!window.confirm('Remove this item from the official dress code requirements checklist?')) return;
    try {
      const res = await api.delete(`/api/uniforms/requirements/${id}`);
      if (Array.isArray(res.data?.requirements)) {
        setRequirementsList(res.data.requirements);
      }
      showToast('Requirement item removed.', 'info');
    } catch (err: unknown) {
      const error = err as { response?: { data?: { error?: string } } };
      showToast(error.response?.data?.error || 'Failed to delete requirement item', 'error');
    }
  };

  // Filtered Products
  const filteredProducts = products.filter(p => {
    const matchesSearch = p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (p.barcode && p.barcode.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesGender = genderFilter === 'ALL' || p.gender === genderFilter;
    return matchesSearch && matchesGender;
  });

  const stockPage = usePagination(filteredProducts, 15);
  const alertsPage = usePagination(lowStockAlerts, 15);
  const ledgerPage = usePagination(ledgerEntries, 15);

  return (
    <div className="portal-container" style={{ padding: '16px 0', maxWidth: '1440px', margin: '0 auto' }}>
      {/* Header */}
      <div className="portal-page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px', flexWrap: 'wrap', gap: '14px' }}>
        <div style={{ flex: '1 1 240px', minWidth: 0 }}>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: 'clamp(1.3rem, 4vw, 1.6rem)', fontWeight: 700, color: '#1e293b' }}>
            <i className="fas fa-tshirt" style={{ color: '#0284c7', flexShrink: 0 }}></i>
            <span>Uniforms Store, Kits & Stock Ledger</span>
          </h1>
          <p style={{ color: '#64748b', fontSize: '0.92rem', marginTop: '4px' }}>
            Grade-based uniform bundle kit creation, barcode sizing, Bursar automatic invoicing, and double-entry stock ledger.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => window.open('/pos', '_blank')}
            style={{ padding: '10px 14px', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '6px', cursor: 'pointer', fontWeight: 600, color: '#334155', whiteSpace: 'nowrap' }}
          >
            <i className="fas fa-cash-register" style={{ marginRight: '6px', color: '#0284c7' }}></i>
            Open POS Terminal
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              if (activeTab === 'kits') setShowAddKitModal(true);
              else if (activeTab === 'requirements') openAddRequirementModal();
              else openAddProductModal();
            }}
            style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 16px', background: '#0284c7', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 600, whiteSpace: 'nowrap' }}
          >
            <i className="fas fa-plus"></i>
            {activeTab === 'kits' ? 'New Uniform Kit' : activeTab === 'requirements' ? 'Add Requirement Item' : 'Add Uniform Product'}
          </button>
        </div>
      </div>

      {/* Canonical Tabs */}
      <div
        className="portal-tabs"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '4px 8px',
          borderBottom: '2px solid #e2e8f0',
          marginBottom: '20px',
          background: '#fff',
          padding: '8px 12px 0 12px',
          borderRadius: '8px 8px 0 0'
        }}
      >
        <button
          type="button"
          onClick={() => handleTabChange('stock')}
          style={{
            padding: '10px 12px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'stock' ? 700 : 500,
            color: activeTab === 'stock' ? '#0284c7' : '#64748b',
            borderBottom: activeTab === 'stock' ? '3px solid #0284c7' : '3px solid transparent',
            marginBottom: '-2px',
            fontSize: '0.88rem',
            whiteSpace: 'nowrap'
          }}
        >
          <i className="fas fa-boxes" style={{ marginRight: 6 }}></i> Stock Dashboard
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('requirements')}
          style={{
            padding: '10px 12px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'requirements' ? 700 : 500,
            color: activeTab === 'requirements' ? '#0284c7' : '#64748b',
            borderBottom: activeTab === 'requirements' ? '3px solid #0284c7' : '3px solid transparent',
            marginBottom: '-2px',
            fontSize: '0.88rem',
            whiteSpace: 'nowrap'
          }}
        >
          <i className="fas fa-clipboard-check" style={{ marginRight: 6 }}></i> Requirements Checklist ({requirementsList.length})
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('kits')}
          style={{
            padding: '10px 12px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'kits' ? 700 : 500,
            color: activeTab === 'kits' ? '#0284c7' : '#64748b',
            borderBottom: activeTab === 'kits' ? '3px solid #0284c7' : '3px solid transparent',
            marginBottom: '-2px',
            fontSize: '0.88rem',
            whiteSpace: 'nowrap'
          }}
        >
          <i className="fas fa-layer-group" style={{ marginRight: 6 }}></i> Kits Builder
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('issue')}
          style={{
            padding: '10px 12px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'issue' ? 700 : 500,
            color: activeTab === 'issue' ? '#0284c7' : '#64748b',
            borderBottom: activeTab === 'issue' ? '3px solid #0284c7' : '3px solid transparent',
            marginBottom: '-2px',
            fontSize: '0.88rem',
            whiteSpace: 'nowrap'
          }}
        >
          <i className="fas fa-user-check" style={{ marginRight: 6 }}></i> Issue Uniform
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('alerts')}
          style={{
            padding: '10px 12px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'alerts' ? 700 : 500,
            color: activeTab === 'alerts' ? '#dc2626' : '#64748b',
            borderBottom: activeTab === 'alerts' ? '3px solid #dc2626' : '3px solid transparent',
            marginBottom: '-2px',
            fontSize: '0.88rem',
            whiteSpace: 'nowrap'
          }}
        >
          <i className="fas fa-exclamation-triangle" style={{ marginRight: 6 }}></i> Low Stock Alerts ({lowStockAlerts.length})
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('reports')}
          style={{
            padding: '10px 12px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'reports' ? 700 : 500,
            color: activeTab === 'reports' ? '#0284c7' : '#64748b',
            borderBottom: activeTab === 'reports' ? '3px solid #0284c7' : '3px solid transparent',
            marginBottom: '-2px',
            fontSize: '0.88rem',
            whiteSpace: 'nowrap'
          }}
        >
          <i className="fas fa-book" style={{ marginRight: 6 }}></i> Stock Ledger & Sales
        </button>
      </div>

      {/* Tab Panels */}
      {loading ? (
        <div style={{ padding: '24px', background: '#fff', borderRadius: '8px', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <SkeletonLoader type="table" rows={8} columns={6} />
        </div>
      ) : (
        <>
          {/* TAB 1: Stock Dashboard */}
          {activeTab === 'stock' && (
        <div>
          <div style={{ display: 'flex', gap: '12px', marginBottom: '16px', background: '#fff', padding: '14px', borderRadius: '12px', border: '1px solid #e2e8f0', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 200px', minWidth: 0 }}>
              <SearchInput
                placeholder="Search uniform product name or barcode..."
                value={searchTerm}
                onChange={setSearchTerm}
              />
            </div>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
              <select
                value={genderFilter}
                onChange={e => setGenderFilter(e.target.value)}
                style={{ padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 600, color: '#334155' }}
              >
                <option value="ALL">All Genders</option>
                <option value="BOYS">Boys</option>
                <option value="GIRLS">Girls</option>
                <option value="UNISEX">Unisex</option>
              </select>
              <ExportButton
                data={filteredProducts.map(p => ({
                  'Item Name': p.name,
                  'Gender': p.gender,
                  'Age Range': p.ageRange || '—',
                  'Size': p.size,
                  'Barcode': p.barcode || '—',
                  'Cost Price': p.costPrice,
                  'Selling Price': p.sellingPrice,
                  'Stock Qty': p.stockQty,
                  'Alert Buffer': p.minStockAlert
                }))}
                filename="uniform_inventory_stock"
                title="Uniforms Stock Inventory"
                headers={['Item Name', 'Gender', 'Age Range', 'Size', 'Barcode', 'Cost Price', 'Selling Price', 'Stock Qty', 'Alert Buffer']}
              />
            </div>
          </div>

          <div style={{ background: '#fff', borderRadius: '8px', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
            <div style={{ width: '100%', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
            <table className="portal-table" style={{ width: '100%', minWidth: 700, borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '0.85rem' }}>
                  <th style={{ padding: '12px 16px' }}>Item Name</th>
                  <th style={{ padding: '12px 16px' }}>Gender / Age</th>
                  <th style={{ padding: '12px 16px' }}>Size</th>
                  <th style={{ padding: '12px 16px' }}>Barcode</th>
                  <th style={{ padding: '12px 16px' }}>Cost Price</th>
                  <th style={{ padding: '12px 16px' }}>Selling Price</th>
                  <th style={{ padding: '12px 16px' }}>Stock Qty</th>
                  <th style={{ padding: '12px 16px' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {stockPage.paginatedItems.map(p => (
                  <tr key={p.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '12px 16px', fontWeight: 600, color: '#1e293b' }}>{p.name}</td>
                    <td style={{ padding: '12px 16px' }}>{p.gender} {p.ageRange ? `(${p.ageRange})` : ''}</td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{ background: '#f1f5f9', padding: '3px 8px', borderRadius: 4, fontWeight: 600 }}>{p.size}</span>
                    </td>
                    <td style={{ padding: '12px 16px', color: '#64748b' }}>{p.barcode || '—'}</td>
                    <td style={{ padding: '12px 16px' }}>${p.costPrice.toFixed(2)}</td>
                    <td style={{ padding: '12px 16px', fontWeight: 600 }}>${p.sellingPrice.toFixed(2)}</td>
                    <td style={{ padding: '12px 16px', fontWeight: 700, color: p.stockQty <= p.minStockAlert ? '#dc2626' : '#1e293b' }}>
                      {p.stockQty}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      {p.stockQty <= p.minStockAlert ? (
                        <span style={{ background: '#fef2f2', color: '#dc2626', padding: '4px 8px', borderRadius: 4, fontSize: '0.8rem', fontWeight: 600 }}>
                          Low Stock
                        </span>
                      ) : (
                        <span style={{ background: '#f0fdf4', color: '#16a34a', padding: '4px 8px', borderRadius: 4, fontSize: '0.8rem', fontWeight: 600 }}>
                          In Stock
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            <Pagination
              currentPage={stockPage.currentPage}
              totalItems={stockPage.totalItems}
              pageSize={stockPage.pageSize}
              onPageChange={stockPage.setCurrentPage}
              onPageSizeChange={stockPage.setPageSize}
              itemLabel="uniform items"
            />
          </div>
        </div>
      )}

      {/* TAB 2: Kits Builder */}
      {activeTab === 'kits' && (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))', gap: '16px' }}>
            {kits.map(kit => (
              <div key={kit.id} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '18px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#1e293b', margin: 0 }}>{kit.name}</h3>
                  <span style={{ background: '#e0f2fe', color: '#0369a1', padding: '3px 8px', borderRadius: 4, fontSize: '0.75rem', fontWeight: 600 }}>
                    {kit.classLevel}
                  </span>
                </div>
                <p style={{ color: '#64748b', fontSize: '0.85rem', marginTop: 4 }}>Gender: <strong>{kit.gender}</strong></p>

                <div style={{ marginTop: '12px', borderTop: '1px solid #f1f5f9', paddingTop: '10px' }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: 6 }}>Included Items:</div>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: '0.85rem', color: '#334155' }}>
                    {Array.isArray(kit.items) && kit.items.map((it, idx) => (
                      <li key={idx} style={{ marginBottom: 4 }}>
                        {it.productName} (x{it.qty || 1}) - ${((it.unitPrice || 0) * (it.qty || 1)).toFixed(2)}
                      </li>
                    ))}
                  </ul>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px', borderTop: '1px solid #e2e8f0', paddingTop: '12px' }}>
                  <span style={{ fontSize: '0.85rem', color: '#64748b' }}>Bundle Price:</span>
                  <span style={{ fontSize: '1.2rem', fontWeight: 800, color: '#0284c7' }}>${kit.totalPrice.toFixed(2)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: Issue Uniform */}
      {activeTab === 'issue' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: '20px' }}>
          {/* Left: Student & Kit Selection */}
          <div style={{ background: '#fff', padding: '20px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#1e293b', marginBottom: '14px' }}>
              1. Select Student & Uniform Bundle
            </h3>

            {/* Student Search */}
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                Select Student (Name or ID) *
              </label>
              <SearchableCombobox
                options={studentOptions}
                value={selectedStudent?.id}
                onChange={(_val, opt) => {
                  const chosen = Array.isArray(opt) ? opt[0] : opt;
                  setSelectedStudent((chosen?.extra as UniformStudentOption) || null);
                }}
                placeholder="Type to search students..."
                loading={isSearchingStudents}
                style={{ width: '100%' }}
              />
              {selectedStudent && (
                <div style={{ marginTop: '8px', padding: '10px 14px', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '8px', fontSize: '0.85rem', color: '#166534', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>✓ Selected: <strong>{selectedStudent.name}</strong> ({selectedStudent.studentId || selectedStudent.admissionNumber || selectedStudent.id.slice(-6)})</span>
                  <button type="button" onClick={() => setSelectedStudent(null)} style={{ background: 'none', border: 'none', color: '#166534', cursor: 'pointer', fontWeight: 800 }}>&times;</button>
                </div>
              )}
            </div>

            {/* Kit Fast-Load */}
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>
                Load from Kit Template (Optional)
              </label>
              <select
                value={selectedKitId}
                onChange={e => {
                  setSelectedKitId(e.target.value);
                  const kit = kits.find(k => k.id === e.target.value);
                  if (kit && Array.isArray(kit.items)) {
                    setIssueCart(kit.items.map(it => ({
                      productId: it.productId,
                      productName: it.productName,
                      size: it.defaultSize || 'M',
                      qty: it.qty || 1,
                      unitPrice: it.unitPrice || 0
                    })));
                  }
                }}
                style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff' }}
              >
                <option value="">-- Choose Pre-built Kit --</option>
                {kits.map(k => (
                  <option key={k.id} value={k.id}>{k.name} ({k.classLevel}) - ${k.totalPrice.toFixed(2)}</option>
                ))}
              </select>
            </div>

            {/* Individual Product Selector */}
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>
                Or Add Individual Product
              </label>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <select
                  id="individualProdSelect"
                  style={{ flex: '1 1 180px', minWidth: 0, width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff' }}
                >
                  {products.map(p => (
                    <option key={p.id} value={p.id}>{p.name} ({p.size}) - ${p.sellingPrice.toFixed(2)} [Stock: {p.stockQty}]</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const el = document.getElementById('individualProdSelect') as HTMLSelectElement;
                    if (el && el.value) {
                      const prod = products.find(p => p.id === el.value);
                      if (prod) {
                        setIssueCart(prev => [
                          ...prev,
                          { productId: prod.id, productName: prod.name, size: prod.size, qty: 1, unitPrice: prod.sellingPrice }
                        ]);
                      }
                    }
                  }}
                  style={{ padding: '9px 14px', background: '#0284c7', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 600 }}
                >
                  Add
                </button>
              </div>
            </div>
          </div>

          {/* Right: Issuance Summary & Confirm */}
          <div style={{ background: '#fff', padding: '20px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#1e293b', marginBottom: '14px' }}>
              2. Review & Auto-Invoice to Bursar
            </h3>

            {issueCart.length === 0 ? (
              <div style={{ padding: '40px', textAlign: 'center', color: '#94a3b8' }}>
                No items added to issuance manifest.
              </div>
            ) : (
              <div>
                <PaginatedTable style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#64748b' }}>
                      <th style={{ textAlign: 'left', padding: '8px 0' }}>Item</th>
                      <th style={{ textAlign: 'center', padding: '8px 0' }}>Size</th>
                      <th style={{ textAlign: 'center', padding: '8px 0' }}>Qty</th>
                      <th style={{ textAlign: 'right', padding: '8px 0' }}>Total</th>
                      <th style={{ textAlign: 'center', padding: '8px 0' }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {issueCart.map((it, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '8px 0', fontWeight: 600 }}>{it.productName}</td>
                        <td style={{ textAlign: 'center', padding: '8px 0' }}>{it.size}</td>
                        <td style={{ textAlign: 'center', padding: '8px 0' }}>{it.qty}</td>
                        <td style={{ textAlign: 'right', padding: '8px 0', fontWeight: 600 }}>${(it.unitPrice * it.qty).toFixed(2)}</td>
                        <td style={{ textAlign: 'center', padding: '8px 0' }}>
                          <button
                            onClick={() => setIssueCart(issueCart.filter((_, i) => i !== idx))}
                            style={{ border: 'none', background: 'none', color: '#dc2626', cursor: 'pointer' }}
                          >
                            ×
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </PaginatedTable>

                <div style={{ marginTop: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '2px solid #e2e8f0', paddingTop: '12px' }}>
                  <span style={{ fontWeight: 600, color: '#475569' }}>Total Invoiced Amount:</span>
                  <span style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0284c7' }}>
                    ${issueCart.reduce((sum, it) => sum + (it.unitPrice * it.qty), 0).toFixed(2)}
                  </span>
                </div>

                <div style={{ marginTop: '20px' }}>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleIssueSubmit}
                    style={{
                      width: '100%',
                      padding: '12px',
                      background: '#0284c7',
                      color: '#fff',
                      border: 'none',
                      borderRadius: '6px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      fontSize: '0.95rem'
                    }}
                  >
                    {submitting ? 'Generating Invoice...' : 'Confirm Issuance & Post Invoice ✓'}
                  </button>
                  <p style={{ fontSize: '0.75rem', color: '#64748b', textAlign: 'center', marginTop: '6px' }}>
                    Posts double entry: DR Student Debtors (1100) / CR Uniform Store Sales (4041) + DR COGS (5041) / CR Inventory (1210).
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Low Stock Alerts */}
      {activeTab === 'alerts' && (
        <div>
          <div style={{ background: '#fef2f2', border: '1px solid #fee2e2', borderRadius: '8px', padding: '16px', marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <h3 style={{ margin: 0, color: '#991b1b', fontSize: '1.05rem', fontWeight: 700 }}>
                Low Stock Threshold Alerts
              </h3>
              <p style={{ margin: '4px 0 0 0', color: '#b91c1c', fontSize: '0.85rem' }}>
                {lowStockAlerts.length} uniform items have fallen below their safety reorder buffer.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
              <ExportButton
                data={lowStockAlerts.map(p => ({
                  'Item Name': p.name,
                  'Size': p.size,
                  'Current Stock': p.stockQty,
                  'Min Alert Buffer': p.minStockAlert,
                  'Unit Cost': p.costPrice,
                  'Suggested Reorder': Math.max(10, p.minStockAlert * 2)
                }))}
                filename="uniform_low_stock_alerts"
                title="Uniforms Low Stock Alerts"
                headers={['Item Name', 'Size', 'Current Stock', 'Min Alert Buffer', 'Unit Cost', 'Suggested Reorder']}
              />
              <button
                onClick={handleCreateRequisition}
                disabled={submitting || lowStockAlerts.length === 0}
                style={{ padding: '9px 16px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: '6px', fontWeight: 600, cursor: 'pointer' }}
              >
                Generate Bulk Requisition to Bursar
              </button>
            </div>
          </div>

          <div style={{ background: '#fff', borderRadius: '8px', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
            <div style={{ width: '100%', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
            <table className="portal-table" style={{ width: '100%', minWidth: 600, borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '0.85rem' }}>
                  <th style={{ padding: '12px 16px' }}>Item Name</th>
                  <th style={{ padding: '12px 16px' }}>Size</th>
                  <th style={{ padding: '12px 16px' }}>Current Stock</th>
                  <th style={{ padding: '12px 16px' }}>Min Alert Level</th>
                  <th style={{ padding: '12px 16px' }}>Unit Cost</th>
                  <th style={{ padding: '12px 16px' }}>Suggested Reorder</th>
                </tr>
              </thead>
              <tbody>
                {alertsPage.paginatedItems.map(p => (
                  <tr key={p.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '12px 16px', fontWeight: 600, color: '#1e293b' }}>{p.name}</td>
                    <td style={{ padding: '12px 16px' }}>{p.size}</td>
                    <td style={{ padding: '12px 16px', fontWeight: 700, color: '#dc2626' }}>{p.stockQty}</td>
                    <td style={{ padding: '12px 16px', color: '#64748b' }}>{p.minStockAlert}</td>
                    <td style={{ padding: '12px 16px' }}>${p.costPrice.toFixed(2)}</td>
                    <td style={{ padding: '12px 16px', fontWeight: 600 }}>{Math.max(10, p.minStockAlert * 2)} units</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            <Pagination
              currentPage={alertsPage.currentPage}
              totalItems={alertsPage.totalItems}
              pageSize={alertsPage.pageSize}
              onPageChange={alertsPage.setCurrentPage}
              onPageSizeChange={alertsPage.setPageSize}
              itemLabel="low stock alerts"
            />
          </div>
        </div>
      )}

      {/* TAB 5: Sales & Stock Ledger */}
      {activeTab === 'reports' && (
        <div style={{ background: '#fff', borderRadius: '8px', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#1e293b' }}>
                Uniform Stock Movement & Reversals Ledger
              </h3>
              <p style={{ margin: '4px 0 0 0', color: '#64748b', fontSize: '0.85rem' }}>
                Double-entry stock intake, issuance deductions, and credit note restock transactions.
              </p>
            </div>
            <ExportButton
              data={ledgerEntries.map(entry => ({
                'Timestamp': new Date(entry.createdAt).toLocaleString(),
                'Product': entry.product ? `${entry.product.name} (${entry.product.size})` : 'Product',
                'Type': entry.type.toUpperCase(),
                'Qty Change': entry.qtyChange,
                'Balance After': entry.balanceAfter,
                'Reference': entry.referenceId || '—',
                'Notes': entry.notes || '—'
              }))}
              filename="uniform_stock_ledger"
              title="Uniform Stock Ledger Report"
              headers={['Timestamp', 'Product', 'Type', 'Qty Change', 'Balance After', 'Reference', 'Notes']}
            />
          </div>

          <div style={{ width: '100%', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
          <table className="portal-table" style={{ width: '100%', minWidth: 680, borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '0.85rem' }}>
                <th style={{ padding: '12px 16px' }}>Timestamp</th>
                <th style={{ padding: '12px 16px' }}>Product</th>
                <th style={{ padding: '12px 16px' }}>Type</th>
                <th style={{ padding: '12px 16px' }}>Qty Change</th>
                <th style={{ padding: '12px 16px' }}>Balance After</th>
                <th style={{ padding: '12px 16px' }}>Reference</th>
                <th style={{ padding: '12px 16px' }}>Notes</th>
              </tr>
            </thead>
            <tbody>
              {ledgerPage.paginatedItems.map(entry => (
                <tr key={entry.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '12px 16px', color: '#64748b' }}>
                    {new Date(entry.createdAt).toLocaleDateString()} {new Date(entry.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </td>
                  <td style={{ padding: '12px 16px', fontWeight: 600 }}>
                    {entry.product ? `${entry.product.name} (${entry.product.size})` : 'Product'}
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <span style={{
                      background: entry.type === 'purchase' ? '#f0fdf4' : entry.type === 'return' ? '#eff6ff' : '#fef2f2',
                      color: entry.type === 'purchase' ? '#166534' : entry.type === 'return' ? '#1e40af' : '#991b1b',
                      padding: '3px 8px',
                      borderRadius: 4,
                      fontSize: '0.75rem',
                      fontWeight: 600
                    }}>
                      {entry.type.toUpperCase()}
                    </span>
                  </td>
                  <td style={{ padding: '12px 16px', fontWeight: 700, color: entry.qtyChange > 0 ? '#16a34a' : '#dc2626' }}>
                    {entry.qtyChange > 0 ? `+${entry.qtyChange}` : entry.qtyChange}
                  </td>
                  <td style={{ padding: '12px 16px', fontWeight: 600 }}>{entry.balanceAfter}</td>
                  <td style={{ padding: '12px 16px', color: '#64748b' }}>{entry.referenceId || '—'}</td>
                  <td style={{ padding: '12px 16px', color: '#475569' }}>{entry.notes || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <Pagination
            currentPage={ledgerPage.currentPage}
            totalItems={ledgerPage.totalItems}
            pageSize={ledgerPage.pageSize}
            onPageChange={ledgerPage.setCurrentPage}
            onPageSizeChange={ledgerPage.setPageSize}
            itemLabel="stock movements"
          />
        </div>
      )}

      {/* TAB: REQUIREMENTS CHECKLIST (Admin & Senior Teacher) */}
      {activeTab === 'requirements' && (
        <div style={{ background: '#fff', borderRadius: 10, border: '1px solid #e2e8f0', padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#0f172a' }}>
                Official Dress Code Requirements Checklist
              </h3>
              <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>
                Configured by School Administrators or Teachers with the <strong>Senior Teacher</strong> secondary role. Displayed on the Parent Portal Requirements Checklist tab.
              </p>
            </div>
            <button
              type="button"
              onClick={openAddRequirementModal}
              style={{
                padding: '9px 16px',
                borderRadius: 8,
                background: '#0284c7',
                color: '#fff',
                border: 'none',
                fontWeight: 700,
                fontSize: '0.85rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6
              }}
            >
              <i className="fas fa-plus"></i> Add Requirement Item
            </button>
          </div>

          {requirementsList.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '44px 20px', color: '#64748b', background: '#f8fafc', borderRadius: 8, border: '1px dashed #cbd5e1' }}>
              <i className="fas fa-clipboard-list fa-2x" style={{ color: '#94a3b8', marginBottom: 10 }}></i>
              <div style={{ fontWeight: 700, color: '#334155', marginBottom: 4 }}>No Dress Code Requirements Configured Yet</div>
              <div style={{ fontSize: '0.85rem', marginBottom: 14 }}>
                Add required uniform items here so parents can track what their child owns vs. what is required.
              </div>
              <button
                type="button"
                onClick={openAddRequirementModal}
                style={{
                  padding: '8px 16px',
                  borderRadius: 6,
                  background: '#0284c7',
                  color: '#fff',
                  border: 'none',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                + Add First Requirement Item
              </button>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', minWidth: 680, borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0', textAlign: 'left' }}>
                    <th style={{ padding: '10px 14px' }}>Requirement Item</th>
                    <th style={{ padding: '10px 14px' }}>Category</th>
                    <th style={{ padding: '10px 14px' }}>Req. Qty</th>
                    <th style={{ padding: '10px 14px' }}>Target Gender / Class</th>
                    <th style={{ padding: '10px 14px' }}>Dress Code Notes</th>
                    <th style={{ padding: '10px 14px', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {requirementsList.map(item => (
                    <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '12px 14px', fontWeight: 700, color: '#0f172a' }}>
                        {item.name}
                        {item.isSeasonal && (
                          <span style={{ marginLeft: 8, fontSize: '0.7rem', padding: '2px 6px', borderRadius: 4, background: '#fef3c7', color: '#b45309', fontWeight: 700 }}>
                            Winter / Seasonal
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '12px 14px', color: '#475569' }}>{item.category}</td>
                      <td style={{ padding: '12px 14px', fontWeight: 700 }}>x{item.requiredQty}</td>
                      <td style={{ padding: '12px 14px', color: '#475569' }}>
                        {item.gender} • {item.classLevel || 'All Classes'}
                      </td>
                      <td style={{ padding: '12px 14px', color: '#64748b' }}>{item.seasonNotes}</td>
                      <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 8 }}>
                          <button
                            type="button"
                            onClick={() => openEditRequirementModal(item)}
                            style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontWeight: 600, fontSize: '0.78rem', cursor: 'pointer' }}
                          >
                            <i className="fas fa-edit"></i> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRequirement(item.id)}
                            style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', fontWeight: 600, fontSize: '0.78rem', cursor: 'pointer' }}
                          >
                            <i className="fas fa-trash"></i> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
        </>
      )}

      {/* Modal: Add / Edit Requirement Checklist Item */}
      {showRequirementModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}>
          <div style={{ background: '#fff', padding: '24px', borderRadius: '10px', width: '520px', maxWidth: '100%', maxHeight: '90vh', overflowY: 'auto' }}>
            <h3 style={{ margin: '0 0 16px 0', fontSize: '1.2rem', fontWeight: 700 }}>
              {editingRequirementId ? 'Edit Dress Code Requirement' : 'Add Dress Code Requirement'}
            </h3>
            <form onSubmit={handleSaveRequirement}>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 4 }}>Requirement Item Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Official School Blazer"
                  value={requirementForm.name}
                  onChange={e => setRequirementForm({ ...requirementForm, name: e.target.value })}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, marginBottom: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 4 }}>Category</label>
                  <select
                    value={requirementForm.category}
                    onChange={e => setRequirementForm({ ...requirementForm, category: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                  >
                    <option value="Uniform">Uniform</option>
                    <option value="Sports">Sports</option>
                    <option value="Accessories">Accessories</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 4 }}>Required Quantity *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={requirementForm.requiredQty}
                    onChange={e => setRequirementForm({ ...requirementForm, requiredQty: Math.max(1, Number(e.target.value) || 1) })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, marginBottom: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 4 }}>Target Gender</label>
                  <select
                    value={requirementForm.gender}
                    onChange={e => setRequirementForm({ ...requirementForm, gender: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                  >
                    <option value="UNISEX">All / Unisex</option>
                    <option value="BOYS">Boys Only</option>
                    <option value="GIRLS">Girls Only</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 4 }}>Target Class / Grade</label>
                  <input
                    type="text"
                    placeholder="All (or e.g. Grade 7, Form 1)"
                    value={requirementForm.classLevel}
                    onChange={e => setRequirementForm({ ...requirementForm, classLevel: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: 12 }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 4 }}>Link to Store Product (Optional)</label>
                <select
                  value={requirementForm.linkedProductId}
                  onChange={e => setRequirementForm({ ...requirementForm, linkedProductId: e.target.value })}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                >
                  <option value="">Auto-match by name in School Store</option>
                  {products.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.size}) — ${p.sellingPrice.toFixed(2)}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ marginBottom: 12 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={requirementForm.isSeasonal}
                    onChange={e => setRequirementForm({
                      ...requirementForm,
                      isSeasonal: e.target.checked,
                      seasonNotes: e.target.checked ? 'Required winter dress code' : 'Standard daily curriculum dress code'
                    })}
                  />
                  <span>Winter / Seasonal Dress Code Item</span>
                </label>
              </div>

              <div style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 4 }}>Dress Code Note / Description</label>
                <input
                  type="text"
                  value={requirementForm.seasonNotes}
                  onChange={e => setRequirementForm({ ...requirementForm, seasonNotes: e.target.value })}
                  placeholder="Standard daily curriculum dress code"
                  style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setShowRequirementModal(false)}
                  style={{ padding: '8px 14px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ padding: '8px 18px', borderRadius: 6, border: 'none', background: '#0284c7', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
                >
                  {editingRequirementId ? 'Update Requirement' : 'Save Requirement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Product */}
      {showAddProductModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}>
          <div style={{ background: '#fff', padding: '20px', borderRadius: '8px', width: '500px', maxWidth: '100%', maxHeight: '90vh', overflowY: 'auto' }}>
            <h3 style={{ margin: '0 0 16px 0', fontSize: '1.2rem', fontWeight: 700 }}>Add Uniform Product</h3>
            <form onSubmit={handleCreateProduct}>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 4 }}>Product Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Winter Woollen Blazer"
                  value={productForm.name}
                  onChange={e => setProductForm({ ...productForm, name: e.target.value })}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 12 }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>Category</label>
                    <button
                      type="button"
                      onClick={() => setShowInlineCategory(v => !v)}
                      style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                    >
                      {showInlineCategory ? 'Close' : '+ Add Category'}
                    </button>
                  </div>
                  <select
                    value={productForm.categoryId}
                    onChange={e => setProductForm({ ...productForm, categoryId: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                  >
                    <option value="">Select Category (Optional)</option>
                    {categories.map(cat => (
                      <option key={cat.id} value={cat.id}>{cat.name}</option>
                    ))}
                  </select>
                  {showInlineCategory && (
                    <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                      <input
                        type="text"
                        placeholder="e.g. Blazers, Sportswear..."
                        value={newCategoryName}
                        onChange={e => setNewCategoryName(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleCreateCategory();
                          }
                        }}
                        style={{ flex: 1, padding: '6px 8px', borderRadius: 6, border: '1px solid #93c5fd', fontSize: '0.82rem' }}
                      />
                      <button
                        type="button"
                        disabled={creatingCategory}
                        onClick={handleCreateCategory}
                        style={{ padding: '6px 12px', borderRadius: 6, border: 'none', background: '#2563eb', color: '#fff', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        {creatingCategory ? '...' : 'Add'}
                      </button>
                    </div>
                  )}
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 4 }}>Gender</label>
                  <select
                    value={productForm.gender}
                    onChange={e => setProductForm({ ...productForm, gender: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                  >
                    <option value="UNISEX">Unisex</option>
                    <option value="BOYS">Boys</option>
                    <option value="GIRLS">Girls</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 4 }}>Size *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 32, M, 14"
                    value={productForm.size}
                    onChange={e => setProductForm({ ...productForm, size: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 4 }}>Age / Stage</label>
                  <input
                    type="text"
                    placeholder="e.g. Primary, Secondary"
                    value={productForm.ageRange}
                    onChange={e => setProductForm({ ...productForm, ageRange: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 4 }}>Cost Price ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="25.00"
                    value={productForm.costPrice}
                    onChange={e => setProductForm({ ...productForm, costPrice: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 4 }}>Selling Price ($) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="40.00"
                    value={productForm.sellingPrice}
                    onChange={e => setProductForm({ ...productForm, sellingPrice: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 4 }}>Initial Stock</label>
                  <input
                    type="number"
                    min="0"
                    value={productForm.stockQty}
                    onChange={e => setProductForm({ ...productForm, stockQty: Number(e.target.value) })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                  />
                </div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>Barcode</label>
                    <span style={{ fontSize: '0.72rem', color: '#0284c7', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <i className="fas fa-lock" style={{ fontSize: '0.65rem' }} /> Auto-Generated
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      type="text"
                      readOnly
                      placeholder="Auto-generated barcode"
                      value={productForm.barcode || generateUniformBarcode()}
                      style={{
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: 6,
                        border: '1px solid #cbd5e1',
                        backgroundColor: '#f8fafc',
                        color: '#334155',
                        cursor: 'not-allowed',
                        fontFamily: 'monospace',
                        fontWeight: 600
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setProductForm(prev => ({ ...prev, barcode: generateUniformBarcode() }))}
                      title="Regenerate Barcode"
                      style={{
                        padding: '8px 12px',
                        background: '#e0f2fe',
                        border: '1px solid #bae6fd',
                        borderRadius: 6,
                        color: '#0369a1',
                        cursor: 'pointer',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        whiteSpace: 'nowrap'
                      }}
                    >
                      <i className="fas fa-sync-alt" />
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
                <button
                  type="button"
                  onClick={() => setShowAddProductModal(false)}
                  style={{ padding: '8px 14px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ padding: '8px 18px', borderRadius: 6, border: 'none', background: '#0284c7', color: '#fff', fontWeight: 600 }}
                >
                  Save Product
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: New Kit */}
      {showAddKitModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{ background: '#fff', padding: '24px', borderRadius: '8px', width: '560px', maxWidth: '90%', maxHeight: '90vh', overflowY: 'auto' }}>
            <h3 style={{ margin: '0 0 16px 0', fontSize: '1.2rem', fontWeight: 700 }}>Build New Uniform Kit</h3>
            <form onSubmit={handleCreateKit}>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 4 }}>Kit Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Form 1 Boys Full Winter Bundle"
                  value={kitForm.name}
                  onChange={e => setKitForm({ ...kitForm, name: e.target.value })}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 4 }}>Target Class Level</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Form 1"
                    value={kitForm.classLevel}
                    onChange={e => setKitForm({ ...kitForm, classLevel: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 4 }}>Gender</label>
                  <select
                    value={kitForm.gender}
                    onChange={e => setKitForm({ ...kitForm, gender: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                  >
                    <option value="UNISEX">Unisex</option>
                    <option value="BOYS">Boys</option>
                    <option value="GIRLS">Girls</option>
                  </select>
                </div>
              </div>

              <div style={{ marginBottom: 14 }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 6 }}>Select Bundle Items *</label>
                <div style={{ maxHeight: 200, overflowY: 'auto', border: '1px solid #cbd5e1', borderRadius: 6, padding: 8 }}>
                  {products.map(p => (
                    <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', fontSize: '0.85rem', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={kitForm.selectedProductIds.includes(p.id)}
                        onChange={e => {
                          if (e.target.checked) {
                            setKitForm({ ...kitForm, selectedProductIds: [...kitForm.selectedProductIds, p.id] });
                          } else {
                            setKitForm({ ...kitForm, selectedProductIds: kitForm.selectedProductIds.filter(id => id !== p.id) });
                          }
                        }}
                      />
                      <span>{p.name} ({p.size}) — ${p.sellingPrice.toFixed(2)}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
                <button
                  type="button"
                  onClick={() => setShowAddKitModal(false)}
                  style={{ padding: '8px 14px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ padding: '8px 18px', borderRadius: 6, border: 'none', background: '#0284c7', color: '#fff', fontWeight: 600 }}
                >
                  Save Kit Bundle
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
