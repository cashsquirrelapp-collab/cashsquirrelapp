// Keep existing UI imports stable while the app and LINE use the same rules.
export * from '../../../../shared/vaultStatus';

/** App → vault: these expenses were deleted, so their slips go too (detail: the expense ids). */
export const EXPENSE_DELETED_EVENT = 'cash-squirrel:expense-deleted';

/** App → vault: a fixed monthly cost left the list (detail: the costs still listed), so its slips go too. */
export const FIXED_COST_REMOVED_EVENT = 'cash-squirrel:fixed-cost-removed';
