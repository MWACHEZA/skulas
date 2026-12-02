import { format, isValid, parseISO } from 'date-fns';

/**
 * ACADEX Date & Time Formatting Utilities
 * Normalizes ISO strings, timestamps, and Date instances consistently across portals.
 */

export function parseSafeDate(input: Date | string | number | null | undefined): Date | null {
  if (input === null || input === undefined || input === '') return null;
  if (input instanceof Date) return isValid(input) ? input : null;
  if (typeof input === 'number') {
    const d = new Date(input);
    return isValid(d) ? d : null;
  }
  const trimmed = String(input).trim();
  if (!trimmed) return null;
  const parsedIso = parseISO(trimmed);
  if (isValid(parsedIso)) return parsedIso;
  const fallback = new Date(trimmed);
  return isValid(fallback) ? fallback : null;
}

/**
 * Formats a date as "01 Dec 2026" (standard ERP readable date).
 */
export function formatDate(
  input: Date | string | number | null | undefined,
  fallback = '—'
): string {
  const d = parseSafeDate(input);
  if (!d) return fallback;
  return format(d, 'dd MMM yyyy');
}

/**
 * Formats a date and time as "01 Dec 2026, 14:35".
 */
export function formatDateTime(
  input: Date | string | number | null | undefined,
  fallback = '—'
): string {
  const d = parseSafeDate(input);
  if (!d) return fallback;
  return format(d, 'dd MMM yyyy, HH:mm');
}

/**
 * Formats a date as "YYYY-MM-DD" for HTML `<input type="date">` controls.
 */
export function toIsoDateInput(input: Date | string | number | null | undefined): string {
  const d = parseSafeDate(input);
  if (!d) return '';
  return format(d, 'yyyy-MM-dd');
}

/**
 * Formats a date as "Dec 2026" for term/payroll headers.
 */
export function formatShortMonthYear(
  input: Date | string | number | null | undefined,
  fallback = '—'
): string {
  const d = parseSafeDate(input);
  if (!d) return fallback;
  return format(d, 'MMM yyyy');
}

