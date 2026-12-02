import { useEffect, useMemo, useState } from 'react';
import DashboardLayout from '../../components/portals/DashboardLayout';
import type { NavItem } from '../../components/portals/DashboardLayout';
import ProtectedRoute from '../../components/auth/ProtectedRoute';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../lib/api';

interface SuperAdminNavMeta {
  subRole: string;
  badges: {
    trialRequests: number;
    paymentsToVerify: number;
    supportTickets: number;
    attentionCount: number;
  };
}

export default function AcadexLayout() {
  const { isAuthenticated, user } = useAuth();
  const [meta, setMeta] = useState<SuperAdminNavMeta>({
    subRole: 'Owner',
    badges: { trialRequests: 0, paymentsToVerify: 0, supportTickets: 0, attentionCount: 0 }
  });

  useEffect(() => {
    if (!isAuthenticated || user?.role !== 'SUPER_ADMIN') return;
    let active = true;
    api
      .get('/api/super-admin/overview/dashboard')
      .then(res => {
        if (!active || !res.data) return;
        setMeta({
          subRole: res.data.subRole || 'Owner',
          badges: {
            trialRequests: res.data.badges?.trialRequests || 0,
            paymentsToVerify: res.data.badges?.paymentsToVerify || 0,
            supportTickets: res.data.badges?.supportTickets || 0,
            attentionCount: res.data.badges?.attentionCount || 0
          }
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAuthenticated, user?.role]);

  const navItems = useMemo<NavItem[]>(() => {
    const role = meta.subRole || 'Owner';
    const isOwner = role === 'Owner';
    const isFinance = role === 'Finance';
    const isSupport = role === 'Support';
    const isSales = role === 'Sales';

    const items: NavItem[] = [
      {
        label: 'Platform Dashboard',
        icon: 'fas fa-globe-africa',
        to: '/acadex',
        badge: meta.badges.attentionCount > 0 ? meta.badges.attentionCount : undefined,
        badgeVariant: 'danger'
      },
      { section: 'Schools', label: 'School Registry', icon: 'fas fa-school', to: '/acadex/schools' }
    ];

    if (isOwner || isSupport || isSales) {
      items.push({
        label: 'Trial Requests',
        icon: 'fas fa-inbox',
        to: '/acadex/trial-requests',
        badge: meta.badges.trialRequests > 0 ? meta.badges.trialRequests : undefined,
        badgeVariant: 'danger'
      });
    }

    if (isOwner || isSupport) {
      items.push({ label: 'All Users', icon: 'fas fa-users-cog', to: '/acadex/users' });
    }

    if (isOwner || isSales) {
      items.push({ label: 'New Provisioning', icon: 'fas fa-plus-circle', to: '/acadex/provision' });
    }

    if (isOwner || isFinance || isSales) {
      items.push({
        section: 'Billing',
        label: 'Payments To Verify',
        icon: 'fas fa-file-invoice-dollar',
        to: '/acadex/billing',
        badge: meta.badges.paymentsToVerify > 0 ? meta.badges.paymentsToVerify : undefined,
        badgeVariant: 'danger'
      });
      items.push({ label: 'Subscription Tiers', icon: 'fas fa-layer-group', to: '/acadex/plans' });
    }

    if (isOwner || isFinance) {
      items.push({ label: 'Global Revenue', icon: 'fas fa-chart-line', to: '/acadex/revenue' });
    }

    if (isOwner || isSupport || isFinance) {
      items.push({
        section: 'Security',
        label: 'Audit & Login Logs',
        icon: 'fas fa-shield-alt',
        to: '/acadex/audit-logs'
      });
    }

    if (isOwner) {
      items.push({ label: 'Platform Logs', icon: 'fas fa-history', to: '/acadex/logs' });
      items.push({ label: 'System Settings', icon: 'fas fa-cogs', to: '/acadex/settings' });
    }

    items.push({ section: 'Account', label: 'My Profile', icon: 'fas fa-user-shield', to: '/acadex/profile' });

    return items;
  }, [meta]);

  return (
    <ProtectedRoute allowedRoles={['SUPER_ADMIN']} loginPath="/acadex/login">
      <DashboardLayout
        portalName="Acadex Platform"
        portalIcon="fas fa-shield-alt"
        roleBadge={`Platform ${meta.subRole}`}
        navItems={navItems}
        className="acadex-theme"
      />
    </ProtectedRoute>
  );
}
