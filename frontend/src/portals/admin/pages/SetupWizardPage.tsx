import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useSetup } from '../../../hooks/useSetup';
import { useToast } from '../../../context/ToastContext';
import { SkeletonLoader } from '../../../components/shared';
import type { EnabledModules } from '../../../context/SetupContextCore';
import '../../../styles/portal.css';

interface StageItem {
  key: string;
  stepNum: number;
  title: string;
  subtitle: string;
  route: string;
  routeLabel: string;
  badgeText?: string;
  isNewFeature?: boolean;
  tabsIncluded?: string[];
  moduleKey?: keyof EnabledModules;
  countKey?: keyof NonNullable<ReturnType<typeof useSetup>['setupStatus']>['counts'];
  countLabel?: string;
  specialAction?: 'seed_coa' | 'go_live';
}

interface PillarGroup {
  id: string;
  number: number;
  title: string;
  description: string;
  icon: string;
  color: string;
  stages: StageItem[];
}

const PILLARS: PillarGroup[] = [
  {
    id: 'identity',
    number: 1,
    title: 'School Identity & Public Portal',
    description: 'Branding, system settings, public website gallery, ID cards, and gate access.',
    icon: 'fas fa-school',
    color: '#2563eb',
    stages: [
      {
        key: 'system_preferences',
        stepNum: 1,
        title: 'System & Portal Preferences',
        subtitle: 'Configure timezone, language, base currency (USD/ZiG), and personal portal defaults.',
        route: '/admin/system-config',
        routeLabel: 'Open System Configuration',
        tabsIncluded: ['General Settings', 'Localization', 'Notifications']
      },
      {
        key: 'org_profile',
        stepNum: 2,
        title: 'School Profile & Contact Info',
        subtitle: 'Verify official school name, address, phone, email, and institutional details.',
        route: '/admin/system-config',
        routeLabel: 'Edit School Profile'
      },
      {
        key: 'branding',
        stepNum: 3,
        title: 'Branding, Colors & Letterheads',
        subtitle: 'Upload school logo, theme colors, motto, and official report card letterhead.',
        route: '/admin/system-config',
        routeLabel: 'Configure Branding',
        moduleKey: 'branding'
      },
      {
        key: 'website_setup',
        stepNum: 4,
        title: 'Public Website & Photo Gallery',
        subtitle: 'Manage your public school homepage, announcements, and campus photo gallery.',
        route: '/admin/gallery',
        routeLabel: 'Open Public Photo Gallery',
        isNewFeature: true,
        moduleKey: 'website',
        tabsIncluded: ['Public Photo Gallery', 'Announcements', 'Public Apply Link']
      },
      {
        key: 'id_cards_setup',
        stepNum: 5,
        title: 'Student & Staff QR ID Cards',
        subtitle: 'Generate printable QR ID cards and configure gate scanner verification rules.',
        route: '/admin/qr-cards',
        routeLabel: 'Open QR ID Cards',
        moduleKey: 'id_cards',
        tabsIncluded: ['QR Cards Generator', 'Gate Scanner Dashboard']
      },
      {
        key: 'document_branding',
        stepNum: 21,
        title: 'Receipts & Document Templates',
        subtitle: 'Customize fee receipt prefixes, invoice headers, and certificate templates.',
        route: '/admin/system-config',
        routeLabel: 'Open Document Settings',
        moduleKey: 'document_branding'
      }
    ]
  },
  {
    id: 'academics',
    number: 2,
    title: 'Academic Calendar, Classes & Enrolments',
    description: 'Flexible Academic Calendar, subjects, classes, student enrolments, and promotions.',
    icon: 'fas fa-graduation-cap',
    color: '#7c3aed',
    stages: [
      {
        key: 'academic_structure',
        stepNum: 10,
        title: 'Academic Calendar, Terms & Classes',
        subtitle: 'Set your School Type, Calendar Template (Terms/Semesters), Billing & Promotion models, and class streams.',
        route: '/admin/academics/setup?tab=academic-year',
        routeLabel: 'Open Academic Calendar & Classes',
        isNewFeature: true,
        moduleKey: 'academic',
        countKey: 'classes',
        countLabel: 'Classes',
        tabsIncluded: ['Academic Calendar & Years', 'Classes & Sections', 'Enrolments & Modules', 'Transfers & Promotions']
      },
      {
        key: 'departments',
        stepNum: 8,
        title: 'Academic Departments',
        subtitle: 'Organize faculties/departments and assign Heads of Department (HODs).',
        route: '/admin/departments',
        routeLabel: 'Manage Departments',
        moduleKey: 'academic',
        countKey: 'departments',
        countLabel: 'Departments'
      },
      {
        key: 'subjects',
        stepNum: 9,
        title: 'Subjects Catalogue',
        subtitle: 'Add ZIMSEC, Cambridge, or Tertiary subjects/modules and map them to departments.',
        route: '/admin/academics/setup?tab=subjects',
        routeLabel: 'Open Subjects Catalogue',
        moduleKey: 'academic',
        countKey: 'subjects',
        countLabel: 'Subjects'
      },
      {
        key: 'grading_setup',
        stepNum: 11,
        title: 'Grading Scales & Pass Marks',
        subtitle: 'Configure letter grade boundaries (A–U), pass thresholds, and report card comments.',
        route: '/admin/academics/setup?tab=grading',
        routeLabel: 'Open Grading Scales',
        moduleKey: 'grading',
        countKey: 'grading',
        countLabel: 'Bands'
      },
      {
        key: 'students_staff',
        stepNum: 13,
        title: 'Students, Enrolments & Promotions',
        subtitle: 'Manage permanent Student records, class/module enrolments, transfers, bulk promotion, and alumni graduation.',
        route: '/admin/academics/setup?tab=enrolments',
        routeLabel: 'Open Enrolments & Lifecycle',
        isNewFeature: true,
        moduleKey: 'academic',
        countKey: 'students',
        countLabel: 'Students',
        tabsIncluded: ['Enrolments & Modules', 'Transfers & Promotions', 'Students Directory']
      }
    ]
  },
  {
    id: 'people',
    number: 3,
    title: 'Admissions, Staff Invites & Payroll Mode',
    description: 'Open online public admissions, invite staff/parents securely, and configure payroll mode.',
    icon: 'fas fa-users-cog',
    color: '#0891b2',
    stages: [
      {
        key: 'roles_staff',
        stepNum: 6,
        title: 'Staff Invites, Admissions & Payroll Mode',
        subtitle: 'Send 24-hour staff/parent invite links, open your public Admissions intake, and set Govt/School/Mixed payroll mode.',
        route: '/admin/invites',
        routeLabel: 'Open Staff & Parent Invites',
        isNewFeature: true,
        countKey: 'staff',
        countLabel: 'Staff',
        tabsIncluded: ['Staff Invites (24h links)', 'Admissions Pipeline & Intake Settings', 'Payroll Mode & Payslips']
      }
    ]
  },
  {
    id: 'finance',
    number: 4,
    title: 'Finance, Chart of Accounts & Fees',
    description: 'Initialize your General Ledger, tuition fee structures, invoices, and payment plans.',
    icon: 'fas fa-file-invoice-dollar',
    color: '#059669',
    stages: [
      {
        key: 'chart_of_accounts',
        stepNum: 7,
        title: 'Chart of Accounts (General Ledger)',
        subtitle: 'Seed standard school accounting ledgers (Income, Receivables, Cash/Bank, Expenses).',
        route: '/admin/finance?tab=overview',
        routeLabel: 'Open School Finance',
        moduleKey: 'accounting',
        countKey: 'coa',
        countLabel: 'Accounts',
        specialAction: 'seed_coa'
      },
      {
        key: 'fee_structure',
        stepNum: 12,
        title: 'Tuition Fee Structures & Billing',
        subtitle: 'Set termly/monthly tuition fees, levies, invoices, payment plans, and student wallets.',
        route: '/admin/finance?tab=billing',
        routeLabel: 'Open Billing & Invoices',
        moduleKey: 'fees',
        countKey: 'fees',
        countLabel: 'Fee Items',
        tabsIncluded: ['Overview', 'Billing & Invoices', 'Payment Plans', 'Student Wallets']
      }
    ]
  },
  {
    id: 'operations',
    number: 5,
    title: 'Campus Modules & Go-Live',
    description: 'Optional campus operations (Transport, Boarding, Clinic, Uniforms, Clubs) and final activation.',
    icon: 'fas fa-rocket',
    color: '#d97706',
    stages: [
      {
        key: 'transport_setup',
        stepNum: 14,
        title: 'Transport & Fleet Management',
        subtitle: 'Set up school bus routes, vehicles, drivers, and live parent transport tracking.',
        route: '/admin/transport',
        routeLabel: 'Open Transport & Fleet',
        moduleKey: 'transportation',
        countKey: 'routes',
        countLabel: 'Routes'
      },
      {
        key: 'boarding_setup',
        stepNum: 15,
        title: 'Boarding & Hostels',
        subtitle: 'Configure dormitories, bed allocations, exeats, and dining hall operations.',
        route: '/admin/boarding',
        routeLabel: 'Open Boarding Hub',
        moduleKey: 'boarding',
        countKey: 'hostels',
        countLabel: 'Hostels'
      },
      {
        key: 'asset_setup',
        stepNum: 16,
        title: 'Assets & Procurement',
        subtitle: 'Register school equipment, furniture, IT assets, and maintenance schedules.',
        route: '/admin/assets',
        routeLabel: 'Open Assets',
        moduleKey: 'assets',
        countKey: 'assets',
        countLabel: 'Assets'
      },
      {
        key: 'sports_houses',
        stepNum: 17,
        title: 'Sports & Student Houses',
        subtitle: 'Create inter-house teams, sports disciplines, and competition schedules.',
        route: '/admin/sports',
        routeLabel: 'Open Sports & Houses',
        moduleKey: 'academic',
        countKey: 'sports',
        countLabel: 'Sports'
      },
      {
        key: 'clubs_setup',
        stepNum: 18,
        title: 'Clubs & Societies',
        subtitle: 'Set up extracurricular clubs, patrons, and student membership rosters.',
        route: '/admin/clubs',
        routeLabel: 'Open Clubs',
        moduleKey: 'clubs',
        countKey: 'clubs',
        countLabel: 'Clubs'
      },
      {
        key: 'uniform_setup',
        stepNum: 19,
        title: 'Uniform Store & Inventory',
        subtitle: 'Manage school uniform stock items, sizes, pricing, and issuance.',
        route: '/admin/uniforms',
        routeLabel: 'Open Uniforms Store',
        moduleKey: 'uniforms',
        countKey: 'uniforms',
        countLabel: 'Items'
      },
      {
        key: 'clinic_setup',
        stepNum: 20,
        title: 'School Clinic & Sick Bay',
        subtitle: 'Configure triage, pharmacy inventory, medical records, and sick-bay beds.',
        route: '/admin/clinic',
        routeLabel: 'Open Clinic & Welfare',
        moduleKey: 'clinic',
        countKey: 'clinic',
        countLabel: 'Meds'
      },
      {
        key: 'review_golive',
        stepNum: 22,
        title: 'Final Review & Go Live',
        subtitle: 'Mark school onboarding complete once your core modules are configured.',
        route: '/admin/dashboard',
        routeLabel: 'Return to Dashboard',
        specialAction: 'go_live'
      }
    ]
  }
];

const MODULE_TOGGLES: Array<{ key: keyof EnabledModules; label: string; icon: string }> = [
  { key: 'academic', label: 'Academics & Students', icon: 'fas fa-graduation-cap' },
  { key: 'accounting', label: 'Ledger & Accounting', icon: 'fas fa-book' },
  { key: 'fees', label: 'Tuition Billing', icon: 'fas fa-file-invoice-dollar' },
  { key: 'branding', label: 'Branding & Letterheads', icon: 'fas fa-paint-brush' },
  { key: 'website', label: 'Public Website & Gallery', icon: 'fas fa-globe' },
  { key: 'id_cards', label: 'QR ID Cards & Gate', icon: 'fas fa-id-card' },
  { key: 'grading', label: 'Grading Scales', icon: 'fas fa-sliders-h' },
  { key: 'transportation', label: 'Transport & Fleet', icon: 'fas fa-bus' },
  { key: 'boarding', label: 'Boarding & Hostels', icon: 'fas fa-bed' },
  { key: 'uniforms', label: 'Uniforms Store', icon: 'fas fa-tshirt' },
  { key: 'clinic', label: 'Clinic & Sick Bay', icon: 'fas fa-first-aid' },
  { key: 'assets', label: 'Asset Governance', icon: 'fas fa-boxes' },
  { key: 'clubs', label: 'Clubs & Societies', icon: 'fas fa-users' },
  { key: 'document_branding', label: 'Receipts & Certs', icon: 'fas fa-file-alt' }
];

const MODERN_FEATURE_SHORTCUTS = [
  { label: 'Academic Calendar & Years', sub: 'Terms, semesters, billing & promotion models', to: '/admin/academics/setup?tab=academic-year', icon: 'fas fa-calendar-alt', color: '#7c3aed' },
  { label: 'Classes & Enrolments', sub: 'Permanent students + class/module enrolments', to: '/admin/academics/setup?tab=enrolments', icon: 'fas fa-user-graduate', color: '#2563eb' },
  { label: 'Transfers & Bulk Promotions', sub: 'Transfer, promote, repeat, change program, alumni', to: '/admin/academics/setup?tab=lifecycle', icon: 'fas fa-exchange-alt', color: '#0891b2' },
  { label: 'Admissions & Intake Settings', sub: 'Open/close public apply form & verify payments', to: '/admin/admissions', icon: 'fas fa-user-plus', color: '#059669' },
  { label: 'Payroll Mode & Payslips', sub: 'Govt Only / School Only / Mixed + payslips', to: '/admin/payroll-mode', icon: 'fas fa-money-check-alt', color: '#d97706' },
  { label: 'Staff & Parent Invites', sub: 'Secure 24-hour onboarding invite links', to: '/admin/invites', icon: 'fas fa-envelope-open-text', color: '#dc2626' }
];

export default function SetupWizardPage() {
  const { setupStatus, loading, offline, refreshSetupStatus, updateStage, updateModules, seedCOA } = useSetup();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [showModulesDrawer, setShowModulesDrawer] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Pick initial pillar from ?pillar=... or ?step=...
  const initialPillar = useMemo(() => {
    const pParam = searchParams.get('pillar');
    if (pParam && PILLARS.some(p => p.id === pParam)) return pParam;
    const stepParam = parseInt(searchParams.get('step') || '', 10);
    if (!Number.isNaN(stepParam)) {
      const matched = PILLARS.find(p => p.stages.some(s => s.stepNum === stepParam));
      if (matched) return matched.id;
    }
    return 'identity';
  }, [searchParams]);

  const [activePillarId, setActivePillarId] = useState<string>(initialPillar);

  if (loading) {
    return (
      <div className="portal-card" style={{ padding: 32 }}>
        <SkeletonLoader type="form" />
      </div>
    );
  }

  if (offline || !setupStatus) {
    return (
      <div className="portal-card" style={{ padding: 40, textAlign: 'center' }}>
        <i className="fas fa-wifi fa-3x" style={{ color: '#dc2626', marginBottom: 14 }}></i>
        <h3 style={{ color: '#dc2626', margin: '0 0 8px' }}>Backend Server Offline</h3>
        <p style={{ color: '#64748b', maxWidth: 420, margin: '0 auto 20px', fontSize: '0.9rem' }}>
          Unable to load your school onboarding status right now. Ensure the backend server is running and retry.
        </p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
          <button type="button" className="portal-btn-primary" onClick={() => refreshSetupStatus()}>
            Retry Connection
          </button>
          <button type="button" className="portal-btn-secondary" onClick={() => navigate('/admin/dashboard')}>
            Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const { enabledModules, completedStages, activeStages, progressPercentage, counts, schoolName } = setupStatus;
  const completedCount = activeStages.filter(st => completedStages[st]).length;
  const totalCount = activeStages.length;

  const activePillar = PILLARS.find(p => p.id === activePillarId) || PILLARS[0];

  const handleToggleStage = async (stage: StageItem) => {
    const nextDone = !completedStages[stage.key];
    setBusyKey(stage.key);
    try {
      await updateStage(stage.key, nextDone, stage.stepNum);
      showToast(nextDone ? `"${stage.title}" marked complete.` : `"${stage.title}" marked pending.`, 'success');
    } catch {
      showToast('Failed to update stage status', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSeedCoa = async () => {
    setBusyKey('chart_of_accounts');
    try {
      const ok = await seedCOA();
      if (ok) {
        await updateStage('chart_of_accounts', true, 7);
        showToast('Chart of Accounts seeded successfully!', 'success');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleGoLive = async () => {
    setBusyKey('review_golive');
    try {
      await updateStage('review_golive', true, 22);
      showToast('School onboarding marked complete! Welcome to ACADEX.', 'success');
      navigate('/admin/dashboard');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleModule = async (key: keyof EnabledModules) => {
    const next = { ...enabledModules, [key]: !enabledModules[key] };
    await updateModules(next);
    showToast('Module configuration updated.', 'info');
  };

  return (
    <div style={{ maxWidth: 1360, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Executive Hero Banner */}
      <div
        style={{
          background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 65%, #0f172a 100%)',
          borderRadius: 18,
          padding: '24px 28px',
          color: '#fff',
          boxShadow: '0 12px 30px -8px rgba(15, 23, 42, 0.35)'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8, flexWrap: 'wrap' }}>
              <span style={{ background: 'rgba(56, 189, 248, 0.2)', color: '#7dd3fc', border: '1px solid rgba(56, 189, 248, 0.4)', padding: '3px 10px', borderRadius: 999, fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.05em' }}>
                SCHOOL ONBOARDING COMMAND CENTER
              </span>
              <span style={{ fontSize: '0.82rem', color: '#94a3b8', fontWeight: 700 }}>
                {completedCount} of {totalCount} stages completed ({progressPercentage}%)
              </span>
            </div>
            <h1 style={{ margin: 0, fontSize: '1.65rem', fontWeight: 900, color: '#ffffff' }}>
              {schoolName || 'Your School'} — Setup &amp; Feature Launchpad
            </h1>
            <p style={{ margin: '6px 0 0', fontSize: '0.88rem', color: '#cbd5e1', maxWidth: 680 }}>
              Every checklist step links straight to the live upgraded page and exact tab. Complete stages in any order, or jump straight into the new Part 2 modules below.
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setShowModulesDrawer(v => !v)}
              style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', border: '1px solid rgba(255,255,255,0.22)', borderRadius: 10, padding: '8px 14px', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer' }}
            >
              <i className="fas fa-cubes" style={{ marginRight: 6 }}></i>
              {showModulesDrawer ? 'Hide Active Modules' : 'Configure Modules'}
            </button>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event('acadex:replay-tutorial'))}
              style={{ background: '#2563eb', color: '#fff', border: 'none', borderRadius: 10, padding: '8px 14px', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer' }}
            >
              <i className="fas fa-compass" style={{ marginRight: 6 }}></i>
              Start Interactive Tour
            </button>
            <button
              type="button"
              onClick={() => navigate('/admin/dashboard')}
              style={{ background: 'rgba(255,255,255,0.08)', color: '#e2e8f0', border: '1px solid rgba(255,255,255,0.2)', borderRadius: 10, padding: '8px 14px', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer' }}
            >
              &larr; Dashboard
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div style={{ marginTop: 16, height: 8, background: 'rgba(255,255,255,0.14)', borderRadius: 999, overflow: 'hidden' }}>
          <div style={{ width: `${progressPercentage}%`, height: '100%', background: 'linear-gradient(90deg, #10b981, #34d399)', transition: 'width 0.35s ease' }} />
        </div>

        {/* Collapsible Module Toggles */}
        {showModulesDrawer && (
          <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid rgba(255,255,255,0.14)' }}>
            <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 10 }}>
              Toggle Active Campus Modules (automatically adjusts your checklist)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 8 }}>
              {MODULE_TOGGLES.map(m => {
                const enabled = enabledModules[m.key] !== false && Boolean(enabledModules[m.key]);
                return (
                  <label
                    key={m.key}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 12px',
                      borderRadius: 10,
                      background: enabled ? 'rgba(16, 185, 129, 0.16)' : 'rgba(255,255,255,0.06)',
                      border: `1px solid ${enabled ? 'rgba(52, 211, 153, 0.45)' : 'rgba(255,255,255,0.12)'}`,
                      cursor: 'pointer',
                      fontSize: '0.8rem',
                      fontWeight: 700
                    }}
                  >
                    <input type="checkbox" checked={enabled} onChange={() => handleToggleModule(m.key)} />
                    <i className={m.icon} style={{ color: enabled ? '#34d399' : '#94a3b8' }}></i>
                    <span>{m.label}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Upgraded / Modern Features Quick-Access Grid */}
      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 16, padding: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>
              Core &amp; Upgraded Modules — Direct Access
            </h2>
            <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: '#64748b' }}>
              Jump directly to the live upgraded pages and tabs (click <strong>? Page Guide &amp; Tabs</strong> in the top bar on any page for step-by-step instructions).
            </p>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
          {MODERN_FEATURE_SHORTCUTS.map(card => (
            <button
              key={card.to}
              type="button"
              onClick={() => navigate(card.to)}
              style={{
                textAlign: 'left',
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 12,
                padding: '12px 14px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12,
                transition: 'border-color 0.15s ease'
              }}
            >
              <div style={{ width: 34, height: 34, borderRadius: 10, background: `${card.color}18`, color: card.color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <i className={card.icon}></i>
              </div>
              <div>
                <div style={{ fontWeight: 800, fontSize: '0.84rem', color: '#0f172a' }}>{card.label}</div>
                <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: 2, lineHeight: 1.35 }}>{card.sub}</div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* 2-Column Modern Setup Workspace */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(250px, 300px) 1fr', gap: 18, alignItems: 'start' }}>
        {/* Left: 5-Pillar Navigation */}
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 16, padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', padding: '6px 10px' }}>
            Setup Pillars
          </div>
          {PILLARS.map(p => {
            const visibleStages = p.stages.filter(s => activeStages.includes(s.key) || s.key === 'review_golive');
            const doneInPillar = visibleStages.filter(s => completedStages[s.key]).length;
            const isSelected = activePillar.id === p.id;
            const allDone = visibleStages.length > 0 && doneInPillar === visibleStages.length;

            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setActivePillarId(p.id);
                  setSearchParams({ pillar: p.id });
                }}
                style={{
                  textAlign: 'left',
                  padding: '12px 12px',
                  borderRadius: 12,
                  border: isSelected ? `2px solid ${p.color}` : '1px solid transparent',
                  background: isSelected ? '#f8fafc' : 'transparent',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10
                }}
              >
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 10,
                    background: allDone ? '#dcfce7' : `${p.color}18`,
                    color: allDone ? '#15803d' : p.color,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.88rem',
                    flexShrink: 0
                  }}
                >
                  <i className={allDone ? 'fas fa-check' : p.icon}></i>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 800, fontSize: '0.84rem', color: '#0f172a' }}>
                    {p.number}. {p.title}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: allDone ? '#15803d' : '#64748b', fontWeight: 700, marginTop: 2 }}>
                    {doneInPillar}/{visibleStages.length} completed
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Right: Active Pillar Stage Cards */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 16, padding: '18px 22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <div style={{ fontSize: '0.72rem', fontWeight: 800, color: activePillar.color, textTransform: 'uppercase' }}>
                Pillar {activePillar.number} of {PILLARS.length}
              </div>
              <h2 style={{ margin: '2px 0 0', fontSize: '1.2rem', fontWeight: 900, color: '#0f172a' }}>{activePillar.title}</h2>
              <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#64748b' }}>{activePillar.description}</p>
            </div>
          </div>

          {activePillar.stages
            .filter(s => activeStages.includes(s.key) || s.key === 'review_golive')
            .map(stage => {
              const isDone = Boolean(completedStages[stage.key]);
              const countVal = stage.countKey ? counts[stage.countKey] : undefined;

              return (
                <div
                  key={stage.key}
                  style={{
                    background: '#ffffff',
                    border: isDone ? '1.5px solid #86efac' : '1px solid #e2e8f0',
                    borderRadius: 14,
                    padding: '16px 20px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: 240 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span
                          style={{
                            padding: '2px 9px',
                            borderRadius: 999,
                            fontSize: '0.7rem',
                            fontWeight: 800,
                            background: isDone ? '#dcfce7' : '#fef3c7',
                            color: isDone ? '#15803d' : '#b45309'
                          }}
                        >
                          {isDone ? 'COMPLETED' : 'PENDING'}
                        </span>
                        {stage.isNewFeature && (
                          <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: '0.68rem', fontWeight: 800, background: '#dbeafe', color: '#1d4ed8' }}>
                            UPGRADED MODULE
                          </span>
                        )}
                        {countVal !== undefined && (
                          <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#475569', background: '#f1f5f9', padding: '2px 8px', borderRadius: 6 }}>
                            {countVal} {stage.countLabel || 'Records'}
                          </span>
                        )}
                      </div>

                      <h3 style={{ margin: '8px 0 4px', fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>
                        {stage.title}
                      </h3>
                      <p style={{ margin: 0, fontSize: '0.84rem', color: '#475569', lineHeight: 1.45 }}>
                        {stage.subtitle}
                      </p>

                      {stage.tabsIncluded && stage.tabsIncluded.length > 0 && (
                        <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                          <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Includes:</span>
                          {stage.tabsIncluded.map(t => (
                            <span key={t} style={{ fontSize: '0.72rem', fontWeight: 700, background: '#eff6ff', color: '#1e40af', padding: '2px 8px', borderRadius: 6 }}>
                              {t}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      {stage.specialAction === 'seed_coa' && (
                        <button
                          type="button"
                          onClick={handleSeedCoa}
                          disabled={busyKey === stage.key}
                          className="portal-btn-primary"
                          style={{ padding: '8px 14px', borderRadius: 9, fontSize: '0.8rem', background: '#059669' }}
                        >
                          {busyKey === stage.key ? 'Seeding...' : 'Seed Chart of Accounts'}
                        </button>
                      )}

                      {stage.specialAction === 'go_live' ? (
                        <button
                          type="button"
                          onClick={handleGoLive}
                          disabled={busyKey === stage.key}
                          className="portal-btn-primary"
                          style={{ padding: '9px 18px', borderRadius: 9, fontSize: '0.84rem', background: '#16a34a' }}
                        >
                          <i className="fas fa-rocket" style={{ marginRight: 6 }}></i>
                          {busyKey === stage.key ? 'Activating...' : 'Complete Onboarding & Go Live'}
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => navigate(stage.route)}
                            className="portal-btn-primary"
                            style={{ padding: '8px 14px', borderRadius: 9, fontSize: '0.8rem' }}
                          >
                            {stage.routeLabel} &rarr;
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleStage(stage)}
                            disabled={busyKey === stage.key}
                            className="portal-btn-secondary"
                            style={{ padding: '8px 12px', borderRadius: 9, fontSize: '0.78rem' }}
                          >
                            {busyKey === stage.key ? '...' : isDone ? 'Mark Pending' : 'Mark Done'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
}
