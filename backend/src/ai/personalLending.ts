// Personal lending is not something Krarok looks after (owner, 2026-12-15, option ค, after a customer pasted a list of
// people who borrowed from them with principal and interest): no cards, no interest added up, no reminders or messages to
// collect it, in LINE or in the app. A loan list could carry interest above what the law allows, the people on it never
// agreed to be in Krarok, and Krarok is the private assistant of people who take on work. Money a client owes for work
// is untouched: that is what เงินรอรับ is for.
//
// Only clear wording is caught here, before any rule can read a list as records (rules save money at once); anything
// less clear is left to เลขา, whose instructions say the same (prompt.ts PERSONAL LENDING).

/** Money borrowed by or lent to a person ("ยืมเงิน", "มิ้นยืม 500"); "ยืมกล้อง" is not money. */
const LENDING = /ยืมเงิน|เงินยืม|คนยืม|ยืม\s*(?:ไป\s*)?\d/;
/** "ต้น 1,000 ดอก 200": a principal and its interest. */
const PRINCIPAL_INTEREST = /ต้น\s*\d[\d,.]*[^\n]{0,40}?ดอก(?:เบี้ย)?\s*\d/;
/** The person's own installment to a bank, a finance company or a card: an ordinary expense. */
const OWN_INSTALLMENT = /ค่างวด|ผ่อน(?:รถ|บ้าน|คอนโด|มือถือ|บัตร)|ธนาคาร|บัตรเครดิต|ไฟแนนซ์|ลีสซิ่ง|สินเชื่อ|กยศ/;
/** Words that say plainly that the person lends money, whatever else the message says. */
const LENDER = /ยอดกู้|ปล่อยกู้|ให้กู้|เงินให้กู้|ลูกหนี้เงินกู้/;

/** A message about money lent to or borrowed from people, with an amount in it. */
export function isPersonalLending(text: string): boolean {
  const said = String(text ?? '').slice(0, 6000);
  if (!/\d/.test(said)) return false;
  if (LENDER.test(said)) return true;
  if (!LENDING.test(said) && !PRINCIPAL_INTEREST.test(said)) return false;
  return !OWN_INSTALLMENT.test(said);
}

/** What เลขา says to it: polite, one thought, and what it can help with instead. */
export const PERSONAL_LENDING_REPLY = 'รายการนี้เป็นเงินให้ยืมหรือเงินกู้ส่วนตัวครับ เลขายังไม่ได้ดูแลส่วนนี้ ดูแลเฉพาะเงินค่างานและรายรับรายจ่าย\nถ้ามีงานที่ยังไม่ได้เก็บเงิน พิมพ์มาได้เลยครับ';
