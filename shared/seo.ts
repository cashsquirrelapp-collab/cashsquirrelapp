import { HERO } from './founderStory.js';
import { GUIDES, GUIDES_INDEX, GUIDES_PATH, guideByPath } from './guides.js';
import { seoBody } from './seoBody.js';

// What search engines and link previews read for each public page (owner, 2026-10-31: "ทำเลย", with the home page's
// title and description in the owner's own words). The Worker writes these into the page head when it serves the page
// (cloudflare/worker.ts), so a search engine sees them without running the app. Other pages keep index.html's title.

export const SITE_URL = 'https://krarok.com';
export const SITE_NAME = 'Krarok';
// The names people type for the app (owner, 2026-11-01: "กระรอก หรือกระรอกตุนเงิน ... ภาษาคาราโอเกะ ... ภาษาอังกฤษ"): Thai,
// with a space, the romanised spellings and the short forms. The first stays the Organization's other name.
export const SITE_ALTERNATE_NAMES = ['กระรอกตุนเงิน', 'Krarok Tunngern', 'กระรอก ตุนเงิน', 'Krarok Tun Ngern', 'Kra Rok Tun Ngoen', 'แอปกระรอก'];
const LOGO = `${SITE_URL}/brand/home-v2/home-icon-512.png`;
/** The picture LINE, Facebook and others show with a shared link (1200×630, the logo, the owner's line and the mascot). */
export const SHARE_IMAGE = { url: `${SITE_URL}/og/krarok-share-v2.png`, width: 1200, height: 630 };
type ShareImage = { url: string; width: number; height: number; alt?: string };

/** The founder, as search engines should know them (owner, 2026-11-01: "เสิร์ชให้เจอกูง่าย ๆ"). The names are the ones
 *  the story itself uses (shared/founderStory.ts: HERO.hello, SIGN), English spelling included. */
export const FOUNDER = {
  name: 'นพรัตน์ นาวะบุตร',
  givenName: 'นพรัตน์',
  familyName: 'นาวะบุตร',
  alternateNames: ['ปาร์ค', 'Park', 'Noppharat Navabut', 'Park Noppharat Navabut', 'ปาร์ค นพรัตน์'],
  jobTitle: 'ผู้ก่อตั้ง Krarok',
  url: `${SITE_URL}/founder`,
  image: `${SITE_URL}/landing-v5/founder/portrait.webp`,
} as const;
/** The founder's link preview: their photo, name and first words (1200×630; source in artifacts/founder-share/). */
const FOUNDER_SHARE_IMAGE: ShareImage = { url: `${SITE_URL}/og/founder-share-v2.jpg`, width: 1200, height: 630,
  alt: 'นพรัตน์ นาวะบุตร (ปาร์ค) ผู้ก่อตั้ง Krarok' };
/** The brand's own channels (frontend/src/features/marketing/v5/brandLinks.ts), so search engines tie them to the site. */
const BRAND_PROFILES = ['https://www.instagram.com/kraroktunngern/', 'https://www.tiktok.com/@krarok.official', 'https://www.facebook.com/kraroktunngern'];

const HOME_DESCRIPTION = 'จัดการงานและการเงินอย่างชาญฉลาด พร้อมเลขากระรอก ผู้ช่วยส่วนตัวที่ช่วยทำงานแทนคุณ ติดตามเงินค้างรับ แจ้งเตือนเครดิตเทอมอัตโนมัติ และออกเอกสารได้ง่ายในที่เดียว';

export type SeoPage = {
  title: string; description: string; image?: ShareImage; type?: 'website' | 'profile';
  /** YYYY-MM-DD the page's own words or pictures last changed: change it when they do. Only pages with this day are in the
   *  sitemap (shared/sitemap.ts); a day that does not match the page makes search engines ignore all of them. */
  updated?: string;
  /** The page's own pictures, named in the sitemap. */
  pictures?: string[];
};
export const SEO_PAGES: Record<string, SeoPage> = {
  // Krarok alone since the rename (owner, 2026-12-11); the old Thai name stays findable only through
  // SITE_ALTERNATE_NAMES (search data; the page itself says Krarok).
  '/': { title: 'Krarok | ให้ทุกเรื่องงานและเงิน ง่ายขึ้นในที่เดียว', description: HOME_DESCRIPTION, updated: '2026-12-23' },
  // The founder's name leads, so a search for it finds this page (owner, 2026-11-01).
  '/founder': {
    title: 'นพรัตน์ นาวะบุตร (ปาร์ค) ผู้ก่อตั้ง Krarok | เรื่องราวจากผู้ก่อตั้ง',
    description: 'เรื่องราวของนพรัตน์ นาวะบุตร (ปาร์ค) ผู้ก่อตั้ง Krarok จากฟรีแลนซ์ตัดต่อวิดีโอที่ต้องทำบัญชีและเอกสารเองจนล้นมือ สู่แอปที่อยากช่วยให้เรื่องงานและเงินง่ายขึ้นสำหรับทุกคน',
    image: FOUNDER_SHARE_IMAGE, type: 'profile', updated: '2026-12-11',
    pictures: [...['portrait', 'grandma', 'desk', 'night', 'sign'].map(name => `${SITE_URL}/landing-v5/founder/${name}.webp`), FOUNDER_SHARE_IMAGE.url],
  },
  '/login': { title: 'เข้าสู่ระบบ | Krarok', description: HOME_DESCRIPTION },
  // The list's own day: change it when a guide is added or removed, or when a title, a summary or the list's words change.
  [GUIDES_PATH]: { title: GUIDES_INDEX.seoTitle, description: GUIDES_INDEX.description, updated: '2026-12-11' },
  ...Object.fromEntries(GUIDES.map(guide => [guide.path, { title: guide.seoTitle, description: guide.description, updated: guide.updated }])),
};

export const seoPage = (path: string): SeoPage | undefined => Object.prototype.hasOwnProperty.call(SEO_PAGES, path) ? SEO_PAGES[path] : undefined;

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A day as search engines ask for it in structured data: with a time and Thailand's time zone. */
const dayStart = (day: string | undefined) => day && `${day}T00:00:00+07:00`;

/** The head tags for one public page: title, description, canonical address, link preview, and on the home page the
 *  site's name and logo as structured data. */
export function seoHead(path: string): string {
  const page = seoPage(path);
  if (!page) return '';
  const url = `${SITE_URL}${path}`;
  const image: ShareImage = page.image ?? SHARE_IMAGE;
  const tags = [
    `<title>${escape(page.title)}</title>`,
    `<meta name="description" content="${escape(page.description)}" />`,
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:type" content="${page.type ?? 'website'}" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:title" content="${escape(page.title)}" />`,
    `<meta property="og:description" content="${escape(page.description)}" />`,
    `<meta property="og:url" content="${url}" />`,
    '<meta property="og:locale" content="th_TH" />',
    `<meta property="og:image" content="${image.url}" />`,
    `<meta property="og:image:width" content="${image.width}" />`,
    `<meta property="og:image:height" content="${image.height}" />`,
    ...(image.alt ? [`<meta property="og:image:alt" content="${escape(image.alt)}" />`] : []),
    '<meta name="twitter:card" content="summary_large_image" />',
  ];
  const json = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
  if (path === '/founder') {
    // A profile page about the founder: who they are, what they founded, their photo and the Krarok profiles.
    tags.push(`<meta property="profile:first_name" content="${FOUNDER.givenName}" />`, `<meta property="profile:last_name" content="${FOUNDER.familyName}" />`);
    tags.push(json({ '@context': 'https://schema.org', '@type': 'ProfilePage', url, name: page.title, inLanguage: 'th', dateModified: dayStart(page.updated),
      mainEntity: { '@type': 'Person', name: FOUNDER.name, givenName: FOUNDER.givenName, familyName: FOUNDER.familyName,
        alternateName: FOUNDER.alternateNames, jobTitle: FOUNDER.jobTitle, url: FOUNDER.url, image: FOUNDER.image, description: HERO.hello.th,
        worksFor: { '@type': 'Organization', name: SITE_NAME, alternateName: SITE_ALTERNATE_NAMES[0], url: `${SITE_URL}/`, sameAs: BRAND_PROFILES } } }));
  }
  const guide = guideByPath(path);
  if (guide) {
    // A guide is an article from the site, dated, for search engines that show articles.
    const data = { '@context': 'https://schema.org', '@type': 'Article', headline: guide.title, description: guide.description, inLanguage: 'th',
      datePublished: dayStart(guide.published), dateModified: dayStart(guide.updated), image: SHARE_IMAGE.url, mainEntityOfPage: url,
      author: { '@type': 'Organization', name: SITE_NAME, url: `${SITE_URL}/` }, publisher: { '@type': 'Organization', name: SITE_NAME, logo: { '@type': 'ImageObject', url: LOGO } } };
    tags.push(`<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`);
  }
  if (path === '/') {
    const data = [
      { '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, alternateName: SITE_ALTERNATE_NAMES, url: `${SITE_URL}/` },
      { '@context': 'https://schema.org', '@type': 'Organization', name: SITE_NAME, alternateName: SITE_ALTERNATE_NAMES[0], url: `${SITE_URL}/`, logo: LOGO,
        sameAs: BRAND_PROFILES, founder: { '@type': 'Person', name: FOUNDER.name, alternateName: FOUNDER.alternateNames, url: FOUNDER.url, image: FOUNDER.image } },
    ];
    tags.push(`<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`);
  }
  return tags.join('\n    ');
}

/** The served page with its own head in place of index.html's title. Pages not listed come back unchanged. */
export function withSeoHead(html: string, path: string): string {
  const head = seoHead(path);
  if (!head || !/<title>[^<]*<\/title>/.test(html)) return html;
  return html.replace(/<title>[^<]*<\/title>/, () => head);
}

/** The served page with its own head and, for pages that have words of their own, those words inside #root
 *  (shared/seoBody.ts), so a search engine reads the page without running the app. */
export function withSeoPage(html: string, path: string): string {
  const page = seoPage(path);
  const withHead = withSeoHead(html, path);
  const body = page ? seoBody(path, page.description) : '';
  return body && withHead.includes('<div id="root"></div>') ? withHead.replace('<div id="root"></div>', () => `<div id="root">${body}</div>`) : withHead;
}

/** What a link preview says about a quotation's confirmation link (owner, 2026-11-22: "ก่อนจะกดเข้าลิงก์ ... ให้เขารู้
 *  ว่าอันนี้คือเซ็นกำกับของเรา" so it is not taken for a scam): who sent it and which quotation, never the amounts. */
export interface QuoteShareInfo { issuer: string; documentNo: string; documentType?: string }
const SHARE_DOC_NAMES: Record<string, string> = { quotation: 'ใบเสนอราคา', invoice: 'ใบแจ้งหนี้', receipt: 'ใบเสร็จรับเงิน', taxInvoice: 'ใบกำกับภาษี', receiptTaxInvoice: 'ใบเสร็จรับเงิน/ใบกำกับภาษี' };

/** Each kind of document has its own preview picture, its name written large (owner, 2026-12-02; scripts/render-doc-share.mjs). */
export const shareImageFor = (type: string): string =>
  Object.prototype.hasOwnProperty.call(SHARE_DOC_NAMES, type) ? `${SITE_URL}/og/doc-${type}-v2.png` : SHARE_IMAGE.url;

export function quoteShareHead(info: QuoteShareInfo | null, url: string): string {
  const type = info?.documentType ?? 'quotation';
  const image = info ? shareImageFor(type) : SHARE_IMAGE.url;
  const name = SHARE_DOC_NAMES[type] ?? 'เอกสาร';
  const sender = info?.issuer || 'ผู้ออกเอกสาร';
  const title = info ? `${name} ${info.documentNo} จาก ${sender}` : 'เอกสารจาก Krarok';
  const action = type === 'quotation' ? 'ตรวจและเซ็นยืนยันออนไลน์' : type === 'invoice' ? 'ตรวจ กดรับทราบ และดาวน์โหลดเก็บไว้' : 'เปิดดูและดาวน์โหลดเก็บไว้';
  const description = info
    ? `${sender} ส่ง${name}ให้คุณ${action} ผ่าน Krarok`
    : 'เปิดเพื่อดูเอกสารที่ส่งถึงคุณ ผ่าน Krarok';
  return [
    `<title>${escape(title)}</title>`,
    `<meta name="description" content="${escape(description)}" />`,
    '<meta name="robots" content="noindex, nofollow" />',
    '<meta property="og:type" content="website" />',
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:title" content="${escape(title)}" />`,
    `<meta property="og:description" content="${escape(description)}" />`,
    `<meta property="og:url" content="${escape(url)}" />`,
    '<meta property="og:locale" content="th_TH" />',
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:image:width" content="${SHARE_IMAGE.width}" />`,
    `<meta property="og:image:height" content="${SHARE_IMAGE.height}" />`,
    `<meta property="og:image:alt" content="${escape(info ? name : 'Krarok')}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
  ].join('\n    ');
}

export function withQuoteShareHead(html: string, info: QuoteShareInfo | null, url: string): string {
  if (!/<title>[^<]*<\/title>/.test(html)) return html;
  return html.replace(/<title>[^<]*<\/title>/, () => quoteShareHead(info, url));
}
