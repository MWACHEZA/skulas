import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { resolvePageGuide } from '../../../tutorials/pageGuides';

interface PageGuideDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onReplayTour?: () => void;
  isAdminPortal?: boolean;
}

export const PageGuideDrawer: React.FC<PageGuideDrawerProps> = ({
  isOpen,
  onClose,
  onReplayTour,
  isAdminPortal
}) => {
  const location = useLocation();
  const navigate = useNavigate();

  if (!isOpen) return null;

  const guide = resolvePageGuide(location.pathname);
  const searchParams = new URLSearchParams(location.search);
  const currentTab = searchParams.get('tab') || '';

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99990,
        display: 'flex',
        justifyContent: 'flex-end',
        background: 'rgba(15, 23, 42, 0.45)',
        backdropFilter: 'blur(2px)'
      }}
      onClick={onClose}
    >
      <aside
        aria-label="Page and Tab Guide"
        style={{
          width: '100%',
          maxWidth: 440,
          height: '100%',
          background: '#ffffff',
          boxShadow: '-12px 0 35px rgba(15, 23, 42, 0.25)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden'
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
            color: '#fff',
            padding: '20px 22px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 12
          }}
        >
          <div>
            <div style={{ fontSize: '0.7rem', fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#38bdf8' }}>
              Interactive Page &amp; Tab Guide
            </div>
            <h3 style={{ margin: '4px 0 0', fontSize: '1.15rem', fontWeight: 800 }}>
              {guide ? guide.title : 'Portal Navigation Guide'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            style={{
              background: 'rgba(255,255,255,0.12)',
              border: 'none',
              color: '#fff',
              width: 32,
              height: 32,
              borderRadius: 8,
              fontSize: '1.15rem',
              cursor: 'pointer',
              flexShrink: 0
            }}
          >
            &times;
          </button>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 18 }}>
          {guide ? (
            <>
              <p style={{ margin: 0, fontSize: '0.88rem', color: '#475569', lineHeight: 1.55 }}>
                {guide.summary}
              </p>

              {/* What to do on this page */}
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 14 }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 800, textTransform: 'uppercase', color: '#1e40af', marginBottom: 10, letterSpacing: '0.04em' }}>
                  <i className="fas fa-list-ol" style={{ marginRight: 6 }}></i> What to do on this page
                </div>
                <ol style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.84rem', color: '#1e293b', lineHeight: 1.45 }}>
                  {guide.whatToDo.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ol>
              </div>

              {/* Tabs & Components Breakdown */}
              {guide.tabs && guide.tabs.length > 0 && (
                <div>
                  <div style={{ fontSize: '0.78rem', fontWeight: 800, textTransform: 'uppercase', color: '#0f172a', marginBottom: 10, letterSpacing: '0.04em' }}>
                    <i className="fas fa-folder-open" style={{ marginRight: 6, color: '#2563eb' }}></i> Tabs &amp; Page Components ({guide.tabs.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {guide.tabs.map((t, idx) => {
                      const isActive = Boolean(t.tabId && currentTab === t.tabId);
                      return (
                        <div
                          key={idx}
                          style={{
                            border: isActive ? '2px solid #2563eb' : '1px solid #e2e8f0',
                            background: isActive ? '#eff6ff' : '#fff',
                            borderRadius: 12,
                            padding: 12
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                            <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span>{t.label}</span>
                              {isActive && (
                                <span style={{ fontSize: '0.66rem', background: '#2563eb', color: '#fff', padding: '2px 6px', borderRadius: 999 }}>
                                  CURRENT TAB
                                </span>
                              )}
                            </div>
                            {t.route && (
                              <button
                                type="button"
                                onClick={() => {
                                  navigate(t.route);
                                  onClose();
                                }}
                                style={{
                                  background: '#0f172a',
                                  color: '#fff',
                                  border: 'none',
                                  borderRadius: 7,
                                  padding: '4px 10px',
                                  fontSize: '0.72rem',
                                  fontWeight: 700,
                                  cursor: 'pointer'
                                }}
                              >
                                Open Tab &rarr;
                              </button>
                            )}
                          </div>
                          <p style={{ margin: '0 0 8px', fontSize: '0.8rem', color: '#475569', lineHeight: 1.45 }}>
                            {t.whatItDoes}
                          </p>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                            {t.keyComponents.map((comp, cIdx) => (
                              <span
                                key={cIdx}
                                style={{
                                  fontSize: '0.7rem',
                                  fontWeight: 600,
                                  background: isActive ? '#dbeafe' : '#f1f5f9',
                                  color: isActive ? '#1e40af' : '#334155',
                                  padding: '2px 8px',
                                  borderRadius: 6
                                }}
                              >
                                {comp}
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Pro Tip */}
              {guide.proTip && (
                <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 10, padding: '10px 14px', fontSize: '0.82rem', color: '#92400e', lineHeight: 1.45 }}>
                  <strong><i className="fas fa-lightbulb" style={{ marginRight: 6 }}></i>Tip:</strong> {guide.proTip}
                </div>
              )}
            </>
          ) : (
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16, fontSize: '0.86rem', color: '#475569', lineHeight: 1.55 }}>
              <p style={{ marginTop: 0 }}>
                Use the left sidebar (or press <strong>Ctrl+K</strong> to search) to navigate between modules.
              </p>
              <p style={{ marginBottom: 0 }}>
                Visit <strong>Academic Setup</strong>, <strong>Admissions Pipeline</strong>, <strong>Payroll &amp; Payslips</strong>, or <strong>School Finance</strong> for detailed tab-by-tab instructions.
              </p>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div
          style={{
            padding: '14px 22px',
            background: '#f8fafc',
            borderTop: '1px solid #e2e8f0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap'
          }}
        >
          {isAdminPortal && (
            <button
              type="button"
              onClick={() => {
                navigate('/admin/setup');
                onClose();
              }}
              className="portal-btn-secondary"
              style={{ padding: '7px 12px', fontSize: '0.8rem', borderRadius: 8 }}
            >
              <i className="fas fa-list-check" style={{ marginRight: 6 }}></i> Onboarding Setup
            </button>
          )}
          {onReplayTour && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onReplayTour();
              }}
              className="portal-btn-primary"
              style={{ padding: '7px 14px', fontSize: '0.8rem', borderRadius: 8, marginLeft: 'auto' }}
            >
              <i className="fas fa-play-circle" style={{ marginRight: 6 }}></i> Start Interactive Tour
            </button>
          )}
        </div>
      </aside>
    </div>
  );
};

export default PageGuideDrawer;

