/**
 * Centralized Role-Based Access Control (RBAC) capability map & routing helpers.
 * Note: UI permission checks are for UX only — backend middleware & Postgres RLS
 * remain the authoritative access-control boundary.
 */

export const ROLES = [
  'SUPER_ADMIN',
  'SCHOOL_ADMIN',
  'ADMIN',
  'BURSAR',
  'TEACHER',
  'STUDENT',
  'PARENT',
  'LIBRARY',
  'LIBRARIAN',
  'CLINIC',
  'NURSE',
  'ANCILLARY',
  'ALUMNI',
  'APPLICANT',
  'SUPPLIER',
  'GATE_GUARD',
] as const;

export type Role = (typeof ROLES)[number];

export type Capability =
  | 'platform.manage_tenants'
  | 'platform.impersonate'
  | 'platform.manage_billing'
  | 'school.manage_settings'
  | 'school.manage_users'
  | 'students.view'
  | 'students.manage'
  | 'students.delete'
  | 'students.view_pii'
  | 'academics.manage_grades'
  | 'academics.view_grades'
  | 'finance.collect_fees'
  | 'finance.issue_credit_note'
  | 'finance.manage_payroll'
  | 'finance.close_payroll'
  | 'clinic.view_records'
  | 'clinic.manage_consultations'
  | 'library.manage_catalog'
  | 'gate.scan_cards'
  | 'admissions.review';

const ADMIN_CAPABILITIES: readonly Capability[] = [
  'school.manage_settings',
  'school.manage_users',
  'students.view',
  'students.manage',
  'students.delete',
  'students.view_pii',
  'academics.manage_grades',
  'academics.view_grades',
  'finance.collect_fees',
  'finance.issue_credit_note',
  'finance.manage_payroll',
  'finance.close_payroll',
  'clinic.view_records',
  'library.manage_catalog',
  'gate.scan_cards',
  'admissions.review',
];

const BURSAR_CAPABILITIES: readonly Capability[] = [
  'students.view',
  'finance.collect_fees',
  'finance.issue_credit_note',
  'finance.manage_payroll',
  'finance.close_payroll',
];

const TEACHER_CAPABILITIES: readonly Capability[] = [
  'students.view',
  'academics.manage_grades',
  'academics.view_grades',
];

const CLINIC_CAPABILITIES: readonly Capability[] = [
  'students.view',
  'students.view_pii',
  'clinic.view_records',
  'clinic.manage_consultations',
];

export const ROLE_CAPABILITIES: Record<Role, readonly Capability[]> = {
  SUPER_ADMIN: [
    'platform.manage_tenants',
    'platform.impersonate',
    'platform.manage_billing',
    ...ADMIN_CAPABILITIES,
  ],
  SCHOOL_ADMIN: ADMIN_CAPABILITIES,
  ADMIN: ADMIN_CAPABILITIES,
  BURSAR: BURSAR_CAPABILITIES,
  TEACHER: TEACHER_CAPABILITIES,
  STUDENT: ['academics.view_grades'],
  PARENT: ['academics.view_grades'],
  LIBRARY: ['library.manage_catalog'],
  LIBRARIAN: ['library.manage_catalog'],
  CLINIC: CLINIC_CAPABILITIES,
  NURSE: CLINIC_CAPABILITIES,
  ANCILLARY: ['gate.scan_cards'],
  ALUMNI: [],
  APPLICANT: [],
  SUPPLIER: [],
  GATE_GUARD: ['gate.scan_cards'],
};

const DASHBOARD_BY_ROLE: Record<Role, string> = {
  SUPER_ADMIN: '/acadex/dashboard',
  SCHOOL_ADMIN: '/admin/dashboard',
  ADMIN: '/admin/dashboard',
  BURSAR: '/bursar/dashboard',
  TEACHER: '/teacher/dashboard',
  STUDENT: '/student/dashboard',
  PARENT: '/parent/dashboard',
  LIBRARY: '/library/dashboard',
  LIBRARIAN: '/library/dashboard',
  CLINIC: '/clinic/dashboard',
  NURSE: '/clinic/dashboard',
  ANCILLARY: '/ancillary/dashboard',
  ALUMNI: '/alumni/dashboard',
  APPLICANT: '/applicant/dashboard',
  SUPPLIER: '/supplier/dashboard',
  GATE_GUARD: '/gate',
};

/**
 * Normalizes any raw role string (case/whitespace variations) to a known Role or null.
 */
export function normalizeRole(rawRole?: string | null): Role | null {
  if (!rawRole) return null;
  const upper = rawRole.trim().toUpperCase().replace(/[\s-]+/g, '_') as Role;
  return (ROLES as readonly string[]).includes(upper) ? upper : null;
}

/**
 * Returns the canonical portal dashboard path for a given user role.
 */
export function getDefaultDashboardPath(role?: string | null): string {
  const normalized = normalizeRole(role);
  if (!normalized) return '/';
  return DASHBOARD_BY_ROLE[normalized];
}

/**
 * Checks whether a user (primary + optional secondary roles) matches any of the allowed roles.
 * Preserves school/super-admin oversight for BURSAR routes.
 */
export function canAccessRoles(
  primaryRole: string | null | undefined,
  secondaryRoles: readonly string[] | null | undefined,
  allowedRoles: readonly string[]
): boolean {
  if (allowedRoles.length === 0) return true;

  const userRoles = new Set<string>();
  const normPrimary = normalizeRole(primaryRole);
  if (normPrimary) userRoles.add(normPrimary);
  if (primaryRole) userRoles.add(primaryRole.trim().toUpperCase());

  for (const sr of secondaryRoles || []) {
    if (!sr) continue;
    userRoles.add(sr.trim().toUpperCase());
    const normSr = normalizeRole(sr);
    if (normSr) userRoles.add(normSr);
  }

  const normalizedAllowed = allowedRoles.map((r) => r.trim().toUpperCase());
  const hasDirectMatch = normalizedAllowed.some((r) => userRoles.has(r));
  if (hasDirectMatch) return true;

  const isSuperOrSchoolAdmin =
    normPrimary === 'SUPER_ADMIN' || normPrimary === 'SCHOOL_ADMIN' || normPrimary === 'ADMIN';
  if (isSuperOrSchoolAdmin && normalizedAllowed.includes('BURSAR')) {
    return true;
  }

  return false;
}

/**
 * Checks whether a user holds a given fine-grained UI capability.
 */
export function hasCapability(
  primaryRole: string | null | undefined,
  capability: Capability,
  secondaryRoles?: readonly string[] | null
): boolean {
  const rolesToCheck = [primaryRole, ...(secondaryRoles || [])];
  for (const raw of rolesToCheck) {
    const role = normalizeRole(raw);
    if (role && ROLE_CAPABILITIES[role].includes(capability)) {
      return true;
    }
  }
  return false;
}

