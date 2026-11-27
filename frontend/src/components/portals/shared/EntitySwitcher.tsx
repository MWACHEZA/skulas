import { useState } from 'react';
import { useAuth, type LinkedEntity } from '../../../contexts/AuthContext';

export default function EntitySwitcher() {
  const { user, activeEntity, setActiveEntity } = useAuth();
  const [isOpen, setIsOpen] = useState(false);

  const entities = user?.linkedEntities || [];

  const handleSwitch = (entity: LinkedEntity) => {
    localStorage.setItem('acadex_active_child_id', entity.id);
    setActiveEntity(entity);
    setIsOpen(false);
  };

  const handleOpenLinkModal = () => {
    setIsOpen(false);
    sessionStorage.removeItem('acadex_dismiss_force_link');
    window.dispatchEvent(new CustomEvent('acadex:open-link-modal'));
  };

  if (entities.length === 0) {
    return (
      <div className="entity-switcher-container" style={{ marginBottom: 16 }}>
        <button
          type="button"
          onClick={handleOpenLinkModal}
          style={{
            width: '100%',
            background: 'rgba(56, 189, 248, 0.14)',
            border: '1px dashed rgba(56, 189, 248, 0.45)',
            borderRadius: 10,
            padding: '10px 14px',
            color: '#38bdf8',
            fontWeight: 700,
            fontSize: '0.82rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8
          }}
        >
          <i className="fas fa-plus-circle"></i>
          <span>{user?.role === 'PARENT' ? 'Link Student Account' : 'Connect School'}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="entity-switcher-container" style={{ position: 'relative', marginBottom: 16 }}>
      <div
        className="active-entity-trigger"
        onClick={() => setIsOpen(!isOpen)}
        style={{
          background: 'rgba(255,255,255,0.08)',
          borderRadius: 12,
          padding: '11px 14px',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          border: isOpen ? '1px solid rgba(56, 189, 248, 0.5)' : '1px solid rgba(255,255,255,0.12)',
          transition: 'all 0.2s'
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '0.05em', opacity: 0.65, fontWeight: 800, marginBottom: 2 }}>
            {user?.role === 'PARENT' ? 'Active Student' : 'Active School'}
          </div>
          <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {activeEntity?.name || entities[0]?.name}
          </div>
        </div>
        <i className={`fas fa-chevron-${isOpen ? 'up' : 'down'}`} style={{ fontSize: '0.7rem', opacity: 0.65, marginLeft: 10 }}></i>
      </div>

      {isOpen && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 90 }} onClick={() => setIsOpen(false)}></div>
          <div
            style={{
              position: 'absolute',
              top: 'calc(100% + 6px)',
              left: 0,
              right: 0,
              background: '#0f172a',
              borderRadius: 12,
              boxShadow: '0 14px 30px -5px rgba(0,0,0,0.45)',
              border: '1px solid rgba(148, 163, 184, 0.22)',
              zIndex: 95,
              overflow: 'hidden'
            }}
          >
            <div style={{ maxHeight: 220, overflowY: 'auto' }}>
              {entities.map(entity => {
                const isSelected = activeEntity?.id === entity.id;
                return (
                  <div
                    key={entity.id}
                    onClick={() => handleSwitch(entity)}
                    style={{
                      padding: '11px 14px',
                      cursor: 'pointer',
                      background: isSelected ? 'rgba(56, 189, 248, 0.12)' : 'transparent',
                      borderBottom: '1px solid rgba(255,255,255,0.06)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      transition: 'background 0.15s ease'
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 700, color: isSelected ? '#38bdf8' : '#f8fafc', fontSize: '0.84rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {entity.name}
                      </div>
                      <div style={{ fontSize: '0.7rem', color: '#94a3b8', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {entity.schoolName}
                      </div>
                    </div>
                    {isSelected && <i className="fas fa-check" style={{ color: '#38bdf8', fontSize: '0.75rem', flexShrink: 0 }}></i>}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleOpenLinkModal}
              style={{
                width: '100%',
                padding: '11px 14px',
                textAlign: 'center',
                color: '#38bdf8',
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: 'pointer',
                background: 'rgba(15, 23, 42, 0.95)',
                border: 'none',
                borderTop: '1px solid rgba(56, 189, 248, 0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6
              }}
            >
              <i className="fas fa-plus-circle"></i>
              <span>{user?.role === 'PARENT' ? 'Link Another Student' : 'Connect New School'}</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
