import React, { useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import SharedAssetManagement from '../../shared/pages/SharedAssetManagement';
import AdminAssetMaintenance from '../../admin/pages/AssetMaintenance';
import MaintenanceRequestModal from '../../../components/shared/MaintenanceRequestModal';
import { useAuth } from '../../../contexts/AuthContext';

export default function AncillaryAssets() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab: 'register' | 'maintenance' = rawTab === 'maintenance' ? 'maintenance' : 'register';
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);

  const secondaryRoles = (user?.secondaryRoles || []).map((r: string) => r.toLowerCase());
  const isMaintenanceSupervisor = secondaryRoles.some((r: string) =>
    r.includes('maintenance') || r.includes('supervisor') || r.includes('facility') || r.includes('handyman')
  ) || user?.role === 'ANCILLARY';

  const userRecord = user as Record<string, unknown> | null | undefined;
  const userDept = typeof userRecord?.department === 'string' ? userRecord.department : '';
  const unitName: string = user?.dept?.name || userDept || 'Grounds & Maintenance';

  const handleTabChange = (tab: 'register' | 'maintenance') => {
    setSearchParams({ tab });
  };

  return (
    <div className="portal-container" style={{ padding: '20px 24px', width: '100%', maxWidth: '100%', boxSizing: 'border-box' }}>
      {/* Maintenance Supervisor Dedicated Header & Control Bar */}
      <div
        style={{
          background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
          borderRadius: 16,
          padding: '24px 28px',
          color: '#ffffff',
          marginBottom: 20,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 16,
          boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.25)',
          border: '1px solid rgba(255, 255, 255, 0.1)'
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            <span
              style={{
                background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
                color: '#ffffff',
                padding: '4px 12px',
                borderRadius: 999,
                fontSize: '0.75rem',
                fontWeight: 800,
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6
              }}
            >
              <i className="fas fa-hard-hat"></i>
              {isMaintenanceSupervisor ? 'Maintenance Supervisor Workspace' : 'Facilities & Assets'}
            </span>
            <span
              style={{
                background: 'rgba(255, 255, 255, 0.12)',
                color: '#e2e8f0',
                padding: '4px 10px',
                borderRadius: 8,
                fontSize: '0.75rem',
                fontWeight: 600
              }}
            >
              Unit: {unitName}
            </span>
          </div>
          <h1 style={{ margin: '0 0 6px 0', fontSize: '1.6rem', fontWeight: 800, letterSpacing: '-0.02em' }}>
            Asset Register & Facility Maintenance
          </h1>
          <p style={{ margin: 0, fontSize: '0.88rem', color: '#94a3b8', maxWidth: 640 }}>
            Inspect campus equipment, schedule preventative servicing, track active job cards, and manage repairs across all school facilities.
          </p>
        </div>

        {/* Quick Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => navigate('/ancillary/procurement?action=new&dept=' + encodeURIComponent(unitName))}
            style={{
              background: '#0284c7',
              color: '#ffffff',
              border: 'none',
              borderRadius: 10,
              padding: '10px 16px',
              fontSize: '0.85rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              boxShadow: '0 4px 12px rgba(2, 132, 199, 0.35)',
              transition: 'all 0.15s ease'
            }}
          >
            <i className="fas fa-cart-plus"></i>
            Raise Requisition
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('maintenance')}
            style={{
              background: activeTab === 'maintenance' ? '#10b981' : 'rgba(255, 255, 255, 0.12)',
              color: '#ffffff',
              border: '1px solid rgba(255, 255, 255, 0.2)',
              borderRadius: 10,
              padding: '10px 16px',
              fontSize: '0.85rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              transition: 'all 0.15s ease'
            }}
          >
            <i className="fas fa-calendar-check"></i>
            Work Orders
          </button>

          <button
            type="button"
            onClick={() => setIsReportModalOpen(true)}
            style={{
              background: '#dc2626',
              color: '#ffffff',
              border: 'none',
              borderRadius: 10,
              padding: '10px 16px',
              fontSize: '0.85rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              boxShadow: '0 4px 12px rgba(220, 38, 38, 0.35)',
              transition: 'all 0.15s ease'
            }}
          >
            <i className="fas fa-wrench"></i>
            Report Repair
          </button>
        </div>
      </div>

      {/* Level 1 Navigation Tabs */}
      <div
        style={{
          display: 'flex',
          gap: 12,
          borderBottom: '2px solid #e2e8f0',
          marginBottom: 20,
          background: '#ffffff',
          padding: '10px 20px 0 20px',
          borderRadius: '12px 12px 0 0',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.02)'
        }}
      >
        <button
          type="button"
          onClick={() => handleTabChange('register')}
          style={{
            padding: '10px 20px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'register' ? 800 : 600,
            color: activeTab === 'register' ? '#0284c7' : '#64748b',
            borderBottom: activeTab === 'register' ? '3px solid #0284c7' : '3px solid transparent',
            marginBottom: -2,
            fontSize: '0.95rem',
            display: 'flex',
            alignItems: 'center',
            gap: 8
          }}
        >
          <i className="fas fa-boxes" />
          Asset Register
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('maintenance')}
          style={{
            padding: '10px 20px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'maintenance' ? 800 : 600,
            color: activeTab === 'maintenance' ? '#0284c7' : '#64748b',
            borderBottom: activeTab === 'maintenance' ? '3px solid #0284c7' : '3px solid transparent',
            marginBottom: -2,
            fontSize: '0.95rem',
            display: 'flex',
            alignItems: 'center',
            gap: 8
          }}
        >
          <i className="fas fa-tools" />
          Maintenance & Work Orders Schedule
        </button>
      </div>

      {/* Tab Content */}
      <div>
        {activeTab === 'register' && <SharedAssetManagement />}
        {activeTab === 'maintenance' && <AdminAssetMaintenance />}
      </div>

      {/* Report Maintenance Modal */}
      <MaintenanceRequestModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
      />
    </div>
  );
}
