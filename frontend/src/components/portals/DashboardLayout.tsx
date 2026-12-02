import React, { useState, useEffect, useCallback } from 'react';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import api, { BASE_URL } from '../../lib/api';
import { getAvatarUrl } from '../../utils/formatters';
import MaintenanceRequestModal from '../shared/MaintenanceRequestModal';
import AdminPortalFooter from './shared/AdminPortalFooter';
import ClockInModal from '../attendance/ClockInModal';
import { useLedgerSSE } from '../../hooks/useLedgerSSE';
import ErrorBoundary from '../shared/ErrorBoundary';
import type { NavGroup } from '../../config/navGenerator';
import { PAGE_REGISTRY } from '../../config/pageRegistry';
import { getTutorialForRole, type TutorialStep } from '../../tutorials';
import TutorialChecklist from './shared/TutorialChecklist';
import TutorialRunner from './shared/TutorialRunner';
import PageGuideDrawer from './shared/PageGuideDrawer';
import './portal.css';

const getTourAttr = (to?: string): string | undefined => {
  if (!to) return undefined;
  if (to.includes('/teacher/classes')) return 'teacher-classes-link';
  if (to.includes('/bursar/fees')) return 'bursar-fees-link';
  if (to.includes('/bursar/reports')) return 'reports-collection-link';
  if (to.includes('/student/timetable')) return 'student-timetable-link';
  if (to.includes('/student/assignments')) return 'student-assignments-link';
  if (to.includes('/student/grades')) return 'student-grades-link';
  if (to.includes('/parent/academics')) return 'parent-reports-link';
  if (to.includes('/parent/fees')) return 'parent-fees-link';
  if (to.includes('/parent/attendance')) return 'parent-students-card';
  if (to.includes('/teacher/curriculum')) return 'hod-curriculum-link';
  if (to.includes('/admin/reception')) return 'clerk-reception-link';
  if (to.includes('/admin/document-templates')) return 'clerk-documents-link';
  // Admin targets
  if (to.includes('/admin/departments')) return 'admin-academic-link';
  if (to.includes('/admin/attendance')) return 'admin-attendance-link';
  if (to.includes('/admin/fee-groups')) return 'admin-fees-link';
  if (to.includes('/admin/gate') || to.includes('/admin/qr-cards')) return 'admin-gate-link';
  // Clinic targets
  if (to.includes('/clinic/triage')) return 'clinic-triage-link';
  if (to.includes('/clinic/consultations')) return 'clinic-consult-link';
  if (to.includes('/clinic/hospitalization')) return 'clinic-hospital-link';
  // Library targets
  if (to.includes('/library/catalog')) return 'lib-catalog-link';
  if (to.includes('/library/circulation')) return 'lib-circ-link';
  if (to.includes('/library/fines')) return 'lib-fines-link';
  return undefined;
};

export interface NavItem {
  label: string;
  icon: string;
  to: string;
  section?: string; // optional section header above this item
  requiredSecondaryRoles?: string[]; // only visible if user has one of these roles
  badge?: string | number;
  badgeVariant?: 'danger' | 'info';
  subItems?: { label: string; to: string; icon?: string }[];
}

interface DashboardLayoutProps {
  portalName: string;
  portalIcon: string;
  roleBadge: string;
  navItems?: NavItem[];
  navGroups?: NavGroup[];
  accentColor?: string;
  className?: string;
  sidebarHeaderExtra?: React.ReactNode;
  branding?: {
    logo?: string;
    schoolName?: string;
  };
}

interface TodayAttendance {
  timeIn: string;
  timeOut?: string | null;
}

interface SpiritualReflection {
  id: string;
  content: string;
  publishedAt?: string | null;
  createdAt: string;
}

export default function DashboardLayout({ 
  portalName, 
  portalIcon, 
  roleBadge, 
  navItems, 
  navGroups,
  className = '', 
  sidebarHeaderExtra,
  branding
}: DashboardLayoutProps) {
  const { user, activeEntity, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isMaintModalOpen, setIsMaintModalOpen] = useState(false);
  const [isPageGuideOpen, setIsPageGuideOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // Grouped Navigation & Search state
  const [navSearch, setNavSearch] = useState('');
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);

  const storageKey = `portal_nav_groups_${portalName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;

  // Retain last valid navigation groups to guard against transient empty nav evaluations during route changes
  const lastValidNavGroupsRef = React.useRef<NavGroup[]>(navGroups && navGroups.length > 0 ? navGroups : []);
  if (navGroups && navGroups.length > 0) {
    lastValidNavGroupsRef.current = navGroups;
  }
  const rawEffectiveNavGroups = (navGroups && navGroups.length > 0) ? navGroups : lastValidNavGroupsRef.current;

  // Enforce School Mode & Enabled Modules system-wide (Day vs Boarding vs Day & Boarding)
  const isSuperAdminPortal = portalName.toLowerCase().includes('acadex') || (user?.role || '').toUpperCase() === 'SUPER_ADMIN';
  const schoolModules: Record<string, boolean> = React.useMemo(() => {
    if (isSuperAdminPortal) return {};
    return {
      ...(user?.school?.modules || {}),
      ...(user?.school?.subscription?.modules || {}),
      ...(user?.schoolModules || {})
    };
  }, [isSuperAdminPortal, user?.school?.modules, user?.school?.subscription?.modules, user?.schoolModules]);

  const isRouteAllowedByModules = useCallback((path?: string) => {
    if (isSuperAdminPortal || !path) return true;
    const p = path.toLowerCase();
    if (schoolModules.boarding === false && (p.includes('/boarding') || p.includes('/hostel') || p.includes('/dorm') || p.includes('/exeat'))) return false;
    if (schoolModules.dining === false && p.includes('/dining')) return false;
    if (schoolModules.transport === false && p.includes('/transport')) return false;
    if (schoolModules.farm === false && p.includes('/farm')) return false;
    if (schoolModules.clinic === false && p.includes('/clinic')) return false;
    if (schoolModules.tuckshop === false && p.includes('/tuckshop')) return false;
    if (schoolModules.uniforms === false && p.includes('/uniforms')) return false;
    return true;
  }, [isSuperAdminPortal, schoolModules]);

  const effectiveNavGroups = React.useMemo(() => {
    if (!rawEffectiveNavGroups || rawEffectiveNavGroups.length === 0) return rawEffectiveNavGroups;
    return rawEffectiveNavGroups
      .map(g => ({ ...g, items: g.items.filter(item => isRouteAllowedByModules(item.to)) }))
      .filter(g => g.items.length > 0);
  }, [rawEffectiveNavGroups, isRouteAllowedByModules]);

  const filteredNavItems = React.useMemo(() => {
    if (!navItems) return undefined;
    return navItems
      .filter(item => isRouteAllowedByModules(item.to))
      .map(item => item.subItems ? { ...item, subItems: item.subItems.filter(sub => isRouteAllowedByModules(sub.to)) } : item);
  }, [navItems, isRouteAllowedByModules]);

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    const initial: Record<string, boolean> = {};
    if (effectiveNavGroups && effectiveNavGroups.length > 0) {
      effectiveNavGroups.forEach((g, idx) => {
        const hasActiveChild = g.items.some(item => 
          location.pathname === item.to || (item.to !== '/' && item.to !== '/admin' && location.pathname.startsWith(item.to + '/'))
        );
        initial[g.id] = hasActiveChild || (g.defaultExpanded ?? (idx === 0));
      });
    }
    return initial;
  });

  const toggleGroup = (groupId: string) => {
    setExpandedGroups(prev => {
      const next = { ...prev, [groupId]: !prev[groupId] };
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  // Auto-expand group only when active child route changes (allow manual collapse)
  useEffect(() => {
    if (!effectiveNavGroups) return;
    const activeGroup = effectiveNavGroups.find(g =>
      g.items.some(item =>
        location.pathname === item.to || (item.to !== '/' && item.to !== '/admin' && location.pathname.startsWith(item.to + '/'))
      )
    );
    if (!activeGroup) return;
    setExpandedGroups(prev => {
      if (prev[activeGroup.id]) return prev;
      const next = { ...prev, [activeGroup.id]: true };
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, [location.pathname, effectiveNavGroups, storageKey]);

  // Keyboard shortcut Ctrl+K / Cmd+K to focus nav search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const filteredGroups = React.useMemo(() => {
    if (!effectiveNavGroups || effectiveNavGroups.length === 0) return null;
    const q = navSearch.trim().toLowerCase();
    if (!q) return effectiveNavGroups;

    return effectiveNavGroups
      .map(group => {
        const matchingItems = group.items.filter(item => {
          const labelMatch = item.label.toLowerCase().includes(q);
          const keywordMatch = item.searchKeywords?.some(kw => kw.toLowerCase().includes(q));
          const groupMatch = group.label.toLowerCase().includes(q);
          const tabMatch = item.tabs?.some(tab => 
            tab.label.toLowerCase().includes(q) || tab.id.toLowerCase().includes(q)
          );
          return labelMatch || keywordMatch || groupMatch || tabMatch;
        });
        return {
          ...group,
          items: matchingItems
        };
      })
      .filter(group => group.items.length > 0);
  }, [effectiveNavGroups, navSearch]);

  // Initialize tenant-scoped SSE stream for accounting & stock real-time sync
  useLedgerSSE();

  const [todayAttendance, setTodayAttendance] = useState<TodayAttendance | null>(null);
  const [checkingAttendance, setCheckingAttendance] = useState(true);
  const [showClockModal, setShowClockModal] = useState(false);
  const [clockActionType, setClockActionType] = useState<'IN' | 'OUT'>('IN');

  const isStaffUser = user && !['STUDENT', 'PARENT', 'SUPPLIER', 'ALUMNI', 'SUPER_ADMIN'].includes(user.role);

  // ── Role Tutorial State ──
  const tutorialConfig = React.useMemo(() => {
    return getTutorialForRole(user?.role, user?.secondaryRoles || []);
  }, [user?.role, user?.secondaryRoles]);

  const [tutorialState, setTutorialState] = useState<{
    status: 'pending' | 'in_progress' | 'completed' | 'dismissed';
    completedStepIds: string[];
  }>({ status: 'dismissed', completedStepIds: [] });

  const [activeTourStep, setActiveTourStep] = useState<TutorialStep | null>(null);

  useEffect(() => {
    if (!user) return;
    api.get('/api/users/me/tutorial')
      .then(res => {
        if (res.data) {
          setTutorialState({
            status: res.data.status || 'pending',
            completedStepIds: Array.isArray(res.data.completedStepIds) ? res.data.completedStepIds : []
          });
        }
      })
      .catch(() => {});
  }, [user]);

  const isTourLandingRoute = React.useMemo(() => {
    const currentPath = location.pathname;
    const match = PAGE_REGISTRY.find(p => p.route === currentPath);
    if (match?.showTour) return true;
    if (tutorialConfig?.landingRoute) {
      if (currentPath === tutorialConfig.landingRoute) return true;
      if (currentPath === tutorialConfig.landingRoute.replace(/\/dashboard$/, '')) return true;
      if (currentPath === tutorialConfig.landingRoute.replace(/\/dashboard$/, '/')) return true;
    }
    if (currentPath.endsWith('/dashboard')) return true;
    return false;
  }, [location.pathname, tutorialConfig?.landingRoute]);

  const shouldShowTutorialChecklist = Boolean(
    tutorialConfig &&
    isTourLandingRoute &&
    (tutorialState.status === 'pending' || tutorialState.status === 'in_progress') &&
    (user?.role !== 'SCHOOL_ADMIN' || (user?.isOnboarded !== false && location.pathname !== '/admin/setup'))
  );

  const handleStartTourStep = (stepId: string) => {
    const step = tutorialConfig?.steps.find(s => s.id === stepId);
    if (step) {
      setActiveTourStep(step);
    }
  };

  const handleCompleteTourStep = async (stepId: string) => {
    const updatedIds = Array.from(new Set([...tutorialState.completedStepIds, stepId]));
    const isAllDone = tutorialConfig?.steps.every(s => updatedIds.includes(s.id));
    const nextStatus = isAllDone ? 'completed' : 'in_progress';
    
    setTutorialState({ status: nextStatus, completedStepIds: updatedIds });

    // Move to next step in sequence
    if (tutorialConfig && !isAllDone) {
      const currentIndex = tutorialConfig.steps.findIndex(s => s.id === stepId);
      const nextStep = tutorialConfig.steps.slice(currentIndex + 1).find(s => !updatedIds.includes(s.id))
        || tutorialConfig.steps.find(s => !updatedIds.includes(s.id));

      if (nextStep) {
        setActiveTourStep(nextStep);
        if (nextStep.route && location.pathname !== nextStep.route) {
          navigate(nextStep.route);
        }
      } else {
        setActiveTourStep(null);
      }
    } else {
      setActiveTourStep(null);
    }

    try {
      await api.patch('/api/users/me/tutorial', {
        status: nextStatus,
        completedStepIds: updatedIds
      });
    } catch (e) {
      console.error('Failed to persist tutorial progress', e);
    }
  };

  const handleDismissTutorialForever = async () => {
    setTutorialState(prev => ({ ...prev, status: 'dismissed' }));
    setActiveTourStep(null);
    try {
      await api.patch('/api/users/me/tutorial', { status: 'dismissed' });
    } catch (e) {
      console.error('Failed to dismiss tutorial', e);
    }
  };

  const handleReplayTutorial = useCallback(async () => {
    try {
      await api.post('/api/users/me/tutorial/reset');
      setTutorialState({ status: 'pending', completedStepIds: [] });
      if (tutorialConfig?.landingRoute) {
        navigate(tutorialConfig.landingRoute);
      }
    } catch (e) {
      console.error('Failed to reset tutorial for replay', e);
    }
  }, [tutorialConfig?.landingRoute, navigate]);

  useEffect(() => {
    const onReplayEvent = () => {
      handleReplayTutorial();
    };
    window.addEventListener('acadex:replay-tutorial', onReplayEvent);
    return () => window.removeEventListener('acadex:replay-tutorial', onReplayEvent);
  }, [handleReplayTutorial]);

  const [clockInSnoozed, setClockInSnoozed] = useState<boolean>(() => {
    try {
      const snoozedUntil = sessionStorage.getItem('clock_in_snoozed_until');
      return snoozedUntil ? Date.now() < Number(snoozedUntil) : false;
    } catch {
      return false;
    }
  });
  const [attendanceFetchError, setAttendanceFetchError] = useState(false);

  const fetchTodayAttendance = useCallback(async () => {
    if (!isStaffUser) {
      setCheckingAttendance(false);
      return;
    }
    try {
      setCheckingAttendance(true);
      setAttendanceFetchError(false);
      const { data } = await api.get('/api/staff-attendance/today');
      setTodayAttendance(data || null);
    } catch (error) {
      console.error('Failed to fetch today attendance:', error);
      setAttendanceFetchError(true);
    } finally {
      setCheckingAttendance(false);
    }
  }, [isStaffUser]);

  const requiresMandatoryClockIn = Boolean(
    isStaffUser && 
    !checkingAttendance && 
    !attendanceFetchError &&
    !clockInSnoozed && 
    (!todayAttendance || !todayAttendance.timeIn)
  );

  const [reflection, setReflection] = useState<SpiritualReflection | null>(null);
  const [dismissedReflectionId, setDismissedReflectionId] = useState<string | null>(() => 
    sessionStorage.getItem('dismissed_reflection_id')
  );

  const fetchLatestReflection = useCallback(async () => {
    if (!user) return;
    try {
      const { data } = await api.get('/api/chaplaincy/latest-reflection');
      setReflection(data || null);
    } catch (error) {
      console.error('Failed to fetch latest reflection:', error);
    }
  }, [user]);

  useEffect(() => {
    Promise.resolve().then(() => {
      fetchTodayAttendance();
      fetchLatestReflection();
    });
  }, [fetchTodayAttendance, fetchLatestReflection]);

  const initials = user?.name?.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() || '??';

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  // Use activeEntity branding if available, otherwise fallback to props
  const displaySchoolName = activeEntity?.schoolName || branding?.schoolName || user?.schoolName || 'Acadex School';
  const displayLogo = activeEntity?.schoolLogo || branding?.logo || user?.schoolBranding?.logo || portalIcon;

  const currentPageTitle = React.useMemo(() => {
    if (activeEntity?.name) return activeEntity.name;
    const currentPath = location.pathname;
    if (effectiveNavGroups && effectiveNavGroups.length > 0) {
      for (const grp of effectiveNavGroups) {
        const found = grp.items.find(i => i.to === currentPath || (i.to !== '/' && i.to !== '/admin' && currentPath.startsWith(i.to + '/')));
        if (found) return found.label;
      }
    }
    if (navItems && navItems.length > 0) {
      const found = navItems.find(i => i.to === currentPath || (i.to !== '/' && currentPath.startsWith(i.to + '/')));
      if (found) return found.label;
    }
    const regMatch = PAGE_REGISTRY.find(p => p.route === currentPath);
    if (regMatch) return regMatch.label;
    return 'Dashboard';
  }, [activeEntity?.name, location.pathname, effectiveNavGroups, navItems]);

  return (
    <div className={`portal-root ${className}`}>
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 999 }}
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* ── Sidebar ── */}
      <aside className={`portal-sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
        <div className="portal-sidebar-header">
          <div className="portal-sidebar-logo">
            {displayLogo && (displayLogo.startsWith('fa') || displayLogo.includes(' ')) ? (
              <i className={displayLogo}></i>
            ) : (
              <img 
                src={displayLogo.startsWith('http') ? displayLogo : `${BASE_URL}/api/storage/media/${user?.schoolCode || 'global'}/images/${displayLogo}`} 
                alt="School Logo" 
                style={{ width: '100%', height: '100%', objectFit: 'contain' }} 
                onError={(e) => {
                  const target = e.currentTarget;
                  target.onerror = null;
                  target.style.display = 'none';
                  if (target.parentElement) {
                    const iconEl = document.createElement('i');
                    iconEl.className = portalIcon;
                    target.parentElement.replaceChildren(iconEl);
                  }
                }}
              />
            )}
          </div>
          <div className="portal-sidebar-title">
            <h3>{portalName}</h3>
            <span>{displaySchoolName}</span>
          </div>
        </div>

        {/* Extra sidebar content (e.g. Entity Switcher) */}
        {sidebarHeaderExtra && (
           <div className="portal-sidebar-extra">
              {sidebarHeaderExtra}
           </div>
        )}

        <nav className="portal-sidebar-nav">
          {filteredGroups ? (
            <>
              {!collapsed && (
                <div className="portal-nav-search">
                  <div className="portal-nav-search-input-wrapper">
                    <i className="fas fa-search portal-nav-search-icon"></i>
                    <input
                      ref={searchInputRef}
                      type="text"
                      className="portal-nav-search-input"
                      placeholder="Search menu (Ctrl+K)..."
                      value={navSearch}
                      onChange={(e) => setNavSearch(e.target.value)}
                    />
                    {navSearch && (
                      <button 
                        type="button"
                        className="portal-nav-search-clear" 
                        onClick={() => setNavSearch('')} 
                        title="Clear search"
                      >
                        <i className="fas fa-times"></i>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {filteredGroups.length === 0 ? (
                <div className="portal-nav-no-results">
                  <i className="fas fa-search" style={{ marginBottom: 6, display: 'block', opacity: 0.5 }}></i>
                  No matching pages found
                </div>
              ) : (
                <div className="portal-nav-groups">
                  {filteredGroups.map(group => {
                    const isExpanded = Boolean(navSearch.trim() || expandedGroups[group.id]);
                    const hasActiveChild = group.items.some(item => 
                      location.pathname === item.to || (item.to !== '/' && item.to !== '/admin' && location.pathname.startsWith(item.to + '/'))
                    );

                    return (
                      <div key={group.id} className="portal-nav-group">
                        <button
                          type="button"
                          className={`portal-nav-group-header ${isExpanded ? 'expanded' : ''} ${hasActiveChild ? 'active-group' : ''}`}
                          onClick={() => toggleGroup(group.id)}
                          aria-expanded={isExpanded}
                          title={group.label}
                        >
                          <span className="portal-nav-group-title">
                            <i className={group.icon}></i>
                            <span>{group.label}</span>
                          </span>
                          <span className="portal-nav-group-meta">
                            <span className="portal-nav-group-count">{group.items.length}</span>
                            <i className="fas fa-chevron-right portal-nav-group-chevron"></i>
                          </span>
                        </button>

                        {isExpanded && (
                          <ul className="portal-nav-group-items">
                            {group.items.map(item => (
                              <li key={item.id} className="portal-nav-item">
                                <NavLink
                                  to={item.to}
                                  title={item.label}
                                  data-tour={getTourAttr(item.to)}
                                  className={({ isActive }) => (isActive ? 'active' : '')}
                                  onClick={() => setMobileOpen(false)}
                                  end={item.to.split('/').length <= 2}
                                >
                                  <i className={item.icon}></i>
                                  <span className="portal-nav-label">{item.label}</span>
                                  {item.badge && (
                                    <span className="portal-badge info" style={{ marginLeft: 'auto', fontSize: '0.65rem' }}>
                                      {item.badge}
                                    </span>
                                  )}
                                </NavLink>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : filteredNavItems ? (
            <ul>
              {filteredNavItems.map((item, idx) => {
                // 1. Check if item should be visible based on roles
                if (item.requiredSecondaryRoles && item.requiredSecondaryRoles.length > 0) {
                  const userRoles = user?.secondaryRoles || [];
                  const hasAccess = item.requiredSecondaryRoles.some(role => userRoles.includes(role));
                  if (!hasAccess) return null;
                }

                // 2. Section logic: Only show section header if subsequent items in that section are visible
                // (Simplification: just show it if it exists on the item, 
                // but ideally we'd look ahead or pre-filter navItems)
                return (
                  <React.Fragment key={idx}>
                    {item.section && <li className="portal-nav-section-title">{item.section}</li>}
                    {item.subItems ? (
                      <li className="portal-nav-item has-submenu">
                        <details style={{ width: '100%' }}>
                          <summary className="portal-nav-link" style={{ cursor: 'pointer', padding: '12px 16px', display: 'flex', alignItems: 'center', color: '#cbd5e0' }}>
                            <i className={item.icon} style={{ width: 24, textAlign: 'center', marginRight: 12 }}></i>
                            <span className="portal-nav-label" style={{ flex: 1 }}>{item.label}</span>
                            <i className="fas fa-chevron-down" style={{ fontSize: '0.8rem', marginLeft: 'auto' }}></i>
                          </summary>
                          <ul style={{ listStyle: 'none', padding: '0 0 0 36px', margin: '4px 0', background: 'rgba(0,0,0,0.15)', borderRadius: 4 }}>
                            {item.subItems.map((subItem, subIdx) => (
                              <li key={subIdx} style={{ margin: '4px 0' }}>
                                <NavLink
                                  to={subItem.to}
                                  data-tour={getTourAttr(subItem.to)}
                                  className={({ isActive }) => `portal-nav-link sub-link ${isActive ? 'active' : ''}`}
                                  style={{ padding: '8px 12px', fontSize: '0.9rem', color: '#a0aec0', display: 'block', borderRadius: 4, textDecoration: 'none' }}
                                  onClick={() => setMobileOpen(false)}
                                >
                                  {subItem.icon && <i className={subItem.icon} style={{ marginRight: 8, width: 16 }}></i>}
                                  {subItem.label}
                                </NavLink>
                              </li>
                            ))}
                          </ul>
                        </details>
                      </li>
                    ) : (
                      <li className="portal-nav-item">
                        <NavLink
                          to={item.to}
                          title={item.label}
                          data-tour={getTourAttr(item.to)}
                          className={({ isActive }) => {
                             return isActive ? 'active' : '';
                          }}
                          onClick={() => setMobileOpen(false)}
                          end={item.to.split('/').length <= 2}
                        >
                          <i className={item.icon}></i>
                          <span className="portal-nav-label">{item.label}</span>
                          {item.badge !== undefined && item.badge !== null && Number(item.badge) !== 0 && String(item.badge) !== '' && (
                            <span
                              style={{
                                marginLeft: 'auto',
                                padding: '2px 7px',
                                borderRadius: 999,
                                fontSize: '0.68rem',
                                fontWeight: 800,
                                background: item.badgeVariant === 'info' ? '#2563eb' : '#dc2626',
                                color: '#fff',
                                lineHeight: 1.2
                              }}
                            >
                              {item.badge}
                            </span>
                          )}
                        </NavLink>
                      </li>
                    )}
                  </React.Fragment>
                );
              })}
            </ul>
          ) : null}
        </nav>

        <div className="portal-sidebar-footer">
          <div className="portal-user-card" onClick={handleLogout} title="Click to logout">
            <div className="portal-user-avatar">
              {user?.avatar ? (
                <img src={getAvatarUrl(user.avatar, user?.schoolCode, user?.updatedAt || user?.id) || ''} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
              ) : (
                initials
              )}
            </div>
            <div className="portal-user-info">
              <strong>{user?.name}</strong>
              <span>{roleBadge}</span>
            </div>
            <i className="fas fa-sign-out-alt" style={{ opacity: 0.6, fontSize: '0.85rem' }}></i>
          </div>
        </div>
      </aside>

      {/* ── Main ── */}
      <main className={`portal-main ${collapsed ? 'sidebar-collapsed' : ''}`}>
        {user?.isImpersonated && (
          <div style={{
            background: 'linear-gradient(90deg, #4338ca 0%, #312e81 100%)',
            color: '#ffffff',
            padding: '8px 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '0.85rem',
            fontWeight: 700,
            borderBottom: '1px solid #4f46e5',
            zIndex: 100
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <i className="fas fa-user-secret" style={{ fontSize: '1.1rem', color: '#a5b4fc' }}></i>
              <span>SUPER ADMIN IMPERSONATION SESSION: Currently acting as <strong>{user?.name}</strong> ({user?.role}) at {user?.schoolName || user?.schoolCode}</span>
            </div>
            <button
              onClick={() => {
                localStorage.removeItem('acadex_token');
                localStorage.removeItem('acadex_user');
                window.location.href = '/login';
              }}
              style={{
                background: 'rgba(255,255,255,0.15)',
                border: '1px solid rgba(255,255,255,0.3)',
                color: '#ffffff',
                borderRadius: '6px',
                padding: '4px 12px',
                fontWeight: 800,
                cursor: 'pointer',
                fontSize: '0.75rem'
              }}
            >
              <i className="fas fa-sign-out-alt mr-1"></i> Exit Session
            </button>
          </div>
        )}
        {/* Topbar */}
        <div className="portal-topbar">
          <div className="portal-topbar-left">
            <button
              className="portal-collapse-btn"
              onClick={() => { 
                if (window.innerWidth <= 1024) {
                  setMobileOpen(o => !o);
                } else {
                  setCollapsed(c => !c);
                }
              }}
              title="Toggle sidebar"
            >
              <i className="fas fa-bars"></i>
            </button>
            <div className="portal-breadcrumb">
              <span className="portal-breadcrumb-root">{portalName}</span>
              <i className="fas fa-chevron-right portal-breadcrumb-root"></i>
              <span className="current">{currentPageTitle}</span>
              {activeEntity?.status === 'PENDING' && (
                <span className="portal-badge warning" style={{ marginLeft: 10 }}>Verification Pending</span>
              )}
            </div>
          </div>
          <div className="portal-topbar-right" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {isStaffUser && todayAttendance && !todayAttendance.timeOut && (
              <button
                type="button"
                onClick={() => { setClockActionType('OUT'); setShowClockModal(true); }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 12px',
                  borderRadius: 9,
                  border: '1px solid #fecaca',
                  background: '#fef2f2',
                  color: '#dc2626',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
                title={`Clocked in at ${new Date(todayAttendance.timeIn).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} — Click to clock out`}
              >
                <i className="fas fa-sign-out-alt"></i>
                <span>Clock Out</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsPageGuideOpen(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 12px',
                borderRadius: 9,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#0f172a',
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: 'pointer'
              }}
              title="See what to do on this page, its tabs, and components"
            >
              <i className="fas fa-question-circle" style={{ color: '#2563eb' }}></i>
              <span>Page Guide &amp; Tabs</span>
            </button>
          </div>
        </div>

        {/* Page content */}
        <div className="portal-content" style={{ display: 'flex', flexDirection: 'column', minHeight: 'calc(100vh - var(--portal-header-height))', minWidth: 0, maxWidth: '100%', overflowX: 'hidden', boxSizing: 'border-box' }}>
          {shouldShowTutorialChecklist && tutorialConfig && (
            <div className="no-print" style={{ marginBottom: 16, maxWidth: '100%', boxSizing: 'border-box' }}>
              <TutorialChecklist
                tutorial={tutorialConfig}
                completedStepIds={tutorialState.completedStepIds}
                onStartStep={handleStartTourStep}
                onDismissForever={handleDismissTutorialForever}
              />
            </div>
          )}

          {isStaffUser && !todayAttendance && (
            <div className="no-print" style={{ marginBottom: '16px', maxWidth: '100%', boxSizing: 'border-box' }}>
              <div style={{
                background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)',
                border: '1px solid #fde68a',
                borderRadius: '12px',
                padding: '16px 20px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px',
                boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05), 0 2px 4px -1px rgba(0,0,0,0.03)',
                animation: 'pulse 2s infinite'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{ background: '#d97706', color: 'white', width: '36px', height: '36px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.1rem', flexShrink: 0 }}>
                    <i className="fas fa-exclamation-triangle"></i>
                  </div>
                  <div>
                    <h4 style={{ margin: 0, color: '#92400e', fontWeight: 800, fontSize: '0.95rem' }}>Daily Attendance Warning</h4>
                    <p style={{ margin: '2px 0 0', color: '#b45309', fontSize: '0.85rem', fontWeight: 600 }}>You have not clocked in for today yet! Please clock in to register your presence.</p>
                  </div>
                </div>
                <button
                  onClick={() => { setClockActionType('IN'); setShowClockModal(true); }}
                  className="portal-btn-primary"
                  style={{ background: '#d97706', borderColor: '#d97706', fontWeight: 800, padding: '10px 20px', borderRadius: '8px', whiteSpace: 'nowrap' }}
                >
                  <i className="fas fa-sign-in-alt mr-2"></i>Clock In Now
                </button>
              </div>
            </div>
          )}

          {reflection && reflection.id !== dismissedReflectionId && (
            <div className="no-print" style={{ marginBottom: '16px' }}>
              <div style={{
                background: 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)',
                border: '1px solid #bbf7d0',
                borderRadius: '12px',
                padding: '16px 24px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05), 0 2px 4px -1px rgba(0,0,0,0.03)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, paddingRight: '16px' }}>
                  <div style={{ background: '#16a34a', color: 'white', width: '36px', height: '36px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.1rem', flexShrink: 0 }}>
                    <i className="fas fa-dove"></i>
                  </div>
                  <div>
                    <h4 style={{ margin: 0, color: '#166534', fontWeight: 800, fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      Daily Reflection
                      <span style={{ fontSize: '0.75rem', fontWeight: 500, color: '#15803d' }}>
                        ({new Date(reflection.publishedAt || reflection.createdAt).toLocaleDateString()})
                      </span>
                    </h4>
                    <p style={{ margin: '2px 0 0', color: '#15803d', fontSize: '0.85rem', fontWeight: 600 }}>{reflection.content}</p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    sessionStorage.setItem('dismissed_reflection_id', reflection.id);
                    setDismissedReflectionId(reflection.id);
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#166534',
                    cursor: 'pointer',
                    fontSize: '1rem',
                    padding: '4px 8px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: 0.7
                  }}
                  onMouseOver={(e) => (e.currentTarget.style.opacity = '1')}
                  onMouseOut={(e) => (e.currentTarget.style.opacity = '0.7')}
                  title="Dismiss reflection"
                >
                  <i className="fas fa-times"></i>
                </button>
              </div>
            </div>
          )}

          <div style={{ flex: 1 }}>
            <ErrorBoundary>
              <Outlet />
            </ErrorBoundary>
          </div>
          {portalName === 'Admin Portal' && <AdminPortalFooter />}
        </div>
      </main>

      <MaintenanceRequestModal 
        isOpen={isMaintModalOpen}
        onClose={() => setIsMaintModalOpen(false)}
      />

      {/* Mandatory Staff Clock-In Barrier */}
      {requiresMandatoryClockIn && (
        <ClockInModal 
          action="IN"
          isMandatory={true}
          onClose={() => {
            try {
              sessionStorage.setItem('clock_in_snoozed_until', String(Date.now() + 15 * 60 * 1000));
            } catch {
              /* ignore */
            }
            setClockInSnoozed(true);
          }}
          onSuccess={fetchTodayAttendance}
        />
      )}

      {/* Non-mandatory Clock modal (e.g. for clock-out) */}
      {!requiresMandatoryClockIn && showClockModal && (
        <ClockInModal 
          action={clockActionType}
          onClose={() => setShowClockModal(false)}
          onSuccess={fetchTodayAttendance}
        />
      )}

      {/* Interactive Page & Tab Guide Drawer */}
      <PageGuideDrawer
        isOpen={isPageGuideOpen}
        onClose={() => setIsPageGuideOpen(false)}
        onReplayTour={tutorialConfig ? handleReplayTutorial : undefined}
        isAdminPortal={portalName === 'Admin Portal'}
      />

      {/* Role Onboarding Tooltip Runner */}
      <TutorialRunner
        activeStep={activeTourStep}
        stepNumber={
          activeTourStep && tutorialConfig?.steps
            ? tutorialConfig.steps.findIndex(s => s.id === activeTourStep.id) + 1
            : 1
        }
        totalSteps={tutorialConfig?.steps.length || 1}
        onCompleteStep={handleCompleteTourStep}
        onCloseTooltip={() => setActiveTourStep(null)}
      />

      <style>{`
        .maint-btn-hover:hover {
          background: rgba(255,255,255,0.1) !important;
          color: white !important;
          border-color: rgba(255,255,255,0.4) !important;
        }
      `}</style>
    </div>
  );
}
