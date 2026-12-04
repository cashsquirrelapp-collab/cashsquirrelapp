// The built-in job type chips every account starts with (the app's picker, and the server when an account is made in
// LINE). Anything a user adds via "เขียนประเภทงานเอง..." is a custom type, kept separate in the picker so it can be removed.
export const DEFAULT_JOB_TYPES = [
  'Sponsored Post',
  'Video Production',
  'Digital Product',
  'Consulting / Advisory',
  'งานทั่วไปอื่นๆ',
];

/** Money in that is not pay for work (owner, 2026-12-04: "เงินแม่โอนให้ 3,000 บาทวันนี้"): a gift, a refund, interest.
 * Kept as a job of this type so it counts as money in; recorded paid, with no client questions and no withholding. */
export const OTHER_INCOME_TYPE = 'รายรับอื่น';
