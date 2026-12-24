import { SEO_PAGES, SITE_URL } from './seo.js';

// The list of public pages for search engines, built from the pages themselves (SEO plan, 2026-12-24), so a new guide is
// on it the day it goes up and every page carries the day it really changed. The Worker answers /sitemap.xml with it.
// Google does not read how often a page changes or how important it is, so neither is said.

const xml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function sitemapXml(): string {
  const pages = Object.entries(SEO_PAGES).filter(([, page]) => page.updated).map(([path, page]) => [
    '  <url>',
    `    <loc>${xml(`${SITE_URL}${path}`)}</loc>`,
    `    <lastmod>${page.updated}</lastmod>`,
    ...(page.pictures ?? []).map(url => `    <image:image><image:loc>${xml(url)}</image:loc></image:image>`),
    '  </url>',
  ].join('\n'));
  return ['<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    ...pages, '</urlset>', ''].join('\n');
}
