export type SchoolBoardingMode = 'day' | 'boarding' | 'day_and_boarding';

export interface SchoolModulesConfig {
  fees: boolean;
  exams: boolean;
  transport: boolean;
  boarding: boolean;
  dining: boolean;
  exeats: boolean;
  clinic: boolean;
  tuckshop: boolean;
  uniforms: boolean;
  farm: boolean;
  sports: boolean;
  clubs: boolean;
}

/**
 * Normalizes any text (e.g. "Secondary (Day & Boarding)", "Boarding School", "day")
 * into one of the 3 canonical school operation modes.
 */
export function resolveSchoolMode(input?: string | null): SchoolBoardingMode {
  const s = String(input || '').trim().toLowerCase();
  if (
    s === 'day_and_boarding' ||
    s === 'both' ||
    /day\s*(&|and|\+)\s*boarding/.test(s) ||
    /boarding\s*(&|and|\+)\s*day/.test(s)
  ) {
    return 'day_and_boarding';
  }
  if (s === 'boarding' || /\bboarding\b/.test(s)) {
    return 'boarding';
  }
  return 'day';
}

/**
 * Returns the exact module enablement preset for Day, Boarding, or Day & Boarding schools.
 * - Day School: enables daily Transport, disables Boarding / Hostels / Dining Hall / Exeats.
 * - Boarding School: enables Boarding / Hostels / Dining Hall / Exeats / Clinic, disables daily Transport by default.
 * - Day & Boarding School: enables BOTH Boarding / Hostels / Dining Hall / Exeats AND daily Transport.
 */
export function getModulesForSchoolMode(mode: SchoolBoardingMode): SchoolModulesConfig {
  if (mode === 'boarding') {
    return {
      fees: true,
      exams: true,
      transport: false,
      boarding: true,
      dining: true,
      exeats: true,
      clinic: true,
      tuckshop: true,
      uniforms: true,
      farm: true,
      sports: true,
      clubs: true
    };
  }
  if (mode === 'day_and_boarding') {
    return {
      fees: true,
      exams: true,
      transport: true,
      boarding: true,
      dining: true,
      exeats: true,
      clinic: true,
      tuckshop: true,
      uniforms: true,
      farm: true,
      sports: true,
      clubs: true
    };
  }
  // Default: 'day' (Day School only)
  return {
    fees: true,
    exams: true,
    transport: true,
    boarding: false,
    dining: false,
    exeats: false,
    clinic: true,
    tuckshop: true,
    uniforms: true,
    farm: false,
    sports: true,
    clubs: true
  };
}

export function extractSchoolModules(school?: { transportEnabled?: boolean; subscription?: unknown } | null): Record<string, boolean> {
  if (!school) return {};
  const sub = (school.subscription as Record<string, any>) || {};
  const mods = (sub.modules as Record<string, boolean>) || {};
  return {
    ...mods,
    ...(school.transportEnabled !== undefined ? { transport: Boolean(school.transportEnabled || mods.transport) } : {})
  };
}

