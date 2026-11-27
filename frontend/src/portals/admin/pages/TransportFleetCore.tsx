import React, { useState, useEffect, useCallback } from 'react';
import api, { BASE_URL } from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import SkeletonLoader from '../../../components/shared/SkeletonLoader';

type FleetTab = 'live' | 'vehicles' | 'drivers' | 'routes' | 'allocations' | 'billing';

interface BillingSummary {
  transportTier: 'basic' | 'standard' | 'premium';
  termId: string;
  year: number;
  activeTransportedStudents: number;
  ratePerStudent: number;
  standardTierFee: number;
  totalSmsUsed: number;
  includedSmsPerStudent: number;
  extraSmsCount: number;
  extraSmsRate: number;
  extraSmsFee: number;
  totalEstimatedBill: number;
}

interface LiveBusItem {
  routeId: string;
  routeName: string;
  vehicle: string;
  driver: string;
  tripStatus: string;
  tripType: string | null;
  lastStatusLabel: string | null;
  problemType: string | null;
  totalExpected: number;
  boarded: number;
  absent: number;
  missing: number;
  didNotBoardFlags: Array<{
    studentId: string;
    studentCode: string;
    studentName: string;
    grade: string;
    stopName: string;
    guardianPhone: string | null;
    flag: string;
  }>;
}

interface ComplianceAlert {
  id: string;
  entityType: 'VEHICLE' | 'DRIVER';
  entityId: string;
  entityName: string;
  category: 'INSURANCE' | 'FITNESS' | 'SERVICE' | 'LICENCE';
  severity: 'CRITICAL' | 'WARNING';
  dueDate: string;
  message: string;
}

interface DriverItem {
  id: string;
  fullName: string;
  licenceNo: string;
  licenceExpiry?: string | null;
  phone: string;
  status: string;
  userId?: string | null;
  vehicles?: Array<{ id: string; name: string; regNo?: string | null }>;
}

interface VehicleItem {
  id: string;
  name: string;
  regNo: string;
  type: string;
  capacity: number;
  ownerType: string;
  ownerName?: string | null;
  driverId?: string | null;
  driver?: { id: string; fullName: string; phone: string } | null;
  insuranceExpiry?: string | null;
  fitnessExpiry?: string | null;
  serviceDue?: string | null;
  status: string;
  photoUrl?: string | null;
  activeAllocations: number;
  seatsLeft: number;
}

interface RouteStopItem {
  id?: string;
  stopName: string;
  stopOrder: number;
  feePerTerm: number;
  feePerMonth: number;
  latitude?: number | null;
  longitude?: number | null;
}

interface RouteItem {
  id: string;
  name: string;
  vehicleId?: string | null;
  driverId?: string | null;
  status: string;
  description?: string | null;
  assignedVehicle?: { id: string; name: string; regNo?: string | null; capacity: number } | null;
  assignedDriver?: { id: string; fullName: string; phone: string } | null;
  routeStops: RouteStopItem[];
  seatsLeft: number | null;
  activeAllocations: number;
}

interface AllocationItem {
  id: string;
  studentId: string;
  student?: { id: string; studentId: string; name: string; class?: { name: string } | null };
  route?: { id: string; name: string } | null;
  stop?: { id: string; stopName: string; stopOrder: number } | null;
  vehicle?: { id: string; name: string; regNo?: string | null; capacity: number } | null;
  tripType: string;
  paymentPlan: string;
  transportType: string;
  collectedBySchool: boolean;
  feeAmount: number;
  invoiceId?: string | null;
  status: string;
  startDate: string;
  endDate?: string | null;
}

interface StudentOption {
  id: string;
  studentId: string;
  name: string;
  class?: { name: string } | null;
}

const ZW_PHONE_REGEX = /^\+263[1-9]\d{8}$/;

export default function TransportFleetCore() {
  const { showToast } = useToast();
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [transportEnabled, setTransportEnabled] = useState(false);
  const [transportTier, setTransportTier] = useState<'basic' | 'standard' | 'premium'>('basic');
  const [togglingModule, setTogglingModule] = useState(false);
  const [updatingTier, setUpdatingTier] = useState(false);
  const [billingSummary, setBillingSummary] = useState<BillingSummary | null>(null);
  const [billingTermId, setBillingTermId] = useState('term_1');
  const [billingYear, setBillingYear] = useState(new Date().getFullYear());

  const [activeTab, setActiveTab] = useState<FleetTab>('vehicles');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ACTIVE');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const [alerts, setAlerts] = useState<ComplianceAlert[]>([]);
  const [liveBuses, setLiveBuses] = useState<LiveBusItem[]>([]);
  const [vehicles, setVehicles] = useState<VehicleItem[]>([]);
  const [drivers, setDrivers] = useState<DriverItem[]>([]);
  const [routes, setRoutes] = useState<RouteItem[]>([]);
  const [allocations, setAllocations] = useState<AllocationItem[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);

  // Modals
  const [showVehicleModal, setShowVehicleModal] = useState(false);
  const [editingVehicleId, setEditingVehicleId] = useState<string | null>(null);
  const [vehicleForm, setVehicleForm] = useState({
    name: '', regNo: '', type: 'Bus', capacity: 30, ownerType: 'School Owned', ownerName: '',
    driverId: '', insuranceExpiry: '', fitnessExpiry: '', serviceDue: '', status: 'Active'
  });

  const [showDriverModal, setShowDriverModal] = useState(false);
  const [editingDriverId, setEditingDriverId] = useState<string | null>(null);
  const [driverForm, setDriverForm] = useState({
    fullName: '', licenceNo: '', licenceExpiry: '', phone: '+263', status: 'Active'
  });

  const [showRouteModal, setShowRouteModal] = useState(false);
  const [editingRouteId, setEditingRouteId] = useState<string | null>(null);
  const [routeForm, setRouteForm] = useState<{
    name: string; vehicleId: string; driverId: string; status: string; stops: RouteStopItem[];
  }>({
    name: '', vehicleId: '', driverId: '', status: 'Active',
    stops: [{ stopName: '', stopOrder: 1, feePerTerm: 80, feePerMonth: 30 }]
  });

  const [showAllocModal, setShowAllocModal] = useState(false);
  const [allocForm, setAllocForm] = useState({
    studentId: '', routeId: '', stopId: '', vehicleId: '', tripType: 'Return',
    paymentPlan: 'Per Term', transportType: 'School Bus', collectedBySchool: true,
    feeAmount: ''
  });

  const checkStatus = useCallback(async () => {
    setCheckingStatus(true);
    try {
      const { data } = await api.get('/api/transport-fleet/status');
      setTransportEnabled(Boolean(data?.transportEnabled));
      if (data?.transportTier) setTransportTier(data.transportTier);
    } catch {
      setTransportEnabled(false);
    } finally {
      setCheckingStatus(false);
    }
  }, []);

  useEffect(() => {
    checkStatus();
  }, [checkStatus]);

  const fetchAlertsAndRefs = useCallback(async () => {
    if (!transportEnabled) return;
    try {
      const [alertRes, vehRes, drvRes, rtRes, stuRes] = await Promise.all([
        api.get('/api/transport-fleet/alerts').catch(() => ({ data: { alerts: [] } })),
        api.get('/api/transport-fleet/vehicles?limit=100').catch(() => ({ data: { items: [] } })),
        api.get('/api/transport-fleet/drivers?limit=100').catch(() => ({ data: { items: [] } })),
        api.get('/api/transport-fleet/routes?limit=100').catch(() => ({ data: { items: [] } })),
        api.get('/api/students?limit=500').catch(() => ({ data: [] }))
      ]);
      setAlerts(alertRes.data?.alerts || []);
      setVehicles(vehRes.data?.items || []);
      setDrivers(drvRes.data?.items || []);
      setRoutes(rtRes.data?.items || []);
      const sData = Array.isArray(stuRes.data) ? stuRes.data : (stuRes.data?.students || stuRes.data?.items || []);
      setStudents(sData);
    } catch {
      // handled per tab
    }
  }, [transportEnabled]);

  const fetchTabData = useCallback(async () => {
    if (!transportEnabled) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: '50',
        ...(search.trim() ? { search: search.trim() } : {})
      });
      if (activeTab === 'live') {
        const { data } = await api.get('/api/transport-fleet/live-dashboard');
        setLiveBuses(data.buses || []);
        setTotalCount((data.buses || []).length);
        setTotalPages(1);
      } else if (activeTab === 'billing') {
        const { data } = await api.get(`/api/transport-fleet/billing-summary?termId=${encodeURIComponent(billingTermId)}&year=${billingYear}`);
        setBillingSummary(data);
        if (data?.transportTier) setTransportTier(data.transportTier);
        setTotalCount(1);
        setTotalPages(1);
      } else if (activeTab === 'vehicles') {
        const { data } = await api.get(`/api/transport-fleet/vehicles?${qs.toString()}`);
        setVehicles(data.items || []);
        setTotalCount(data.total || 0);
        setTotalPages(Math.max(1, data.totalPages || 1));
      } else if (activeTab === 'drivers') {
        const { data } = await api.get(`/api/transport-fleet/drivers?${qs.toString()}`);
        setDrivers(data.items || []);
        setTotalCount(data.total || 0);
        setTotalPages(Math.max(1, data.totalPages || 1));
      } else if (activeTab === 'routes') {
        const { data } = await api.get(`/api/transport-fleet/routes?${qs.toString()}`);
        setRoutes(data.items || []);
        setTotalCount(data.total || 0);
        setTotalPages(Math.max(1, data.totalPages || 1));
      } else {
        qs.set('status', statusFilter);
        const { data } = await api.get(`/api/transport-fleet/allocations?${qs.toString()}`);
        setAllocations(data.items || []);
        setTotalCount(data.total || 0);
        setTotalPages(Math.max(1, data.totalPages || 1));
      }
    } catch {
      showToast('Failed to load transport data', 'error');
    } finally {
      setLoading(false);
    }
  }, [transportEnabled, activeTab, page, search, statusFilter, billingTermId, billingYear, showToast]);

  const handleTierChange = async (tier: 'basic' | 'standard') => {
    if (updatingTier) return;
    setUpdatingTier(true);
    try {
      await api.put('/api/transport-fleet/tier', { transportTier: tier });
      setTransportTier(tier);
      showToast(`Transport tier switched to ${tier.toUpperCase()}`, 'success');
      if (activeTab === 'billing') {
        fetchTabData();
      }
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to update transport tier', 'error');
    } finally {
      setUpdatingTier(false);
    }
  };

  useEffect(() => {
    if (transportEnabled) {
      fetchAlertsAndRefs();
    }
  }, [transportEnabled, fetchAlertsAndRefs]);

  useEffect(() => {
    if (transportEnabled) {
      fetchTabData();
    }
  }, [transportEnabled, fetchTabData]);

  const handleToggleTransport = async (next: boolean) => {
    setTogglingModule(true);
    try {
      await api.put('/api/transport-fleet/toggle', { transportEnabled: next });
      setTransportEnabled(next);
      showToast(next ? 'Transport & Fleet module enabled' : 'Transport & Fleet module disabled', 'success');
    } catch {
      showToast('Failed to update transport module status', 'error');
    } finally {
      setTogglingModule(false);
    }
  };

  // Vehicle handlers
  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      if (editingVehicleId) {
        await api.put(`/api/transport-fleet/vehicles/${editingVehicleId}`, vehicleForm);
        showToast('Vehicle updated', 'success');
      } else {
        await api.post('/api/transport-fleet/vehicles', vehicleForm);
        showToast('Vehicle added to fleet', 'success');
      }
      setShowVehicleModal(false);
      fetchTabData();
      fetchAlertsAndRefs();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to save vehicle', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadVehiclePhoto = async (vehicleId: string, file?: File) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('Photo must be 2MB or smaller', 'warning');
      return;
    }
    const fd = new FormData();
    fd.append('photo', file);
    try {
      await api.post(`/api/transport-fleet/vehicles/${vehicleId}/photo`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      showToast('Vehicle photo updated', 'success');
      fetchTabData();
    } catch {
      showToast('Failed to upload vehicle photo', 'error');
    }
  };

  // Driver handlers
  const handleSaveDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const cleanPhone = driverForm.phone.replace(/[\s-]/g, '').trim();
    if (!ZW_PHONE_REGEX.test(cleanPhone)) {
      showToast('Phone must be +263 followed by 9 digits with no leading 0 (e.g. +263771234567)', 'warning');
      return;
    }
    setSaving(true);
    try {
      if (editingDriverId) {
        await api.put(`/api/transport-fleet/drivers/${editingDriverId}`, { ...driverForm, phone: cleanPhone });
        showToast('Driver updated', 'success');
      } else {
        await api.post('/api/transport-fleet/drivers', { ...driverForm, phone: cleanPhone });
        showToast('Driver added', 'success');
      }
      setShowDriverModal(false);
      fetchTabData();
      fetchAlertsAndRefs();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to save driver', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Route handlers
  const handleSaveRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const orderedStops = routeForm.stops
        .filter(s => s.stopName.trim())
        .map((s, idx) => ({ ...s, stopOrder: Number(s.stopOrder || idx + 1) }))
        .sort((a, b) => a.stopOrder - b.stopOrder);

      const payload = { ...routeForm, stops: orderedStops };
      if (editingRouteId) {
        await api.put(`/api/transport-fleet/routes/${editingRouteId}`, payload);
        showToast('Route & stops updated', 'success');
      } else {
        await api.post('/api/transport-fleet/routes', payload);
        showToast('Route & stops created', 'success');
      }
      setShowRouteModal(false);
      fetchTabData();
      fetchAlertsAndRefs();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to save route', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Allocation handlers
  const selectedRouteForAlloc = routes.find(r => r.id === allocForm.routeId);
  const handleRouteSelectForAlloc = (routeId: string) => {
    const rt = routes.find(r => r.id === routeId);
    const firstStop = rt?.routeStops?.[0];
    const autoFee = firstStop
      ? (allocForm.paymentPlan === 'Per Month' ? firstStop.feePerMonth : firstStop.feePerTerm)
      : '';
    setAllocForm(prev => ({
      ...prev,
      routeId,
      stopId: firstStop?.id || '',
      vehicleId: rt?.vehicleId || '',
      feeAmount: autoFee !== '' ? String(autoFee) : ''
    }));
  };

  const handleStopSelectForAlloc = (stopId: string) => {
    const stop = selectedRouteForAlloc?.routeStops.find(s => s.id === stopId);
    const autoFee = stop ? (allocForm.paymentPlan === 'Per Month' ? stop.feePerMonth : stop.feePerTerm) : '';
    setAllocForm(prev => ({
      ...prev,
      stopId,
      feeAmount: autoFee !== '' ? String(autoFee) : prev.feeAmount
    }));
  };

  const handleCreateAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const { data } = await api.post('/api/transport-fleet/allocations', {
        ...allocForm,
        feeAmount: allocForm.feeAmount !== '' ? Number(allocForm.feeAmount) : undefined
      });
      showToast(data?.billingNote || 'Student transport allocated', 'success');
      setShowAllocModal(false);
      fetchTabData();
      fetchAlertsAndRefs();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to allocate student', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateAllocStatus = async (allocId: string, status: 'ACTIVE' | 'SUSPENDED' | 'DROPPED') => {
    try {
      await api.patch(`/api/transport-fleet/allocations/${allocId}/status`, { status });
      showToast(`Allocation marked ${status}`, 'success');
      fetchTabData();
      fetchAlertsAndRefs();
    } catch {
      showToast('Failed to update allocation status', 'error');
    }
  };

  if (checkingStatus) {
    return <SkeletonLoader type="card" count={3} />;
  }

  if (!transportEnabled) {
    return (
      <div style={{ maxWidth: 680, margin: '40px auto', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 18, padding: '36px 28px', textAlign: 'center', boxShadow: '0 10px 25px rgba(15,23,42,0.06)' }}>
        <div style={{ width: 64, height: 64, borderRadius: 16, background: '#eff6ff', color: '#2563eb', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.6rem', marginBottom: 16 }}>
          <i className="fas fa-bus"></i>
        </div>
        <h2 style={{ margin: '0 0 8px', fontSize: '1.35rem', fontWeight: 800, color: '#0f172a' }}>Transport &amp; Fleet Module is Disabled</h2>
        <p style={{ margin: '0 0 22px', color: '#64748b', fontSize: '0.92rem' }}>
          Transport is optional per school. While disabled, transport routes are hidden and no transport fees are added to student invoices.
        </p>
        <button
          type="button"
          disabled={togglingModule}
          onClick={() => handleToggleTransport(true)}
          className="portal-btn-primary"
          style={{ padding: '11px 24px', borderRadius: 10, fontWeight: 700 }}
        >
          {togglingModule ? 'Enabling...' : 'Enable Transport & Fleet Module'}
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Executive Header */}
      <div style={{
        background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
        borderRadius: 16,
        padding: '24px 28px',
        color: '#ffffff',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 14
      }}>
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'rgba(59,130,246,0.2)', border: '1px solid rgba(96,165,250,0.35)', color: '#93c5fd', padding: '4px 12px', borderRadius: 999, fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
            <i className="fas fa-bus"></i> Fleet &amp; Student Transport Core
          </div>
          <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 800, color: '#ffffff' }}>Transport &amp; Fleet Management</h1>
          <p style={{ margin: '4px 0 0', fontSize: '0.88rem', color: '#94a3b8' }}>
            Manage school &amp; hired vehicles, drivers, ordered stops with stop-level fees, capacity-checked allocations, and 30-day compliance alerts.
          </p>
        </div>
        <button
          type="button"
          disabled={togglingModule}
          onClick={() => handleToggleTransport(false)}
          style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.16)', color: '#e2e8f0', padding: '8px 14px', borderRadius: 10, fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}
        >
          Disable Module
        </button>
      </div>

      {/* 30-Day Compliance Alerts */}
      {alerts.length > 0 && (
        <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 14, padding: '14px 18px' }}>
          <div style={{ fontWeight: 800, fontSize: '0.84rem', color: '#92400e', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
            <i className="fas fa-exclamation-triangle" style={{ color: '#d97706' }}></i>
            Compliance &amp; Maintenance Alerts ({alerts.length})
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {alerts.slice(0, 8).map(a => (
              <span key={a.id} style={{
                padding: '5px 10px',
                borderRadius: 8,
                fontSize: '0.78rem',
                fontWeight: 700,
                background: a.severity === 'CRITICAL' ? '#fee2e2' : '#fef3c7',
                color: a.severity === 'CRITICAL' ? '#b91c1c' : '#92400e',
                border: `1px solid ${a.severity === 'CRITICAL' ? '#fecaca' : '#fde68a'}`
              }}>
                {a.entityName}: {a.message}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Tabs + Search + Primary Action */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'inline-flex', gap: 6, background: '#f1f5f9', padding: 5, borderRadius: 12, border: '1px solid #e2e8f0', flexWrap: 'wrap' }}>
          {([
            { id: 'live', label: 'Live Bus Dashboard', icon: 'fa-broadcast-tower' },
            { id: 'vehicles', label: 'Vehicles', icon: 'fa-bus' },
            { id: 'drivers', label: 'Drivers', icon: 'fa-id-card' },
            { id: 'routes', label: 'Routes & Stops', icon: 'fa-route' },
            { id: 'allocations', label: 'Student Allocations', icon: 'fa-users' },
            { id: 'billing', label: 'Billing & Tier', icon: 'fa-file-invoice-dollar' }
          ] as const).map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => { setActiveTab(t.id); setPage(1); }}
              style={{
                padding: '9px 15px',
                borderRadius: 9,
                border: 'none',
                background: activeTab === t.id ? '#0f172a' : 'transparent',
                color: activeTab === t.id ? '#ffffff' : '#475569',
                fontWeight: activeTab === t.id ? 700 : 600,
                fontSize: '0.85rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7
              }}
            >
              <i className={`fas ${t.icon}`}></i> {t.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="portal-input"
            placeholder={`Search ${activeTab}...`}
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
            style={{ width: 220, height: 38, borderRadius: 10 }}
          />
          {activeTab === 'allocations' && (
            <select
              className="portal-input"
              value={statusFilter}
              onChange={e => { setStatusFilter(e.target.value); setPage(1); }}
              style={{ width: 130, height: 38, borderRadius: 10 }}
            >
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="DROPPED">History / Dropped</option>
              <option value="ALL">All Statuses</option>
            </select>
          )}
          <button
            type="button"
            className="portal-btn-primary"
            style={{ height: 38, borderRadius: 10, padding: '0 16px', fontWeight: 700 }}
            onClick={() => {
              if (activeTab === 'live') {
                fetchTabData();
              } else if (activeTab === 'vehicles') {
                setEditingVehicleId(null);
                setVehicleForm({ name: '', regNo: '', type: 'Bus', capacity: 30, ownerType: 'School Owned', ownerName: '', driverId: '', insuranceExpiry: '', fitnessExpiry: '', serviceDue: '', status: 'Active' });
                setShowVehicleModal(true);
              } else if (activeTab === 'drivers') {
                setEditingDriverId(null);
                setDriverForm({ fullName: '', licenceNo: '', licenceExpiry: '', phone: '+263', status: 'Active' });
                setShowDriverModal(true);
              } else if (activeTab === 'routes') {
                setEditingRouteId(null);
                setRouteForm({ name: '', vehicleId: '', driverId: '', status: 'Active', stops: [{ stopName: '', stopOrder: 1, feePerTerm: 80, feePerMonth: 30 }] });
                setShowRouteModal(true);
              } else {
                setAllocForm({ studentId: '', routeId: '', stopId: '', vehicleId: '', tripType: 'Return', paymentPlan: 'Per Term', transportType: 'School Bus', collectedBySchool: true, feeAmount: '' });
                setShowAllocModal(true);
              }
            }}
          >
            {activeTab === 'live' ? 'Refresh Live' : `+ Add ${activeTab === 'vehicles' ? 'Vehicle' : activeTab === 'drivers' ? 'Driver' : activeTab === 'routes' ? 'Route' : 'Allocation'}`}
          </button>
        </div>
      </div>

      {/* Main List Card */}
      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 16, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: 20 }}><SkeletonLoader type="table" rows={6} columns={6} /></div>
        ) : activeTab === 'live' ? (
          <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 16 }}>
            {liveBuses.length === 0 ? (
              <div style={{ padding: 36, textAlign: 'center', color: '#94a3b8' }}>No active bus routes configured yet.</div>
            ) : (
              liveBuses.map(bus => (
                <div key={bus.routeId} style={{ border: '1px solid #e2e8f0', borderRadius: 14, padding: 16, background: '#f8fafc' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '1.05rem', color: '#0f172a' }}>{bus.routeName}</div>
                      <div style={{ fontSize: '0.82rem', color: '#64748b' }}>{bus.vehicle} &bull; Driver: {bus.driver}</div>
                    </div>
                    <span style={{
                      padding: '4px 12px', borderRadius: 999, fontSize: '0.76rem', fontWeight: 800,
                      background: bus.problemType ? '#fee2e2' : bus.tripStatus === 'IN_PROGRESS' ? '#dbeafe' : bus.tripStatus === 'COMPLETED' ? '#dcfce7' : '#e2e8f0',
                      color: bus.problemType ? '#b91c1c' : bus.tripStatus === 'IN_PROGRESS' ? '#1d4ed8' : bus.tripStatus === 'COMPLETED' ? '#15803d' : '#475569'
                    }}>
                      {bus.problemType ? `DELAY: ${bus.problemType}` : bus.tripStatus}
                    </span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: bus.didNotBoardFlags.length > 0 ? 14 : 0 }}>
                    <div style={{ background: '#fff', padding: 10, borderRadius: 10, border: '1px solid #e2e8f0', textAlign: 'center' }}><div style={{ fontSize: '0.72rem', color: '#64748b' }}>Boarded / Total</div><strong style={{ fontSize: '1.1rem', color: '#2563eb' }}>{bus.boarded} / {bus.totalExpected}</strong></div>
                    <div style={{ background: '#fff', padding: 10, borderRadius: 10, border: '1px solid #e2e8f0', textAlign: 'center' }}><div style={{ fontSize: '0.72rem', color: '#64748b' }}>Absent</div><strong style={{ fontSize: '1.1rem', color: '#d97706' }}>{bus.absent}</strong></div>
                    <div style={{ background: '#fff', padding: 10, borderRadius: 10, border: '1px solid #e2e8f0', textAlign: 'center' }}><div style={{ fontSize: '0.72rem', color: '#64748b' }}>Missing</div><strong style={{ fontSize: '1.1rem', color: bus.missing > 0 ? '#dc2626' : '#059669' }}>{bus.missing}</strong></div>
                    <div style={{ background: '#fff', padding: 10, borderRadius: 10, border: '1px solid #e2e8f0', textAlign: 'center' }}><div style={{ fontSize: '0.72rem', color: '#64748b' }}>Last Check-in</div><strong style={{ fontSize: '0.85rem' }}>{bus.lastStatusLabel || '—'}</strong></div>
                  </div>

                  {bus.didNotBoardFlags.length > 0 && (
                    <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 10, padding: 12 }}>
                      <div style={{ fontWeight: 800, fontSize: '0.82rem', color: '#b91c1c', marginBottom: 8 }}>
                        <i className="fas fa-flag" style={{ marginRight: 6 }}></i>
                        Did Not Board — Call Parent ({bus.didNotBoardFlags.length})
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {bus.didNotBoardFlags.map(f => (
                          <div key={f.studentId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#fff', padding: '8px 12px', borderRadius: 8, fontSize: '0.82rem' }}>
                            <span><strong>{f.studentName}</strong> ({f.grade}) &bull; {f.stopName}</span>
                            {f.guardianPhone ? (
                              <a href={`tel:${f.guardianPhone}`} style={{ color: '#dc2626', fontWeight: 700, textDecoration: 'none' }}>
                                <i className="fas fa-phone" style={{ marginRight: 5 }}></i>{f.guardianPhone}
                              </a>
                            ) : <span style={{ color: '#94a3b8' }}>No phone</span>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        ) : activeTab === 'vehicles' ? (
          vehicles.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8' }}>No vehicles found. Add your first school or hired vehicle.</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="portal-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                    <th style={{ padding: 12 }}>Vehicle</th>
                    <th style={{ padding: 12 }}>Reg No &amp; Type</th>
                    <th style={{ padding: 12 }}>Seats Left</th>
                    <th style={{ padding: 12 }}>Owner &amp; Driver</th>
                    <th style={{ padding: 12 }}>Compliance</th>
                    <th style={{ padding: 12 }}>Status</th>
                    <th style={{ padding: 12 }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {vehicles.map(v => (
                    <tr key={v.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: 12 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          {v.photoUrl ? (
                            <img src={`${BASE_URL}${v.photoUrl}`} alt={v.name} style={{ width: 42, height: 42, borderRadius: 8, objectFit: 'cover', border: '1px solid #e2e8f0' }} />
                          ) : (
                            <div style={{ width: 42, height: 42, borderRadius: 8, background: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b' }}><i className="fas fa-bus"></i></div>
                          )}
                          <span style={{ fontWeight: 700, color: '#0f172a' }}>{v.name}</span>
                        </div>
                      </td>
                      <td style={{ padding: 12 }}>
                        <div style={{ fontWeight: 700, fontFamily: 'monospace' }}>{v.regNo}</div>
                        <div style={{ fontSize: '0.76rem', color: '#64748b' }}>{v.type}</div>
                      </td>
                      <td style={{ padding: 12 }}>
                        <span style={{
                          padding: '4px 10px', borderRadius: 999, fontWeight: 700, fontSize: '0.78rem',
                          background: v.seatsLeft === 0 ? '#fee2e2' : '#ecfdf5',
                          color: v.seatsLeft === 0 ? '#b91c1c' : '#065f46'
                        }}>
                          {v.seatsLeft} / {v.capacity} left
                        </span>
                      </td>
                      <td style={{ padding: 12 }}>
                        <div>{v.ownerType}{v.ownerName ? ` (${v.ownerName})` : ''}</div>
                        <div style={{ fontSize: '0.76rem', color: '#64748b' }}>Driver: {v.driver?.fullName || 'Unassigned'}</div>
                      </td>
                      <td style={{ padding: 12, fontSize: '0.76rem', color: '#475569' }}>
                        <div>Ins: {v.insuranceExpiry ? v.insuranceExpiry.slice(0, 10) : '—'}</div>
                        <div>Fit: {v.fitnessExpiry ? v.fitnessExpiry.slice(0, 10) : '—'}</div>
                        <div>Srv: {v.serviceDue ? v.serviceDue.slice(0, 10) : '—'}</div>
                      </td>
                      <td style={{ padding: 12 }}><span style={{ fontWeight: 700, fontSize: '0.78rem' }}>{v.status}</span></td>
                      <td style={{ padding: 12 }}>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="portal-btn-secondary"
                            style={{ padding: '5px 10px', fontSize: '0.76rem', borderRadius: 7 }}
                            onClick={() => {
                              setEditingVehicleId(v.id);
                              setVehicleForm({
                                name: v.name, regNo: v.regNo, type: v.type, capacity: v.capacity,
                                ownerType: v.ownerType, ownerName: v.ownerName || '', driverId: v.driverId || '',
                                insuranceExpiry: v.insuranceExpiry ? v.insuranceExpiry.slice(0, 10) : '',
                                fitnessExpiry: v.fitnessExpiry ? v.fitnessExpiry.slice(0, 10) : '',
                                serviceDue: v.serviceDue ? v.serviceDue.slice(0, 10) : '',
                                status: v.status
                              });
                              setShowVehicleModal(true);
                            }}
                          >Edit</button>
                          <label style={{ padding: '5px 10px', fontSize: '0.76rem', borderRadius: 7, background: '#f1f5f9', border: '1px solid #cbd5e1', cursor: 'pointer', fontWeight: 600 }}>
                            Photo
                            <input type="file" accept="image/jpeg,image/png,image/webp" style={{ display: 'none' }} onChange={e => handleUploadVehiclePhoto(v.id, e.target.files?.[0])} />
                          </label>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : activeTab === 'drivers' ? (
          drivers.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8' }}>No drivers registered yet.</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="portal-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                    <th style={{ padding: 12 }}>Full Name</th>
                    <th style={{ padding: 12 }}>Licence No</th>
                    <th style={{ padding: 12 }}>Licence Expiry</th>
                    <th style={{ padding: 12 }}>Phone (+263)</th>
                    <th style={{ padding: 12 }}>Status</th>
                    <th style={{ padding: 12 }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {drivers.map(d => (
                    <tr key={d.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: 12, fontWeight: 700 }}>{d.fullName}</td>
                      <td style={{ padding: 12, fontFamily: 'monospace' }}>{d.licenceNo}</td>
                      <td style={{ padding: 12 }}>{d.licenceExpiry ? d.licenceExpiry.slice(0, 10) : '—'}</td>
                      <td style={{ padding: 12 }}>{d.phone}</td>
                      <td style={{ padding: 12, fontWeight: 700 }}>{d.status}</td>
                      <td style={{ padding: 12 }}>
                        <button
                          type="button"
                          className="portal-btn-secondary"
                          style={{ padding: '5px 10px', fontSize: '0.76rem', borderRadius: 7 }}
                          onClick={() => {
                            setEditingDriverId(d.id);
                            setDriverForm({
                              fullName: d.fullName,
                              licenceNo: d.licenceNo,
                              licenceExpiry: d.licenceExpiry ? d.licenceExpiry.slice(0, 10) : '',
                              phone: d.phone,
                              status: d.status
                            });
                            setShowDriverModal(true);
                          }}
                        >Edit</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : activeTab === 'routes' ? (
          routes.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8' }}>No routes configured yet.</div>
          ) : (
            <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
              {routes.map(r => (
                <div key={r.id} style={{ border: '1px solid #e2e8f0', borderRadius: 12, padding: 16, background: '#f8fafc' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '1rem', color: '#0f172a' }}>{r.name}</div>
                      <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                        Vehicle: {r.assignedVehicle ? `${r.assignedVehicle.name} (${r.assignedVehicle.regNo})` : 'Unassigned'} &bull; Driver: {r.assignedDriver?.fullName || 'Unassigned'}
                        {r.seatsLeft !== null ? ` • ${r.seatsLeft} seats left` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="portal-btn-secondary"
                      style={{ padding: '6px 12px', fontSize: '0.8rem', borderRadius: 8 }}
                      onClick={() => {
                        setEditingRouteId(r.id);
                        setRouteForm({
                          name: r.name,
                          vehicleId: r.vehicleId || '',
                          driverId: r.driverId || '',
                          status: r.status || 'Active',
                          stops: r.routeStops.length > 0 ? r.routeStops : [{ stopName: '', stopOrder: 1, feePerTerm: 80, feePerMonth: 30 }]
                        });
                        setShowRouteModal(true);
                      }}
                    >Edit Route &amp; Stops</button>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {r.routeStops.map(s => (
                      <div key={s.id || s.stopOrder} style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 9, padding: '6px 12px', fontSize: '0.8rem' }}>
                        <strong>#{s.stopOrder} {s.stopName}</strong>
                        <span style={{ color: '#059669', marginLeft: 8, fontWeight: 700 }}>${s.feePerTerm}/term &bull; ${s.feePerMonth}/mo</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : activeTab === 'billing' ? (
          <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>Transport Subscription Tier &amp; Term Billing</h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#64748b' }}>
                  Standard tier bills $1.50 per active transported student per term. First 10 SMS per student per term are included; extra SMS are billed at $0.04 each.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <select
                  value={billingTermId}
                  onChange={e => setBillingTermId(e.target.value)}
                  className="portal-input"
                  style={{ width: 120 }}
                >
                  <option value="term_1">Term 1</option>
                  <option value="term_2">Term 2</option>
                  <option value="term_3">Term 3</option>
                </select>
                <input
                  type="number"
                  value={billingYear}
                  onChange={e => setBillingYear(Number(e.target.value) || new Date().getFullYear())}
                  className="portal-input"
                  style={{ width: 96 }}
                />
              </div>
            </div>

            {/* Tier Selector Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              {([
                {
                  id: 'basic' as const,
                  title: 'Basic Tier',
                  price: 'Included ($0/student)',
                  desc: 'Fleet records, routes, stops, capacity checks & student fee invoicing (Phase 1 only).',
                  disabled: false
                },
                {
                  id: 'standard' as const,
                  title: 'Standard Tier',
                  price: '$1.50 / student / term',
                  desc: 'Adds offline Driver App, Parent View, Boarding Alerts, Pickup PINs & Live Bus Map (Phases 2–4).',
                  disabled: false
                },
                {
                  id: 'premium' as const,
                  title: 'Premium Tier',
                  price: 'Reserved for later',
                  desc: 'Reserved for hardware GPS trackers (Teltonika / Queclink).',
                  disabled: true
                }
              ]).map(card => {
                const isSelected = transportTier === card.id;
                return (
                  <div
                    key={card.id}
                    style={{
                      border: isSelected ? '2px solid #2563eb' : '1px solid #e2e8f0',
                      background: isSelected ? '#eff6ff' : card.disabled ? '#f8fafc' : '#ffffff',
                      borderRadius: 14,
                      padding: 16,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: 10,
                      opacity: card.disabled ? 0.7 : 1
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: '0.96rem', color: '#0f172a' }}>{card.title}</strong>
                        {isSelected && (
                          <span style={{ fontSize: '0.72rem', fontWeight: 800, background: '#2563eb', color: '#fff', padding: '2px 8px', borderRadius: 999 }}>
                            ACTIVE
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#059669', marginTop: 4 }}>{card.price}</div>
                      <p style={{ fontSize: '0.8rem', color: '#475569', margin: '6px 0 0' }}>{card.desc}</p>
                    </div>
                    {!card.disabled ? (
                      <button
                        type="button"
                        disabled={isSelected || updatingTier}
                        onClick={() => { if (card.id !== 'premium') handleTierChange(card.id); }}
                        className={isSelected ? 'portal-btn-secondary' : 'portal-btn-primary'}
                        style={{ padding: '7px 12px', borderRadius: 8, fontSize: '0.8rem', fontWeight: 700 }}
                      >
                        {isSelected ? 'Current Plan' : updatingTier ? 'Updating...' : `Switch to ${card.title}`}
                      </button>
                    ) : (
                      <button type="button" disabled className="portal-btn-secondary" style={{ padding: '7px 12px', borderRadius: 8, fontSize: '0.8rem' }}>
                        Coming Soon
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Term Usage & Estimated Bill */}
            {billingSummary && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 14 }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b' }}>Active Transported Students</div>
                  <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#0f172a', marginTop: 4 }}>{billingSummary.activeTransportedStudents}</div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>${billingSummary.ratePerStudent.toFixed(2)} / student = ${billingSummary.standardTierFee.toFixed(2)}</div>
                </div>
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 14 }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b' }}>SMS Sent ({billingSummary.termId.replace('_', ' ').toUpperCase()})</div>
                  <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#0f172a', marginTop: 4 }}>{billingSummary.totalSmsUsed}</div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{billingSummary.includedSmsPerStudent} SMS/student included</div>
                </div>
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 14 }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b' }}>Extra SMS (&gt;10/student)</div>
                  <div style={{ fontSize: '1.45rem', fontWeight: 800, color: billingSummary.extraSmsCount > 0 ? '#d97706' : '#0f172a', marginTop: 4 }}>{billingSummary.extraSmsCount}</div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>${billingSummary.extraSmsRate.toFixed(2)} / SMS = ${billingSummary.extraSmsFee.toFixed(2)}</div>
                </div>
                <div style={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 12, padding: 14, color: '#ffffff' }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#94a3b8' }}>Estimated Term Bill</div>
                  <div style={{ fontSize: '1.55rem', fontWeight: 900, color: '#38bdf8', marginTop: 4 }}>${billingSummary.totalEstimatedBill.toFixed(2)}</div>
                  <div style={{ fontSize: '0.75rem', color: '#cbd5e1' }}>{billingSummary.transportTier.toUpperCase()} tier • {billingSummary.year}</div>
                </div>
              </div>
            )}
          </div>
        ) : allocations.length === 0 ? (
          <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8' }}>No transport allocations match your filter.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="portal-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: 12 }}>Student</th>
                  <th style={{ padding: 12 }}>Route &amp; Stop</th>
                  <th style={{ padding: 12 }}>Vehicle</th>
                  <th style={{ padding: 12 }}>Trip &amp; Plan</th>
                  <th style={{ padding: 12 }}>Billing</th>
                  <th style={{ padding: 12 }}>Status</th>
                  <th style={{ padding: 12 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {allocations.map(a => (
                  <tr key={a.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: 12 }}>
                      <div style={{ fontWeight: 700 }}>{a.student?.name}</div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{a.student?.studentId} {a.student?.class?.name ? `• ${a.student.class.name}` : ''}</div>
                    </td>
                    <td style={{ padding: 12 }}>
                      <div style={{ fontWeight: 600 }}>{a.route?.name || a.transportType}</div>
                      <div style={{ fontSize: '0.76rem', color: '#64748b' }}>{a.stop ? `#${a.stop.stopOrder} ${a.stop.stopName}` : 'No stop'}</div>
                    </td>
                    <td style={{ padding: 12 }}>{a.vehicle ? `${a.vehicle.name} (${a.vehicle.regNo})` : '—'}</td>
                    <td style={{ padding: 12 }}>
                      <div>{a.tripType}</div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{a.paymentPlan}</div>
                    </td>
                    <td style={{ padding: 12 }}>
                      {a.collectedBySchool ? (
                        <span style={{ fontWeight: 700, color: '#0f172a' }}>${a.feeAmount.toFixed(2)} {a.invoiceId ? '(Invoiced)' : ''}</span>
                      ) : (
                        <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#b45309', background: '#fef3c7', padding: '3px 8px', borderRadius: 6 }}>
                          Pay direct to operator - not school debt
                        </span>
                      )}
                    </td>
                    <td style={{ padding: 12, fontWeight: 700 }}>{a.status}</td>
                    <td style={{ padding: 12 }}>
                      {a.status === 'ACTIVE' && (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button type="button" onClick={() => handleUpdateAllocStatus(a.id, 'SUSPENDED')} style={{ padding: '4px 8px', fontSize: '0.74rem', borderRadius: 6, border: '1px solid #fde68a', background: '#fef3c7', color: '#92400e', cursor: 'pointer' }}>Suspend</button>
                          <button type="button" onClick={() => handleUpdateAllocStatus(a.id, 'DROPPED')} style={{ padding: '4px 8px', fontSize: '0.74rem', borderRadius: 6, border: '1px solid #fecaca', background: '#fee2e2', color: '#b91c1c', cursor: 'pointer' }}>Drop</button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination (50/page) */}
        <div style={{ padding: '12px 18px', borderTop: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem', color: '#475569' }}>
          <span>Showing page {page} of {totalPages} ({totalCount} records)</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))} className="portal-btn-secondary" style={{ padding: '5px 12px', borderRadius: 7 }}>Prev</button>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))} className="portal-btn-secondary" style={{ padding: '5px 12px', borderRadius: 7 }}>Next</button>
          </div>
        </div>
      </div>

      {/* Vehicle Modal */}
      {showVehicleModal && (
        <div className="portal-modal-overlay">
          <div className="portal-modal" style={{ maxWidth: 560, width: '95%', borderRadius: 18, overflow: 'hidden', background: '#fff' }}>
            <div style={{ background: 'linear-gradient(135deg,#0f172a,#1e293b)', padding: '18px 24px', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '1.1rem' }}>{editingVehicleId ? 'Edit Vehicle' : 'Add Vehicle'}</h3>
              <button type="button" onClick={() => setShowVehicleModal(false)} style={{ background: 'none', border: 'none', color: '#cbd5e1', fontSize: '1.3rem', cursor: 'pointer' }}>&times;</button>
            </div>
            <form onSubmit={handleSaveVehicle} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div><label className="portal-label">Vehicle Name *</label><input required className="portal-input" value={vehicleForm.name} onChange={e => setVehicleForm({ ...vehicleForm, name: e.target.value })} placeholder="e.g. Bus 01" /></div>
                <div><label className="portal-label">Reg No *</label><input required className="portal-input" value={vehicleForm.regNo} onChange={e => setVehicleForm({ ...vehicleForm, regNo: e.target.value.toUpperCase() })} placeholder="AGG 1234" /></div>
                <div><label className="portal-label">Type</label><select className="portal-input" value={vehicleForm.type} onChange={e => setVehicleForm({ ...vehicleForm, type: e.target.value })}><option>Bus</option><option>Kombi</option><option>Mini Bus</option><option>Car</option></select></div>
                <div><label className="portal-label">Capacity *</label><input required type="number" min={1} className="portal-input" value={vehicleForm.capacity} onChange={e => setVehicleForm({ ...vehicleForm, capacity: Number(e.target.value) })} /></div>
                <div><label className="portal-label">Owner Type</label><select className="portal-input" value={vehicleForm.ownerType} onChange={e => setVehicleForm({ ...vehicleForm, ownerType: e.target.value })}><option>School Owned</option><option>Hired</option></select></div>
                <div><label className="portal-label">Owner Name</label><input className="portal-input" value={vehicleForm.ownerName} onChange={e => setVehicleForm({ ...vehicleForm, ownerName: e.target.value })} placeholder="If hired" /></div>
                <div><label className="portal-label">Assigned Driver</label><select className="portal-input" value={vehicleForm.driverId} onChange={e => setVehicleForm({ ...vehicleForm, driverId: e.target.value })}><option value="">Unassigned</option>{drivers.map(d => <option key={d.id} value={d.id}>{d.fullName}</option>)}</select></div>
                <div><label className="portal-label">Status</label><select className="portal-input" value={vehicleForm.status} onChange={e => setVehicleForm({ ...vehicleForm, status: e.target.value })}><option>Active</option><option>In Maintenance</option><option>Grounded</option></select></div>
                <div><label className="portal-label">Insurance Expiry</label><input type="date" className="portal-input" value={vehicleForm.insuranceExpiry} onChange={e => setVehicleForm({ ...vehicleForm, insuranceExpiry: e.target.value })} /></div>
                <div><label className="portal-label">Fitness Expiry</label><input type="date" className="portal-input" value={vehicleForm.fitnessExpiry} onChange={e => setVehicleForm({ ...vehicleForm, fitnessExpiry: e.target.value })} /></div>
                <div><label className="portal-label">Service Due Date</label><input type="date" className="portal-input" value={vehicleForm.serviceDue} onChange={e => setVehicleForm({ ...vehicleForm, serviceDue: e.target.value })} /></div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
                <button type="button" className="portal-btn-secondary" onClick={() => setShowVehicleModal(false)}>Cancel</button>
                <button type="submit" disabled={saving} className="portal-btn-primary">{saving ? 'Saving...' : 'Save Vehicle'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Driver Modal */}
      {showDriverModal && (
        <div className="portal-modal-overlay">
          <div className="portal-modal" style={{ maxWidth: 480, width: '95%', borderRadius: 18, overflow: 'hidden', background: '#fff' }}>
            <div style={{ background: 'linear-gradient(135deg,#0f172a,#1e293b)', padding: '18px 24px', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '1.1rem' }}>{editingDriverId ? 'Edit Driver' : 'Add Driver'}</h3>
              <button type="button" onClick={() => setShowDriverModal(false)} style={{ background: 'none', border: 'none', color: '#cbd5e1', fontSize: '1.3rem', cursor: 'pointer' }}>&times;</button>
            </div>
            <form onSubmit={handleSaveDriver} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div><label className="portal-label">Full Name *</label><input required className="portal-input" value={driverForm.fullName} onChange={e => setDriverForm({ ...driverForm, fullName: e.target.value })} /></div>
              <div><label className="portal-label">Licence No *</label><input required className="portal-input" value={driverForm.licenceNo} onChange={e => setDriverForm({ ...driverForm, licenceNo: e.target.value.toUpperCase() })} /></div>
              <div><label className="portal-label">Licence Expiry</label><input type="date" className="portal-input" value={driverForm.licenceExpiry} onChange={e => setDriverForm({ ...driverForm, licenceExpiry: e.target.value })} /></div>
              <div><label className="portal-label">Phone (+263, 9 digits, no leading 0) *</label><input required className="portal-input" value={driverForm.phone} onChange={e => setDriverForm({ ...driverForm, phone: e.target.value })} placeholder="+263771234567" /></div>
              <div><label className="portal-label">Status</label><select className="portal-input" value={driverForm.status} onChange={e => setDriverForm({ ...driverForm, status: e.target.value })}><option>Active</option><option>Suspended</option><option>Inactive</option></select></div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
                <button type="button" className="portal-btn-secondary" onClick={() => setShowDriverModal(false)}>Cancel</button>
                <button type="submit" disabled={saving} className="portal-btn-primary">{saving ? 'Saving...' : 'Save Driver'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Route & Stops Modal */}
      {showRouteModal && (
        <div className="portal-modal-overlay">
          <div className="portal-modal" style={{ maxWidth: 680, width: '95%', borderRadius: 18, overflow: 'hidden', background: '#fff', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}>
            <div style={{ background: 'linear-gradient(135deg,#0f172a,#1e293b)', padding: '18px 24px', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '1.1rem' }}>{editingRouteId ? 'Edit Route & Stops' : 'Create Route & Ordered Stops'}</h3>
              <button type="button" onClick={() => setShowRouteModal(false)} style={{ background: 'none', border: 'none', color: '#cbd5e1', fontSize: '1.3rem', cursor: 'pointer' }}>&times;</button>
            </div>
            <form onSubmit={handleSaveRoute} style={{ padding: 20, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div><label className="portal-label">Route Name *</label><input required className="portal-input" value={routeForm.name} onChange={e => setRouteForm({ ...routeForm, name: e.target.value })} /></div>
                <div><label className="portal-label">Vehicle</label><select className="portal-input" value={routeForm.vehicleId} onChange={e => setRouteForm({ ...routeForm, vehicleId: e.target.value })}><option value="">Unassigned</option>{vehicles.map(v => <option key={v.id} value={v.id}>{v.name} ({v.regNo})</option>)}</select></div>
                <div><label className="portal-label">Driver</label><select className="portal-input" value={routeForm.driverId} onChange={e => setRouteForm({ ...routeForm, driverId: e.target.value })}><option value="">Unassigned</option>{drivers.map(d => <option key={d.id} value={d.id}>{d.fullName}</option>)}</select></div>
                <div><label className="portal-label">Status</label><select className="portal-input" value={routeForm.status} onChange={e => setRouteForm({ ...routeForm, status: e.target.value })}><option>Active</option><option>Inactive</option></select></div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                <strong style={{ fontSize: '0.85rem' }}>Ordered Stops (Fee belongs to the stop)</strong>
                <button type="button" className="portal-btn-secondary" style={{ padding: '4px 10px', fontSize: '0.78rem' }} onClick={() => setRouteForm(prev => ({ ...prev, stops: [...prev.stops, { stopName: '', stopOrder: prev.stops.length + 1, feePerTerm: 80, feePerMonth: 30 }] }))}>+ Add Stop</button>
              </div>
              {routeForm.stops.map((st, idx) => (
                <div key={idx} style={{ display: 'grid', gridTemplateColumns: '64px 1.6fr 1fr 1fr auto', gap: 8, alignItems: 'center' }}>
                  <input type="number" min={1} className="portal-input" value={st.stopOrder} onChange={e => setRouteForm(prev => ({ ...prev, stops: prev.stops.map((x, i) => i === idx ? { ...x, stopOrder: Number(e.target.value) } : x) }))} title="Order" />
                  <input required className="portal-input" placeholder="Stop Name" value={st.stopName} onChange={e => setRouteForm(prev => ({ ...prev, stops: prev.stops.map((x, i) => i === idx ? { ...x, stopName: e.target.value } : x) }))} />
                  <input type="number" min={0} step="0.01" className="portal-input" placeholder="Term $" value={st.feePerTerm} onChange={e => setRouteForm(prev => ({ ...prev, stops: prev.stops.map((x, i) => i === idx ? { ...x, feePerTerm: Number(e.target.value) } : x) }))} />
                  <input type="number" min={0} step="0.01" className="portal-input" placeholder="Month $" value={st.feePerMonth} onChange={e => setRouteForm(prev => ({ ...prev, stops: prev.stops.map((x, i) => i === idx ? { ...x, feePerMonth: Number(e.target.value) } : x) }))} />
                  <button type="button" onClick={() => setRouteForm(prev => ({ ...prev, stops: prev.stops.filter((_, i) => i !== idx) }))} style={{ background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: 6, width: 30, height: 30, cursor: 'pointer' }}>&times;</button>
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
                <button type="button" className="portal-btn-secondary" onClick={() => setShowRouteModal(false)}>Cancel</button>
                <button type="submit" disabled={saving} className="portal-btn-primary">{saving ? 'Saving...' : 'Save Route'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Student Allocation Modal */}
      {showAllocModal && (
        <div className="portal-modal-overlay">
          <div className="portal-modal" style={{ maxWidth: 560, width: '95%', borderRadius: 18, overflow: 'hidden', background: '#fff' }}>
            <div style={{ background: 'linear-gradient(135deg,#0f172a,#1e293b)', padding: '18px 24px', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '1.1rem' }}>Allocate Student Transport</h3>
              <button type="button" onClick={() => setShowAllocModal(false)} style={{ background: 'none', border: 'none', color: '#cbd5e1', fontSize: '1.3rem', cursor: 'pointer' }}>&times;</button>
            </div>
            <form onSubmit={handleCreateAllocation} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label className="portal-label">Student *</label>
                <select required className="portal-input" value={allocForm.studentId} onChange={e => setAllocForm({ ...allocForm, studentId: e.target.value })}>
                  <option value="">Select Student...</option>
                  {students.map(s => <option key={s.id} value={s.id}>{s.name} ({s.studentId})</option>)}
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className="portal-label">Route</label>
                  <select className="portal-input" value={allocForm.routeId} onChange={e => handleRouteSelectForAlloc(e.target.value)}>
                    <option value="">Select Route...</option>
                    {routes.map(r => <option key={r.id} value={r.id}>{r.name}{r.seatsLeft !== null ? ` (${r.seatsLeft} seats left)` : ''}</option>)}
                  </select>
                </div>
                <div>
                  <label className="portal-label">Stop (Ordered)</label>
                  <select className="portal-input" value={allocForm.stopId} onChange={e => handleStopSelectForAlloc(e.target.value)}>
                    <option value="">Select Stop...</option>
                    {(selectedRouteForAlloc?.routeStops || []).map(s => (
                      <option key={s.id} value={s.id}>#{s.stopOrder} {s.stopName} (${s.feePerTerm}/term)</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="portal-label">Trip Type</label>
                  <select className="portal-input" value={allocForm.tripType} onChange={e => setAllocForm({ ...allocForm, tripType: e.target.value })}>
                    <option>Return</option><option>One Way Morning</option><option>One Way Afternoon</option>
                  </select>
                </div>
                <div>
                  <label className="portal-label">Payment Plan</label>
                  <select className="portal-input" value={allocForm.paymentPlan} onChange={e => setAllocForm({ ...allocForm, paymentPlan: e.target.value })}>
                    <option>Per Term</option><option>Per Month</option>
                  </select>
                </div>
                <div>
                  <label className="portal-label">Transport Type</label>
                  <select className="portal-input" value={allocForm.transportType} onChange={e => setAllocForm({ ...allocForm, transportType: e.target.value })}>
                    <option>School Bus</option><option>Hired</option><option>Walk</option><option>Parent Drop-off</option><option>Private</option><option>None</option>
                  </select>
                </div>
                <div>
                  <label className="portal-label">Fee Amount ($) — Bursar Override</label>
                  <input type="number" min={0} step="0.01" className="portal-input" value={allocForm.feeAmount} onChange={e => setAllocForm({ ...allocForm, feeAmount: e.target.value })} placeholder="Auto-filled from stop" />
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem', fontWeight: 700, cursor: 'pointer', background: allocForm.collectedBySchool ? '#f0fdf4' : '#fef3c7', padding: '10px 12px', borderRadius: 10 }}>
                <input type="checkbox" checked={allocForm.collectedBySchool} onChange={e => setAllocForm({ ...allocForm, collectedBySchool: e.target.checked })} />
                <span>
                  {allocForm.collectedBySchool
                    ? 'Collected by School (posts separate Transport line item to student invoice)'
                    : 'Pay direct to operator - not school debt (no school invoice created)'}
                </span>
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
                <button type="button" className="portal-btn-secondary" onClick={() => setShowAllocModal(false)}>Cancel</button>
                <button type="submit" disabled={saving} className="portal-btn-primary">{saving ? 'Allocating...' : 'Save Allocation'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

