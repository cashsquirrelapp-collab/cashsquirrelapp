// A page's own button that opens เลขา's window with words ready to finish and send (ให้เลขาช่วยจัดบอร์ด on ตารางงาน, 2026-12-19).
// Nothing is sent until the person presses ส่ง. Kept apart so a page does not load the chat to call it.
export const ASK_BUDDY_EVENT = 'cash-squirrel:ask-buddy';
export const askBuddy = (draft: string) => window.dispatchEvent(new CustomEvent<string>(ASK_BUDDY_EVENT, { detail: draft }));
