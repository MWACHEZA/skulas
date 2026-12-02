import type React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { PAGE_REGISTRY } from '../../config/pageRegistry';
import { canAccessRoles, getDefaultDashboardPath } from '../../utils/rbac';

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles: string[];
  redirectTo?: string;
}

export default function ProtectedRoute({
  children,
  allowedRoles,
  redirectTo = '/',
}: ProtectedRouteProps) {
  const { user, isAuthenticated, hasRole } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to={redirectTo} state={{ from: location }} replace />;
  }

  const hasAccess =
    hasRole(...allowedRoles) || canAccessRoles(user?.role, user?.secondaryRoles, allowedRoles);

  if (!hasAccess) {
    return <Navigate to={getDefaultDashboardPath(user?.role)} replace />;
  }

  // Admin Setup Wizard Gating
  if (user?.role === 'SCHOOL_ADMIN') {
    const isOnboarded =
      user?.isOnboarded !== false && user?.school?.settings?.isOnboarded !== false;
    const isSetupRoute =
      location.pathname === '/admin/setup' || location.pathname === '/admin/onboarding';

    if (!isOnboarded && !isSetupRoute) {
      return <Navigate to="/admin/setup" replace />;
    }
  }

  // Modular Tenancy Check
  const userModules: Record<string, boolean> | undefined =
    user?.modules ||
    user?.school?.subscription?.modules ||
    user?.school?.modules;

  if (userModules) {
    const currentPath = location.pathname;
    const matchedPage = PAGE_REGISTRY.find((p) => {
      const base = p.route.split('?')[0];
      return currentPath === base || (base !== '/' && currentPath.startsWith(base + '/'));
    });
    if (matchedPage?.module && matchedPage.module !== 'core') {
      if (userModules[matchedPage.module] === false) {
        return <Navigate to={getDefaultDashboardPath(user?.role)} replace />;
      }
    }
  }

  return <>{children}</>;
}
