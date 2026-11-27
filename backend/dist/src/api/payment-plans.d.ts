declare const router: import("express-serve-static-core").Router;
export declare function generateInstallments(totalAmount: number, count: number, startDate: Date, planType: string): {
    amount: number;
    dueDate: Date;
    status: string;
}[];
export declare function getStudentInvoiceAccountingSummary(studentId: string, schoolId: string, db?: any): Promise<{
    invoiceId: any;
    invoiceRef: any;
    invoiceDescription: any;
    feeBreakdown: string[];
    invoiceBilled: number;
    invoicePaid: number;
    invoiceBalance: number;
    invoiceStatus: string;
}>;
export declare function reconcilePlanWithStudentInvoices(plan: any, schoolId: string): Promise<any>;
export declare const isPaymentPlanDefaulted: (studentId: string) => Promise<boolean>;
export default router;
