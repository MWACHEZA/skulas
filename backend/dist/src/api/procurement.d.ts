declare const router: import("express-serve-static-core").Router;
/**
 * Synchronizes an approved/funded Requisition with:
 *  1. General Ledger (JournalEntry: DR Fixed Asset / Inventory / Expense, CR Bank/Cash 1010/1020)
 *  2. Asset Register (creates active, valued Asset records when requisition is for Capital Assets / Equipment / Furniture / ICT)
 *  3. Tuckshop / Physical Store Inventory (increments/creates stock items when requisition is for stock/consumables)
 */
export declare function resolveLineItemAccountingAndTarget(item: any, fallbackReqType: string, fallbackTitle: string, deptName: string): {
    targetType: 'CAPITAL_ASSET' | 'TUCKSHOP_STOCK' | 'STORE_CONSUMABLE';
    debitCoaCode: string;
    assetCategory: string;
    categoryLabel: string;
};
export declare function syncApprovedRequisitionWithSystem(reqInstance: any, approverUserId: string): Promise<{
    alreadySynced: boolean;
    journalEntryId: string;
    debitCoaCodes?: undefined;
    debitCoaCode?: undefined;
    isCapitalAsset?: undefined;
    createdAssetsCount?: undefined;
    tuckshopItemsSynced?: undefined;
    storeItemsSynced?: undefined;
} | {
    alreadySynced: boolean;
    debitCoaCodes: string[];
    debitCoaCode: string;
    isCapitalAsset: boolean;
    createdAssetsCount: number;
    tuckshopItemsSynced: number;
    storeItemsSynced: number;
    journalEntryId: string | null;
} | null>;
export default router;
