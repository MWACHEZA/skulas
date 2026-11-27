declare const router: import("express-serve-static-core").Router;
export declare function getConsolidationTermKey(term?: string | null): string;
export declare function cleanFeeItemLabel(rawName?: string | null, fallback?: string | null): string;
export declare function buildConsolidatedStudentInvoices(fees: any[], studentInvoices?: any[]): any[];
export default router;
