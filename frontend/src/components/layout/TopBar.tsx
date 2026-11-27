import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link, useParams } from 'react-router-dom';
import { t } from '../../utils/translate';

interface SchoolSetting {
  phone?: string;
  systemEmail?: string;
  address?: string;
  facebook?: string;
  twitter?: string;
  instagram?: string;
  youtube?: string;
  linkedin?: string;
  tiktok?: string;
  [key: string]: unknown;
}

interface SchoolBranding {
  logo?: string;
  facebook?: string;
  twitter?: string;
  linkedin?: string;
  updatedAt?: string | number;
  [key: string]: unknown;
}

interface SchoolPlan {
  features?: string[];
  [key: string]: unknown;
}

interface SchoolData {
  id?: string;
  code?: string;
  name?: string;
  phone?: string;
  email?: string;
  address?: string;
  schoolSetting?: SchoolSetting;
  branding?: SchoolBranding;
  plan?: SchoolPlan;
  [key: string]: unknown;
}

interface Props {
  school?: SchoolData;
}

export default function TopBar({ school }: Props) {
  const { schoolCode } = useParams<{ schoolCode: string }>();
  const code = schoolCode || school?.code;
  const [portalsOpen, setPortalsOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 768);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Responsive mobile detector
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Lock body scroll on mobile when portals sheet is open
  useEffect(() => {
    if (portalsOpen && isMobile) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }
  }, [portalsOpen, isMobile]);

  // Click outside listener for desktop dropdown
  useEffect(() => {
    if (!portalsOpen || isMobile) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setPortalsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [portalsOpen, isMobile]);

  // Escape key listener to close portals
  useEffect(() => {
    if (!portalsOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPortalsOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [portalsOpen]);

  // Pull contact info from schoolSetting first, then direct school fields
  const phone = school?.schoolSetting?.phone || school?.phone || '';
  const email = school?.schoolSetting?.systemEmail || school?.email || '';
  const address = school?.schoolSetting?.address || school?.address || '';

  const facebook = school?.schoolSetting?.facebook || school?.branding?.facebook;
  const twitter = school?.schoolSetting?.twitter || school?.branding?.twitter;
  const instagram = school?.schoolSetting?.instagram;
  const youtube = school?.schoolSetting?.youtube;
  const linkedin = school?.schoolSetting?.linkedin || school?.branding?.linkedin;
  const tiktok = school?.schoolSetting?.tiktok;

  const hasSocial = facebook || twitter || instagram || youtube || linkedin || tiktok;

  const planFeatures: string[] = school?.plan?.features ?? [];
  const hasPlan = planFeatures.length > 0;

  const portalEnabled = (key: string) => {
    if (!hasPlan) return true;
    const featuresLower = planFeatures.map(f => f.toLowerCase());
    const isProfessionalOrEnterprise = featuresLower.some(f => f.includes('professional') || f.includes('enterprise') || f.includes('everything in starter'));

    switch (key.toLowerCase()) {
      case 'admin':
        return true;
      case 'teacher':
      case 'student':
      case 'parent':
        return true;
      case 'bursar':
        return featuresLower.some(f => f.includes('finance') || f.includes('fee') || f.includes('bursar') || f.includes('starter') || f.includes('professional') || f.includes('enterprise'));
      case 'librarian':
        return isProfessionalOrEnterprise || featuresLower.some(f => f.includes('library') || f.includes('librarian'));
      case 'alumni':
        return isProfessionalOrEnterprise || featuresLower.some(f => f.includes('alumni'));
      case 'supplier':
        return true;
      case 'ancillary':
        return isProfessionalOrEnterprise || featuresLower.some(f => f.includes('boarding') || f.includes('hostel') || f.includes('ancillary'));
      case 'clinic':
        return isProfessionalOrEnterprise || featuresLower.some(f => f.includes('clinic') || f.includes('medical') || f.includes('health') || f.includes('starter'));
      default:
        return true;
    }
  };

  const portals = [
    { key: 'admin', label: 'Admin Portal', icon: 'fa-user-shield', color: '#94a3b8', to: '/admin/login', always: true },
    { key: 'teacher', label: 'Teacher Portal', icon: 'fa-chalkboard-teacher', color: '#fbbf24', to: '/teacher/login' },
    { key: 'student', label: 'Student Portal', icon: 'fa-graduation-cap', color: '#34d399', to: '/student/login' },
    { key: 'parent', label: 'Parent Portal', icon: 'fa-home', color: '#60a5fa', to: '/parent/login' },
    { key: 'bursar', label: 'Bursar Portal', icon: 'fa-money-check-alt', color: '#c084fc', to: '/bursar/login' },
    { key: 'librarian', label: 'Library Portal', icon: 'fa-book', color: '#f472b6', to: '/librarian/login' },
    { key: 'clinic', label: 'Clinic Portal', icon: 'fa-user-md', color: '#10b981', to: '/clinic/login' },
    { key: 'alumni', label: 'Alumni Portal', icon: 'fa-user-tie', color: '#fb923c', to: '/alumni/login' },
    { key: 'supplier', label: 'Supplier Portal', icon: 'fa-truck', color: '#22d3ee', to: '/supplier/login' },
    { key: 'ancillary', label: 'Ancillary Portal', icon: 'fa-hands-helping', color: '#38bdf8', to: '/ancillary/login' },
  ].filter(p => p.always || portalEnabled(p.key));

  void code;

  return (
    <div
      className="top-bar"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        width: '100%',
        zIndex: 10006,
        boxSizing: 'border-box',
        backgroundColor: 'rgba(15, 23, 42, 0.95)',
        backdropFilter: 'blur(12px)',
        borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        height: '40px',
        display: 'flex',
        alignItems: 'center'
      }}
    >
      <div
        className="top-bar-inner"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '0 clamp(12px, 3vw, 32px)',
          width: '100%',
          boxSizing: 'border-box',
          gap: '10px'
        }}
      >
        {/* Left: Contact Info */}
        <div
          className="top-bar-contact"
          style={{
            display: 'flex',
            gap: '14px',
            color: 'rgba(255,255,255,0.85)',
            fontSize: '0.78rem',
            fontWeight: 500,
            minWidth: 0,
            flex: 1,
            overflow: 'hidden',
            alignItems: 'center'
          }}
        >
          {phone && (
            <span style={{ display: 'flex', alignItems: 'center', gap: '5px', whiteSpace: 'nowrap', flexShrink: 0 }}>
              <i className="fas fa-phone" style={{ color: '#60a5fa', fontSize: '11px' }}></i>
              {phone}
            </span>
          )}
          {email && (
            <span
              className="top-bar-email"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                minWidth: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
            >
              <i className="fas fa-envelope" style={{ color: '#60a5fa', fontSize: '11px', flexShrink: 0 }}></i>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{email}</span>
            </span>
          )}
          {address && !phone && !email && (
            <span style={{ display: 'flex', alignItems: 'center', gap: '5px', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <i className="fas fa-map-marker-alt" style={{ color: '#60a5fa', fontSize: '11px', flexShrink: 0 }}></i>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{address}</span>
            </span>
          )}
          {!phone && !email && !address && (
            <span style={{ display: 'flex', alignItems: 'center', gap: '5px', opacity: 0.7, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              <i className="fas fa-school" style={{ color: '#60a5fa', fontSize: '11px', flexShrink: 0 }}></i>
              {t('Welcome to')} {school?.name || 'our school'}
            </span>
          )}
        </div>

        {/* Right side container */}
        <div style={{ display: 'flex', gap: '16px', alignItems: 'center', flexShrink: 0 }}>
          {/* Social Links */}
          {hasSocial && (
            <div className="top-bar-social" style={{ display: 'flex', gap: '14px', alignItems: 'center', borderRight: '1px solid rgba(255,255,255,0.15)', paddingRight: '16px' }}>
              {facebook && (
                <a href={facebook} target="_blank" rel="noopener noreferrer"
                  style={{ color: 'rgba(255,255,255,0.65)', fontSize: '13px', textDecoration: 'none', transition: 'color 0.2s' }}
                  onMouseEnter={e => (e.currentTarget.style.color = 'white')}
                  onMouseLeave={e => (e.currentTarget.style.color = 'rgba(255,255,255,0.65)')}
                ><i className="fab fa-facebook-f"></i></a>
              )}
              {twitter && (
                <a href={twitter} target="_blank" rel="noopener noreferrer"
                  style={{ color: 'rgba(255,255,255,0.65)', fontSize: '13px', textDecoration: 'none', transition: 'color 0.2s' }}
                  onMouseEnter={e => (e.currentTarget.style.color = 'white')}
                  onMouseLeave={e => (e.currentTarget.style.color = 'rgba(255,255,255,0.65)')}
                ><i className="fab fa-twitter"></i></a>
              )}
              {instagram && (
                <a href={instagram} target="_blank" rel="noopener noreferrer"
                  style={{ color: 'rgba(255,255,255,0.65)', fontSize: '13px', textDecoration: 'none', transition: 'color 0.2s' }}
                  onMouseEnter={e => (e.currentTarget.style.color = 'white')}
                  onMouseLeave={e => (e.currentTarget.style.color = 'rgba(255,255,255,0.65)')}
                ><i className="fab fa-instagram"></i></a>
              )}
              {linkedin && (
                <a href={linkedin} target="_blank" rel="noopener noreferrer"
                  style={{ color: 'rgba(255,255,255,0.65)', fontSize: '13px', textDecoration: 'none', transition: 'color 0.2s' }}
                  onMouseEnter={e => (e.currentTarget.style.color = 'white')}
                  onMouseLeave={e => (e.currentTarget.style.color = 'rgba(255,255,255,0.65)')}
                ><i className="fab fa-linkedin-in"></i></a>
              )}
              {youtube && (
                <a href={youtube} target="_blank" rel="noopener noreferrer"
                  style={{ color: 'rgba(255,255,255,0.65)', fontSize: '13px', textDecoration: 'none', transition: 'color 0.2s' }}
                  onMouseEnter={e => (e.currentTarget.style.color = 'white')}
                  onMouseLeave={e => (e.currentTarget.style.color = 'rgba(255,255,255,0.65)')}
                ><i className="fab fa-youtube"></i></a>
              )}
              {tiktok && (
                <a href={tiktok} target="_blank" rel="noopener noreferrer"
                  style={{ color: 'rgba(255,255,255,0.65)', fontSize: '13px', textDecoration: 'none', transition: 'color 0.2s' }}
                  onMouseEnter={e => (e.currentTarget.style.color = 'white')}
                  onMouseLeave={e => (e.currentTarget.style.color = 'rgba(255,255,255,0.65)')}
                ><i className="fab fa-tiktok"></i></a>
              )}
            </div>
          )}

          {/* Portals Toggle & Menu */}
          <div
            style={{ position: 'relative', flexShrink: 0 }}
            onMouseEnter={() => { if (!isMobile) setPortalsOpen(true); }}
            onMouseLeave={() => { if (!isMobile) setPortalsOpen(false); }}
          >
            <button
              type="button"
              onClick={() => setPortalsOpen(v => !v)}
              className="top-bar-portals-btn"
              style={{
                background: 'linear-gradient(135deg, var(--school-primary, #1e3a8a), var(--school-accent, #3b82f6))',
                color: 'white',
                border: 'none',
                borderRadius: '6px',
                padding: '4px 10px',
                fontWeight: 700,
                fontSize: '0.75rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                whiteSpace: 'nowrap',
                transition: 'all 0.2s'
              }}
              aria-expanded={portalsOpen}
              aria-haspopup="true"
            >
              <i className="fas fa-th-large" style={{ fontSize: '9px' }}></i>
              <span>{t('Portals')}</span>
              <i className={`fas fa-chevron-${portalsOpen ? 'up' : 'down'}`} style={{ fontSize: '8px', marginLeft: '2px' }}></i>
            </button>

            {/* Desktop Dropdown Panel */}
            {portalsOpen && !isMobile && (
              <div ref={dropdownRef} className="top-bar-dropdown-panel">
                <div className="top-bar-dropdown-header">
                  <span>{t('Access Portals')}</span>
                  <button
                    type="button"
                    onClick={() => setPortalsOpen(false)}
                    aria-label="Close portals menu"
                    style={{
                      border: 'none',
                      background: '#f1f5f9',
                      color: '#64748b',
                      width: '22px',
                      height: '22px',
                      borderRadius: '6px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.7rem',
                      cursor: 'pointer'
                    }}
                  >
                    <i className="fas fa-times"></i>
                  </button>
                </div>
                <div className="top-bar-dropdown-grid">
                  {portals.map(portal => (
                    <Link
                      key={portal.key}
                      to={portal.to}
                      onClick={() => setPortalsOpen(false)}
                      className="top-bar-dropdown-item"
                    >
                      <div
                        className="top-bar-item-icon"
                        style={{ background: `${portal.color}18`, color: portal.color }}
                      >
                        <i className={`fas ${portal.icon}`}></i>
                      </div>
                      <span className="top-bar-item-label">{t(portal.label)}</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Portals Bottom Sheet rendered via React Portal */}
      {portalsOpen && isMobile && typeof document !== 'undefined' && createPortal(
        <>
          <div
            className="top-bar-portals-backdrop"
            onClick={() => setPortalsOpen(false)}
            aria-hidden="true"
          />
          <div
            className="top-bar-portals-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={t('Access Portals')}
          >
            <div className="top-bar-sheet-pill" onClick={() => setPortalsOpen(false)} />

            <div className="top-bar-sheet-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div className="top-bar-sheet-icon">
                  <i className="fas fa-th-large"></i>
                </div>
                <div>
                  <h3 className="top-bar-sheet-title">{t('School Portals')}</h3>
                  <p className="top-bar-sheet-sub">{t('Select your portal to sign in')}</p>
                </div>
              </div>
              <button
                type="button"
                className="top-bar-sheet-close"
                onClick={() => setPortalsOpen(false)}
                aria-label="Close"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            <div className="top-bar-sheet-grid">
              {portals.map(portal => (
                <Link
                  key={portal.key}
                  to={portal.to}
                  onClick={() => setPortalsOpen(false)}
                  className="top-bar-sheet-card"
                >
                  <div
                    className="top-bar-card-icon"
                    style={{ background: `${portal.color}18`, color: portal.color }}
                  >
                    <i className={`fas ${portal.icon}`}></i>
                  </div>
                  <div className="top-bar-card-info">
                    <span className="top-bar-card-title">{t(portal.label)}</span>
                  </div>
                  <i className="fas fa-chevron-right top-bar-card-arrow"></i>
                </Link>
              ))}
            </div>
          </div>
        </>,
        document.body
      )}

      <style>{`
        /* Desktop & Tablet Dropdown Styles */
        .top-bar-dropdown-panel {
          position: absolute;
          top: calc(100% + 6px);
          right: 0;
          background: #ffffff;
          border-radius: 14px;
          box-shadow: 0 20px 44px rgba(15, 23, 42, 0.22), 0 4px 14px rgba(15, 23, 42, 0.1);
          border: 1px solid #e2e8f0;
          padding: 14px;
          width: clamp(280px, 92vw, 370px);
          max-height: calc(100dvh - 56px);
          overflow-y: auto;
          box-sizing: border-box;
          z-index: 10025;
          animation: portalsFadeInDown 0.15s ease-out;
        }

        /* Invisible hover bridge so moving the cursor from button to panel never loses hover */
        .top-bar-dropdown-panel::before {
          content: '';
          position: absolute;
          top: -10px;
          left: 0;
          right: 0;
          height: 10px;
        }

        @media (max-width: 768px) {
          .top-bar-dropdown-panel {
            position: fixed !important;
            top: auto !important;
            bottom: 0 !important;
            left: 0 !important;
            right: 0 !important;
            width: 100% !important;
            max-height: 85vh !important;
            border-radius: 20px 20px 0 0 !important;
            padding: 16px !important;
            z-index: 10025 !important;
            overflow-y: auto !important;
            box-shadow: 0 -8px 30px rgba(0,0,0,0.2) !important;
          }
        }

        @keyframes portalsFadeInDown {
          from { opacity: 0; transform: translateY(-6px); }
          to   { opacity: 1; transform: translateY(0); }
        }

        .top-bar-dropdown-header {
          border-bottom: 1px solid #f1f5f9;
          padding-bottom: 8px;
          margin-bottom: 10px;
          display: flex;
          justify-content: space-between;
          align-items: center;
        }

        .top-bar-dropdown-header span {
          font-size: 0.72rem;
          font-weight: 800;
          color: #64748b;
          text-transform: uppercase;
          letter-spacing: 0.06em;
        }

        .top-bar-dropdown-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(145px, 1fr));
          gap: 8px;
        }

        .top-bar-dropdown-item {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 8px 10px;
          border-radius: 8px;
          text-decoration: none;
          color: #1e293b;
          font-size: 0.78rem;
          font-weight: 600;
          transition: all 0.15s ease;
          background: transparent;
          min-width: 0;
        }

        .top-bar-dropdown-item:hover {
          background: #f8fafc;
          color: #0f172a;
        }

        .top-bar-item-icon {
          width: 28px;
          height: 28px;
          border-radius: 7px;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 11px;
          flex-shrink: 0;
        }

        .top-bar-item-label {
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          line-height: 1.2;
        }

        /* Mobile Portals Sheet Styles */
        .top-bar-portals-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(15, 23, 42, 0.65);
          backdrop-filter: blur(6px);
          -webkit-backdrop-filter: blur(6px);
          z-index: 10010;
          animation: portalsBackdropFade 0.2s ease-out;
        }

        @keyframes portalsBackdropFade {
          from { opacity: 0; }
          to   { opacity: 1; }
        }

        .top-bar-portals-sheet {
          position: fixed;
          bottom: 0;
          left: 0;
          right: 0;
          max-height: 85vh;
          background: #ffffff;
          border-radius: 24px 24px 0 0;
          box-shadow: 0 -12px 36px rgba(0, 0, 0, 0.22);
          z-index: 10020;
          padding: 12px 18px calc(20px + env(safe-area-inset-bottom, 16px));
          box-sizing: border-box;
          display: flex;
          flex-direction: column;
          overflow-y: auto;
          -webkit-overflow-scrolling: touch;
          animation: portalsSlideUp 0.25s cubic-bezier(0.16, 1, 0.3, 1);
        }

        @keyframes portalsSlideUp {
          from { transform: translateY(100%); }
          to   { transform: translateY(0); }
        }

        .top-bar-sheet-pill {
          width: 40px;
          height: 4px;
          background: #cbd5e1;
          border-radius: 999px;
          margin: 0 auto 12px;
          flex-shrink: 0;
          cursor: pointer;
        }

        .top-bar-sheet-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding-bottom: 14px;
          border-bottom: 1px solid #f1f5f9;
          margin-bottom: 14px;
          flex-shrink: 0;
        }

        .top-bar-sheet-icon {
          width: 36px;
          height: 36px;
          border-radius: 10px;
          background: linear-gradient(135deg, var(--school-primary, #1e3a8a), var(--school-accent, #3b82f6));
          color: #ffffff;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 14px;
          flex-shrink: 0;
        }

        .top-bar-sheet-title {
          margin: 0;
          font-size: 1rem;
          font-weight: 700;
          color: #0f172a;
          line-height: 1.2;
        }

        .top-bar-sheet-sub {
          margin: 2px 0 0;
          font-size: 0.75rem;
          color: #64748b;
          line-height: 1.2;
        }

        .top-bar-sheet-close {
          width: 32px;
          height: 32px;
          border-radius: 50%;
          border: 1px solid #e2e8f0;
          background: #f8fafc;
          color: #64748b;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 14px;
          cursor: pointer;
          transition: all 0.15s;
          flex-shrink: 0;
        }

        .top-bar-sheet-close:active {
          background: #e2e8f0;
          transform: scale(0.95);
        }

        .top-bar-sheet-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 10px;
        }

        @media (max-width: 360px) {
          .top-bar-sheet-grid {
            grid-template-columns: 1fr;
          }
        }

        .top-bar-sheet-card {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 10px 12px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
          text-decoration: none;
          min-height: 52px;
          box-sizing: border-box;
          transition: background 0.15s, transform 0.1s, border-color 0.15s;
          -webkit-tap-highlight-color: transparent;
        }

        .top-bar-sheet-card:active {
          background: #f1f5f9;
          border-color: #cbd5e1;
          transform: scale(0.98);
        }

        .top-bar-card-icon {
          width: 34px;
          height: 34px;
          border-radius: 9px;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 13px;
          flex-shrink: 0;
        }

        .top-bar-card-info {
          flex: 1;
          min-width: 0;
        }

        .top-bar-card-title {
          display: block;
          font-size: 0.82rem;
          font-weight: 600;
          color: #1e293b;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          line-height: 1.25;
        }

        .top-bar-card-arrow {
          font-size: 10px;
          color: #94a3b8;
          flex-shrink: 0;
        }

        @media (max-width: 640px) {
          .top-bar-social {
            display: none !important;
          }
          .top-bar-email {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
}
