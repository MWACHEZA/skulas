export interface SubjectReleaseState {
  subjectTeacherReleased: boolean;
  subjectTeacherBy?: string;
  subjectTeacherByName?: string;
  subjectTeacherAt?: string;
  classTeacherReleased: boolean;
  classTeacherBy?: string;
  classTeacherByName?: string;
  classTeacherAt?: string;
}

export interface ClassReportReleaseState {
  reportsReleased: boolean;
  releasedBy?: string;
  releasedByName?: string;
  releasedAt?: string;
  classMarksVisibleToParents?: boolean;
  globalComment?: string;
}

export interface TertiaryCourseReleaseState {
  released: boolean;
  transcriptReleased?: boolean;
  releasedBy?: string;
  releasedByName?: string;
  releasedAt?: string;
}

export interface AcademicReleaseConfig {
  subjectMarks: Record<string, SubjectReleaseState>;
  classReports: Record<string, ClassReportReleaseState>;
  tertiaryCourseMarks: Record<string, TertiaryCourseReleaseState>;
}

/**
 * Determines whether a school operates under Tertiary/Higher-Education rules
 * (Polytechnics, Nursing/Medical Colleges, Seminaries, Universities, Vocational Institutes)
 * vs K-12 Schools (Pre-School, Primary, Secondary, High School, Combined).
 */
export function isTertiarySchool(school?: { type?: string | null; levels?: string[] | null } | null): boolean {
  const type = (school?.type || '').toLowerCase();
  const levels = Array.isArray(school?.levels) ? school!.levels.map((l) => String(l).toUpperCase()) : [];

  if (
    type.includes('tertiary') ||
    type.includes('university') ||
    type.includes('varsity') ||
    type.includes('college') ||
    type.includes('poly') ||
    type.includes('vocational') ||
    type.includes('technical') ||
    type.includes('nursing') ||
    type.includes('medical') ||
    type.includes('seminary') ||
    type.includes('theological') ||
    type.includes('institute')
  ) {
    return true;
  }

  if (
    levels.includes('TERTIARY') &&
    !levels.some((l) => ['PRE_SCHOOL', 'PRIMARY', 'SECONDARY', 'HIGH_SCHOOL'].includes(l))
  ) {
    return true;
  }

  return false;
}

export function buildSubjectReleaseKey(
  classId: string | null | undefined,
  subjectId: string,
  term: string,
  year: number | string
): string {
  return `${classId || 'all'}::${subjectId}::${String(term).trim()}::${String(year).trim()}`;
}

export function buildClassTermKey(
  classId: string | null | undefined,
  term: string,
  year: number | string
): string {
  return `${classId || 'all'}::${String(term).trim()}::${String(year).trim()}`;
}

export function buildTertiaryCourseKey(
  subjectId: string,
  term: string,
  year: number | string
): string {
  return `${subjectId}::${String(term).trim()}::${String(year).trim()}`;
}

export function getAcademicReleaseConfig(schoolSettingsJson: any): AcademicReleaseConfig {
  const raw = schoolSettingsJson?.academicRelease || {};
  return {
    subjectMarks: raw.subjectMarks && typeof raw.subjectMarks === 'object' ? raw.subjectMarks : {},
    classReports: raw.classReports && typeof raw.classReports === 'object' ? raw.classReports : {},
    tertiaryCourseMarks:
      raw.tertiaryCourseMarks && typeof raw.tertiaryCourseMarks === 'object' ? raw.tertiaryCourseMarks : {},
  };
}

export function resolveSubjectReleaseEntry(
  config: AcademicReleaseConfig,
  classId: string | null | undefined,
  subjectId: string,
  term: string,
  year: number | string
): { subjectEntry?: SubjectReleaseState; classEntry?: ClassReportReleaseState } {
  const exactKey = buildSubjectReleaseKey(classId, subjectId, term, year);
  const wildcardKey = buildSubjectReleaseKey('all', subjectId, term, year);
  const classTermKey = buildClassTermKey(classId, term, year);

  return {
    subjectEntry: config.subjectMarks[exactKey] || config.subjectMarks[wildcardKey],
    classEntry: config.classReports[classTermKey],
  };
}

/**
 * Evaluates whether marks for a specific subject/course should be visible to Parents & Students.
 * - For K-12: Requires BOTH Subject Teacher release AND Class Teacher approval/visibility
 *   (with legacy fallback only when a historical published report snapshot exists and no explicit lock exists).
 * - For Tertiary: Visible when published by lecturer/HOD/registrar (or when no explicit unpublished lock exists for historical seeded marks).
 */
export function evaluateMarksVisibility(params: {
  isTertiary: boolean;
  config: AcademicReleaseConfig;
  classId?: string | null;
  subjectId: string;
  term: string;
  year: number | string;
  hasPublishedReportSnapshot?: boolean;
}): {
  visible: boolean;
  subjectTeacherReleased: boolean;
  classTeacherReleased: boolean;
} {
  const { isTertiary, config, classId, subjectId, term, year, hasPublishedReportSnapshot } = params;

  if (isTertiary) {
    const courseKey = buildTertiaryCourseKey(subjectId, term, year);
    const tEntry = config.tertiaryCourseMarks[courseKey];
    if (tEntry !== undefined) {
      return {
        visible: Boolean(tEntry.released || tEntry.transcriptReleased || hasPublishedReportSnapshot),
        subjectTeacherReleased: Boolean(tEntry.released),
        classTeacherReleased: Boolean(tEntry.transcriptReleased ?? tEntry.released),
      };
    }
    // Pre-seeded or legacy tertiary records without explicit tracking remain visible on transcripts
    return {
      visible: true,
      subjectTeacherReleased: true,
      classTeacherReleased: true,
    };
  }

  const { subjectEntry, classEntry } = resolveSubjectReleaseEntry(config, classId, subjectId, term, year);
  const subjectTeacherReleased = Boolean(subjectEntry?.subjectTeacherReleased);
  const classTeacherReleased = Boolean(subjectEntry?.classTeacherReleased || classEntry?.classMarksVisibleToParents);

  if (subjectTeacherReleased && classTeacherReleased) {
    return { visible: true, subjectTeacherReleased: true, classTeacherReleased: true };
  }

  // Legacy pre-seeded historical snapshot compatibility (only if neither teacher flag was created as unpublished)
  if (hasPublishedReportSnapshot && !subjectEntry && !classEntry) {
    return { visible: true, subjectTeacherReleased: true, classTeacherReleased: true };
  }

  return {
    visible: false,
    subjectTeacherReleased,
    classTeacherReleased,
  };
}

export function getGpaPoint(score: number): number {
  if (score >= 75) return 4.0;
  if (score >= 70) return 3.5;
  if (score >= 65) return 3.0;
  if (score >= 60) return 2.5;
  if (score >= 55) return 2.0;
  if (score >= 50) return 1.5;
  if (score >= 40) return 1.0;
  return 0.0;
}

export function getClassificationLabel(avg: number, isTertiary: boolean): string {
  if (isTertiary) {
    if (avg >= 75) return 'First Class / Distinction';
    if (avg >= 65) return 'Upper Second (2.1) / Merit';
    if (avg >= 60) return 'Lower Second (2.2) / Credit';
    if (avg >= 50) return 'Pass';
    return 'Fail';
  }
  if (avg >= 80) return 'Distinction';
  if (avg >= 70) return 'Merit';
  if (avg >= 60) return 'Credit';
  if (avg >= 50) return 'Pass';
  return 'Needs Support';
}

export function getAcademicLetterGrade(score: number, isTertiary: boolean): string {
  if (isTertiary) {
    if (score >= 75) return '1st';
    if (score >= 65) return '2.1';
    if (score >= 60) return '2.2';
    if (score >= 50) return 'Pass';
    return 'Fail';
  }
  if (score >= 80) return 'A';
  if (score >= 70) return 'B';
  if (score >= 60) return 'C';
  if (score >= 50) return 'D';
  return 'F';
}

