import React from 'react';
import { useSearchParams } from 'react-router-dom';
import SharedAssetManagement from '../../shared/pages/SharedAssetManagement';
import AdminAssetMaintenance from './AssetMaintenance';
import '../../../components/portals/portal.css';

export default function AdminAssetManagement() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab: 'registry' | 'maintenance' = rawTab === 'maintenance' ? 'maintenance' : 'registry';

  const handleTabChange = (tab: 'registry' | 'maintenance') => {
    setSearchParams({ tab });
  };

  return (
    <div>
      {/* Level 1 Tabs for Assets */}
      <div
        className="portal-scroll-tabs"
        style={{
          display: 'flex',
          gap: 8,
          borderBottom: '2px solid #e2e8f0',
          marginBottom: 20,
          background: '#fff',
          padding: '12px 14px 0 14px',
          borderRadius: '8px 8px 0 0',
          overflowX: 'auto',
          WebkitOverflowScrolling: 'touch',
          flexWrap: 'nowrap'
        }}
      >
        <button
          type="button"
          onClick={() => handleTabChange('registry')}
          style={{
            padding: '10px 18px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'registry' ? 700 : 500,
            color: activeTab === 'registry' ? '#0284c7' : '#64748b',
            borderBottom: activeTab === 'registry' ? '3px solid #0284c7' : '3px solid transparent',
            marginBottom: -2,
            fontSize: '0.95rem',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            whiteSpace: 'nowrap',
            flexShrink: 0
          }}
        >
          <i className="fas fa-boxes" />
          Asset Registry
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('maintenance')}
          style={{
            padding: '10px 18px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'maintenance' ? 700 : 500,
            color: activeTab === 'maintenance' ? '#0284c7' : '#64748b',
            borderBottom: activeTab === 'maintenance' ? '3px solid #0284c7' : '3px solid transparent',
            marginBottom: -2,
            fontSize: '0.95rem',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            whiteSpace: 'nowrap',
            flexShrink: 0
          }}
        >
          <i className="fas fa-tools" />
          Maintenance & Repairs
        </button>
      </div>

      <div
>
        {activeTab === 'registry' && <SharedAssetManagement />}
        {activeTab === 'maintenance' && <AdminAssetMaintenance />}
      </div>
    </div>
  );
}
