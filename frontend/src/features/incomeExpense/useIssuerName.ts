import React from 'react';
import { readInvoices } from '../../services/cloud';
import { privateCache } from '../../services/privateCache';

// The name on the substitute receipt (owner, 2026-12-06: "เอาชื่อในโปรไฟล์ธุรกิจ ... ชื่อจริงดีกว่า อันนั้นมันเป็นชื่อในวงการ"):
// the business profile's name, the one documents are issued under, at the top of the receipt and on both signature
// lines, rather than the account's display name. Read from the documents page's own cache; when this device has not
// opened that page yet, the business profile is read once. `null` while it is not known yet, so receipts are not made
// under one name and then remade under another; '' when the profile has no name.
// Accounts read this session that have no business profile saved (nothing to cache for the documents page).
const noProfile = new Set<string>();

export function useIssuerName(owner: string, ready: boolean, recheck: unknown): string | null {
  const key = owner ? `cashflow_issuer_${owner}` : '';
  const cached = React.useCallback((): string | null => {
    if (!key) return null;
    const saved = privateCache.getItem(key);
    if (saved === null) return noProfile.has(key) ? '' : null;
    try {
      const profile = JSON.parse(saved) as { name?: unknown } | null;
      return typeof profile?.name === 'string' ? profile.name.replace(/\s+/g, ' ').trim() : '';
    } catch { return ''; }
  }, [key]);
  const [name, setName] = React.useState<string | null>(cached);
  // Saved on the documents page or in Settings since: read again when the page changes.
  React.useEffect(() => { setName(cached()); }, [cached, recheck]);
  const asked = React.useRef('');
  React.useEffect(() => {
    if (!key || !ready || name !== null || asked.current === key) return;
    asked.current = key;
    let live = true; let done = false;
    readInvoices(owner).then(data => {
      done = true;
      if (!live) return;
      const profile = (data as { issuer_profile?: { name?: unknown } | null }).issuer_profile ?? null;
      if (profile) privateCache.setItem(key, JSON.stringify(profile)); else noProfile.add(key);
      setName(typeof profile?.name === 'string' ? profile.name.replace(/\s+/g, ' ').trim() : '');
    }).catch(() => { /* not known this time: no receipts are made rather than ones under the wrong name */ });
    return () => { live = false; if (!done) asked.current = ''; };
  }, [key, owner, ready, name]);
  return key ? name : null;
}
