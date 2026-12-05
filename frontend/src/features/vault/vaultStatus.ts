// Keep existing UI imports stable while the app and LINE use the same rules.
export * from '../../../../shared/vaultStatus';

/** App → vault: these expenses were deleted, so their slips go too (detail: the expense ids). */
export const EXPENSE_DELETED_EVENT = 'cash-squirrel:expense-deleted';
