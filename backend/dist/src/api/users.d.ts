declare const router: import("express-serve-static-core").Router;
/**
 * Sanitizes, flattens, deduplicates, and normalizes secondary roles.
 * Normalizes 'HOD' to canonical 'Head of Department (HOD)'.
 */
export declare function sanitizeSecondaryRoles(input: any): string[];
export default router;
