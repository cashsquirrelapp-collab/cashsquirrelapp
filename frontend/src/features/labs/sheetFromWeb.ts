// /connect-sheets serves LINE and the website. Pressed on the website: it ends with the way back to the overview, not to
// LINE. Kept for the tab, across the visit to Google.
const KEY = 'krarok.sheetFromWeb';
export const fromWeb = {
  set: () => { try { sessionStorage.setItem(KEY, '1'); } catch { /* the page then offers LINE, as before */ } },
  is: () => { try { return sessionStorage.getItem(KEY) === '1'; } catch { return false; } },
};
