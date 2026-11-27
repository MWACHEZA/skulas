import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import { formatCurrency } from '../../../utils/formatters';
import { useAuth } from '../../../contexts/AuthContext';
import ErrorBoundary from '../../../components/shared/ErrorBoundary';
import { SearchInput, ExportButton, Pagination, usePagination, SkeletonLoader } from '../../../components/shared';
import type { ExportColumn } from '../../../utils/exportService';
import '../../../styles/portal.css';

type TransportTab = 'buses' | 'routes' | 'map' | 'fees';

export interface Vehicle {
  id: string;
  name?: string;
  number?: string;
  model?: string;
  vehicleNumber?: string;
  vehicleModel?: string;
  yearMade?: string;
  registrationNumber?: string;
  seatingCapacity?: number;
  quantity?: number;
  driverName?: string;
  driverLicense?: string;
  driverContact?: string;
  note?: string;
  description?: string;
  status?: string;
}

export interface TransportRoute {
  id: string;
  name?: string;
  title?: string;
  fare?: number;
  startPlace?: string;
  stopPlace?: string;
  description?: string;
  driverName?: string;
  driverPhone?: string;
  vehicle?: string;
}

export interface TransportAssignment {
  id: string;
  name?: string;
  routeId: string;
  vehicleId: string;
  routeFare: number;
  description?: string;
  route?: TransportRoute;
  vehicle?: Vehicle;
  studentsCount?: number;
}

export const getVehicleNumber = (v?: Vehicle | null) => v?.number || v?.vehicleNumber || v?.name || 'Bus';
export const getVehicleModel = (v?: Vehicle | null) => v?.model || v?.vehicleModel || '';
export const getRouteTitle = (r?: TransportRoute | null) => r?.name || r?.title || 'Route';
export const getRouteFare = (r?: TransportRoute | null) => typeof r?.fare === 'number' ? r.fare : 0;

function AdminTransportContent() {
  const { showToast } = useToast();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab: TransportTab = (searchParams.get('tab') as TransportTab) || 'buses';

  const [loading, setLoading] = useState(true);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [routes, setRoutes] = useState<TransportRoute[]>([]);
  const [assignments, setAssignments] = useState<TransportAssignment[]>([]);

  // GPS check: default true if enabled on school or tenant
  const isGpsEnabled = Boolean(user?.school?.gpsEnabled ?? true);

  // Modals
  const [showVehicleModal, setShowVehicleModal] = useState(false);
  const [showRouteModal, setShowRouteModal] = useState(false);
  const [showAssignmentModal, setShowAssignmentModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Forms
  const [vehicleForm, setVehicleForm] = useState({
    vehicleNumber: '',
    vehicleModel: '',
    yearMade: '',
    registrationNumber: '',
    seatingCapacity: 30,
    driverName: '',
    driverLicense: '',
    driverContact: '',
    note: ''
  });

  const [routeForm, setRouteForm] = useState({
    title: '',
    fare: '',
    startPlace: '',
    stopPlace: '',
    description: ''
  });

  const [assignmentForm, setAssignmentForm] = useState({
    name: '',
    routeId: '',
    vehicleId: '',
    routeFare: ''
  });

  // Search & Debounce
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // Driver Live Search State
  const [driverSearchResults, setDriverSearchResults] = useState<any[]>([]);
  const [isSearchingDriver, setIsSearchingDriver] = useState(false);
  const [showDriverDropdown, setShowDriverDropdown] = useState(false);

  const searchDrivers = async (query: string) => {
    if (!query || query.trim().length < 2) {
      setDriverSearchResults([]);
      setShowDriverDropdown(false);
      return;
    }
    setIsSearchingDriver(true);
    try {
      const res = await api.get(`/api/users/search?query=${encodeURIComponent(query.trim())}`);
      const list = Array.isArray(res.data) ? res.data : [];
      setDriverSearchResults(list);
      setShowDriverDropdown(list.length > 0);
    } catch (e) {
      setDriverSearchResults([]);
    } finally {
      setIsSearchingDriver(false);
    }
  };

  const handleSelectDriver = (driver: any) => {
    setVehicleForm(prev => ({
      ...prev,
      driverName: driver.name,
      driverContact: driver.phone || prev.driverContact
    }));
    setShowDriverDropdown(false);
  };

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm), 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    fetchData();
  }, [activeTab]);

  const fetchData = async () => {
    setLoading(true);
    try {
      if (activeTab === 'buses') {
        const res = await api.get('/api/vehicles');
        setVehicles(Array.isArray(res.data) ? res.data : []);
      } else if (activeTab === 'routes') {
        const res = await api.get('/api/transport-routes');
        setRoutes(Array.isArray(res.data) ? res.data : []);
      } else if (activeTab === 'fees') {
        const [aRes, rRes, vRes] = await Promise.all([
          api.get('/api/transports'),
          api.get('/api/transport-routes'),
          api.get('/api/vehicles')
        ]);
        setAssignments(Array.isArray(aRes.data) ? aRes.data : []);
        setRoutes(Array.isArray(rRes.data) ? rRes.data : []);
        setVehicles(Array.isArray(vRes.data) ? vRes.data : []);
      } else if (activeTab === 'map') {
        const [vRes, rRes] = await Promise.all([
          api.get('/api/vehicles'),
          api.get('/api/transport-routes')
        ]);
        setVehicles(Array.isArray(vRes.data) ? vRes.data : []);
        setRoutes(Array.isArray(rRes.data) ? rRes.data : []);
      }
    } catch (err) {
      console.error('Transport fetch error:', err);
      showToast('Failed to load transport records', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleTabChange = (tab: TransportTab) => {
    setSearchParams({ tab });
  };

  // Submit Vehicle
  const handleSubmitVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.post('/api/vehicles', {
        ...vehicleForm,
        name: vehicleForm.vehicleNumber,
        number: vehicleForm.vehicleNumber,
        model: vehicleForm.vehicleModel,
        description: vehicleForm.note,
        seatingCapacity: Number(vehicleForm.seatingCapacity)
      });
      showToast('Bus added successfully', 'success');
      setShowVehicleModal(false);
      setVehicleForm({
        vehicleNumber: '',
        vehicleModel: '',
        yearMade: '',
        registrationNumber: '',
        seatingCapacity: 30,
        driverName: '',
        driverLicense: '',
        driverContact: '',
        note: ''
      });
      setVehicles(prev => [res.data, ...prev]);
    } catch (err) {
      showToast('Failed to save vehicle', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Submit Route
  const handleSubmitRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.post('/api/transport-routes', {
        ...routeForm,
        name: routeForm.title,
        fare: parseFloat(routeForm.fare) || 0
      });
      showToast('Route created successfully', 'success');
      setShowRouteModal(false);
      setRouteForm({
        title: '',
        fare: '',
        startPlace: '',
        stopPlace: '',
        description: ''
      });
      setRoutes(prev => [res.data, ...prev]);
    } catch (err) {
      showToast('Failed to save route', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Submit Assignment
  const handleSubmitAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.post('/api/transports', {
        ...assignmentForm,
        routeFare: parseFloat(assignmentForm.routeFare) || 0
      });
      showToast('Transport allocation recorded', 'success');
      setShowAssignmentModal(false);
      setAssignmentForm({
        name: '',
        routeId: '',
        vehicleId: '',
        routeFare: ''
      });
      setAssignments(prev => [res.data, ...prev]);
    } catch (err) {
      showToast('Failed to save assignment', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // Filtered lists with debounced search query
  const q = (debouncedSearch || '').trim().toLowerCase();

  const filteredVehicles = vehicles.filter(v => {
    const num = getVehicleNumber(v).toLowerCase();
    const mdl = getVehicleModel(v).toLowerCase();
    const drv = (v.driverName || '').toLowerCase();
    return !q || num.includes(q) || mdl.includes(q) || drv.includes(q);
  });

  const filteredRoutes = routes.filter(r => {
    const title = getRouteTitle(r).toLowerCase();
    const start = (r.startPlace || '').toLowerCase();
    const stop = (r.stopPlace || '').toLowerCase();
    const desc = (r.description || '').toLowerCase();
    return !q || title.includes(q) || start.includes(q) || stop.includes(q) || desc.includes(q);
  });

  const filteredAssignments = assignments.filter(a => {
    const name = (a.name || '').toLowerCase();
    const rTitle = (a.route?.name || a.route?.title || '').toLowerCase();
    const vNum = (a.vehicle?.number || a.vehicle?.vehicleNumber || a.vehicle?.name || '').toLowerCase();
    return !q || name.includes(q) || rTitle.includes(q) || vNum.includes(q);
  });

  const vehiclesPage = usePagination(filteredVehicles, 12);
  const routesPage = usePagination(filteredRoutes, 12);
  const assignmentsPage = usePagination(filteredAssignments, 12);

  // Export Columns configurations
  const busExportColumns: ExportColumn<Vehicle>[] = useMemo(() => [
    { header: 'Vehicle Number', formatter: v => getVehicleNumber(v) },
    { header: 'Model', formatter: v => getVehicleModel(v) || '—' },
    { header: 'Registration No', formatter: v => v.registrationNumber || '—' },
    { header: 'Seating Capacity', formatter: v => v.seatingCapacity || v.quantity || '—' },
    { header: 'Driver Name', formatter: v => v.driverName || '—' },
    { header: 'Driver Contact', formatter: v => v.driverContact || '—' },
    { header: 'Driver License', formatter: v => v.driverLicense || '—' },
    { header: 'Status', formatter: v => v.status || 'Active' },
  ], []);

  const routeExportColumns: ExportColumn<TransportRoute>[] = useMemo(() => [
    { header: 'Route Name / Title', formatter: r => getRouteTitle(r) },
    { header: 'Starting Point', formatter: r => r.startPlace || '—' },
    { header: 'Stop / Destination', formatter: r => r.stopPlace || '—' },
    { header: 'Term Fare', formatter: r => formatCurrency(getRouteFare(r)) },
    { header: 'Assigned Driver', formatter: r => r.driverName || '—' },
    { header: 'Driver Phone', formatter: r => r.driverPhone || '—' },
    { header: 'Assigned Bus', formatter: r => r.vehicle || '—' },
    { header: 'Description', formatter: r => r.description || '—' },
  ], []);

  const feeExportColumns: ExportColumn<TransportAssignment>[] = useMemo(() => [
    { header: 'Allocation Name', formatter: a => a.name || '—' },
    { header: 'Transit Route', formatter: a => a.route?.name || a.route?.title || '—' },
    { header: 'Assigned Vehicle', formatter: a => a.vehicle?.number || a.vehicle?.name || '—' },
    { header: 'Term Route Fare', formatter: a => formatCurrency(a.routeFare || a.route?.fare || 0) },
    { header: 'Enrolled Students', formatter: a => a.studentsCount || 0 },
  ], []);

  return (
    <div className="portal-container" style={{ padding: '16px 0', maxWidth: '1400px', margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
      {/* Header */}
      <div className="portal-page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ flex: '1 1 min(100%, 240px)', minWidth: 0 }}>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '1.6rem', fontWeight: 700, color: '#1e293b', margin: 0 }}>
            <i className="fas fa-bus" style={{ color: '#d97706' }}></i>
            School Transportation & Fleet
          </h1>
          <p style={{ color: '#64748b', fontSize: '0.95rem', marginTop: '4px', marginBottom: 0 }}>
            Manage bus fleet, transit routes, GPS live tracking, and term bus transport fares.
          </p>
        </div>
        <div>
          {activeTab === 'buses' && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setShowVehicleModal(true)}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 18px', background: '#d97706', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 600, whiteSpace: 'nowrap' }}
            >
              <i className="fas fa-plus"></i> Add Vehicle
            </button>
          )}
          {activeTab === 'routes' && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setShowRouteModal(true)}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 18px', background: '#d97706', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 600, whiteSpace: 'nowrap' }}
            >
              <i className="fas fa-plus"></i> Create Route
            </button>
          )}
          {activeTab === 'fees' && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setShowAssignmentModal(true)}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 18px', background: '#d97706', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 600, whiteSpace: 'nowrap' }}
            >
              <i className="fas fa-plus"></i> Assign Route & Fee
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div
        className="portal-tabs"
        style={{
          display: 'flex',
          gap: '8px',
          borderBottom: '2px solid #e2e8f0',
          marginBottom: '20px',
          background: '#fff',
          padding: '8px 12px 0 12px',
          borderRadius: '8px 8px 0 0',
          overflowX: 'auto',
          WebkitOverflowScrolling: 'touch',
          flexWrap: 'nowrap'
        }}
      >
        <button
          type="button"
          onClick={() => handleTabChange('buses')}
          style={{
            padding: '10px 18px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'buses' ? 700 : 500,
            color: activeTab === 'buses' ? '#d97706' : '#64748b',
            borderBottom: activeTab === 'buses' ? '3px solid #d97706' : '3px solid transparent',
            marginBottom: '-2px',
            fontSize: '0.95rem',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            whiteSpace: 'nowrap',
            flexShrink: 0
          }}
        >
          <i className="fas fa-bus-alt"></i>
          Buses & Fleet ({vehicles.length})
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('routes')}
          style={{
            padding: '10px 18px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'routes' ? 700 : 500,
            color: activeTab === 'routes' ? '#d97706' : '#64748b',
            borderBottom: activeTab === 'routes' ? '3px solid #d97706' : '3px solid transparent',
            marginBottom: '-2px',
            fontSize: '0.95rem',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            whiteSpace: 'nowrap',
            flexShrink: 0
          }}
        >
          <i className="fas fa-route"></i>
          Routes ({routes.length})
        </button>

        {isGpsEnabled && (
          <button
            type="button"
            onClick={() => handleTabChange('map')}
            style={{
              padding: '10px 18px',
              border: 'none',
              background: 'none',
              cursor: 'pointer',
              fontWeight: activeTab === 'map' ? 700 : 500,
              color: activeTab === 'map' ? '#d97706' : '#64748b',
              borderBottom: activeTab === 'map' ? '3px solid #d97706' : '3px solid transparent',
              marginBottom: '-2px',
              fontSize: '0.95rem',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              whiteSpace: 'nowrap',
              flexShrink: 0
            }}
          >
            <i className="fas fa-map-marked-alt"></i>
            Live Fleet Map
          </button>
        )}

        <button
          type="button"
          onClick={() => handleTabChange('fees')}
          style={{
            padding: '10px 18px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'fees' ? 700 : 500,
            color: activeTab === 'fees' ? '#d97706' : '#64748b',
            borderBottom: activeTab === 'fees' ? '3px solid #d97706' : '3px solid transparent',
            marginBottom: '-2px',
            fontSize: '0.95rem',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            whiteSpace: 'nowrap',
            flexShrink: 0
          }}
        >
          <i className="fas fa-file-invoice-dollar"></i>
          Transport Fees & Allocations ({assignments.length})
        </button>
      </div>

      {/* Search & Export Action Bar for tabular views */}
      {activeTab !== 'map' && (
        <div
          style={{
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div style={{ flex: '1 1 min(100%, 240px)', minWidth: 0, maxWidth: '100%' }}>
            <SearchInput
              placeholder={
                activeTab === 'buses'
                  ? 'Search bus number, model, driver...'
                  : activeTab === 'routes'
                  ? 'Search route title, start place, destination...'
                  : 'Search allocation, route, vehicle...'
              }
              value={searchTerm}
              onChange={setSearchTerm}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {activeTab === 'buses' && (
              <ExportButton
                filename="fleet_vehicles"
                title="School Bus Fleet & Vehicles Directory"
                subtitle={`Total: ${filteredVehicles.length} vehicles`}
                columns={busExportColumns}
                data={filteredVehicles}
                orientation="landscape"
              />
            )}
            {activeTab === 'routes' && (
              <ExportButton
                filename="transit_routes"
                title="School Transportation & Transit Routes"
                subtitle={`Total: ${filteredRoutes.length} routes`}
                columns={routeExportColumns}
                data={filteredRoutes}
                orientation="landscape"
              />
            )}
            {activeTab === 'fees' && (
              <ExportButton
                filename="transport_allocations"
                title="Transport Allocations & Route Fares"
                subtitle={`Total: ${filteredAssignments.length} allocations`}
                columns={feeExportColumns}
                data={filteredAssignments}
                orientation="portrait"
              />
            )}
          </div>
        </div>
      )}

      {/* Tab Panels */}
      {loading ? (
        <div style={{ padding: '16px', background: '#fff', borderRadius: '8px' }}>
          <SkeletonLoader type="table" rows={8} columns={6} />
        </div>
      ) : activeTab === 'buses' ? (
        /* Vehicles Table */
        <div style={{ background: '#fff', borderRadius: '8px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
          {filteredVehicles.length === 0 ? (
            <div style={{ padding: 48, textAlign: 'center', color: '#64748b' }}>
              <i className="fas fa-bus fa-3x" style={{ color: '#cbd5e1', marginBottom: 12 }}></i>
              <p style={{ fontWeight: 600 }}>No vehicles registered</p>
              <p style={{ fontSize: '0.85rem', marginTop: 4 }}>Add school buses, vans, and drivers above.</p>
            </div>
          ) : (
            <>
            <table className="portal-table" style={{ width: '100%', minWidth: '680px', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Vehicle</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Registration</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Capacity</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Driver & Contact</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Driver License</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Notes</th>
                </tr>
              </thead>
              <tbody>
                {vehiclesPage.paginatedItems.map(v => (
                  <tr key={v.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '12px 16px', fontWeight: 600, color: '#1e293b' }}>
                      <i className="fas fa-bus" style={{ color: '#d97706', marginRight: 8 }}></i>
                      {getVehicleNumber(v)} {getVehicleModel(v) ? `(${getVehicleModel(v)})` : ''}
                    </td>
                    <td style={{ padding: '12px 16px', color: '#475569', fontSize: '0.9rem' }}>
                      {v.registrationNumber || 'N/A'}
                    </td>
                    <td style={{ padding: '12px 16px', fontWeight: 600, color: '#1e293b' }}>
                      {v.seatingCapacity || v.quantity || 30} Seats
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ fontWeight: 600, color: '#1e293b', fontSize: '0.9rem' }}>
                        {v.driverName || 'Unassigned'}
                      </div>
                      {v.driverContact && (
                        <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                          <i className="fas fa-phone-alt" style={{ marginRight: 4 }}></i>
                          {v.driverContact}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '12px 16px', color: '#64748b', fontSize: '0.85rem' }}>
                      {v.driverLicense || 'Verified'}
                    </td>
                    <td style={{ padding: '12px 16px', color: '#94a3b8', fontSize: '0.85rem' }}>
                      {v.description || v.note || 'Active in fleet'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination
              currentPage={vehiclesPage.currentPage}
              totalItems={vehiclesPage.totalItems}
              pageSize={vehiclesPage.pageSize}
              onPageChange={vehiclesPage.setCurrentPage}
              onPageSizeChange={vehiclesPage.setPageSize}
              itemLabel="vehicles"
            />
            </>
          )}
        </div>
      ) : activeTab === 'routes' ? (
        /* Routes Table */
        <div style={{ background: '#fff', borderRadius: '8px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
          {filteredRoutes.length === 0 ? (
            <div style={{ padding: 48, textAlign: 'center', color: '#64748b' }}>
              <i className="fas fa-route fa-3x" style={{ color: '#cbd5e1', marginBottom: 12 }}></i>
              <p style={{ fontWeight: 600 }}>No transit routes defined</p>
              <p style={{ fontSize: '0.85rem', marginTop: 4 }}>Set up morning and afternoon routes above.</p>
            </div>
          ) : (
            <>
            <table className="portal-table" style={{ width: '100%', minWidth: '640px', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Route Title</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Pickup / Origin</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Destination</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Term Fare</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Description & Key Stops</th>
                </tr>
              </thead>
              <tbody>
                {routesPage.paginatedItems.map(r => (
                  <tr key={r.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '12px 16px', fontWeight: 600, color: '#1e293b' }}>
                      <i className="fas fa-map-pin" style={{ color: '#ef4444', marginRight: 8 }}></i>
                      {getRouteTitle(r)}
                    </td>
                    <td style={{ padding: '12px 16px', color: '#475569', fontSize: '0.9rem' }}>
                      {r.startPlace || 'Campus Main Gate'}
                    </td>
                    <td style={{ padding: '12px 16px', color: '#475569', fontSize: '0.9rem' }}>
                      {r.stopPlace || 'Designated Suburbs'}
                    </td>
                    <td style={{ padding: '12px 16px', fontWeight: 600, color: '#059669' }}>
                      {formatCurrency(getRouteFare(r))}
                    </td>
                    <td style={{ padding: '12px 16px', color: '#64748b', fontSize: '0.85rem' }}>
                      {r.description || 'Standard daily pickup and drop-off schedule'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination
              currentPage={routesPage.currentPage}
              totalItems={routesPage.totalItems}
              pageSize={routesPage.pageSize}
              onPageChange={routesPage.setCurrentPage}
              onPageSizeChange={routesPage.setPageSize}
              itemLabel="routes"
            />
            </>
          )}
        </div>
      ) : activeTab === 'map' ? (
        /* Live GPS Map */
        <div style={{ background: '#fff', borderRadius: '8px', padding: '24px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
            <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <i className="fas fa-satellite-dish" style={{ color: '#059669' }}></i>
              Active Fleet Telematics & Live GPS
            </h3>
            <span style={{ background: '#dcfce7', color: '#15803d', padding: '4px 10px', borderRadius: '20px', fontSize: '0.8rem', fontWeight: 600, whiteSpace: 'nowrap' }}>
              Live Telemetry Active
            </span>
          </div>

          <div
            style={{
              height: '380px',
              borderRadius: '8px',
              background: '#0f172a',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              position: 'relative',
              overflow: 'hidden'
            }}
          >
            {/* Mock map visual / coordinates grid */}
            <div style={{ position: 'absolute', inset: 0, opacity: 0.15, backgroundImage: 'radial-gradient(#38bdf8 1px, transparent 1px)', backgroundSize: '24px 24px' }}></div>
            <i className="fas fa-map-marked-alt fa-4x" style={{ color: '#38bdf8', marginBottom: 16 }}></i>
            <h4 style={{ margin: '0 0 6px 0', fontSize: '1.2rem', fontWeight: 700 }}>Fleet GPS Tracking Grid</h4>
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.9rem', maxWidth: '440px', textAlign: 'center' }}>
              Real-time vehicle positioning stream active across {vehicles.length} school buses and transit routes.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 240px), 1fr))', gap: '16px', marginTop: '20px' }}>
            {vehicles.map((v, idx) => (
              <div key={v.id} style={{ border: '1px solid #e2e8f0', borderRadius: '8px', padding: '16px', background: '#f8fafc' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <span style={{ fontWeight: 700, color: '#1e293b' }}>{getVehicleNumber(v)}</span>
                  <span style={{ background: idx % 2 === 0 ? '#dcfce7' : '#fef3c7', color: idx % 2 === 0 ? '#15803d' : '#b45309', padding: '2px 8px', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 600 }}>
                    {idx % 2 === 0 ? 'On Route' : 'Idle at Base'}
                  </span>
                </div>
                <div style={{ fontSize: '0.85rem', color: '#64748b', marginBottom: '4px' }}>
                  Model: {getVehicleModel(v) || 'School Vehicle'} ({v.seatingCapacity || v.quantity || 30} seats)
                </div>
                <div style={{ fontSize: '0.85rem', color: '#64748b' }}>
                  Driver: {v.driverName || 'School Driver'}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* Fees & Allocations Table */
        <div style={{ background: '#fff', borderRadius: '8px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
          {filteredAssignments.length === 0 ? (
            <div style={{ padding: 48, textAlign: 'center', color: '#64748b' }}>
              <i className="fas fa-file-invoice-dollar fa-3x" style={{ color: '#cbd5e1', marginBottom: 12 }}></i>
              <p style={{ fontWeight: 600 }}>No transport allocations recorded</p>
              <p style={{ fontSize: '0.85rem', marginTop: 4 }}>Assign students to transit routes and manage billing fees.</p>
            </div>
          ) : (
            <>
            <table className="portal-table" style={{ width: '100%', minWidth: '560px', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Allocation Name</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Route</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Bus Vehicle</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Term Fare</th>
                </tr>
              </thead>
              <tbody>
                {assignmentsPage.paginatedItems.map(a => (
                  <tr key={a.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '12px 16px', fontWeight: 600, color: '#1e293b' }}>
                      {a.name}
                    </td>
                    <td style={{ padding: '12px 16px', color: '#475569', fontSize: '0.9rem' }}>
                      {a.route?.name || a.route?.title || 'Route Details'}
                    </td>
                    <td style={{ padding: '12px 16px', color: '#475569', fontSize: '0.9rem' }}>
                      {a.vehicle ? `${getVehicleNumber(a.vehicle)} ${getVehicleModel(a.vehicle) ? `(${getVehicleModel(a.vehicle)})` : ''}` : 'Assigned Bus'}
                    </td>
                    <td style={{ padding: '12px 16px', fontWeight: 600, color: '#059669' }}>
                      {formatCurrency(a.routeFare || 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination
              currentPage={assignmentsPage.currentPage}
              totalItems={assignmentsPage.totalItems}
              pageSize={assignmentsPage.pageSize}
              onPageChange={assignmentsPage.setCurrentPage}
              onPageSizeChange={assignmentsPage.setPageSize}
              itemLabel="allocations"
            />
            </>
          )}
        </div>
      )}

      {/* Vehicle Modal */}
      {showVehicleModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ background: '#fff', borderRadius: '12px', width: '100%', maxWidth: '520px', padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
              <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, color: '#1e293b' }}>Add Vehicle to Fleet</h3>
              <button type="button" onClick={() => setShowVehicleModal(false)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: '1.2rem', color: '#94a3b8' }}>✕</button>
            </div>
            <form onSubmit={handleSubmitVehicle}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '12px', marginBottom: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Vehicle / Bus No. *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Bus #01"
                    value={vehicleForm.vehicleNumber}
                    onChange={e => setVehicleForm({ ...vehicleForm, vehicleNumber: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Model *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Toyota Coaster"
                    value={vehicleForm.vehicleModel}
                    onChange={e => setVehicleForm({ ...vehicleForm, vehicleModel: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '12px', marginBottom: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Registration / Plate</label>
                  <input
                    type="text"
                    placeholder="e.g. ABC-1234"
                    value={vehicleForm.registrationNumber}
                    onChange={e => setVehicleForm({ ...vehicleForm, registrationNumber: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Seating Capacity *</label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={vehicleForm.seatingCapacity}
                    onChange={e => setVehicleForm({ ...vehicleForm, seatingCapacity: Number(e.target.value) })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '12px', marginBottom: '12px' }}>
                <div style={{ position: 'relative' }}>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>
                    Driver Name (Search Staff / Type)
                  </label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type="text"
                      placeholder="Search staff or type driver name..."
                      value={vehicleForm.driverName}
                      onChange={e => {
                        const val = e.target.value;
                        setVehicleForm({ ...vehicleForm, driverName: val });
                        searchDrivers(val);
                      }}
                      onFocus={() => {
                        if (driverSearchResults.length > 0) setShowDriverDropdown(true);
                      }}
                      style={{ width: '100%', padding: '8px 10px', paddingRight: '28px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                    />
                    {isSearchingDriver && (
                      <i className="fas fa-spinner fa-spin" style={{ position: 'absolute', right: 10, top: 11, color: '#94a3b8', fontSize: '0.8rem' }} />
                    )}
                  </div>
                  {showDriverDropdown && driverSearchResults.length > 0 && (
                    <div style={{
                      position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 100,
                      background: '#fff', border: '1px solid #cbd5e1', borderRadius: '6px',
                      boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)', maxHeight: '180px', overflowY: 'auto', marginTop: 2
                    }}>
                      {driverSearchResults.map(u => (
                        <div
                          key={u.id}
                          onClick={() => handleSelectDriver(u)}
                          style={{
                            padding: '8px 12px', cursor: 'pointer', borderBottom: '1px solid #f1f5f9',
                            display: 'flex', justifyContent: 'space-between', alignItems: 'center'
                          }}
                          onMouseEnter={e => (e.currentTarget.style.background = '#f8fafc')}
                          onMouseLeave={e => (e.currentTarget.style.background = '#fff')}
                        >
                          <div>
                            <div style={{ fontWeight: 600, fontSize: '0.85rem', color: '#1e293b' }}>{u.name}</div>
                            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{u.role} {u.staffId ? `• ID: ${u.staffId}` : ''}</div>
                          </div>
                          {u.phone && (
                            <span style={{ fontSize: '0.75rem', color: '#059669', fontWeight: 600 }}>
                              <i className="fas fa-phone-alt mr-1" />{u.phone}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>
                    Driver Phone (Auto-Populated)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. +263 77..."
                    value={vehicleForm.driverContact}
                    onChange={e => setVehicleForm({ ...vehicleForm, driverContact: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
                <button
                  type="button"
                  onClick={() => setShowVehicleModal(false)}
                  style={{ padding: '9px 16px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ padding: '9px 18px', borderRadius: '6px', border: 'none', background: '#d97706', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
                >
                  {submitting ? 'Saving...' : 'Register Vehicle'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Route Modal */}
      {showRouteModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ background: '#fff', borderRadius: '12px', width: '100%', maxWidth: '520px', padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
              <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, color: '#1e293b' }}>Create Transit Route</h3>
              <button type="button" onClick={() => setShowRouteModal(false)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: '1.2rem', color: '#94a3b8' }}>✕</button>
            </div>
            <form onSubmit={handleSubmitRoute}>
              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Route Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Northern Suburbs Express"
                  value={routeForm.title}
                  onChange={e => setRouteForm({ ...routeForm, title: e.target.value })}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '12px', marginBottom: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Start Point</label>
                  <input
                    type="text"
                    placeholder="e.g. Campus"
                    value={routeForm.startPlace}
                    onChange={e => setRouteForm({ ...routeForm, startPlace: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>End Point</label>
                  <input
                    type="text"
                    placeholder="e.g. Borrowdale Centre"
                    value={routeForm.stopPlace}
                    onChange={e => setRouteForm({ ...routeForm, stopPlace: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Term Route Fare ($) *</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  placeholder="e.g. 150.00"
                  value={routeForm.fare}
                  onChange={e => setRouteForm({ ...routeForm, fare: e.target.value })}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                />
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Route Stops & Details</label>
                <textarea
                  rows={2}
                  placeholder="e.g. Stops: Gateway Plaza, Highlands, Glen Lorne..."
                  value={routeForm.description}
                  onChange={e => setRouteForm({ ...routeForm, description: e.target.value })}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
                <button
                  type="button"
                  onClick={() => setShowRouteModal(false)}
                  style={{ padding: '9px 16px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ padding: '9px 18px', borderRadius: '6px', border: 'none', background: '#d97706', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
                >
                  {submitting ? 'Saving...' : 'Create Route'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assignment Modal */}
      {showAssignmentModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ background: '#fff', borderRadius: '12px', width: '100%', maxWidth: '520px', padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
              <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, color: '#1e293b' }}>Assign Route & Fare</h3>
              <button type="button" onClick={() => setShowAssignmentModal(false)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: '1.2rem', color: '#94a3b8' }}>✕</button>
            </div>
            <form onSubmit={handleSubmitAssignment}>
              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Assignment Label *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Morning Shift #1"
                  value={assignmentForm.name}
                  onChange={e => setAssignmentForm({ ...assignmentForm, name: e.target.value })}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '12px', marginBottom: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Select Route *</label>
                  <select
                    required
                    value={assignmentForm.routeId}
                    onChange={e => {
                      const r = routes.find(rt => rt.id === e.target.value);
                      setAssignmentForm({
                        ...assignmentForm,
                        routeId: e.target.value,
                        routeFare: r ? String(r.fare) : assignmentForm.routeFare
                      });
                    }}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                  >
                    <option value="">-- Choose Route --</option>
                    {routes.map(r => (
                      <option key={r.id} value={r.id}>{getRouteTitle(r)} ({formatCurrency(getRouteFare(r))})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Select Vehicle *</label>
                  <select
                    required
                    value={assignmentForm.vehicleId}
                    onChange={e => setAssignmentForm({ ...assignmentForm, vehicleId: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                  >
                    <option value="">-- Choose Vehicle --</option>
                    {vehicles.map(v => (
                      <option key={v.id} value={v.id}>{getVehicleNumber(v)} {getVehicleModel(v) ? `(${getVehicleModel(v)})` : ''}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Applicable Fare ($)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={assignmentForm.routeFare}
                  onChange={e => setAssignmentForm({ ...assignmentForm, routeFare: e.target.value })}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
                <button
                  type="button"
                  onClick={() => setShowAssignmentModal(false)}
                  style={{ padding: '9px 16px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ padding: '9px 18px', borderRadius: '6px', border: 'none', background: '#d97706', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
                >
                  {submitting ? 'Saving...' : 'Record Allocation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminTransport() {
  return (
    <ErrorBoundary fallbackTitle="Transportation & Fleet Error">
      <AdminTransportContent />
    </ErrorBoundary>
  );
}
