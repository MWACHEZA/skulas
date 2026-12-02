import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSetup } from '../../hooks/useSetup';

const QUICK_LAUNCH_MODULES = [
  { label: '1. Academic Calendar', to: '/admin/academics/setup?tab=academic-year', icon: 'fas fa-calendar-alt' },
  { label: '2. Classes & Enrolments', to: '/admin/academics/setup?tab=enrolments', icon: 'fas fa-user-graduate' },
  { label: '3. Open Admissions', to: '/admin/admissions', icon: 'fas fa-user-plus' },
  { label: '4. Payroll Mode', to: '/admin/payroll-mode', icon: 'fas fa-money-check-alt' },
  { label: '5. Invite Staff', to: '/admin/invites', icon: 'fas fa-envelope-open-text' }
];

export const SetupProgressBanner: React.FC = () => {
  const { setupStatus, loading } = useSetup();
  const navigate = useNavigate();
  const storageKey = setupStatus?.schoolId ? `acadex_hide_setup_banner_${setupStatus.schoolId}` : 'acadex_hide_setup_banner';
  const [hidden, setHidden] = useState<boolean>(() => {
    try {
      return localStorage.getItem(storageKey) === '1' || localStorage.getItem('acadex_hide_setup_banner') === '1';
    } catch {
      return false;
    }
  });

  if (loading || !setupStatus || setupStatus.isComplete || hidden) {
    return null;
  }

  const handleHide = () => {
    try {
      localStorage.setItem(storageKey, '1');
      localStorage.setItem('acadex_hide_setup_banner', '1');
    } catch {
      /* ignore */
    }
    setHidden(true);
  };

  const { progressPercentage, activeStages, completedStages, currentStep } = setupStatus;
  const completedCount = activeStages.filter(st => completedStages[st]).length;
  const totalCount = activeStages.length;

  return (
    <div
      className="portal-setup-banner-card"
      style={{
        background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0f172a 100%)',
        borderRadius: 16,
        padding: '22px 26px',
        marginBottom: 24,
        color: '#ffffff',
        border: '1px solid #334155',
        boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.35), 0 8px 10px -6px rgba(15, 23, 42, 0.25)'
      }}
    >
      <div
        className="portal-setup-banner-content"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 16
        }}
      >
        <div className="portal-setup-banner-info" style={{ flex: 1, minWidth: 280 }}>
          <div
            className="portal-setup-banner-badge-row"
            style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}
          >
            <span
              style={{
                background: 'rgba(245, 158, 11, 0.2)',
                color: '#fbbf24',
                border: '1px solid rgba(245, 158, 11, 0.4)',
                padding: '3px 10px',
                borderRadius: 9999,
                fontSize: '0.75rem',
                fontWeight: 800,
                letterSpacing: '0.04em'
              }}
            >
              SETUP IN PROGRESS ({completedCount}/{totalCount})
            </span>
            <span style={{ fontSize: '0.85rem', color: '#94a3b8', fontWeight: 600 }}>
              {progressPercentage}% Completed
            </span>
          </div>

          <h2
            className="portal-setup-banner-title"
            style={{
              margin: '0 0 6px 0',
              fontSize: '1.25rem',
              fontWeight: 800,
              color: '#ffffff'
            }}
          >
            Complete School &amp; Module Onboarding Setup
          </h2>

          <p
            className="portal-setup-banner-desc"
            style={{
              margin: 0,
              fontSize: '0.875rem',
              color: '#cbd5e1',
              maxWidth: 640,
              lineHeight: 1.5
            }}
          >
            Finish your school profile, Academic Calendar, Classes &amp; Enrolments, Admissions Intake, and Payroll Mode. Click <strong>Page Guide</strong> in the top bar on any page to see what each tab does.
          </p>

          {/* Progress Bar */}
          <div
            style={{
              marginTop: 14,
              width: '100%',
              maxWidth: 450,
              height: 8,
              background: 'rgba(255, 255, 255, 0.15)',
              borderRadius: 4,
              overflow: 'hidden'
            }}
          >
            <div
              style={{
                width: `${progressPercentage}%`,
                height: '100%',
                background: 'linear-gradient(90deg, #10b981 0%, #34d399 100%)',
                borderRadius: 4,
                transition: 'width 0.4s ease'
              }}
            />
          </div>
        </div>

        <div
          className="portal-setup-banner-actions"
          style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}
        >
          <button
            className="portal-btn-primary portal-setup-banner-btn-resume"
            onClick={() => navigate(`/admin/setup?step=${currentStep}`)}
            style={{
              background: '#2563eb',
              color: '#ffffff',
              border: 'none',
              borderRadius: 10,
              padding: '10px 18px',
              fontWeight: 700,
              fontSize: '0.85rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              boxShadow: '0 4px 14px rgba(37, 99, 235, 0.35)'
            }}
          >
            <i className="fas fa-magic"></i>
            Resume Setup (Step {currentStep})
          </button>

          <button
            className="portal-btn-secondary portal-setup-banner-btn-checklist"
            onClick={() => navigate('/admin/setup')}
            style={{
              background: 'rgba(255, 255, 255, 0.12)',
              color: '#ffffff',
              border: '1px solid rgba(255, 255, 255, 0.28)',
              borderRadius: 10,
              padding: '10px 16px',
              fontWeight: 700,
              fontSize: '0.85rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 8
            }}
          >
            <i className="fas fa-list-check"></i>
            View Checklist
          </button>

          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event('acadex:replay-tutorial'))}
            style={{
              background: 'rgba(56, 189, 248, 0.15)',
              color: '#7dd3fc',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              borderRadius: 10,
              padding: '10px 16px',
              fontWeight: 700,
              fontSize: '0.85rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 8
            }}
          >
            <i className="fas fa-compass"></i>
            Start Guided Tour
          </button>

          <button
            type="button"
            onClick={handleHide}
            title="Hide this setup banner"
            aria-label="Hide setup banner"
            style={{
              background: 'rgba(255, 255, 255, 0.08)',
              color: '#94a3b8',
              border: '1px solid rgba(255, 255, 255, 0.2)',
              borderRadius: 10,
              padding: '10px 12px',
              fontWeight: 700,
              fontSize: '0.85rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            <i className="fas fa-times"></i>
            Hide
          </button>
        </div>
      </div>

      {/* Quick-Launch Core Modules Strip */}
      <div
        style={{
          marginTop: 16,
          paddingTop: 14,
          borderTop: '1px solid rgba(255, 255, 255, 0.12)',
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 8
        }}
      >
        <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', marginRight: 4 }}>
          Essential Setup Shortcuts:
        </span>
        {QUICK_LAUNCH_MODULES.map(item => (
          <button
            key={item.to}
            type="button"
            onClick={() => navigate(item.to)}
            style={{
              background: 'rgba(255, 255, 255, 0.08)',
              color: '#e2e8f0',
              border: '1px solid rgba(255, 255, 255, 0.18)',
              borderRadius: 8,
              padding: '5px 11px',
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            <i className={item.icon} style={{ color: '#38bdf8' }}></i>
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
};
