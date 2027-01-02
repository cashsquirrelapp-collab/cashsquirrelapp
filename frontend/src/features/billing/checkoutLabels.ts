// The words the payment dialogs say about what is being bought (shared/checkoutPrice.ts): ซื้อขาด is paid once and has no
// length; a plan has months.
import { CHECKOUT_NAMES, isLicence, type CheckoutTier } from '../../../../shared/checkoutPrice';
import { tr } from '../../i18n/tr';

export const checkoutName = (tier: CheckoutTier) => tr(CHECKOUT_NAMES[tier]);
export const checkoutLength = (tier: CheckoutTier, months: number) => (isLicence(tier) ? tr('ใช้บนเว็บได้ตลอด') : months === 12 ? tr('1 ปี') : tr('{0} เดือน', months));
export const checkoutPriceLabel = (tier: CheckoutTier) => (isLicence(tier) ? tr('ราคาซื้อขาด') : tr('ค่าสมาชิก'));
/** Said before paying, in every dialog (owner, 2027-01-02: "บอกบนเว็บให้ชัดก่อนจ่ายด้วย"). */
export const webOnlyNote = () => tr('ซื้อขาดใช้บนเว็บเท่านั้น ไม่รวม LINE และเลขา');
