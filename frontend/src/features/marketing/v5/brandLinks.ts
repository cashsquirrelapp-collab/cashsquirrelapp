// The brand's own channels on the landing (owner, 2026-10-29). The contact email is the one the privacy and terms pages
// give (the owner confirmed it), Instagram and TikTok are the addresses the owner gave (TikTok on 2026-10-30).
// Facebook: the brand page made on 2026-12-09 (owner, 2026-12-10: LINE's verified-badge review wants the site and the
// social pages to show the same contact email and the LINE account).
export const BRAND_LINKS: { instagram: string | null; tiktok: string | null; facebook: string | null; email: string } = {
  instagram: 'https://www.instagram.com/kraroktunngern/',
  tiktok: 'https://www.tiktok.com/@krarok.official',
  facebook: 'https://www.facebook.com/kraroktunngern',
  email: 'cashsquirrelapp@gmail.com',
};

// Who runs the service, shown in the landing's footer and the legal pages (owner, 2026-12-09: LINE turned down the
// verified badge because the site did not say who runs it; the site shows the district and province only).
export const OPERATOR = {
  name: 'กระรอกตุนเงิน',
  address: 'อ.โพนพิสัย จ.หนองคาย',
  line: '@krarok',
} as const;
