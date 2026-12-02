import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { PAGE_REGISTRY } from '../../config/pageRegistry';
import { canAccessRoles, getDefaultDashboardPath, normalizeRole } from '../../utils/rbac';
import type { ReactNode } from 'react';

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRole?: string;
  allowedRoles?: string[];
  loginPath: string;
}

export default function ProtectedRoute({
  children,
  allowedRole,
  allowedRoles,
  loginPath,
}: ProtectedRouteProps) {
  const { isAuthenticated, user } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to={loginPath} state={{ from: location }} replace />;
  }

  const roles = allowedRoles || (allowedRole ? [allowedRole] : []);
  if (roles.length > 0 && !canAccessRoles(user?.role, user?.secondaryRoles, roles)) {
    return <Navigate to={getDefaultDashboardPath(user?.role)} replace />;
  }

  // Modular Tenancy & Role-Specific Access Check
  const currentPath = location.pathname;
  const matchedPage = PAGE_REGISTRY.find((p) => {
    const base = p.route.split('?')[0];
    return currentPath === base || (base !== '/' && currentPath.startsWith(base + '/'));
  });

  const userModules: Record<string, boolean> | undefined =
    user?.modules ||
    user?.school?.subscription?.modules ||
    user?.school?.modules;

  if (matchedPage?.module && matchedPage.module !== 'core' && userModules) {
    if (userModules[matchedPage.module] === false) {
      return <Navigate to={getDefaultDashboardPath(user?.role)} replace />;
    }
  }

  // Specialized secondary roles check (e.g. driver cannot access boarding, matron cannot access transport)
  if (matchedPage?.requiredSecondaryRoles && matchedPage.requiredSecondaryRoles.length > 0) {
    const primaryNorm = normalizeRole(user?.role);
    const isSuperOrAdmin = primaryNorm === 'SUPER_ADMIN' || primaryNorm === 'SCHOOL_ADMIN' || primaryNorm === 'ADMIN';
    if (!isSuperOrAdmin) {
      const normalize = (s: string) => (s || '').toLowerCase().replace(/[\s_-]+/g, '');
      const pageSecRoles = matchedPage.requiredSecondaryRoles.map(normalize);
      const userSecRoles = (user?.secondaryRoles || []).map(normalize);
      const metadata = user?.metadata as {
        secondaryRoles?: string[];
        designation?: string;
        jobTitle?: string;
      } | undefined;
      const metaSecRoles = Array.isArray(metadata?.secondaryRoles)
        ? metadata.secondaryRoles.map(normalize)
        : [];
      const designation = normalize(metadata?.designation || metadata?.jobTitle || '');
      const deptName = normalize((user as { dept?: { name?: string } } | null)?.dept?.name || '');

      const hasSpecialization =
        userSecRoles.length > 0 || metaSecRoles.length > 0 || Boolean(designation) || Boolean(deptName);
      if (hasSpecialization) {
        const hasSecRole = pageSecRoles.some(
          (r) =>
            userSecRoles.includes(r) ||
            metaSecRoles.includes(r) ||
            (designation && (designation.includes(r) || r.includes(designation))) ||
            (deptName && (deptName.includes(r) || r.includes(deptName)))
        );
        if (!hasSecRole) {
          return <Navigate to={getDefaultDashboardPath(user?.role)} replace />;
        }
      }
    }
  }

  return <>{children}</>;
}
