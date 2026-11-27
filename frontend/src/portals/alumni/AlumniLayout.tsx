import DashboardLayout from '../../components/portals/DashboardLayout';
import type { NavItem } from '../../components/portals/DashboardLayout';

const alumniNav: NavItem[] = [
  { label: 'Overview', icon: 'fas fa-home', to: '/alumni' },
  { section: 'Network', label: 'Network Directory', icon: 'fas fa-users', to: '/alumni/network' },
  { label: 'Events & Reunions', icon: 'fas fa-calendar-alt', to: '/alumni/events' },
  { label: 'School Updates', icon: 'fas fa-newspaper', to: '/alumni/updates' },
  { section: 'Contributions', label: 'Donations & Endowment', icon: 'fas fa-hand-holding-usd', to: '/alumni/fees' },
  { section: 'Privacy & Account', label: 'Privacy & Consent', icon: 'fas fa-user-shield', to: '/alumni/privacy' },
  { label: 'My Profile', icon: 'fas fa-user', to: '/alumni/profile' },
  { label: 'IT Support', icon: 'fas fa-headset', to: '/alumni/support' },
];

export default function AlumniLayout() {
  return (
    <DashboardLayout
      portalName="Alumni Portal"
      portalIcon="fas fa-user-tie"
      roleBadge="Alumni"
      navItems={alumniNav}
    />
  );
}
