import { useState, useEffect } from 'react';
import { Link, NavLink, useParams, useLocation } from 'react-router-dom';
import { getPublicMediaUrl } from '../../utils/formatters';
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

export default function Header({ school }: Props) {
  const { schoolCode } = useParams<{ schoolCode: string }>();
  const location = useLocation();
  const code = schoolCode || school?.code;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [prevPathname, setPrevPathname] = useState(location.pathname);

  // Synchronize mobile menu closing on route change during render to prevent cascading render cycles
  if (prevPathname !== location.pathname) {
    setPrevPathname(location.pathname);
    setMobileMenuOpen(false);
  }

  useEffect(() => {
    if (mobileMenuOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileMenuOpen]);

  const schoolName = school?.name || 'School Website';
  const logo = school?.branding?.logo;
  const planFeatures: string[] = school?.plan?.features ?? [];
  const hasPlan = planFeatures.length > 0;
  const schoolPhone = school?.schoolSetting?.phone || school?.phone || '';
  const schoolEmail = school?.schoolSetting?.systemEmail || school?.email || '';

  // Public nav features — always shown unless explicitly blocked by plan
  const featureEnabled = (key: string) => {
    if (!hasPlan) return true;
    const publicPages = ['departments', 'admissions', 'news', 'sports', 'clubs', 'gallery', 'contact', 'about', 'careers'];
    if (publicPages.includes(key.toLowerCase())) return true;
    const featuresLower = planFeatures.map(f => f.toLowerCase());
    if (key === 'library') return featuresLower.some(f => f.includes('library'));
    if (key === 'alumni') return featuresLower.some(f => f.includes('alumni'));
    return featuresLower.some(f => f.includes(key.toLowerCase()));
  };

  const base = code ? `/school/${code}` : '/';

  const getLogoUrl = () => {
    if (!logo) return null;
    return getPublicMediaUrl(logo, code, school?.branding?.updatedAt || 'latest');
  };

  const navItems = [
    { to: base, end: true, label: t('Home'), icon: 'fas fa-home', key: 'home', show: true },
    { to: `${base}/about`, label: t('About Us'), icon: 'fas fa-info-circle', key: 'about', show: true },
    { to: `${base}/departments`, label: t('Departments'), icon: 'fas fa-graduation-cap', key: 'departments', show: featureEnabled('departments') },
    { to: `${base}/apply`, label: t('Apply'), icon: 'fas fa-file-signature', key: 'apply', show: featureEnabled('admissions') },
    { to: `${base}/news`, label: t('News'), icon: 'fas fa-newspaper', key: 'news', show: featureEnabled('news') },
    { to: `${base}/noticeboard`, label: t('Noticeboard'), icon: 'fas fa-bullhorn', key: 'noticeboard', show: featureEnabled('noticeboard') },
    { to: `${base}/sports`, label: t('Sports'), icon: 'fas fa-running', key: 'sports', show: featureEnabled('sports') },
    { to: `${base}/clubs`, label: t('Clubs'), icon: 'fas fa-users', key: 'clubs', show: featureEnabled('clubs') },
    { to: `${base}/gallery`, label: t('Gallery'), icon: 'fas fa-images', key: 'gallery', show: featureEnabled('gallery') },
    { to: `${base}/careers`, label: t('Careers'), icon: 'fas fa-briefcase', key: 'careers', show: true },
    { to: `${base}/contact`, label: t('Contact'), icon: 'fas fa-phone-alt', key: 'contact', show: true },
  ].filter(item => item.show);

  return (
    <>
      {/* Mobile Drawer (rendered outside header so fixed positioning is never clipped) */}
      {mobileMenuOpen && (
        <>
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.55)',
              zIndex: 100001,
              backdropFilter: 'blur(4px)',
              WebkitBackdropFilter: 'blur(4px)'
            }}
            onClick={() => setMobileMenuOpen(false)}
          />
          <div
            className="school-public-mobile-drawer"
            style={{
              position: 'fixed',
              top: 0,
              right: 0,
              bottom: 0,
              width: 'min(86vw, 360px)',
              height: '100dvh',
              backgroundColor: '#ffffff',
              zIndex: 100002,
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '-8px 0 36px rgba(15, 23, 42, 0.22)',
              overflow: 'hidden'
            }}
          >
            {/* Drawer Header */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '16px 18px',
              borderBottom: '1px solid #f1f5f9',
              background: '#f8fafc'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                {getLogoUrl() ? (
                  <img src={getLogoUrl()!} alt={schoolName} style={{ height: '32px', flexShrink: 0 }} />
                ) : (
                  <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'var(--school-primary, #1e3a8a)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold' }}>
                    {schoolName.charAt(0)}
                  </div>
                )}
                <span style={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {schoolName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '8px',
                  border: 'none',
                  background: '#e2e8f0',
                  color: '#475569',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  fontSize: '1rem'
                }}
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            {/* Drawer Scrollable Nav Links */}
            <div style={{ flex: 1, overflowY: 'auto', WebkitOverflowScrolling: 'touch', padding: '12px 14px' }}>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {navItems.map(item => (
                  <li key={item.key}>
                    <NavLink
                      to={item.to}
                      end={item.end}
                      onClick={() => setMobileMenuOpen(false)}
                      style={({ isActive }) => ({
                        display: 'flex',
                        alignItems: 'center',
                        gap: '12px',
                        padding: '11px 14px',
                        borderRadius: '12px',
                        textDecoration: 'none',
                        color: isActive ? 'var(--school-primary, #1e3a8a)' : '#334155',
                        background: isActive ? 'rgba(30, 58, 138, 0.08)' : 'transparent',
                        fontWeight: isActive ? 700 : 600,
                        fontSize: '0.92rem',
                        transition: 'all 0.15s ease'
                      })}
                    >
                      <span style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '8px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: '#f1f5f9',
                        color: 'var(--school-primary, #1e3a8a)',
                        fontSize: '0.88rem',
                        flexShrink: 0
                      }}>
                        <i className={item.icon}></i>
                      </span>
                      <span style={{ flex: 1 }}>{item.label}</span>
                      <i className="fas fa-chevron-right" style={{ fontSize: '0.75rem', opacity: 0.4 }}></i>
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>

            {/* Drawer Footer Actions */}
            <div style={{
              padding: '14px 16px 20px',
              borderTop: '1px solid #f1f5f9',
              background: '#f8fafc',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px'
            }}>
              {featureEnabled('admissions') && (
                <Link
                  to={`${base}/apply`}
                  onClick={() => setMobileMenuOpen(false)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    padding: '12px',
                    borderRadius: '10px',
                    background: 'var(--school-primary, #1e3a8a)',
                    color: '#ffffff',
                    fontWeight: 700,
                    fontSize: '0.9rem',
                    textDecoration: 'none',
                    boxShadow: '0 4px 12px rgba(30, 58, 138, 0.25)'
                  }}
                >
                  <i className="fas fa-file-signature"></i>
                  {t('Apply for Admission')}
                </Link>
              )}
              {(schoolPhone || schoolEmail) && (
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {schoolPhone && (
                    <a
                      href={`tel:${schoolPhone}`}
                      style={{
                        flex: '1 1 120px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        background: '#ffffff',
                        border: '1px solid #e2e8f0',
                        color: '#475569',
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        textDecoration: 'none'
                      }}
                    >
                      <i className="fas fa-phone-alt" style={{ color: 'var(--school-primary, #1e3a8a)' }}></i>
                      <span>{schoolPhone}</span>
                    </a>
                  )}
                  {schoolEmail && (
                    <a
                      href={`mailto:${schoolEmail}`}
                      style={{
                        flex: '1 1 120px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        background: '#ffffff',
                        border: '1px solid #e2e8f0',
                        color: '#475569',
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        textDecoration: 'none'
                      }}
                    >
                      <i className="fas fa-envelope" style={{ color: 'var(--school-primary, #1e3a8a)' }}></i>
                      <span>{t('Email Us')}</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      <header
        style={{
          position: 'fixed',
          top: '40px',
          left: 0,
          right: 0,
          width: '100%',
          zIndex: 10002,
          backgroundColor: 'rgba(255, 255, 255, 0.98)',
          boxShadow: '0 2px 15px rgba(0,0,0,0.07)',
          borderBottom: '1px solid rgba(0, 0, 0, 0.05)',
          transition: 'background-color 0.3s'
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '10px clamp(14px, 3vw, 32px)',
            width: '100%',
            boxSizing: 'border-box',
          }}
        >
          {/* Logo */}
          <div className="logo" style={{ minWidth: 0 }}>
            <Link to={base} style={{ display: 'flex', alignItems: 'center', gap: '10px', textDecoration: 'none', minWidth: 0 }}>
              {getLogoUrl() ? (
                <img src={getLogoUrl()!} alt={schoolName} style={{ height: '38px', flexShrink: 0 }} />
              ) : (
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    background: 'var(--school-primary, #1e3a8a)',
                    borderRadius: '8px',
                    color: 'white',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 'bold',
                    fontSize: '1.2rem',
                    flexShrink: 0
                  }}
                >
                  {schoolName.charAt(0)}
                </div>
              )}
              <span
                className="acadex-school-name"
                style={{
                  margin: 0,
                  fontSize: 'clamp(0.95rem, 2.8vw, 1.1rem)',
                  fontWeight: 700,
                  color: 'var(--school-primary, #1e3a8a)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}
              >
                {schoolName}
              </span>
            </Link>
          </div>

          {/* Desktop Nav */}
          <nav className="school-public-nav">
            <ul className="school-public-nav-list">
              {navItems.map(item => (
                <li key={item.key}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <span className="nav-label">{item.label}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>

          {/* Mobile Menu Hamburger Toggle (hidden on desktop via CSS, shown on <=992px) */}
          <div
            className="menu-toggle"
            onClick={() => setMobileMenuOpen(prev => !prev)}
            role="button"
            tabIndex={0}
            aria-label="Toggle navigation menu"
            style={{
              cursor: 'pointer',
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              background: mobileMenuOpen ? '#f1f5f9' : 'rgba(30, 58, 138, 0.06)',
              alignItems: 'center',
              justifyContent: 'center',
              color: mobileMenuOpen ? '#0f172a' : 'var(--school-primary, #1e3a8a)',
              fontSize: '1.15rem',
              transition: 'all 0.2s ease',
              flexShrink: 0
            }}
          >
            <i className={`fas ${mobileMenuOpen ? 'fa-times' : 'fa-bars'}`}></i>
          </div>
        </div>
        <style>{`
          @media (min-width: 993px) {
            header .school-public-nav {
              display: flex !important;
            }
            header .menu-toggle {
              display: none !important;
            }
          }
          @media (max-width: 992px) {
            header .school-public-nav {
              display: none !important;
            }
            header .menu-toggle {
              display: flex !important;
            }
          }
        `}</style>
      </header>
    </>
  );
}
